//! Pazienti (docs §3.1 "Pazienti", §9.2): solo nome, cognome e sesso. Ogni paziente appartiene a uno studio.
//! Nel registro delle modifiche non finiscono mai i loro nomi, solo l'identificativo.

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use super::accesso::{Permesso, Sessione, richiedi};
use super::clienti::cliente;
use super::lavorazioni;
use super::registro::registra;
use super::testo::{self, normalizza, nomi_persona_simili};
use super::{adesso_utc, nuovo_id};
use crate::errore::{Errore, Risultato};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Paziente {
    pub id: String,
    pub cliente_id: String,
    pub nome: String,
    pub cognome: String,
    /// "M", "F" oppure assente.
    pub sesso: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatiPaziente {
    #[serde(default)]
    pub nome: String,
    #[serde(default)]
    pub cognome: String,
    pub sesso: Option<String>,
}

fn da_riga(r: &Row) -> rusqlite::Result<Paziente> {
    Ok(Paziente { id: r.get(0)?, cliente_id: r.get(1)?, nome: r.get(2)?, cognome: r.get(3)?, sesso: r.get(4)? })
}

/// Pazienti di uno studio, in ordine di cognome.
pub fn pazienti(conn: &Connection, cliente_id: &str) -> Risultato<Vec<Paziente>> {
    let mut st = conn.prepare(
        "SELECT id, client_id, first_name, last_name, sex FROM patients WHERE client_id = ?1
         ORDER BY last_name COLLATE NOCASE, first_name COLLATE NOCASE",
    )?;
    let v = st.query_map([cliente_id], da_riga)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

pub(crate) fn paziente(conn: &Connection, id: &str) -> Risultato<Paziente> {
    conn.query_row("SELECT id, client_id, first_name, last_name, sex FROM patients WHERE id = ?1", [id], da_riga)
        .optional()?
        .ok_or_else(|| Errore::dominio("PAZIENTE_NON_TROVATO", "Questo paziente non esiste più."))
}

/// Pazienti dello stesso studio con un nome molto simile (anche con nome e cognome invertiti).
pub fn simili(conn: &Connection, cliente_id: &str, nome: &str, cognome: &str, escluso: Option<&str>) -> Risultato<Vec<Paziente>> {
    let completo = format!("{nome} {cognome}");
    Ok(pazienti(conn, cliente_id)?
        .into_iter()
        .filter(|p| Some(p.id.as_str()) != escluso && nomi_persona_simili(&completo, &format!("{} {}", p.nome, p.cognome)))
        .take(5)
        .collect())
}

pub fn salva(conn: &Connection, id: Option<&str>, cliente_id: &str, dati: &DatiPaziente, autore: &Sessione) -> Risultato<Paziente> {
    cliente(conn, cliente_id)?;
    let nome = testo::riga(&dati.nome, 60, "NOME", "Nome")?;
    let cognome = testo::riga(&dati.cognome, 60, "COGNOME", "Cognome")?;
    if nome.is_empty() && cognome.is_empty() {
        return Err(Errore::dominio("COGNOME", "Scrivi almeno il cognome del paziente."));
    }
    let sesso = match dati.sesso.as_deref() {
        None | Some("") => None,
        Some("M") => Some("M"),
        Some("F") => Some("F"),
        Some(_) => return Err(Errore::dominio("SESSO", "Sesso non valido.")),
    };
    let ricerca = normalizza(&format!("{cognome} {nome}"));
    let ora = adesso_utc();
    let id = match id {
        Some(id) => {
            let n = conn.execute(
                "UPDATE patients SET first_name = ?3, last_name = ?4, sex = ?5, search_name = ?6, updated_at = ?7, updated_by = ?8
                 WHERE id = ?1 AND client_id = ?2",
                params![id, cliente_id, nome, cognome, sesso, ricerca, ora, autore.utente.id],
            )?;
            if n == 0 {
                return Err(Errore::dominio("PAZIENTE_NON_TROVATO", "Questo paziente non esiste più."));
            }
            registra(conn, Some(&autore.utente.id), "paziente_modificato", Some("patients"), Some(id), None)?;
            id.to_string()
        }
        None => {
            let id = nuovo_id();
            conn.execute(
                "INSERT INTO patients (id, client_id, first_name, last_name, sex, search_name, created_at, updated_at, created_by, updated_by)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, ?8, ?8)",
                params![id, cliente_id, nome, cognome, sesso, ricerca, ora, autore.utente.id],
            )?;
            registra(conn, Some(&autore.utente.id), "paziente_creato", Some("patients"), Some(&id), None)?;
            id
        }
    };
    paziente(conn, &id)
}

/// Cancellazione dei dati di un paziente (anche su sua richiesta): riservata a chi può eliminare.
pub fn elimina(conn: &Connection, id: &str, autore: &Sessione) -> Risultato<()> {
    richiedi(autore, Permesso::Eliminazioni)?;
    if lavorazioni::conta(conn, "patient_id", id)? > 0 {
        return Err(Errore::dominio("PAZIENTE_CON_LAVORAZIONI", "Questo paziente ha delle lavorazioni registrate: non si può eliminare."));
    }
    if conn.execute("DELETE FROM patients WHERE id = ?1", [id])? == 0 {
        return Err(Errore::dominio("PAZIENTE_NON_TROVATO", "Questo paziente non esiste più."));
    }
    registra(conn, Some(&autore.utente.id), "paziente_eliminato", Some("patients"), Some(id), None)
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::clienti::{self, DatiCliente};
    use crate::services::clienti::test::sessioni;

    #[test]
    fn pazienti_doppioni_e_privacy() {
        let conn = in_memoria();
        let (titolare, segreteria) = sessioni(&conn);
        let c = clienti::salva(&conn, None, &DatiCliente { nome: "Studio Rossi".into(), ..Default::default() }, &titolare).unwrap();
        let altro = clienti::salva(&conn, None, &DatiCliente { nome: "Studio Verdi".into(), ..Default::default() }, &titolare).unwrap();
        let dati = |n: &str, c: &str| DatiPaziente { nome: n.into(), cognome: c.into(), sesso: Some("F".into()) };

        let p = salva(&conn, None, &c.id, &dati("Maria", "Bianchi"), &segreteria).unwrap();
        assert_eq!(simili(&conn, &c.id, "Bianchi", "Maria", None).unwrap().len(), 1);
        assert!(simili(&conn, &altro.id, "Maria", "Bianchi", None).unwrap().is_empty());
        assert!(simili(&conn, &c.id, "Maria", "Bianchi", Some(&p.id)).unwrap().is_empty());

        assert_eq!(salva(&conn, None, &c.id, &dati(" ", " "), &segreteria).unwrap_err().codice(), "COGNOME");
        let mut d = dati("Maria", "Bianchi");
        d.sesso = Some("X".into());
        assert_eq!(salva(&conn, None, &c.id, &d, &segreteria).unwrap_err().codice(), "SESSO");

        // Il registro delle modifiche non contiene il nome del paziente.
        let registro: String = conn.query_row("SELECT group_concat(coalesce(details, '') || entity_id) FROM audit_log", [], |r| r.get(0)).unwrap();
        assert!(!registro.contains("Bianchi"));

        assert_eq!(elimina(&conn, &p.id, &segreteria).unwrap_err().codice(), "NON_PERMESSO");
        elimina(&conn, &p.id, &titolare).unwrap();
        assert!(pazienti(&conn, &c.id).unwrap().is_empty());
    }
}
