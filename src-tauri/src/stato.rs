//! Stato del programma in esecuzione: database aperto, cartella dei dati, profilo che sta lavorando.
//!
//! I dati aperti possono essere quelli veri oppure quelli inventati della modalità dimostrativa, che
//! stanno in una cartella a parte (docs §3.1). Si passa dagli uni agli altri senza riavviare.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use chrono::Local;
use rusqlite::Connection;

use crate::db;
use crate::errore::{Errore, Risultato};
use crate::services::accesso::Sessione;
use crate::services::registro::registra;
use crate::services::{accesso, allegati, copie, dimostrazione, impostazioni, privacy};

pub const DATABASE: &str = "gestionale.db";

/// Perché i dati non si sono aperti, e se da lì si può ripristinare una copia.
#[derive(Debug, Clone)]
struct Problema {
    messaggio: String,
    ripristinabile: bool,
}

/// Dove sono i dati aperti in questo momento.
#[derive(Debug, Clone)]
struct Ambiente {
    cartella: PathBuf,
    dimostrativo: bool,
    problema: Option<Problema>,
}

pub struct Stato {
    pub programma: String,
    /// Versione portatile: i dati stanno accanto al programma (docs §11).
    pub portatile: bool,
    cartella_vera: PathBuf,
    cartella_dimostrativa: PathBuf,
    // Ordine dei blocchi: prima `db`, poi `ambiente`. Chi cambia ambiente tiene fermo il database.
    db: Mutex<Option<Connection>>,
    ambiente: Mutex<Ambiente>,
    sessione: Mutex<Option<Sessione>>,
}

fn blocca<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl Stato {
    /// Apre (o crea) il database. Non si ferma mai: in caso di problemi il programma si apre
    /// comunque e mostra il motivo, invece di chiudersi senza spiegazioni.
    pub fn avvia(cartella: PathBuf, cartella_dimostrativa: PathBuf, programma: String, portatile: bool) -> Self {
        let (db, problema) = match apri_database(&cartella, &programma) {
            Ok(conn) => (Some(conn), None),
            Err(e) => (None, Some(problema(&e))),
        };
        Stato {
            programma,
            portatile,
            cartella_vera: cartella.clone(),
            cartella_dimostrativa,
            db: Mutex::new(db),
            ambiente: Mutex::new(Ambiente { cartella, dimostrativo: false, problema }),
            sessione: Mutex::new(None),
        }
    }

    pub fn errore_avvio(&self) -> Option<String> {
        blocca(&self.ambiente).problema.as_ref().map(|p| p.messaggio.clone())
    }

    /// Vero se i dati non si aprono ma una copia può rimetterli a posto.
    pub fn ripristinabile(&self) -> bool {
        blocca(&self.ambiente).problema.as_ref().is_some_and(|p| p.ripristinabile)
    }

    pub fn dimostrativo(&self) -> bool {
        blocca(&self.ambiente).dimostrativo
    }

    pub fn cartella(&self) -> PathBuf {
        blocca(&self.ambiente).cartella.clone()
    }

    pub fn cartella_copie(&self) -> PathBuf {
        self.cartella().join("backup")
    }

    /// Il registro tecnico sta sempre con i dati veri, anche nella modalità dimostrativa.
    pub fn cartella_log(&self) -> PathBuf {
        self.cartella_vera.join("log")
    }

    pub fn cartella_allegati(&self) -> PathBuf {
        self.cartella().join("allegati")
    }

    /// Esegue un'operazione sul database, uno alla volta.
    pub fn con_db<T>(&self, f: impl FnOnce(&Connection) -> Risultato<T>) -> Risultato<T> {
        let guardia = blocca(&self.db);
        let conn = guardia.as_ref().ok_or_else(|| {
            Errore::dominio("DATI_NON_DISPONIBILI", self.errore_avvio().unwrap_or_else(|| "Dati non disponibili.".into()))
        })?;
        f(conn)
    }

    pub fn sessione(&self) -> Risultato<Sessione> {
        blocca(&self.sessione)
            .clone()
            .ok_or_else(|| Errore::dominio("NON_CONNESSO", "Il programma è bloccato: rientra con il tuo PIN."))
    }

    pub fn imposta_sessione(&self, s: Option<Sessione>) {
        *blocca(&self.sessione) = s;
    }

    /* -------------------------------------------------------------- Ripristino di una copia */

    /// Sostituisce i dati con quelli di una copia (docs §9.4): la controlla, fa una copia di sicurezza dei
    /// dati attuali, li sostituisce e riapre il database. Se qualcosa va storto tornano i dati di prima.
    /// Poi serve di nuovo il PIN: i profili sono quelli della copia.
    pub fn ripristina(&self, nome_file: &str) -> Risultato<()> {
        let mut db = blocca(&self.db);
        let cartella = self.cartella();
        let copie = self.cartella_copie();
        let in_uso = cartella.join(DATABASE);
        let nuovo = cartella.join("ripristino.db");
        let prima = cartella.join("prima-del-ripristino.db");

        // 1. La copia scelta, controllata e portata all'ultima versione, pronta accanto ai dati in uso;
        // 2. i dati in uso al sicuro. Fin qui non è cambiato niente: se qualcosa non va, ci si ferma.
        let preparazione = prepara_ripristino(&copie, nome_file, &nuovo)
            .and_then(|quando| metti_al_sicuro(db.as_ref(), &cartella, &copie, &self.programma).map(|()| quando));
        let quando = match preparazione {
            Ok(q) => q,
            Err(e) => {
                let _ = togli_database(&nuovo);
                return Err(e);
            }
        };

        // 3. Chiude i dati in uso, li mette da parte e al loro posto mette la copia.
        let scambio = (|| -> Risultato<Connection> {
            if let Some(conn) = db.take() {
                chiudi(conn)?;
            }
            togli_database(&prima)?;
            sposta_database(&in_uso, &prima)?;
            sposta_database(&nuovo, &in_uso)?;
            apri_database(&cartella, &self.programma)
        })();
        match scambio {
            Ok(conn) => {
                *db = Some(conn);
                let _ = togli_database(&prima);
                blocca(&self.ambiente).problema = None;
                self.imposta_sessione(None);
                log::info!("ripristinata la copia del {quando}");
                Ok(())
            }
            Err(e) => {
                log::error!("ripristino non riuscito: {e}");
                if prima.exists() {
                    let _ = togli_database(&in_uso);
                    sposta_database(&prima, &in_uso)?;
                }
                let _ = togli_database(&nuovo);
                match apri_database(&cartella, &self.programma) {
                    Ok(conn) => *db = Some(conn),
                    Err(e) => blocca(&self.ambiente).problema = Some(problema(&e)),
                }
                Err(Errore::dominio("RIPRISTINO", "Il ripristino non è riuscito. I tuoi dati sono rimasti quelli di prima."))
            }
        }
    }

    /* -------------------------------------------------------------- Modalità dimostrativa */

    /// Apre i dati inventati, ricreati ogni volta a partire dal giorno corrente, ed entra come titolare.
    /// I dati veri si chiudono e restano come sono.
    pub fn entra_in_dimostrazione(&self) -> Risultato<()> {
        let mut db = blocca(&self.db);
        if self.dimostrativo() {
            return Ok(());
        }
        let cartella = self.cartella_dimostrativa.clone();
        if cartella.exists() {
            fs::remove_dir_all(&cartella)?;
        }
        fs::create_dir_all(&cartella)?;
        let mut conn = db::apri(&cartella.join(DATABASE))?;
        db::migra(&mut conn)?;
        let sessione = dimostrazione::prepara(&conn, Local::now().date_naive())?;

        *db = Some(conn);
        *blocca(&self.ambiente) = Ambiente { cartella, dimostrativo: true, problema: None };
        self.imposta_sessione(Some(sessione));
        log::info!("modalità dimostrativa aperta");
        Ok(())
    }

    /// Torna ai dati veri e cancella quelli inventati. Per entrare serve il PIN vero.
    pub fn esci_da_dimostrazione(&self) -> Risultato<()> {
        let mut db = blocca(&self.db);
        if !self.dimostrativo() {
            return Ok(());
        }
        self.imposta_sessione(None);
        drop(db.take());
        let cartella = self.cartella_vera.clone();
        let problema = match apri_database(&cartella, &self.programma) {
            Ok(conn) => {
                *db = Some(conn);
                None
            }
            Err(e) => Some(problema(&e)),
        };
        *blocca(&self.ambiente) = Ambiente { cartella, dimostrativo: false, problema };
        if let Err(e) = fs::remove_dir_all(&self.cartella_dimostrativa) {
            // Un allegato inventato ancora aperto in un altro programma: si toglie alla prossima apertura.
            log::warn!("dati inventati non cancellati: {e}");
        }
        log::info!("modalità dimostrativa chiusa");
        Ok(())
    }

    /* -------------------------------------------------------------- Lavori periodici */

    /// Un lavoro periodico sui dati veri: durante la dimostrazione, o se i dati non si aprono, non si fa niente.
    fn lavoro_periodico<T>(&self, nome: &str, f: impl FnOnce(&Connection) -> Risultato<T>) -> Option<T> {
        let guardia = blocca(&self.db);
        if self.dimostrativo() {
            return None;
        }
        f(guardia.as_ref()?).inspect_err(|e| log::error!("{nome}: {e}")).ok()
    }

    /// Copia automatica del giorno, se attiva e se non è già stata fatta; poi pulizia delle vecchie.
    pub fn copia_automatica_se_serve(&self) {
        self.lavoro_periodico("copia automatica", |conn| {
            let adesso = Local::now().naive_local();
            let cartella = self.cartella_copie();
            // Prima della configurazione iniziale non c'è niente da proteggere.
            let da_fare = accesso::ci_sono_profili(conn)?
                && impostazioni::preferenze(conn)?.copie_automatiche
                && copie::serve_automatica(&cartella, adesso)?;
            if da_fare {
                copie::crea(conn, &cartella, copie::TipoCopia::Automatica, &self.programma, adesso)?;
            }
            copie::pulisci(&cartella, adesso)
        });
    }

    /// Svuota i giorni del cestino degli allegati più vecchi di 14 giorni. Passa dal database solo
    /// per non sovrapporsi a un allegato che si sta salvando.
    pub fn pulisci_allegati(&self) {
        self.lavoro_periodico("pulizia allegati", |_| allegati::pulisci(&self.cartella_allegati(), Local::now().date_naive()));
    }

    /// Anonimizzazione dei pazienti nei lavori vecchi, se attivata (Impostazioni → Privacy).
    /// Gira dopo la copia automatica.
    pub fn anonimizza_se_serve(&self) {
        let quanti = self.lavoro_periodico("anonimizzazione", |conn| privacy::anonimizza_se_attiva(conn, Local::now().date_naive()));
        if let Some(n) = quanti.filter(|n| *n > 0) {
            log::info!("anonimizzati {n} pazienti");
        }
    }
}

fn problema(e: &Errore) -> Problema {
    log::error!("database non aperto: {e}");
    match e {
        // Dati più recenti del programma: si aggiorna il programma, non si torna indietro.
        // Cartella della versione portatile mancante: non c'è niente da ripristinare.
        Errore::Dominio { messaggio, .. } => Problema { messaggio: messaggio.clone(), ripristinabile: false },
        _ => Problema {
            messaggio: "Non è stato possibile aprire i dati del laboratorio.".into(),
            ripristinabile: true,
        },
    }
}

/* ------------------------------------------------------------------ File del database */

/// Estrae la copia, la controlla e la porta all'ultima versione. Restituisce la sua data, per il registro.
fn prepara_ripristino(copie: &Path, nome_file: &str, nuovo: &Path) -> Risultato<String> {
    togli_database(nuovo)?;
    let copia = copie::estrai_per_ripristino(copie, nome_file, nuovo)?;
    let quando = copia.creata_il.format("%d/%m/%Y %H:%M").to_string();
    let mut conn = db::apri(nuovo)?;
    db::migra(&mut conn)?;
    registra(&conn, None, "copia_ripristinata", None, None, Some(&format!("copia del {quando}")))?;
    chiudi(conn)?;
    Ok(quando)
}

/// Una copia verificata dei dati in uso oppure, se non si aprono, i file così come sono in una cartella a parte.
fn metti_al_sicuro(conn: Option<&Connection>, cartella: &Path, copie: &Path, programma: &str) -> Risultato<()> {
    let adesso = Local::now().naive_local();
    if let Some(conn) = conn {
        copie::crea(conn, copie, copie::TipoCopia::Sicurezza, programma, adesso)?;
        return Ok(());
    }
    let da_parte = cartella.join(format!("danneggiato-{}", adesso.format("%Y-%m-%d_%H%M%S")));
    fs::create_dir_all(&da_parte)?;
    for f in file_database(&cartella.join(DATABASE)).iter().filter(|f| f.exists()) {
        fs::copy(f, da_parte.join(f.file_name().unwrap_or_default()))?;
    }
    Ok(())
}

/// Il database e i due file di lavoro che SQLite gli tiene accanto.
fn file_database(percorso: &Path) -> [PathBuf; 3] {
    let accanto = |suffisso: &str| {
        let mut p = percorso.as_os_str().to_owned();
        p.push(suffisso);
        PathBuf::from(p)
    };
    [percorso.to_path_buf(), accanto("-wal"), accanto("-shm")]
}

fn togli_database(percorso: &Path) -> Risultato<()> {
    for f in file_database(percorso).iter().filter(|f| f.exists()) {
        fs::remove_file(f)?;
    }
    Ok(())
}

fn sposta_database(da: &Path, a: &Path) -> Risultato<()> {
    for (da, a) in file_database(da).into_iter().zip(file_database(a)) {
        if da.exists() {
            fs::rename(da, a)?;
        }
    }
    Ok(())
}

/// Chiude il database riportando nel file principale le ultime scritture.
fn chiudi(conn: Connection) -> Risultato<()> {
    conn.close().map_err(|(_, e)| e.into())
}

fn apri_database(cartella: &Path, programma: &str) -> Risultato<Connection> {
    if !cartella.is_dir() {
        return Err(Errore::dominio(
            "CARTELLA_MANCANTE",
            "Manca la cartella «dati» accanto al programma. Se lo hai aperto da dentro il file .zip, estrai prima tutta la cartella e riaprilo da lì.",
        ));
    }
    let mut conn = db::apri(&cartella.join(DATABASE))?;
    let versione = db::controlla_compatibile(&conn)?;
    if versione > 0 && versione < db::VERSIONE_SCHEMA {
        // Prima di ogni aggiornamento della struttura dei dati, una copia di sicurezza.
        copie::crea(&conn, &cartella.join("backup"), copie::TipoCopia::Sicurezza, programma, Local::now().naive_local())?;
    }
    db::migra(&mut conn)?;
    Ok(conn)
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::services::copie::TipoCopia;
    use crate::services::nuovo_id;

    /// Una cartella temporanea che si cancella alla fine della prova.
    struct Prova(PathBuf);

    impl Prova {
        fn nuova() -> Self {
            let p = std::env::temp_dir().join(format!("gestionale-stato-{}", nuovo_id()));
            fs::create_dir_all(p.join("dati")).unwrap();
            Prova(p)
        }
        fn stato(&self) -> Stato {
            Stato::avvia(self.0.join("dati"), self.0.join("dimostrazione"), "0.1.0".into(), false)
        }
        /// I file nella cartella dei dati, senza quelli di lavoro di SQLite.
        fn file(&self) -> Vec<String> {
            let nomi = fs::read_dir(self.0.join("dati")).unwrap().map(|f| f.unwrap().file_name().to_string_lossy().into_owned());
            let mut v: Vec<String> = nomi.filter(|n| !n.ends_with("-wal") && !n.ends_with("-shm")).collect();
            v.sort();
            v
        }
    }

    impl Drop for Prova {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn scrivi(s: &Stato, valore: &str) {
        s.con_db(|c| {
            c.execute(
                "INSERT INTO settings (key, value, updated_at) VALUES ('prova', ?1, 'x') ON CONFLICT (key) DO UPDATE SET value = ?1",
                [format!("\"{valore}\"")],
            )?;
            Ok(())
        })
        .unwrap();
    }

    fn leggi(s: &Stato) -> String {
        s.con_db(|c| Ok(c.query_row("SELECT value FROM settings WHERE key = 'prova'", [], |r| r.get::<_, String>(0))?)).unwrap().replace('"', "")
    }

    fn copia(s: &Stato) -> String {
        s.con_db(|c| copie::crea(c, &s.cartella_copie(), TipoCopia::Manuale, "0.1.0", Local::now().naive_local())).unwrap().nome_file
    }

    #[test]
    fn ripristino_con_copia_di_sicurezza() {
        let p = Prova::nuova();
        let s = p.stato();
        scrivi(&s, "prima");
        let nome = copia(&s);
        scrivi(&s, "dopo");

        s.ripristina(&nome).unwrap();
        assert_eq!(leggi(&s), "prima");
        assert_eq!(p.file(), ["backup", DATABASE]);
        // Si può tornare indietro: i dati di prima del ripristino sono nella copia di sicurezza.
        let sicurezza = copie::elenco(&s.cartella_copie()).unwrap().into_iter().find(|c| c.tipo == TipoCopia::Sicurezza).unwrap();
        s.ripristina(&sicurezza.nome_file).unwrap();
        assert_eq!(leggi(&s), "dopo");
        // Anche dopo aver chiuso e riaperto il programma.
        drop(s);
        assert_eq!(leggi(&p.stato()), "dopo");
    }

    #[test]
    fn una_copia_danneggiata_non_tocca_i_dati() {
        let p = Prova::nuova();
        let s = p.stato();
        scrivi(&s, "buoni");
        let nome = copia(&s);
        let file = s.cartella_copie().join(&nome);
        let mut byte = fs::read(&file).unwrap();
        let mezzo = byte.len() / 2;
        byte[mezzo] ^= 0xff;
        fs::write(&file, byte).unwrap();

        assert_eq!(s.ripristina(&nome).unwrap_err().codice(), "COPIA_NON_VALIDA");
        assert_eq!(s.ripristina("inesistente.labbackup").unwrap_err().codice(), "COPIA_NON_TROVATA");
        assert_eq!(leggi(&s), "buoni");
        assert_eq!(p.file(), ["backup", DATABASE]);
    }

    #[test]
    fn ripristino_quando_i_dati_non_si_aprono() {
        let p = Prova::nuova();
        let s = p.stato();
        scrivi(&s, "salvati");
        let nome = copia(&s);
        drop(s);
        fs::write(p.0.join("dati").join(DATABASE), "questo non è più un database: è un file rovinato dal disco. ".repeat(20)).unwrap();

        let s = p.stato();
        assert!(s.errore_avvio().is_some() && s.ripristinabile());
        assert_eq!(s.con_db(|_| Ok(())).unwrap_err().codice(), "DATI_NON_DISPONIBILI");
        s.ripristina(&nome).unwrap();
        assert_eq!(leggi(&s), "salvati");
        assert!(s.errore_avvio().is_none());
        // Il file rovinato resta da parte, per chi dovesse provare a recuperarlo.
        assert!(p.file().iter().any(|n| n.starts_with("danneggiato-")));
    }

    #[test]
    fn la_dimostrazione_non_tocca_i_dati_veri() {
        let p = Prova::nuova();
        let s = p.stato();
        scrivi(&s, "veri");

        s.entra_in_dimostrazione().unwrap();
        assert!(s.dimostrativo());
        assert_eq!(s.sessione().unwrap().utente.nome, "Christian");
        assert!(s.cartella().ends_with("dimostrazione"));
        let lavorazioni: i64 = s.con_db(|c| Ok(c.query_row("SELECT count(*) FROM jobs", [], |r| r.get(0))?)).unwrap();
        assert!(lavorazioni > 20);
        scrivi(&s, "inventati");
        s.copia_automatica_se_serve();
        assert!(copie::elenco(&s.cartella_copie()).unwrap().is_empty(), "nessuna copia automatica dei dati inventati");

        s.esci_da_dimostrazione().unwrap();
        assert!(!s.dimostrativo());
        assert_eq!(s.sessione().unwrap_err().codice(), "NON_CONNESSO");
        assert_eq!(leggi(&s), "veri");
        assert!(!p.0.join("dimostrazione").exists());
    }

    #[test]
    fn versione_portatile_senza_la_sua_cartella() {
        let p = Prova::nuova();
        let s = Stato::avvia(p.0.join("manca"), p.0.join("dimostrazione"), "0.1.0".into(), true);
        assert!(s.errore_avvio().unwrap().contains(".zip"));
        assert!(!s.ripristinabile());
        assert!(!p.0.join("manca").exists());
    }
}
