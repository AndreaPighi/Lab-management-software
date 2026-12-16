//! Copie di sicurezza (docs §9.4).
//!
//! Ogni copia è un unico file `.labbackup` (archivio tar compresso) con dentro:
//! - `scheda.json`: versione del programma e del database, data, tipo, impronta SHA-256;
//! - `gestionale.db`: una copia coerente del database, fatta da SQLite stesso (`VACUUM INTO`).
//!
//! Appena scritta, la copia viene riaperta e verificata: impronta identica e database integro.
//! Una copia che non supera la verifica viene cancellata e l'errore segnalato.
//! Restano solo su questo PC: nessuna chiavetta, nessun servizio esterno (decisione del 16/12/2026).

use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};

use chrono::{Duration, NaiveDateTime};
use flate2::Compression;
use flate2::read::GzDecoder;
use flate2::write::GzEncoder;
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use super::nuovo_id;
use crate::errore::{Errore, Risultato};

pub const ESTENSIONE: &str = "labbackup";
const FORMATO: u32 = 1;
const GIORNI_CONSERVAZIONE: i64 = 14;
const SEMPRE_CONSERVATE: usize = 3;
/// La copia automatica si fa se l'ultima ha più di 20 ore: così, aprendo il programma
/// ogni mattina a orari diversi, la copia del giorno non salta.
const ORE_TRA_AUTOMATICHE: i64 = 20;
const FORMATO_DATA: &str = "%Y-%m-%d_%H%M%S";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TipoCopia {
    /// Quella di ogni giorno, all'avvio.
    Automatica,
    /// Con il pulsante "Crea una copia ora". Non si cancella da sola.
    Manuale,
    /// Prima di un aggiornamento del database o di un ripristino.
    Sicurezza,
}

impl TipoCopia {
    fn nome(self) -> &'static str {
        match self {
            TipoCopia::Automatica => "automatica",
            TipoCopia::Manuale => "manuale",
            TipoCopia::Sicurezza => "sicurezza",
        }
    }

    fn da_nome(nome: &str) -> Option<Self> {
        [TipoCopia::Automatica, TipoCopia::Manuale, TipoCopia::Sicurezza].into_iter().find(|t| t.nome() == nome)
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Copia {
    pub nome_file: String,
    pub tipo: TipoCopia,
    /// Ora locale, es. 2026-12-16T09:30:12.
    pub creata_il: NaiveDateTime,
    pub dimensione: u64,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Scheda {
    formato: u32,
    programma: String,
    versione_database: i64,
    tipo: TipoCopia,
    creata_il: NaiveDateTime,
    sha256: String,
    dimensione_database: u64,
}

/// Cancella il file temporaneo in ogni caso, anche se qualcosa va storto a metà.
struct FileTemporaneo(PathBuf);

impl Drop for FileTemporaneo {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

fn impronta(percorso: &Path) -> Risultato<String> {
    let mut f = File::open(percorso)?;
    let mut h = Sha256::new();
    io::copy(&mut f, &mut h)?;
    Ok(format!("{:x}", h.finalize()))
}

fn controlla_integrita(percorso: &Path) -> Risultato<i64> {
    let conn = Connection::open_with_flags(percorso, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
    let esito: String = conn.query_row("PRAGMA integrity_check", [], |r| r.get(0))?;
    if esito != "ok" {
        return Err(Errore::Interno(format!("controllo di integrità non superato: {esito}")));
    }
    Ok(conn.pragma_query_value(None, "user_version", |r| r.get(0))?)
}

fn nome_libero(cartella: &Path, quando: NaiveDateTime, tipo: TipoCopia) -> PathBuf {
    let base = quando.format(FORMATO_DATA).to_string();
    let mut n = 1;
    loop {
        let suffisso = if n == 1 { String::new() } else { format!("-{n}") };
        let p = cartella.join(format!("{base}{suffisso}_{}.{ESTENSIONE}", tipo.nome()));
        if !p.exists() {
            return p;
        }
        n += 1;
    }
}

/// Crea una copia del database e la verifica. `quando` è l'ora locale.
pub fn crea(conn: &Connection, cartella: &Path, tipo: TipoCopia, programma: &str, quando: NaiveDateTime) -> Risultato<Copia> {
    fs::create_dir_all(cartella)?;
    let finale = nome_libero(cartella, quando, tipo);
    let parziale = finale.with_extension(format!("{ESTENSIONE}.parziale"));

    // 1. Copia coerente del database (anche mentre il programma lo usa).
    let istantanea = FileTemporaneo(cartella.join(format!(".copia-{}.db", nuovo_id())));
    conn.execute("VACUUM INTO ?1", [istantanea.0.to_string_lossy()])?;
    let versione_database = controlla_integrita(&istantanea.0)?;

    // 2. Scheda descrittiva e archivio compresso.
    let scheda = Scheda {
        formato: FORMATO,
        programma: programma.into(),
        versione_database,
        tipo,
        creata_il: quando,
        sha256: impronta(&istantanea.0)?,
        dimensione_database: fs::metadata(&istantanea.0)?.len(),
    };
    let esito = (|| -> Risultato<()> {
        let mut archivio = tar::Builder::new(GzEncoder::new(File::create(&parziale)?, Compression::default()));
        let json = serde_json::to_vec_pretty(&scheda)?;
        let mut intestazione = tar::Header::new_gnu();
        intestazione.set_size(json.len() as u64);
        intestazione.set_mode(0o644);
        intestazione.set_mtime(quando.and_utc().timestamp().max(0) as u64);
        intestazione.set_cksum();
        archivio.append_data(&mut intestazione, "scheda.json", json.as_slice())?;
        archivio.append_path_with_name(&istantanea.0, "gestionale.db")?;
        let mut file = archivio.into_inner()?.finish()?;
        file.flush()?;
        file.sync_all()?;
        drop(file);
        fs::rename(&parziale, &finale)?;
        // 3. Verifica del file appena scritto.
        verifica(&finale)?;
        Ok(())
    })();
    if let Err(e) = esito {
        let _ = fs::remove_file(&parziale);
        let _ = fs::remove_file(&finale);
        log::error!("copia {} non riuscita: {e}", tipo.nome());
        return Err(e);
    }

    log::info!("copia {} creata e verificata", tipo.nome());
    let nome_file = finale.file_name().unwrap_or_default().to_string_lossy().into_owned();
    Ok(Copia { nome_file, tipo, creata_il: quando, dimensione: fs::metadata(&finale)?.len() })
}

/// Riapre la copia, estrae il database, ne confronta l'impronta e ne controlla l'integrità.
pub fn verifica(file: &Path) -> Risultato<()> {
    let cartella = file.parent().unwrap_or(Path::new("."));
    let estratto = FileTemporaneo(cartella.join(format!(".verifica-{}.db", nuovo_id())));
    let mut scheda: Option<Scheda> = None;
    let mut trovato = false;

    let mut archivio = tar::Archive::new(GzDecoder::new(File::open(file)?));
    for voce in archivio.entries()? {
        let mut voce = voce?;
        let nome = voce.path()?.to_string_lossy().into_owned();
        match nome.as_str() {
            "scheda.json" => {
                let mut testo = String::new();
                voce.read_to_string(&mut testo)?;
                scheda = Some(serde_json::from_str(&testo)?);
            }
            "gestionale.db" => {
                io::copy(&mut voce, &mut File::create(&estratto.0)?)?;
                trovato = true;
            }
            _ => {}
        }
    }

    let scheda = scheda.ok_or_else(|| Errore::Interno("copia senza scheda".into()))?;
    if !trovato {
        return Err(Errore::Interno("copia senza database".into()));
    }
    if impronta(&estratto.0)? != scheda.sha256 {
        return Err(Errore::Interno("impronta della copia diversa da quella attesa".into()));
    }
    controlla_integrita(&estratto.0)?;
    Ok(())
}

/// Copie presenti, dalla più recente.
pub fn elenco(cartella: &Path) -> Risultato<Vec<Copia>> {
    let mut copie = Vec::new();
    let voci = match fs::read_dir(cartella) {
        Ok(v) => v,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(copie),
        Err(e) => return Err(e.into()),
    };
    for voce in voci {
        let voce = voce?;
        let nome = voce.file_name().to_string_lossy().into_owned();
        let Some(radice) = nome.strip_suffix(&format!(".{ESTENSIONE}")) else { continue };
        let Some((data, tipo)) = radice.rsplit_once('_') else { continue };
        let data = data.split('-').take(3).collect::<Vec<_>>().join("-");
        let (Ok(creata_il), Some(tipo)) = (NaiveDateTime::parse_from_str(&data, FORMATO_DATA), TipoCopia::da_nome(tipo)) else {
            continue;
        };
        copie.push(Copia { nome_file: nome, tipo, creata_il, dimensione: voce.metadata()?.len() });
    }
    copie.sort_by(|a, b| b.creata_il.cmp(&a.creata_il).then_with(|| b.nome_file.cmp(&a.nome_file)));
    Ok(copie)
}

pub fn serve_automatica(cartella: &Path, adesso: NaiveDateTime) -> Risultato<bool> {
    let limite = adesso - Duration::hours(ORE_TRA_AUTOMATICHE);
    Ok(!elenco(cartella)?.iter().any(|c| c.tipo == TipoCopia::Automatica && c.creata_il > limite))
}

/// Cancella le copie automatiche e di sicurezza più vecchie di 14 giorni, tenendo comunque
/// le 3 più recenti. Le copie manuali restano. Toglie anche i resti di copie interrotte.
pub fn pulisci(cartella: &Path, adesso: NaiveDateTime) -> Risultato<usize> {
    let limite = adesso - Duration::days(GIORNI_CONSERVAZIONE);
    let mut cancellate = 0;
    for c in elenco(cartella)?.into_iter().skip(SEMPRE_CONSERVATE) {
        if c.tipo != TipoCopia::Manuale && c.creata_il < limite {
            fs::remove_file(cartella.join(&c.nome_file))?;
            cancellate += 1;
        }
    }
    if let Ok(voci) = fs::read_dir(cartella) {
        for voce in voci.flatten() {
            let nome = voce.file_name().to_string_lossy().into_owned();
            if nome.ends_with(".parziale") || (nome.starts_with('.') && nome.ends_with(".db")) {
                let _ = fs::remove_file(voce.path());
            }
        }
    }
    Ok(cancellate)
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use chrono::NaiveDate;

    fn cartella_prova() -> PathBuf {
        let p = std::env::temp_dir().join(format!("gestionale-test-{}", nuovo_id()));
        fs::create_dir_all(&p).unwrap();
        p
    }

    fn ore(g: u32, h: u32) -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, 12, g).unwrap().and_hms_opt(h, 0, 0).unwrap()
    }

    #[test]
    fn crea_verifica_ed_elenca() {
        let conn = in_memoria();
        conn.execute("INSERT INTO settings (key, value, updated_at) VALUES ('prova', '{\"a\":1}', 'x')", []).unwrap();
        let dir = cartella_prova();
        let c = crea(&conn, &dir, TipoCopia::Manuale, "0.1.0", ore(16, 9)).unwrap();
        assert!(c.nome_file.ends_with("_manuale.labbackup"));
        let c2 = crea(&conn, &dir, TipoCopia::Automatica, "0.1.0", ore(16, 9)).unwrap();
        assert_ne!(c.nome_file, c2.nome_file);

        let elenco = elenco(&dir).unwrap();
        assert_eq!(elenco.len(), 2);
        verifica(&dir.join(&c.nome_file)).unwrap();
        // Nessun file temporaneo lasciato in giro.
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 2);
        assert!(!serve_automatica(&dir, ore(16, 20)).unwrap());
        assert!(serve_automatica(&dir, ore(17, 6)).unwrap());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn una_copia_danneggiata_non_supera_la_verifica() {
        let conn = in_memoria();
        let dir = cartella_prova();
        let c = crea(&conn, &dir, TipoCopia::Manuale, "0.1.0", ore(16, 9)).unwrap();
        let p = dir.join(&c.nome_file);
        let mut byte = fs::read(&p).unwrap();
        let mezzo = byte.len() / 2;
        byte[mezzo] ^= 0xff;
        fs::write(&p, byte).unwrap();
        assert!(verifica(&p).is_err());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn conservazione_di_14_giorni() {
        let dir = cartella_prova();
        for g in 1..=16 {
            fs::write(dir.join(format!("{}_automatica.labbackup", ore(g, 8).format(FORMATO_DATA))), b"x").unwrap();
        }
        fs::write(dir.join(format!("{}_manuale.labbackup", ore(1, 9).format(FORMATO_DATA))), b"x").unwrap();
        fs::write(dir.join("2026-12-01_080000_automatica.labbackup.parziale"), b"x").unwrap();

        let cancellate = pulisci(&dir, ore(16, 10)).unwrap();
        // Limite: 2 dicembre alle 10. Restano le automatiche dal 3 al 16 dicembre e la manuale.
        assert_eq!(cancellate, 2);
        let rimaste = elenco(&dir).unwrap();
        assert_eq!(rimaste.len(), 15);
        assert!(rimaste.iter().any(|c| c.tipo == TipoCopia::Manuale));
        assert!(!dir.join("2026-12-01_080000_automatica.labbackup.parziale").exists());
        fs::remove_dir_all(dir).unwrap();
    }
}
