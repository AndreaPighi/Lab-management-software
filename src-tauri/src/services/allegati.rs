//! Allegati delle lavorazioni (docs §8.3, §9.4): foto, PDF, scansioni, documenti.
//!
//! I file stanno nella cartella `allegati` del programma, in una sottocartella con il codice
//! della lavorazione e con il loro nome (`allegati/2026-0001/foto arcata.jpg`): se servisse,
//! si ritrovano anche da Esplora file. Nel database restano nome, tipo, dimensione e impronta
//! SHA-256, che evita di allegare due volte lo stesso file alla stessa lavorazione.
//!
//! Un file tolto, o di una lavorazione eliminata, va nel cestino interno
//! (`allegati/cestino/AAAA-MM-GG/…`) e si cancella dopo 14 giorni, come le copie di sicurezza:
//! ripristinando una copia recente, i suoi allegati si ritrovano. Le copie contengono solo il
//! database: le scansioni pesano e copiarle ogni giorno riempirebbe il disco.

use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};

use chrono::{Duration, NaiveDate};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::Serialize;
use sha2::{Digest, Sha256};

use super::accesso::Sessione;
use super::registro::registra;
use super::{adesso_utc, nuovo_id};
use crate::errore::{Errore, Risultato};

pub const DIMENSIONE_MASSIMA: usize = 50 * 1024 * 1024;
const ALLEGATI_MASSIMI: i64 = 50;
const GIORNI_CESTINO: i64 = 14;
const CESTINO: &str = "cestino";
const FORMATO_GIORNO: &str = "%Y-%m-%d";
const PARZIALE: &str = ".parziale";
const NOME_MASSIMO: usize = 200;
/// Sul disco il nome resta più corto, perché il percorso completo non superi i limiti di Windows.
const NOME_DISCO_MASSIMO: usize = 120;

/// Tipi di file che Windows eseguirebbe aprendoli: per sicurezza non si allegano.
const VIETATE: &[&str] = &[
    "exe", "msi", "msix", "appx", "bat", "cmd", "com", "scr", "pif", "cpl", "ps1", "psm1", "vbs", "vbe", "js", "jse",
    "wsf", "wsh", "hta", "lnk", "url", "reg", "jar", "dll", "sys", "inf", "scf",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum TipoAllegato {
    Immagine,
    Pdf,
    /// Impronte digitali e modelli 3D (STL, PLY, OBJ…).
    Scansione,
    Altro,
}

impl TipoAllegato {
    fn da_estensione(estensione: &str) -> Self {
        match estensione {
            "jpg" | "jpeg" | "png" | "gif" | "bmp" | "webp" | "heic" | "heif" | "tif" | "tiff" => Self::Immagine,
            "pdf" => Self::Pdf,
            "stl" | "ply" | "obj" | "3mf" | "dcm" | "off" => Self::Scansione,
            _ => Self::Altro,
        }
    }

    fn in_db(self) -> &'static str {
        match self {
            Self::Immagine => "image",
            Self::Pdf => "pdf",
            Self::Scansione => "scan",
            Self::Altro => "other",
        }
    }

    fn da_db(valore: &str) -> Self {
        match valore {
            "image" => Self::Immagine,
            "pdf" => Self::Pdf,
            "scan" => Self::Scansione,
            _ => Self::Altro,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Allegato {
    pub id: String,
    pub nome: String,
    pub tipo: TipoAllegato,
    /// In byte.
    pub dimensione: i64,
    pub aggiunto_il: String,
    pub autore: Option<String>,
}

/* ------------------------------------------------------------------ Nomi e percorsi */

fn estensione(nome: &str) -> String {
    Path::new(nome)
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .filter(|e| e.len() <= 10 && e.chars().all(|c| c.is_ascii_alphanumeric()))
        .unwrap_or_default()
}

/// Divide "foto.arcata.jpg" in ("foto.arcata", ".jpg").
fn dividi(nome: &str) -> (&str, &str) {
    match nome.rfind('.') {
        Some(i) if i > 0 => (&nome[..i], &nome[i..]),
        _ => (nome, ""),
    }
}

/// Accorcia la parte prima dell'estensione, senza spezzare i caratteri.
fn accorcia(nome: &str, massimo: usize) -> String {
    if nome.chars().count() <= massimo {
        return nome.to_string();
    }
    let (radice, est) = dividi(nome);
    let spazio = massimo.saturating_sub(est.chars().count()).max(1);
    format!("{}{}", radice.chars().take(spazio).collect::<String>().trim_end(), est)
}

/// Il nome come lo mostra il programma: solo l'ultima parte, senza caratteri di controllo.
fn nome_valido(nome: &str) -> Risultato<String> {
    let ultimo = nome.rsplit(['/', '\\']).next().unwrap_or_default();
    let pulito: String = ultimo.chars().filter(|c| !c.is_control()).collect();
    let pulito = pulito.trim();
    if pulito.is_empty() || pulito.chars().all(|c| c == '.') {
        return Err(Errore::dominio("NOME_FILE", "Il file non ha un nome valido."));
    }
    Ok(accorcia(pulito, NOME_MASSIMO))
}

/// Il nome adatto a Windows: niente caratteri vietati, punti o spazi finali, nomi riservati.
fn nome_per_disco(nome: &str) -> String {
    let mut s: String = nome.chars().map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { '_' } else { c }).collect();
    s = s.trim().trim_end_matches(['.', ' ']).to_string();
    let (radice, _) = dividi(&s);
    let radice = radice.to_ascii_uppercase();
    let riservato = ["CON", "PRN", "AUX", "NUL"].contains(&radice.as_str())
        || ((radice.starts_with("COM") || radice.starts_with("LPT"))
            && radice.len() == 4
            && radice.as_bytes()[3].is_ascii_digit());
    if riservato {
        s.insert(0, '_');
    }
    if s.is_empty() {
        s = "file".into();
    }
    accorcia(&s, NOME_DISCO_MASSIMO)
}

/// Il nome interno è "codice/nome": diventa un percorso dentro la cartella degli allegati.
fn sul_disco(radice: &Path, interno: &str) -> PathBuf {
    interno.split('/').fold(radice.to_path_buf(), |p, parte| p.join(parte))
}

fn giorni_cestino(radice: &Path) -> Vec<(NaiveDate, PathBuf)> {
    let mut giorni: Vec<_> = fs::read_dir(radice.join(CESTINO))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|v| {
            let nome = v.file_name().to_string_lossy().into_owned();
            NaiveDate::parse_from_str(&nome, FORMATO_GIORNO).ok().map(|g| (g, v.path()))
        })
        .collect();
    giorni.sort_by(|a, b| b.0.cmp(&a.0));
    giorni
}

/// Il file nel cestino, se c'è (il più recente).
fn nel_cestino(radice: &Path, interno: &str) -> Option<PathBuf> {
    giorni_cestino(radice).into_iter().map(|(_, cartella)| sul_disco(&cartella, interno)).find(|p| p.is_file())
}

/// Un nome libero ovunque: tra i file, nel cestino e nel database. Così un nome non si riusa
/// finché il file vecchio può ancora servire a ripristinare una copia.
fn nome_libero(conn: &Connection, radice: &Path, codice: &str, nome: &str) -> Risultato<String> {
    let (base, est) = dividi(nome);
    for n in 1..=999 {
        let candidato = if n == 1 { nome.to_string() } else { format!("{base} ({n}){est}") };
        let interno = format!("{codice}/{candidato}");
        let nel_db: bool = conn.query_row(
            "SELECT EXISTS (SELECT 1 FROM job_attachments WHERE lower(stored_name) = lower(?1))",
            [&interno],
            |r| r.get(0),
        )?;
        if !nel_db && !sul_disco(radice, &interno).exists() && nel_cestino(radice, &interno).is_none() {
            return Ok(interno);
        }
    }
    Ok(format!("{codice}/{}{est}", nuovo_id()))
}

/// Vero per i tipi di file che Windows eseguirebbe aprendoli.
pub fn vietato(percorso: &Path) -> bool {
    VIETATE.contains(&estensione(&percorso.to_string_lossy()).as_str())
}

/* ------------------------------------------------------------------ Operazioni */

fn da_riga(r: &Row) -> rusqlite::Result<Allegato> {
    Ok(Allegato {
        id: r.get(0)?,
        nome: r.get(1)?,
        tipo: TipoAllegato::da_db(&r.get::<_, String>(2)?),
        dimensione: r.get(3)?,
        aggiunto_il: r.get(4)?,
        autore: r.get(5)?,
    })
}

pub fn elenco(conn: &Connection, lavorazione: &str) -> Risultato<Vec<Allegato>> {
    let mut st = conn.prepare(
        "SELECT a.id, a.file_name, a.kind, a.size_bytes, a.created_at, u.display_name
         FROM job_attachments a LEFT JOIN users u ON u.id = a.created_by
         WHERE a.job_id = ?1 ORDER BY a.created_at, a.id",
    )?;
    let righe = st.query_map([lavorazione], da_riga)?.collect::<rusqlite::Result<_>>()?;
    Ok(righe)
}

fn scrivi(percorso: &Path, contenuto: &[u8]) -> std::io::Result<()> {
    let mut f = File::create(percorso)?;
    f.write_all(contenuto)?;
    f.sync_all()
}

/// Salva il file nella cartella della lavorazione e lo registra.
pub fn aggiungi(
    conn: &Connection,
    radice: &Path,
    lavorazione: &str,
    nome: &str,
    contenuto: &[u8],
    autore: &Sessione,
) -> Risultato<Allegato> {
    let nome = nome_valido(nome)?;
    let est = estensione(&nome);
    if VIETATE.contains(&est.as_str()) {
        return Err(Errore::dominio(
            "TIPO_VIETATO",
            format!("«{nome}» è un programma: per sicurezza i file di questo tipo non si allegano."),
        ));
    }
    if contenuto.is_empty() {
        return Err(Errore::dominio("FILE_VUOTO", format!("«{nome}» è vuoto.")));
    }
    if contenuto.len() > DIMENSIONE_MASSIMA {
        return Err(Errore::dominio("FILE_TROPPO_GRANDE", format!("«{nome}» supera i 50 MB e non si può allegare.")));
    }
    let codice: String = conn
        .query_row("SELECT code FROM jobs WHERE id = ?1", [lavorazione], |r| r.get(0))
        .optional()?
        .ok_or_else(|| Errore::dominio("LAVORAZIONE_NON_TROVATA", "Questa lavorazione non esiste più."))?;
    let quanti: i64 = conn.query_row("SELECT count(*) FROM job_attachments WHERE job_id = ?1", [lavorazione], |r| r.get(0))?;
    if quanti >= ALLEGATI_MASSIMI {
        return Err(Errore::dominio(
            "TROPPI_ALLEGATI",
            "Questa lavorazione ha già 50 allegati: togline qualcuno prima di aggiungerne altri.",
        ));
    }
    let impronta = format!("{:x}", Sha256::digest(contenuto));
    let doppione: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM job_attachments WHERE job_id = ?1 AND sha256 = ?2)",
        params![lavorazione, impronta],
        |r| r.get(0),
    )?;
    if doppione {
        return Err(Errore::dominio("GIA_ALLEGATO", format!("«{nome}» è già tra gli allegati di questa lavorazione.")));
    }

    // Prima il file con un nome provvisorio, poi il nome vero: un file a metà non resta mai.
    let interno = nome_libero(conn, radice, &codice, &nome_per_disco(&nome))?;
    let finale = sul_disco(radice, &interno);
    let cartella = finale.parent().map(Path::to_path_buf).unwrap_or_else(|| radice.to_path_buf());
    fs::create_dir_all(&cartella)?;
    let provvisorio = cartella.join(format!("{}{PARZIALE}", nuovo_id()));
    if let Err(e) = scrivi(&provvisorio, contenuto).and_then(|_| fs::rename(&provvisorio, &finale)) {
        let _ = fs::remove_file(&provvisorio);
        return Err(e.into());
    }

    let tipo = TipoAllegato::da_estensione(&est);
    let id = nuovo_id();
    let quando = adesso_utc();
    let esito = (|| -> Risultato<()> {
        let tx = conn.unchecked_transaction()?;
        tx.execute(
            "INSERT INTO job_attachments (id, job_id, file_name, stored_name, kind, size_bytes, sha256, created_at, created_by)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![id, lavorazione, nome, interno, tipo.in_db(), contenuto.len() as i64, impronta, quando, autore.utente.id],
        )?;
        // Nel registro solo il tipo: il nome del file può contenere il nome del paziente.
        registra(&tx, Some(&autore.utente.id), "allegato_aggiunto", Some("jobs"), Some(lavorazione), Some(tipo.in_db()))?;
        tx.commit()?;
        Ok(())
    })();
    if let Err(e) = esito {
        let _ = fs::remove_file(&finale);
        return Err(e);
    }
    Ok(Allegato { id, nome, tipo, dimensione: contenuto.len() as i64, aggiunto_il: quando, autore: Some(autore.utente.nome.clone()) })
}

fn nome_interno(conn: &Connection, id: &str) -> Risultato<(String, String)> {
    conn.query_row("SELECT stored_name, job_id FROM job_attachments WHERE id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?
        .ok_or_else(|| Errore::dominio("ALLEGATO_NON_TROVATO", "Questo allegato non esiste più."))
}

/// Dove si trova il file sul disco. Se è nel cestino (per esempio dopo il ripristino di una copia)
/// torna al suo posto.
pub fn percorso(conn: &Connection, radice: &Path, id: &str) -> Risultato<PathBuf> {
    let (interno, _) = nome_interno(conn, id)?;
    let p = sul_disco(radice, &interno);
    if p.is_file() {
        return Ok(p);
    }
    if let Some(dal_cestino) = nel_cestino(radice, &interno) {
        if let Some(cartella) = p.parent() {
            fs::create_dir_all(cartella)?;
        }
        fs::rename(dal_cestino, &p)?;
        return Ok(p);
    }
    Err(Errore::dominio("FILE_MANCANTE", "Il file non si trova più nella cartella del programma."))
}

/// Sposta il file nel cestino di oggi. Se la cartella della lavorazione resta vuota, la toglie.
fn sposta_nel_cestino(radice: &Path, interno: &str, oggi: NaiveDate) -> std::io::Result<()> {
    let da = sul_disco(radice, interno);
    let a = sul_disco(&radice.join(CESTINO).join(oggi.format(FORMATO_GIORNO).to_string()), interno);
    if let Some(cartella) = a.parent() {
        fs::create_dir_all(cartella)?;
    }
    fs::rename(&da, &a)?;
    if let Some(cartella) = da.parent() {
        let _ = fs::remove_dir(cartella);
    }
    Ok(())
}

/// Toglie un allegato dalla lavorazione: il file va nel cestino per 14 giorni.
pub fn togli(conn: &Connection, radice: &Path, id: &str, autore: &Sessione, oggi: NaiveDate) -> Risultato<()> {
    let (interno, lavorazione) = nome_interno(conn, id)?;
    match sposta_nel_cestino(radice, &interno, oggi) {
        Ok(()) => {}
        // Il file non c'era già più: basta togliere la riga.
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => {
            log::warn!("allegato non spostato nel cestino: {e}");
            return Err(Errore::dominio(
                "FILE_IN_USO",
                "Il file è aperto in un altro programma: chiudilo e riprova.",
            ));
        }
    }
    let tx = conn.unchecked_transaction()?;
    tx.execute("DELETE FROM job_attachments WHERE id = ?1", [id])?;
    registra(&tx, Some(&autore.utente.id), "allegato_tolto", Some("jobs"), Some(&lavorazione), None)?;
    tx.commit()?;
    Ok(())
}

/// I nomi interni dei file di una lavorazione: servono per spostarli nel cestino quando la si elimina.
pub fn di_lavorazione(conn: &Connection, lavorazione: &str) -> Risultato<Vec<String>> {
    let mut st = conn.prepare("SELECT stored_name FROM job_attachments WHERE job_id = ?1")?;
    let nomi = st.query_map([lavorazione], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    Ok(nomi)
}

/// Dopo l'eliminazione di una lavorazione: i suoi file nel cestino. Un file che non si sposta
/// (perché aperto altrove) resta dov'è e si segnala nel registro tecnico.
pub fn cestina(radice: &Path, nomi: &[String], oggi: NaiveDate) {
    for interno in nomi {
        if let Err(e) = sposta_nel_cestino(radice, interno, oggi) {
            if e.kind() != std::io::ErrorKind::NotFound {
                log::warn!("allegato di una lavorazione eliminata non spostato nel cestino: {e}");
            }
        }
    }
}

/// All'avvio: svuota i giorni del cestino più vecchi di 14 giorni e toglie i file provvisori
/// rimasti da un salvataggio interrotto.
pub fn pulisci(radice: &Path, oggi: NaiveDate) -> Risultato<usize> {
    let limite = oggi - Duration::days(GIORNI_CESTINO);
    let mut cancellati = 0;
    for (giorno, cartella) in giorni_cestino(radice) {
        if giorno < limite {
            fs::remove_dir_all(cartella)?;
            cancellati += 1;
        }
    }
    for cartella in fs::read_dir(radice).into_iter().flatten().flatten() {
        if cartella.file_name() == CESTINO || !cartella.path().is_dir() {
            continue;
        }
        for file in fs::read_dir(cartella.path()).into_iter().flatten().flatten() {
            if file.file_name().to_string_lossy().ends_with(PARZIALE) {
                let _ = fs::remove_file(file.path());
            }
        }
        let _ = fs::remove_dir(cartella.path());
    }
    Ok(cancellati)
}

/* ------------------------------------------------------------------ Test */

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::clienti::test::sessioni;
    use crate::services::lavorazioni::{self, test::{lavoro, studio}};

    fn cartella_prova() -> PathBuf {
        let p = std::env::temp_dir().join(format!("gestionale-test-{}", nuovo_id()));
        fs::create_dir_all(&p).unwrap();
        p
    }

    fn giorno(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, FORMATO_GIORNO).unwrap()
    }

    fn preparazione(conn: &Connection) -> (Sessione, String) {
        let (titolare, _) = sessioni(conn);
        let (c, k) = studio(conn, &titolare, "Studio Rossi");
        let l = lavorazioni::salva(conn, None, &lavoro(&c, Some(&k)), &titolare).unwrap();
        (titolare, l.id)
    }

    #[test]
    fn nomi_adatti_a_windows() {
        assert_eq!(nome_valido("C:\\Scansioni\\arcata sup.stl").unwrap(), "arcata sup.stl");
        assert_eq!(nome_valido("cartella/foto.JPG").unwrap(), "foto.JPG");
        assert!(nome_valido("  ").is_err());
        assert!(nome_valido("..").is_err());
        assert_eq!(nome_per_disco("con.txt"), "_con.txt");
        assert_eq!(nome_per_disco("COM1"), "_COM1");
        assert_eq!(nome_per_disco("COMPOSITO.pdf"), "COMPOSITO.pdf");
        assert_eq!(nome_per_disco("a<b>c?.pdf. "), "a_b_c_.pdf");
        let lungo = format!("{}.stl", "x".repeat(300));
        assert_eq!(nome_per_disco(&lungo).chars().count(), NOME_DISCO_MASSIMO);
        assert!(nome_per_disco(&lungo).ends_with(".stl"));
        assert_eq!(TipoAllegato::da_estensione(&estensione("Arcata.STL")), TipoAllegato::Scansione);
        assert!(vietato(Path::new("C:/x/fattura.pdf.exe")));
        assert!(!vietato(Path::new("C:/x/fattura.pdf")));
    }

    #[test]
    fn aggiunge_apre_e_toglie() {
        let conn = in_memoria();
        let dir = cartella_prova();
        let (titolare, job) = preparazione(&conn);

        let a = aggiungi(&conn, &dir, &job, "foto arcata.jpg", b"immagine", &titolare).unwrap();
        assert_eq!((a.tipo, a.dimensione), (TipoAllegato::Immagine, 8));
        assert_eq!(a.autore.as_deref(), Some("Christian"));
        assert_eq!(fs::read(dir.join("2026-0001").join("foto arcata.jpg")).unwrap(), b"immagine");

        // Stesso nome, contenuto diverso: il secondo prende "(2)". Stesso contenuto: rifiutato.
        let b = aggiungi(&conn, &dir, &job, "foto arcata.jpg", b"altra", &titolare).unwrap();
        assert!(dir.join("2026-0001").join("foto arcata (2).jpg").is_file());
        let e = aggiungi(&conn, &dir, &job, "copia.jpg", b"immagine", &titolare).unwrap_err();
        assert_eq!(e.codice(), "GIA_ALLEGATO");
        assert_eq!(aggiungi(&conn, &dir, &job, "virus.exe", b"x", &titolare).unwrap_err().codice(), "TIPO_VIETATO");
        assert_eq!(aggiungi(&conn, &dir, &job, "vuoto.pdf", b"", &titolare).unwrap_err().codice(), "FILE_VUOTO");
        assert_eq!(elenco(&conn, &job).unwrap().len(), 2);
        assert_eq!(percorso(&conn, &dir, &b.id).unwrap(), dir.join("2026-0001").join("foto arcata (2).jpg"));

        // Tolto: va nel cestino di oggi, e il suo nome non si riusa finché è lì.
        togli(&conn, &dir, &a.id, &titolare, giorno("2026-12-18")).unwrap();
        assert!(dir.join("cestino/2026-12-18/2026-0001/foto arcata.jpg").is_file());
        assert_eq!(elenco(&conn, &job).unwrap().len(), 1);
        aggiungi(&conn, &dir, &job, "foto arcata.jpg", b"terza", &titolare).unwrap();
        assert!(dir.join("2026-0001").join("foto arcata (3).jpg").is_file());
        // Lo stesso contenuto tolto si può allegare di nuovo.
        aggiungi(&conn, &dir, &job, "foto arcata.jpg", b"immagine", &titolare).unwrap();
        assert_eq!(togli(&conn, &dir, &a.id, &titolare, giorno("2026-12-18")).unwrap_err().codice(), "ALLEGATO_NON_TROVATO");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn un_file_nel_cestino_torna_al_suo_posto() {
        let conn = in_memoria();
        let dir = cartella_prova();
        let (titolare, job) = preparazione(&conn);
        let a = aggiungi(&conn, &dir, &job, "impronta.stl", b"solid", &titolare).unwrap();
        // Come dopo il ripristino di una copia: la riga c'è, il file è nel cestino.
        let nomi = di_lavorazione(&conn, &job).unwrap();
        cestina(&dir, &nomi, giorno("2026-12-18"));
        assert!(!dir.join("2026-0001").exists());
        assert_eq!(percorso(&conn, &dir, &a.id).unwrap(), dir.join("2026-0001").join("impronta.stl"));
        assert!(dir.join("2026-0001").join("impronta.stl").is_file());

        fs::remove_file(dir.join("2026-0001").join("impronta.stl")).unwrap();
        assert_eq!(percorso(&conn, &dir, &a.id).unwrap_err().codice(), "FILE_MANCANTE");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn eliminare_la_lavorazione_toglie_le_righe() {
        let conn = in_memoria();
        let dir = cartella_prova();
        let (titolare, job) = preparazione(&conn);
        aggiungi(&conn, &dir, &job, "foto.png", b"png", &titolare).unwrap();
        let nomi = di_lavorazione(&conn, &job).unwrap();
        lavorazioni::elimina(&conn, &job, "2026-0001", &titolare).unwrap();
        cestina(&dir, &nomi, giorno("2026-12-18"));
        let righe: i64 = conn.query_row("SELECT count(*) FROM job_attachments", [], |r| r.get(0)).unwrap();
        assert_eq!(righe, 0);
        assert!(dir.join("cestino/2026-12-18/2026-0001/foto.png").is_file());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn il_cestino_si_svuota_dopo_14_giorni() {
        let dir = cartella_prova();
        for g in ["2026-12-01", "2026-12-04", "2026-12-10"] {
            fs::create_dir_all(dir.join(CESTINO).join(g).join("2026-0001")).unwrap();
            fs::write(dir.join(CESTINO).join(g).join("2026-0001").join("a.jpg"), b"x").unwrap();
        }
        fs::create_dir_all(dir.join("2026-0002")).unwrap();
        fs::write(dir.join("2026-0002").join("abc.parziale"), b"x").unwrap();
        fs::write(dir.join("2026-0002").join("tenuto.jpg"), b"x").unwrap();

        // Limite: 4 dicembre. Si cancella solo il 1° dicembre.
        assert_eq!(pulisci(&dir, giorno("2026-12-18")).unwrap(), 1);
        assert!(!dir.join(CESTINO).join("2026-12-01").exists());
        assert!(dir.join(CESTINO).join("2026-12-04").exists());
        assert!(!dir.join("2026-0002").join("abc.parziale").exists());
        assert!(dir.join("2026-0002").join("tenuto.jpg").exists());
        // Una cartella che non esiste ancora non è un errore.
        assert_eq!(pulisci(&dir.join("mancante"), giorno("2026-12-18")).unwrap(), 0);
        fs::remove_dir_all(dir).unwrap();
    }
}
