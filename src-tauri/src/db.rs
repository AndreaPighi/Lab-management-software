//! Connessione al database SQLite e migrazioni (docs §8.5).

use std::path::Path;

use rusqlite::Connection;
use rusqlite::functions::FunctionFlags;

use crate::errore::{Errore, Risultato};

/// Script numerati: la posizione nell'elenco è il numero di versione (1, 2, …).
/// Non si modifica mai uno script già distribuito: si aggiunge il successivo.
const MIGRAZIONI: &[&str] = &[
    include_str!("../migrations/0001_fondamenta.sql"),
    include_str!("../migrations/0002_clienti.sql"),
    include_str!("../migrations/0003_lavorazioni.sql"),
    include_str!("../migrations/0004_allegati.sql"),
    include_str!("../migrations/0005_agenda.sql"),
    include_str!("../migrations/0006_campi.sql"),
    include_str!("../migrations/0007_listino.sql"),
];

pub const VERSIONE_SCHEMA: i64 = MIGRAZIONI.len() as i64;

pub fn apri(percorso: &Path) -> Risultato<Connection> {
    let conn = Connection::open(percorso)?;
    configura(&conn)?;
    Ok(conn)
}

/// Impostazioni di ogni connessione: scrittura sicura (WAL), vincoli attivi, attesa se il file è occupato.
pub fn configura(conn: &Connection) -> Risultato<()> {
    let _: String = conn.pragma_update_and_check(None, "journal_mode", "WAL", |r| r.get(0))?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    conn.pragma_update(None, "busy_timeout", 5000)?;
    registra_funzioni(conn)
}

/// `normalizza(testo)` nelle query: minuscole, senza accenti né punteggiatura, come `testo::normalizza`.
/// Serve alla ricerca, che così ignora maiuscole e accenti (docs §3.1 "Ricerca globale").
pub fn registra_funzioni(conn: &Connection) -> Risultato<()> {
    conn.create_scalar_function("normalizza", 1, FunctionFlags::SQLITE_UTF8 | FunctionFlags::SQLITE_DETERMINISTIC, |ctx| {
        Ok(ctx.get::<Option<String>>(0)?.map(|v| crate::services::testo::normalizza(&v)).unwrap_or_default())
    })?;
    Ok(())
}

pub fn versione(conn: &Connection) -> Risultato<i64> {
    Ok(conn.pragma_query_value(None, "user_version", |r| r.get(0))?)
}

/// Un database creato da una versione più recente del programma non si apre: si rischierebbe di danneggiarlo.
pub fn controlla_compatibile(conn: &Connection) -> Risultato<i64> {
    let v = versione(conn)?;
    if v > VERSIONE_SCHEMA {
        return Err(Errore::dominio(
            "DATABASE_PIU_RECENTE",
            "I dati sono stati aggiornati da una versione più recente del programma. Installa l'ultima versione per aprirli.",
        ));
    }
    Ok(v)
}

/// Porta il database all'ultima versione. Ogni script gira in una transazione:
/// se qualcosa va storto, il database resta com'era.
pub fn migra(conn: &mut Connection) -> Risultato<()> {
    let attuale = controlla_compatibile(conn)?;
    for (i, sql) in MIGRAZIONI.iter().enumerate().skip(attuale as usize) {
        let numero = i as i64 + 1;
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", numero)?;
        tx.commit()?;
        log::info!("database aggiornato alla versione {numero}");
    }
    Ok(())
}

#[cfg(test)]
pub fn in_memoria() -> Connection {
    let mut conn = Connection::open_in_memory().unwrap();
    conn.pragma_update(None, "foreign_keys", "ON").unwrap();
    registra_funzioni(&conn).unwrap();
    migra(&mut conn).unwrap();
    conn
}

#[cfg(test)]
mod test {
    use super::*;

    #[test]
    fn migrazioni_da_zero_e_idempotenti() {
        let mut conn = in_memoria();
        assert_eq!(versione(&conn).unwrap(), VERSIONE_SCHEMA);
        migra(&mut conn).unwrap();
        assert_eq!(versione(&conn).unwrap(), VERSIONE_SCHEMA);
        let n: i64 = conn.query_row("SELECT count(*) FROM role_permissions", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 8);
    }

    /// Da ogni versione precedente si arriva all'ultima, senza perdere i dati già presenti.
    #[test]
    fn aggiornamento_da_ogni_versione_conserva_i_dati() {
        for partenza in 1..VERSIONE_SCHEMA {
            let mut conn = Connection::open_in_memory().unwrap();
            conn.pragma_update(None, "foreign_keys", "ON").unwrap();
            for (i, sql) in MIGRAZIONI.iter().take(partenza as usize).enumerate() {
                let tx = conn.transaction().unwrap();
                tx.execute_batch(sql).unwrap();
                tx.pragma_update(None, "user_version", i as i64 + 1).unwrap();
                tx.commit().unwrap();
            }
            conn.execute("INSERT INTO settings (key, value, updated_at) VALUES ('laboratorio', '{\"nome\":\"Prova\"}', 'x')", []).unwrap();
            migra(&mut conn).unwrap();
            assert_eq!(versione(&conn).unwrap(), VERSIONE_SCHEMA);
            let valore: String = conn.query_row("SELECT value FROM settings WHERE key = 'laboratorio'", [], |r| r.get(0)).unwrap();
            assert!(valore.contains("Prova"), "dati persi partendo dalla versione {partenza}");
        }
    }

    #[test]
    fn rifiuta_database_piu_recente() {
        let mut conn = in_memoria();
        conn.pragma_update(None, "user_version", VERSIONE_SCHEMA + 1).unwrap();
        let e = migra(&mut conn).unwrap_err();
        assert_eq!(e.codice(), "DATABASE_PIU_RECENTE");
    }
}
