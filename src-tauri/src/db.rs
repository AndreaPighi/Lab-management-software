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
    include_str!("../migrations/0008_assistenza.sql"),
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
///
/// Durante gli script i riferimenti tra tabelle non si controllano riga per riga, così uno script può
/// ricostruire una tabella (come fa SQLite per cambiare un vincolo); si ricontrollano tutti prima di
/// confermare, e un solo riferimento rotto annulla l'aggiornamento.
pub fn migra(conn: &mut Connection) -> Risultato<()> {
    let attuale = controlla_compatibile(conn)?;
    conn.pragma_update(None, "foreign_keys", "OFF")?;
    let esito = (|| -> Risultato<()> {
        for (i, sql) in MIGRAZIONI.iter().enumerate().skip(attuale as usize) {
            let numero = i as i64 + 1;
            let tx = conn.transaction()?;
            tx.execute_batch(sql)?;
            let rotti: i64 = tx.query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |r| r.get(0))?;
            if rotti > 0 {
                return Err(Errore::Interno(format!("migrazione {numero}: {rotti} riferimenti non validi")));
            }
            tx.pragma_update(None, "user_version", numero)?;
            tx.commit()?;
            log::info!("database aggiornato alla versione {numero}");
        }
        Ok(())
    })();
    conn.pragma_update(None, "foreign_keys", "ON")?;
    esito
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

    /// La versione 8 ricostruisce la tabella dei profili: profili, PIN e chi ha fatto cosa restano com'erano.
    #[test]
    fn profili_conservati_passando_alla_versione_8() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "foreign_keys", "ON").unwrap();
        registra_funzioni(&conn).unwrap();
        for (i, sql) in MIGRAZIONI.iter().take(7).enumerate() {
            let tx = conn.transaction().unwrap();
            tx.execute_batch(sql).unwrap();
            tx.pragma_update(None, "user_version", i as i64 + 1).unwrap();
            tx.commit().unwrap();
        }
        conn.execute_batch(
            "INSERT INTO users (id, display_name, role, pin_hash, created_at, updated_at) VALUES ('u1', 'Christian', 'owner', '$argon2id$x', 'x', 'x');
             INSERT INTO settings (key, value, updated_at, updated_by) VALUES ('prova', '1', 'x', 'u1');
             INSERT INTO clients (id, kind, name, search_name, created_at, updated_at, created_by) VALUES ('c1', 'studio', 'Studio Rossi', 'studio rossi', 'x', 'x', 'u1');",
        )
        .unwrap();
        migra(&mut conn).unwrap();
        let (nome, impronta, con_pin): (String, String, bool) =
            conn.query_row("SELECT display_name, pin_hash, pin_required FROM users WHERE id = 'u1'", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap();
        assert_eq!((nome.as_str(), impronta.as_str(), con_pin), ("Christian", "$argon2id$x", true));
        let rotti: i64 = conn.query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |r| r.get(0)).unwrap();
        assert_eq!(rotti, 0);
        // I riferimenti al profilo valgono ancora, e si controllano di nuovo.
        let attivi: bool = conn.query_row("PRAGMA foreign_keys", [], |r| r.get(0)).unwrap();
        assert!(attivi);
        assert!(conn.execute("INSERT INTO settings (key, value, updated_at, updated_by) VALUES ('x', '1', 'x', 'nessuno')", []).is_err());
        assert!(conn.execute("DELETE FROM users WHERE id = 'u1'", []).is_err(), "il profilo è ancora citato dai dati");
    }

    #[test]
    fn rifiuta_database_piu_recente() {
        let mut conn = in_memoria();
        conn.pragma_update(None, "user_version", VERSIONE_SCHEMA + 1).unwrap();
        let e = migra(&mut conn).unwrap_err();
        assert_eq!(e.codice(), "DATABASE_PIU_RECENTE");
    }
}
