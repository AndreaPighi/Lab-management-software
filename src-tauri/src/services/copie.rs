//! Copie di sicurezza (docs §9.4).
//!
//! Ogni copia è un unico file `.labbackup` (archivio tar compresso) con dentro:
//! - `scheda.json`: versione del programma e del database, data, tipo, impronta SHA-256;
//! - `gestionale.db`: una copia coerente del database, fatta da SQLite stesso (`VACUUM INTO`).
//!
//! Appena scritta, la copia viene riaperta e verificata: impronta identica e database integro.
//! Una copia che non supera la verifica viene cancellata e l'errore segnalato.
//! Restano solo su questo PC: nessuna chiavetta, nessun servizio esterno (decisione del 16/12/2026).
//!
//! Qui anche i pezzi del ripristino guidato: controllare una copia, dire cosa contiene, estrarne il database.
//! La sostituzione dei dati la fa `Stato::ripristina`, che ha in mano il database aperto.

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
use crate::db;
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
    estrai(file, &estratto.0)?;
    Ok(())
}

/// Estrae il database in `destinazione` e lo controlla: impronta identica a quella della scheda, database integro.
fn estrai(file: &Path, destinazione: &Path) -> Risultato<Scheda> {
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
                io::copy(&mut voce, &mut File::create(destinazione)?)?;
                trovato = true;
            }
            _ => {}
        }
    }

    let scheda = scheda.ok_or_else(|| Errore::Interno("copia senza scheda".into()))?;
    if !trovato {
        return Err(Errore::Interno("copia senza database".into()));
    }
    if impronta(destinazione)? != scheda.sha256 {
        return Err(Errore::Interno("impronta della copia diversa da quella attesa".into()));
    }
    controlla_integrita(destinazione)?;
    Ok(scheda)
}

/* ------------------------------------------------------------------ Ripristino */

/// Quanti dati ci sono: serve a confrontare una copia con i dati di oggi prima di ripristinarla.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Contenuto {
    pub clienti: i64,
    pub pazienti: i64,
    pub lavorazioni: i64,
    /// Codice dell'ultima lavorazione registrata.
    pub ultima_lavorazione: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EsameCopia {
    pub copia: Copia,
    /// Versione del programma che l'ha creata.
    pub programma: String,
    pub contenuto: Contenuto,
}

/// Le copie dei primi moduli non hanno ancora tutte le tabelle: quelle che mancano contano zero.
pub fn contenuto(conn: &Connection) -> Risultato<Contenuto> {
    let conta = |tabella: &str| -> Risultato<i64> {
        let esiste: bool = conn.query_row("SELECT count(*) > 0 FROM sqlite_master WHERE type = 'table' AND name = ?1", [tabella], |r| r.get(0))?;
        Ok(if esiste { conn.query_row(&format!("SELECT count(*) FROM {tabella}"), [], |r| r.get(0))? } else { 0 })
    };
    let lavorazioni = conta("jobs")?;
    let ultima_lavorazione = match lavorazioni {
        0 => None,
        _ => Some(conn.query_row("SELECT code FROM jobs ORDER BY year DESC, number DESC LIMIT 1", [], |r| r.get(0))?),
    };
    Ok(Contenuto { clienti: conta("clients")?, pazienti: conta("patients")?, lavorazioni, ultima_lavorazione })
}

fn non_valida(e: Errore) -> Errore {
    match e {
        Errore::Dominio { .. } => e,
        altro => {
            log::warn!("copia non valida: {altro}");
            Errore::dominio("COPIA_NON_VALIDA", "Questo file non è una copia del gestionale, oppure è danneggiato. I tuoi dati non sono stati toccati.")
        }
    }
}

/// Cerca la copia per nome tra quelle presenti: non si accettano percorsi.
fn trova(cartella: &Path, nome_file: &str) -> Risultato<Copia> {
    elenco(cartella)?
        .into_iter()
        .find(|c| c.nome_file == nome_file)
        .ok_or_else(|| Errore::dominio("COPIA_NON_TROVATA", "Questa copia non c'è più: aggiorna l'elenco."))
}

/// Estrae il database di una copia pronto per sostituire quello in uso, dopo averlo controllato.
/// Una copia fatta da una versione più recente del programma si rifiuta.
pub fn estrai_per_ripristino(cartella: &Path, nome_file: &str, destinazione: &Path) -> Risultato<Copia> {
    let copia = trova(cartella, nome_file)?;
    let scheda = estrai(&cartella.join(&copia.nome_file), destinazione).map_err(non_valida)?;
    controlla_versione(&scheda)?;
    Ok(copia)
}

fn controlla_versione(scheda: &Scheda) -> Risultato<()> {
    if scheda.formato > FORMATO || scheda.versione_database > db::VERSIONE_SCHEMA {
        return Err(Errore::dominio(
            "COPIA_PIU_RECENTE",
            "Questa copia è stata fatta da una versione più recente del programma. Aggiorna il programma e riprova.",
        ));
    }
    Ok(())
}

/// Verifica una copia e dice cosa contiene, senza toccare i dati in uso.
pub fn esamina(cartella: &Path, nome_file: &str) -> Risultato<EsameCopia> {
    let copia = trova(cartella, nome_file)?;
    let estratto = FileTemporaneo(cartella.join(format!(".esame-{}.db", nuovo_id())));
    let scheda = estrai(&cartella.join(&copia.nome_file), &estratto.0).map_err(non_valida)?;
    controlla_versione(&scheda)?;
    let conn = Connection::open_with_flags(&estratto.0, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)?;
    let contenuto = contenuto(&conn)?;
    Ok(EsameCopia { copia, programma: scheda.programma, contenuto })
}

/// Aggiunge all'elenco una copia scelta dall'utente (per esempio portata da un altro PC).
/// Resta come copia fatta a mano, quindi non si cancella da sola.
pub fn importa(cartella: &Path, contenuto: &[u8]) -> Risultato<Copia> {
    fs::create_dir_all(cartella)?;
    let arrivato = FileTemporaneo(cartella.join(format!(".importa-{}.{ESTENSIONE}.parziale", nuovo_id())));
    fs::write(&arrivato.0, contenuto)?;
    let estratto = FileTemporaneo(cartella.join(format!(".importa-{}.db", nuovo_id())));
    let scheda = estrai(&arrivato.0, &estratto.0).map_err(non_valida)?;
    controlla_versione(&scheda)?;

    // La stessa copia c'è già: non si duplica.
    for c in elenco(cartella)?.into_iter().filter(|c| c.dimensione == contenuto.len() as u64) {
        if fs::read(cartella.join(&c.nome_file))? == contenuto {
            return Ok(c);
        }
    }
    let finale = nome_libero(cartella, scheda.creata_il, TipoCopia::Manuale);
    fs::rename(&arrivato.0, &finale)?;
    log::info!("copia aggiunta all'elenco");
    trova(cartella, &finale.file_name().unwrap_or_default().to_string_lossy())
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
    fn esame_e_importazione_di_una_copia() {
        let conn = in_memoria();
        let dir = cartella_prova();
        let c = crea(&conn, &dir, TipoCopia::Automatica, "0.1.0", ore(16, 9)).unwrap();
        let esame = esamina(&dir, &c.nome_file).unwrap();
        assert_eq!(esame.contenuto, Contenuto::default());
        assert_eq!(esame.programma, "0.1.0");
        // Solo copie dell'elenco: niente percorsi.
        assert_eq!(esamina(&dir, "../gestionale.db").unwrap_err().codice(), "COPIA_NON_TROVATA");

        // Da un'altra cartella (un altro PC): entra nell'elenco come copia a mano, una volta sola.
        let altro = cartella_prova();
        let byte = fs::read(dir.join(&c.nome_file)).unwrap();
        let importata = importa(&altro, &byte).unwrap();
        assert_eq!((importata.tipo, importata.creata_il), (TipoCopia::Manuale, ore(16, 9)));
        assert_eq!(importa(&altro, &byte).unwrap().nome_file, importata.nome_file);
        assert_eq!(importa(&altro, b"non e' una copia").unwrap_err().codice(), "COPIA_NON_VALIDA");
        assert_eq!(fs::read_dir(&altro).unwrap().count(), 1, "nessun file lasciato in giro");

        // Fatta da una versione più recente del programma.
        conn.pragma_update(None, "user_version", db::VERSIONE_SCHEMA + 1).unwrap();
        let futura = crea(&conn, &dir, TipoCopia::Manuale, "9.0.0", ore(16, 10)).unwrap();
        assert_eq!(esamina(&dir, &futura.nome_file).unwrap_err().codice(), "COPIA_PIU_RECENTE");
        fs::remove_dir_all(dir).unwrap();
        fs::remove_dir_all(altro).unwrap();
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
