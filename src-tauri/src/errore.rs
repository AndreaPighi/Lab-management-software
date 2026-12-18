//! Errori della logica applicativa.
//!
//! Gli errori "di dominio" hanno un codice e un messaggio in italiano da mostrare così com'è.
//! Gli errori tecnici (database, file) finiscono nel log con i dettagli; all'interfaccia arriva
//! solo un messaggio generico e non allarmante.

use serde::ser::SerializeStruct;
use serde::{Serialize, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum Errore {
    #[error("{messaggio}")]
    Dominio {
        codice: &'static str,
        messaggio: String,
        /// Secondi da attendere prima di riprovare (es. dopo troppi PIN errati).
        attesa: Option<u64>,
    },
    #[error("database: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("file: {0}")]
    File(#[from] std::io::Error),
    #[error("dati: {0}")]
    Json(#[from] serde_json::Error),
    #[error("{0}")]
    Interno(String),
}

pub type Risultato<T> = Result<T, Errore>;

impl Errore {
    pub fn dominio(codice: &'static str, messaggio: impl Into<String>) -> Self {
        Errore::Dominio { codice, messaggio: messaggio.into(), attesa: None }
    }

    /// Per le prove: l'interfaccia riceve il codice già scritto nella risposta.
    #[cfg(test)]
    pub fn codice(&self) -> &'static str {
        match self {
            Errore::Dominio { codice, .. } => codice,
            _ => "ERRORE_INTERNO",
        }
    }
}

const MESSAGGIO_GENERICO: &str =
    "Si è verificato un problema imprevisto. Riprova; se succede ancora, chiudi e riapri il programma.";

impl Serialize for Errore {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let mut st = s.serialize_struct("Errore", 3)?;
        match self {
            Errore::Dominio { codice, messaggio, attesa } => {
                st.serialize_field("codice", codice)?;
                st.serialize_field("messaggio", messaggio)?;
                st.serialize_field("attesaSecondi", attesa)?;
            }
            altro => {
                log::error!("{altro}");
                st.serialize_field("codice", "ERRORE_INTERNO")?;
                st.serialize_field("messaggio", MESSAGGIO_GENERICO)?;
                st.serialize_field("attesaSecondi", &None::<u64>)?;
            }
        }
        st.end()
    }
}
