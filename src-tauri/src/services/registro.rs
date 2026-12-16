//! Registro delle modifiche: chi ha fatto cosa e quando (docs §9.2).
//! Non contiene mai dati identificativi dei pazienti.

use rusqlite::{Connection, params};

use super::{adesso_utc, nuovo_id};
use crate::errore::Risultato;

pub fn registra(
    conn: &Connection,
    utente: Option<&str>,
    azione: &str,
    entita: Option<&str>,
    entita_id: Option<&str>,
    dettagli: Option<&str>,
) -> Risultato<()> {
    conn.execute(
        "INSERT INTO audit_log (id, at, user_id, action, entity, entity_id, details) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![nuovo_id(), adesso_utc(), utente, azione, entita, entita_id, dettagli],
    )?;
    Ok(())
}
