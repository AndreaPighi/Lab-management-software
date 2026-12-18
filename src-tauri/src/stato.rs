//! Stato del programma in esecuzione: database aperto, cartella dei dati, profilo che sta lavorando.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use chrono::Local;
use rusqlite::Connection;

use crate::db;
use crate::errore::{Errore, Risultato};
use crate::services::accesso::Sessione;
use crate::services::{accesso, allegati, copie, impostazioni, privacy};

pub struct Stato {
    pub cartella: PathBuf,
    pub programma: String,
    db: Mutex<Option<Connection>>,
    /// Se il database non si è potuto aprire, il motivo da mostrare all'avvio.
    errore_avvio: Option<String>,
    sessione: Mutex<Option<Sessione>>,
}

fn blocca<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl Stato {
    /// Apre (o crea) il database. Non si ferma mai: in caso di problemi il programma si apre
    /// comunque e mostra il motivo, invece di chiudersi senza spiegazioni.
    pub fn avvia(cartella: PathBuf, programma: String) -> Self {
        let (db, errore_avvio) = match apri_database(&cartella, &programma) {
            Ok(conn) => (Some(conn), None),
            Err(e) => {
                log::error!("database non aperto: {e}");
                let messaggio = match &e {
                    Errore::Dominio { messaggio, .. } => messaggio.clone(),
                    _ => "Non è stato possibile aprire i dati del laboratorio. I file non sono stati modificati.".into(),
                };
                (None, Some(messaggio))
            }
        };
        Stato { cartella, programma, db: Mutex::new(db), errore_avvio, sessione: Mutex::new(None) }
    }

    pub fn errore_avvio(&self) -> Option<&str> {
        self.errore_avvio.as_deref()
    }

    pub fn cartella_copie(&self) -> PathBuf {
        self.cartella.join("backup")
    }

    pub fn cartella_allegati(&self) -> PathBuf {
        self.cartella.join("allegati")
    }

    /// Esegue un'operazione sul database, uno alla volta.
    pub fn con_db<T>(&self, f: impl FnOnce(&Connection) -> Risultato<T>) -> Risultato<T> {
        let guardia = blocca(&self.db);
        let conn = guardia.as_ref().ok_or_else(|| {
            Errore::dominio("DATI_NON_DISPONIBILI", self.errore_avvio.clone().unwrap_or_else(|| "Dati non disponibili.".into()))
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

    /// Copia automatica del giorno, se attiva e se non è già stata fatta; poi pulizia delle vecchie.
    pub fn copia_automatica_se_serve(&self) {
        let esito = self.con_db(|conn| {
            let adesso = Local::now().naive_local();
            let cartella = self.cartella_copie();
            // Prima della configurazione iniziale non c'è niente da proteggere.
            let da_fare = accesso::ci_sono_profili(conn)?
                && impostazioni::preferenze(conn)?.copie_automatiche
                && copie::serve_automatica(&cartella, adesso)?;
            if da_fare {
                copie::crea(conn, &cartella, copie::TipoCopia::Automatica, &self.programma, adesso)?;
            }
            copie::pulisci(&cartella, adesso)?;
            Ok(())
        });
        if let Err(e) = esito {
            if e.codice() != "DATI_NON_DISPONIBILI" {
                log::error!("copia automatica: {e}");
            }
        }
    }

    /// Svuota i giorni del cestino degli allegati più vecchi di 14 giorni. Passa dal database solo
    /// per non sovrapporsi a un allegato che si sta salvando.
    pub fn pulisci_allegati(&self) {
        let esito = self.con_db(|_| allegati::pulisci(&self.cartella_allegati(), Local::now().date_naive()));
        if let Err(e) = esito {
            if e.codice() != "DATI_NON_DISPONIBILI" {
                log::error!("pulizia allegati: {e}");
            }
        }
    }

    /// Anonimizzazione dei pazienti nei lavori vecchi, se attivata (Impostazioni → Privacy).
    /// Gira dopo la copia automatica.
    pub fn anonimizza_se_serve(&self) {
        let esito = self.con_db(|conn| privacy::anonimizza_se_attiva(conn, Local::now().date_naive()));
        match esito {
            Ok(n) if n > 0 => log::info!("anonimizzati {n} pazienti"),
            Ok(_) => {}
            Err(e) if e.codice() == "DATI_NON_DISPONIBILI" => {}
            Err(e) => log::error!("anonimizzazione: {e}"),
        }
    }
}

fn apri_database(cartella: &Path, programma: &str) -> Risultato<Connection> {
    let percorso = cartella.join("gestionale.db");
    let mut conn = db::apri(&percorso)?;
    let versione = db::controlla_compatibile(&conn)?;
    if versione > 0 && versione < db::VERSIONE_SCHEMA {
        // Prima di ogni aggiornamento della struttura dei dati, una copia di sicurezza.
        copie::crea(&conn, &cartella.join("backup"), copie::TipoCopia::Sicurezza, programma, Local::now().naive_local())?;
    }
    db::migra(&mut conn)?;
    Ok(conn)
}
