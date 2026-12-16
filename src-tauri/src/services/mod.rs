//! Casi d'uso della logica applicativa: un file per area.

pub mod accesso;
pub mod copie;
pub mod impostazioni;
pub mod registro;

use chrono::{SecondsFormat, Utc};

/// Istante tecnico in UTC (creato il, modificato il, registro).
pub fn adesso_utc() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true)
}

pub fn nuovo_id() -> String {
    uuid::Uuid::now_v7().to_string()
}
