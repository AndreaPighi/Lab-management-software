//! Casi d'uso della logica applicativa: un file per area.

pub mod accesso;
pub mod agenda;
pub mod aggiornamenti;
pub mod allegati;
pub mod attivita;
pub mod campi;
pub mod clienti;
pub mod configurazione;
pub mod controllo;
pub mod copie;
pub mod cruscotto;
pub mod dimostrazione;
pub mod elenchi;
pub mod esporta;
pub mod giro;
pub mod impostazioni;
pub mod lavorazioni;
pub mod listino;
pub mod pazienti;
pub mod privacy;
pub mod registro;
pub mod ricerca;
pub mod riepiloghi;
pub mod schermo;
pub mod testo;

use chrono::{SecondsFormat, Utc};

/// Istante tecnico in UTC (creato il, modificato il, registro).
pub fn adesso_utc() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true)
}

pub fn nuovo_id() -> String {
    uuid::Uuid::now_v7().to_string()
}
