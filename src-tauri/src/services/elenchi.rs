//! Elenchi che descrivono le lavorazioni: stati, priorità, categorie e tipologie, materiali, colori,
//! materiale ricevuto, motivi di rifacimento, laboratori esterni (docs §3.1 "Impostazioni", §15).
//! Gli elenchi si leggono tutti insieme: sono piccoli e servono a quasi ogni schermata delle lavorazioni.

use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use super::accesso::Sessione;
use super::registro::registra;
use super::testo;
use super::{adesso_utc, nuovo_id};
use crate::errore::{Errore, Risultato};

/// Gli otto gruppi fissi a cui appartiene ogni stato (docs §4.2).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Fase {
    DaIniziare,
    InCorso,
    InProva,
    Esterna,
    Pronta,
    Consegnata,
    Sospesa,
    Annullata,
}

impl Fase {
    pub fn in_db(self) -> &'static str {
        match self {
            Fase::DaIniziare => "to_start",
            Fase::InCorso => "in_progress",
            Fase::InProva => "try_in",
            Fase::Esterna => "external",
            Fase::Pronta => "ready",
            Fase::Consegnata => "delivered",
            Fase::Sospesa => "suspended",
            Fase::Annullata => "cancelled",
        }
    }

    pub fn da_db(v: &str) -> Self {
        match v {
            "in_progress" => Fase::InCorso,
            "try_in" => Fase::InProva,
            "external" => Fase::Esterna,
            "ready" => Fase::Pronta,
            "delivered" => Fase::Consegnata,
            "suspended" => Fase::Sospesa,
            "cancelled" => Fase::Annullata,
            _ => Fase::DaIniziare,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatoLavorazione {
    pub id: String,
    pub nome: String,
    pub fase: Fase,
    pub tono: String,
    pub ordine: i64,
    pub attivo: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Priorita {
    pub id: String,
    pub nome: String,
    pub livello: i64,
    pub tono: String,
    pub predefinita: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Categoria {
    pub id: String,
    pub nome: String,
    pub tono: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tipologia {
    pub id: String,
    pub categoria_id: String,
    pub nome: String,
    /// Vero: si scelgono gli elementi dentali; falso: si indica l'arcata, oppure quanti pezzi.
    pub per_elementi: bool,
    /// Si indica solo la quantità (attacchi, saldature…).
    pub a_pezzi: bool,
    pub attiva: bool,
    /// Prezzo di listino per elemento, arcata o pezzo; assente se non c'è o se chi guarda non vede i prezzi.
    pub prezzo_cent: Option<i64>,
    /// In quante voci è stata usata: le più usate si propongono per prime.
    pub usi: i64,
}

const COLONNE_TIPOLOGIA: &str = "t.id, t.category_id, t.name, t.per_tooth, t.by_piece, t.active, t.price_cents";

fn tipologia_da_riga(r: &Row, usi: i64) -> rusqlite::Result<Tipologia> {
    Ok(Tipologia {
        id: r.get(0)?,
        categoria_id: r.get(1)?,
        nome: r.get(2)?,
        per_elementi: r.get(3)?,
        a_pezzi: r.get(4)?,
        attiva: r.get(5)?,
        prezzo_cent: r.get(6)?,
        usi,
    })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoceRicevuta {
    pub nome: String,
    /// Proposto come "da restituire" quando lo si sceglie (es. il modello).
    pub da_restituire: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaboratorioEsterno {
    pub id: String,
    pub nome: String,
    pub telefono: String,
    pub email: String,
    pub indirizzo: String,
    pub note: String,
    pub attivo: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DatiLaboratorioEsterno {
    pub nome: String,
    pub telefono: String,
    pub email: String,
    pub indirizzo: String,
    pub note: String,
    pub attivo: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Elenchi {
    pub stati: Vec<StatoLavorazione>,
    pub priorita: Vec<Priorita>,
    pub categorie: Vec<Categoria>,
    pub tipologie: Vec<Tipologia>,
    pub materiali: Vec<String>,
    pub colori: Vec<String>,
    pub materiale_ricevuto: Vec<VoceRicevuta>,
    pub motivi_rifacimento: Vec<String>,
    pub laboratori_esterni: Vec<LaboratorioEsterno>,
}

fn valori(conn: &Connection, elenco: &str) -> Risultato<Vec<(String, bool)>> {
    let mut st = conn.prepare("SELECT name, default_to_return FROM lookup_values WHERE list = ?1 AND active = 1 ORDER BY sort_order, name")?;
    let v = st.query_map([elenco], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

pub fn elenchi(conn: &Connection) -> Risultato<Elenchi> {
    let mut st = conn.prepare("SELECT id, name, phase, tone, sort_order, active FROM job_statuses ORDER BY sort_order, name")?;
    let stati = st
        .query_map([], |r| {
            Ok(StatoLavorazione {
                id: r.get(0)?,
                nome: r.get(1)?,
                fase: Fase::da_db(&r.get::<_, String>(2)?),
                tono: r.get(3)?,
                ordine: r.get(4)?,
                attivo: r.get(5)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut st = conn.prepare("SELECT id, name, level, tone, is_default FROM priorities ORDER BY level")?;
    let priorita = st
        .query_map([], |r| Ok(Priorita { id: r.get(0)?, nome: r.get(1)?, livello: r.get(2)?, tono: r.get(3)?, predefinita: r.get(4)? }))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut st = conn.prepare("SELECT id, name, tone FROM job_categories WHERE active = 1 ORDER BY sort_order, name")?;
    let categorie = st
        .query_map([], |r| Ok(Categoria { id: r.get(0)?, nome: r.get(1)?, tono: r.get(2)? }))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    // Anche le tipologie disattivate: servono per mostrare i lavori vecchi. L'interfaccia propone solo le attive.
    let mut st = conn.prepare(&format!(
        "SELECT {COLONNE_TIPOLOGIA}, coalesce(u.n, 0) FROM job_types t JOIN job_categories c ON c.id = t.category_id
         LEFT JOIN (SELECT job_type_id, count(*) AS n FROM job_items GROUP BY job_type_id) u ON u.job_type_id = t.id
         ORDER BY c.sort_order, t.sort_order, t.name"
    ))?;
    let tipologie = st
        .query_map([], |r| tipologia_da_riga(r, r.get(7)?))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let nomi = |elenco: &str| -> Risultato<Vec<String>> { Ok(valori(conn, elenco)?.into_iter().map(|(n, _)| n).collect()) };
    Ok(Elenchi {
        stati,
        priorita,
        categorie,
        tipologie,
        materiali: nomi("material")?,
        colori: nomi("shade")?,
        materiale_ricevuto: valori(conn, "received_item")?.into_iter().map(|(nome, da_restituire)| VoceRicevuta { nome, da_restituire }).collect(),
        motivi_rifacimento: nomi("remake_reason")?,
        laboratori_esterni: laboratori_esterni(conn)?,
    })
}

/* ------------------------------------------------------------------ Ricerche puntuali */

pub fn stato(conn: &Connection, id: &str) -> Risultato<StatoLavorazione> {
    conn.query_row("SELECT id, name, phase, tone, sort_order, active FROM job_statuses WHERE id = ?1", [id], |r| {
        Ok(StatoLavorazione {
            id: r.get(0)?,
            nome: r.get(1)?,
            fase: Fase::da_db(&r.get::<_, String>(2)?),
            tono: r.get(3)?,
            ordine: r.get(4)?,
            attivo: r.get(5)?,
        })
    })
    .optional()?
    .ok_or_else(|| Errore::dominio("STATO_NON_TROVATO", "Questo stato non esiste più."))
}

/// Il primo stato attivo di un gruppo, es. "Ricevuta" per le lavorazioni nuove.
pub fn primo_stato(conn: &Connection, fase: Fase) -> Risultato<StatoLavorazione> {
    let id: Option<String> = conn
        .query_row(
            "SELECT id FROM job_statuses WHERE phase = ?1 AND active = 1 ORDER BY sort_order LIMIT 1",
            [fase.in_db()],
            |r| r.get(0),
        )
        .optional()?;
    match id {
        Some(id) => stato(conn, &id),
        None => Err(Errore::dominio("STATO_NON_TROVATO", "Manca uno stato attivo per questa fase: controlla le impostazioni.")),
    }
}

pub fn priorita_predefinita(conn: &Connection) -> Risultato<String> {
    Ok(conn.query_row("SELECT id FROM priorities ORDER BY is_default DESC, level LIMIT 1", [], |r| r.get(0))?)
}

pub fn esiste_priorita(conn: &Connection, id: &str) -> Risultato<bool> {
    Ok(conn.query_row("SELECT count(*) FROM priorities WHERE id = ?1", [id], |r| r.get::<_, i64>(0))? > 0)
}

pub fn tipologia(conn: &Connection, id: &str) -> Risultato<Tipologia> {
    conn.query_row(&format!("SELECT {COLONNE_TIPOLOGIA} FROM job_types t WHERE t.id = ?1"), [id], |r| tipologia_da_riga(r, 0))
    .optional()?
    .ok_or_else(|| Errore::dominio("TIPOLOGIA", "Scegli la tipologia di ogni voce."))
}

/* ------------------------------------------------------------------ Laboratori esterni */

fn laboratori_esterni(conn: &Connection) -> Risultato<Vec<LaboratorioEsterno>> {
    let mut st = conn.prepare("SELECT id, name, phone, email, address, notes, active FROM external_labs ORDER BY active DESC, name COLLATE NOCASE")?;
    let v = st
        .query_map([], |r| {
            Ok(LaboratorioEsterno {
                id: r.get(0)?,
                nome: r.get(1)?,
                telefono: r.get(2)?,
                email: r.get(3)?,
                indirizzo: r.get(4)?,
                note: r.get(5)?,
                attivo: r.get(6)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

pub fn laboratorio_esterno(conn: &Connection, id: &str) -> Risultato<LaboratorioEsterno> {
    laboratori_esterni(conn)?
        .into_iter()
        .find(|l| l.id == id)
        .ok_or_else(|| Errore::dominio("LABORATORIO_NON_TROVATO", "Questo laboratorio esterno non esiste più."))
}

/// Crea (id assente) o modifica un laboratorio esterno. Basta il nome: gli altri dati sono facoltativi.
pub fn salva_laboratorio_esterno(
    conn: &Connection,
    id: Option<&str>,
    dati: &DatiLaboratorioEsterno,
    autore: &Sessione,
) -> Risultato<LaboratorioEsterno> {
    let nome = testo::riga(&dati.nome, 80, "NOME", "Nome")?;
    if nome.is_empty() {
        return Err(Errore::dominio("NOME", "Scrivi il nome del laboratorio."));
    }
    let telefono = testo::telefono(&dati.telefono, "TELEFONO", "Telefono")?;
    let email = testo::email(&dati.email, "EMAIL")?;
    let indirizzo = testo::riga(&dati.indirizzo, 160, "INDIRIZZO", "Indirizzo")?;
    let note = testo::paragrafo(&dati.note, 1000, "NOTE", "Note")?;
    let gia: Option<String> = conn
        .query_row("SELECT id FROM external_labs WHERE name = ?1 COLLATE NOCASE AND id IS NOT ?2", params![nome, id], |r| r.get(0))
        .optional()?;
    if gia.is_some() {
        return Err(Errore::dominio("NOME", "Esiste già un laboratorio con questo nome."));
    }
    let ora = adesso_utc();
    let id = match id {
        Some(id) => {
            let n = conn.execute(
                "UPDATE external_labs SET name = ?2, phone = ?3, email = ?4, address = ?5, notes = ?6, active = ?7, updated_at = ?8 WHERE id = ?1",
                params![id, nome, telefono, email, indirizzo, note, dati.attivo.unwrap_or(true), ora],
            )?;
            if n == 0 {
                return Err(Errore::dominio("LABORATORIO_NON_TROVATO", "Questo laboratorio esterno non esiste più."));
            }
            registra(conn, Some(&autore.utente.id), "laboratorio_esterno_modificato", Some("external_labs"), Some(id), None)?;
            id.to_string()
        }
        None => {
            let id = nuovo_id();
            conn.execute(
                "INSERT INTO external_labs (id, name, phone, email, address, notes, active, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
                params![id, nome, telefono, email, indirizzo, note, dati.attivo.unwrap_or(true), ora],
            )?;
            registra(conn, Some(&autore.utente.id), "laboratorio_esterno_creato", Some("external_labs"), Some(&id), None)?;
            id
        }
    };
    laboratorio_esterno(conn, &id)
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::clienti::test::sessioni;

    #[test]
    fn elenchi_iniziali() {
        let conn = in_memoria();
        let e = elenchi(&conn).unwrap();
        assert_eq!(e.stati.len(), 8);
        assert_eq!(e.stati[0].fase, Fase::DaIniziare);
        assert_eq!(primo_stato(&conn, Fase::Consegnata).unwrap().nome, "Consegnata");
        assert_eq!(priorita_predefinita(&conn).unwrap(), "pr-normale");
        assert_eq!(e.categorie.len(), 6);
        assert!(e.tipologie.iter().find(|t| t.id == "tp-corona").unwrap().per_elementi);
        assert!(!e.tipologie.iter().find(|t| t.id == "tp-totale").unwrap().per_elementi);
        assert!(e.materiale_ricevuto.iter().any(|v| v.nome == "Modello" && v.da_restituire));
        assert!(e.motivi_rifacimento.contains(&"Errore nell'impronta".to_string()));
        assert!(e.laboratori_esterni.is_empty());
    }

    #[test]
    fn laboratori_esterni_senza_doppioni() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        let dati = |nome: &str| DatiLaboratorioEsterno { nome: nome.into(), ..Default::default() };
        let l = salva_laboratorio_esterno(&conn, None, &dati("Fresaggio Alfa"), &titolare).unwrap();
        assert!(l.attivo);
        assert_eq!(salva_laboratorio_esterno(&conn, None, &dati("fresaggio alfa"), &titolare).unwrap_err().codice(), "NOME");
        assert_eq!(salva_laboratorio_esterno(&conn, None, &dati(" "), &titolare).unwrap_err().codice(), "NOME");
        let l = salva_laboratorio_esterno(&conn, Some(&l.id), &DatiLaboratorioEsterno { attivo: Some(false), ..dati("Fresaggio Alfa") }, &titolare).unwrap();
        assert!(!l.attivo);
    }
}
