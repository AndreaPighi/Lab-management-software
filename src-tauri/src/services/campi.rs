//! Campi personalizzati (docs §3.1 "Lavorazioni" e "Impostazioni"): informazioni in più che il
//! laboratorio vuole annotare sulle lavorazioni o sui clienti, definite dalle Impostazioni.
//!
//! - Tipi: testo, numero, data, sì/no, scelta da un elenco.
//! - Un campo delle lavorazioni può valere solo per alcune categorie (es. solo "Implantologia").
//! - Un campo con dei valori non si elimina e non cambia tipo: si disattiva, e i valori restano visibili.

use std::collections::{BTreeMap, HashMap};

use chrono::NaiveDate;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

use super::accesso::{Permesso, Sessione, richiedi};
use super::registro::registra;
use super::testo;
use super::{adesso_utc, nuovo_id};
use crate::errore::{Errore, Risultato};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Entita {
    Lavorazione,
    Cliente,
}

impl Entita {
    fn in_db(self) -> &'static str {
        match self {
            Entita::Lavorazione => "job",
            Entita::Cliente => "client",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TipoCampo {
    Testo,
    Numero,
    Data,
    SiNo,
    Scelta,
}

impl TipoCampo {
    fn in_db(self) -> &'static str {
        match self {
            TipoCampo::Testo => "text",
            TipoCampo::Numero => "number",
            TipoCampo::Data => "date",
            TipoCampo::SiNo => "yes_no",
            TipoCampo::Scelta => "choice",
        }
    }

    fn da_db(v: &str) -> Self {
        match v {
            "number" => TipoCampo::Numero,
            "date" => TipoCampo::Data,
            "yes_no" => TipoCampo::SiNo,
            "choice" => TipoCampo::Scelta,
            _ => TipoCampo::Testo,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Campo {
    pub id: String,
    pub entita: Entita,
    pub nome: String,
    pub tipo: TipoCampo,
    pub opzioni: Vec<String>,
    /// Solo per queste categorie di lavorazione; vuoto = tutte.
    pub categorie: Vec<String>,
    pub attivo: bool,
    /// Quante lavorazioni o clienti hanno un valore.
    pub usato: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DatiCampo {
    pub entita: Option<Entita>,
    pub nome: String,
    pub tipo: Option<TipoCampo>,
    pub opzioni: Vec<String>,
    pub categorie: Vec<String>,
    pub attivo: Option<bool>,
}

/// Valori di una lavorazione o di un cliente: id del campo → valore.
pub type Valori = BTreeMap<String, String>;

/* ------------------------------------------------------------------ Definizioni */

pub fn campi(conn: &Connection) -> Risultato<Vec<Campo>> {
    let mut st = conn.prepare(
        "SELECT f.id, f.entity, f.name, f.kind, f.options, f.category_ids, f.active,
                (SELECT count(*) FROM custom_field_values v WHERE v.field_id = f.id)
         FROM custom_fields f ORDER BY f.entity, f.sort_order, f.name",
    )?;
    let v = st
        .query_map([], |r| {
            let opzioni: String = r.get(4)?;
            let categorie: String = r.get(5)?;
            Ok(Campo {
                id: r.get(0)?,
                entita: if r.get::<_, String>(1)? == "client" { Entita::Cliente } else { Entita::Lavorazione },
                nome: r.get(2)?,
                tipo: TipoCampo::da_db(&r.get::<_, String>(3)?),
                opzioni: serde_json::from_str(&opzioni).unwrap_or_default(),
                categorie: serde_json::from_str(&categorie).unwrap_or_default(),
                attivo: r.get(6)?,
                usato: r.get(7)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

fn campo(conn: &Connection, id: &str) -> Risultato<Campo> {
    campi(conn)?.into_iter().find(|c| c.id == id).ok_or_else(|| Errore::dominio("CAMPO_NON_TROVATO", "Questo campo non esiste più."))
}

pub fn salva_campo(conn: &Connection, id: Option<&str>, d: &DatiCampo, autore: &Sessione) -> Risultato<Campo> {
    richiedi(autore, Permesso::Impostazioni)?;
    let prima = id.map(|id| campo(conn, id)).transpose()?;
    let entita = prima.as_ref().map(|p| p.entita).or(d.entita).ok_or_else(|| Errore::dominio("ENTITA", "Indica se il campo è delle lavorazioni o dei clienti."))?;
    let nome = testo::riga(&d.nome, 40, "NOME", "Nome")?;
    if nome.is_empty() {
        return Err(Errore::dominio("NOME", "Scrivi il nome del campo."));
    }
    let doppio: Option<String> = conn
        .query_row(
            "SELECT id FROM custom_fields WHERE entity = ?1 AND name = ?2 COLLATE NOCASE AND id IS NOT ?3",
            params![entita.in_db(), nome, id],
            |r| r.get(0),
        )
        .optional()?;
    if doppio.is_some() {
        return Err(Errore::dominio("NOME", "Esiste già un campo con questo nome."));
    }
    let tipo = d.tipo.or(prima.as_ref().map(|p| p.tipo)).unwrap_or(TipoCampo::Testo);
    if let Some(p) = &prima {
        if p.tipo != tipo && p.usato > 0 {
            return Err(Errore::dominio("TIPO", "Il campo ha già dei valori: non si può cambiare il tipo. Creane uno nuovo."));
        }
    }
    let mut opzioni: Vec<String> = Vec::new();
    if tipo == TipoCampo::Scelta {
        for o in &d.opzioni {
            let o = testo::riga(o, 40, "OPZIONI", "Scelta")?;
            if !o.is_empty() && !opzioni.iter().any(|x| x.to_lowercase() == o.to_lowercase()) {
                opzioni.push(o);
            }
        }
        if opzioni.len() < 2 {
            return Err(Errore::dominio("OPZIONI", "Scrivi almeno due scelte, una per riga."));
        }
        if opzioni.len() > 30 {
            return Err(Errore::dominio("OPZIONI", "Al massimo 30 scelte."));
        }
    }
    let mut categorie: Vec<String> = Vec::new();
    if entita == Entita::Lavorazione {
        for c in &d.categorie {
            let esiste: i64 = conn.query_row("SELECT count(*) FROM job_categories WHERE id = ?1", [c], |r| r.get(0))?;
            if esiste == 0 {
                return Err(Errore::dominio("CATEGORIE", "Una delle categorie scelte non esiste più."));
            }
            if !categorie.contains(c) {
                categorie.push(c.clone());
            }
        }
    }
    let attivo = d.attivo.or(prima.as_ref().map(|p| p.attivo)).unwrap_or(true);
    let ora = adesso_utc();
    let opzioni_json = serde_json::to_string(&opzioni)?;
    let categorie_json = serde_json::to_string(&categorie)?;
    let id = match id {
        Some(id) => {
            conn.execute(
                "UPDATE custom_fields SET name = ?2, kind = ?3, options = ?4, category_ids = ?5, active = ?6, updated_at = ?7 WHERE id = ?1",
                params![id, nome, tipo.in_db(), opzioni_json, categorie_json, attivo, ora],
            )?;
            registra(conn, Some(&autore.utente.id), "campo_modificato", Some("custom_fields"), Some(id), None)?;
            id.to_string()
        }
        None => {
            let id = nuovo_id();
            let ordine: i64 = conn.query_row(
                "SELECT coalesce(max(sort_order), 0) + 1 FROM custom_fields WHERE entity = ?1",
                [entita.in_db()],
                |r| r.get(0),
            )?;
            conn.execute(
                "INSERT INTO custom_fields (id, entity, name, kind, options, category_ids, sort_order, active, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)",
                params![id, entita.in_db(), nome, tipo.in_db(), opzioni_json, categorie_json, ordine, attivo, ora],
            )?;
            registra(conn, Some(&autore.utente.id), "campo_creato", Some("custom_fields"), Some(&id), None)?;
            id
        }
    };
    campo(conn, &id)
}

pub fn elimina_campo(conn: &Connection, id: &str, autore: &Sessione) -> Risultato<()> {
    richiedi(autore, Permesso::Impostazioni)?;
    let c = campo(conn, id)?;
    if c.usato > 0 {
        return Err(Errore::dominio("IN_USO", "Il campo ha già dei valori: invece di eliminarlo, disattivalo."));
    }
    conn.execute("DELETE FROM custom_fields WHERE id = ?1", [id])?;
    registra(conn, Some(&autore.utente.id), "campo_eliminato", Some("custom_fields"), Some(id), None)?;
    Ok(())
}

pub fn riordina_campi(conn: &Connection, ids: &[String], autore: &Sessione) -> Risultato<()> {
    richiedi(autore, Permesso::Impostazioni)?;
    let tx = conn.unchecked_transaction()?;
    for (i, id) in ids.iter().enumerate() {
        tx.execute("UPDATE custom_fields SET sort_order = ?2 WHERE id = ?1", params![id, i as i64 + 1])?;
    }
    tx.commit()?;
    Ok(())
}

/* ------------------------------------------------------------------ Valori */

/// Le colonne da aggiungere a un'esportazione: i campi attivi e quelli disattivati che hanno ancora dei valori.
pub fn da_esportare(conn: &Connection, entita: Entita) -> Risultato<Vec<Campo>> {
    Ok(campi(conn)?.into_iter().filter(|c| c.entita == entita && (c.attivo || c.usato > 0)).collect())
}

pub fn valori(conn: &Connection, entita_id: &str) -> Risultato<Valori> {
    let mut st = conn.prepare("SELECT field_id, value FROM custom_field_values WHERE entity_id = ?1")?;
    let v = st.query_map([entita_id], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<Valori>>()?;
    Ok(v)
}

/// Il valore pulito e controllato secondo il tipo del campo; vuoto = nessun valore.
fn normalizza_valore(c: &Campo, valore: &str) -> Risultato<String> {
    let v = valore.trim();
    if v.is_empty() {
        return Ok(String::new());
    }
    let errore = |m: &str| Errore::dominio("CAMPO", format!("{}: {m}", c.nome));
    Ok(match c.tipo {
        TipoCampo::Testo => testo::paragrafo(v, 500, "CAMPO", &c.nome)?,
        TipoCampo::Numero => {
            let n: f64 = v.replace(' ', "").replace(',', ".").parse().map_err(|_| errore("scrivi un numero."))?;
            if !n.is_finite() || n.abs() > 1e12 {
                return Err(errore("scrivi un numero."));
            }
            // "12.50" → "12.5", "3.0" → "3"
            format!("{n}")
        }
        TipoCampo::Data => {
            let d = NaiveDate::parse_from_str(v, "%Y-%m-%d").map_err(|_| errore("indica una data."))?;
            d.format("%Y-%m-%d").to_string()
        }
        TipoCampo::SiNo => match v {
            "1" | "true" | "sì" | "si" => "1".into(),
            "0" | "false" | "no" => "0".into(),
            _ => return Err(errore("scegli sì o no.")),
        },
        TipoCampo::Scelta => c
            .opzioni
            .iter()
            .find(|o| o.to_lowercase() == v.to_lowercase())
            .cloned()
            .ok_or_else(|| errore("scegli una delle voci proposte."))?,
    })
}

/// Salva i valori ricevuti (gli altri restano com'erano). Un valore vuoto cancella quello salvato.
/// Si accettano solo campi attivi dell'entità giusta; quelli disattivati non si modificano più.
pub fn salva_valori(conn: &Connection, entita: Entita, entita_id: &str, ricevuti: &HashMap<String, String>) -> Risultato<()> {
    if ricevuti.is_empty() {
        return Ok(());
    }
    let tutti = campi(conn)?;
    for (campo_id, valore) in ricevuti {
        let Some(c) = tutti.iter().find(|c| &c.id == campo_id && c.entita == entita) else {
            return Err(Errore::dominio("CAMPO_NON_TROVATO", "Uno dei campi personalizzati non esiste più: chiudi e riapri la finestra."));
        };
        if !c.attivo {
            continue;
        }
        let v = normalizza_valore(c, valore)?;
        if v.is_empty() {
            conn.execute("DELETE FROM custom_field_values WHERE field_id = ?1 AND entity_id = ?2", params![c.id, entita_id])?;
        } else {
            conn.execute(
                "INSERT INTO custom_field_values (field_id, entity_id, value) VALUES (?1, ?2, ?3)
                 ON CONFLICT (field_id, entity_id) DO UPDATE SET value = excluded.value",
                params![c.id, entita_id, v],
            )?;
        }
    }
    Ok(())
}

/// Da chiamare quando si elimina definitivamente una lavorazione o un cliente.
pub fn elimina_valori(conn: &Connection, entita_id: &str) -> Risultato<()> {
    conn.execute("DELETE FROM custom_field_values WHERE entity_id = ?1", [entita_id])?;
    Ok(())
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::clienti::test::sessioni;

    fn dati(entita: Entita, nome: &str, tipo: TipoCampo) -> DatiCampo {
        DatiCampo { entita: Some(entita), nome: nome.into(), tipo: Some(tipo), ..Default::default() }
    }

    #[test]
    fn definizione_e_valori() {
        let conn = in_memoria();
        let (titolare, segretario) = sessioni(&conn);
        assert_eq!(
            salva_campo(&conn, None, &dati(Entita::Cliente, "Codice SDI", TipoCampo::Testo), &segretario).unwrap_err().codice(),
            "NON_PERMESSO"
        );
        let sdi = salva_campo(&conn, None, &dati(Entita::Cliente, "Codice SDI", TipoCampo::Testo), &titolare).unwrap();
        // Lo stesso nome va bene per le lavorazioni, non due volte per i clienti.
        salva_campo(&conn, None, &dati(Entita::Lavorazione, "Codice SDI", TipoCampo::Testo), &titolare).unwrap();
        assert_eq!(salva_campo(&conn, None, &dati(Entita::Cliente, "codice sdi", TipoCampo::Numero), &titolare).unwrap_err().codice(), "NOME");

        let scelta = DatiCampo { opzioni: vec!["Avvitata".into(), " Cementata ".into(), "avvitata".into()], ..dati(Entita::Lavorazione, "Ritenzione", TipoCampo::Scelta) };
        let ritenzione = salva_campo(&conn, None, &DatiCampo { categorie: vec!["cat-impianti".into()], ..scelta.clone() }, &titolare).unwrap();
        assert_eq!(ritenzione.opzioni, vec!["Avvitata", "Cementata"]);
        assert_eq!(ritenzione.categorie, vec!["cat-impianti"]);
        assert_eq!(
            salva_campo(&conn, None, &DatiCampo { opzioni: vec!["Una".into()], ..dati(Entita::Lavorazione, "Poche", TipoCampo::Scelta) }, &titolare)
                .unwrap_err()
                .codice(),
            "OPZIONI"
        );

        let numero = salva_campo(&conn, None, &dati(Entita::Lavorazione, "Numero d'ordine", TipoCampo::Numero), &titolare).unwrap();
        let data = salva_campo(&conn, None, &dati(Entita::Lavorazione, "Prova estetica", TipoCampo::Data), &titolare).unwrap();
        let sino = salva_campo(&conn, None, &dati(Entita::Lavorazione, "Foto inviate", TipoCampo::SiNo), &titolare).unwrap();

        let mut v = HashMap::new();
        v.insert(ritenzione.id.clone(), "cementata".to_string());
        v.insert(numero.id.clone(), "1 250,50".to_string());
        v.insert(data.id.clone(), "2027-01-15".to_string());
        v.insert(sino.id.clone(), "1".to_string());
        salva_valori(&conn, Entita::Lavorazione, "lavoro-1", &v).unwrap();
        let letti = valori(&conn, "lavoro-1").unwrap();
        assert_eq!(letti[&ritenzione.id], "Cementata");
        assert_eq!(letti[&numero.id], "1250.5");
        assert_eq!(letti[&data.id], "2027-01-15");

        // Valori non validi: errore con il nome del campo.
        let errato = |id: &str, valore: &str| {
            let mut v = HashMap::new();
            v.insert(id.to_string(), valore.to_string());
            salva_valori(&conn, Entita::Lavorazione, "lavoro-1", &v).unwrap_err().to_string()
        };
        assert!(errato(&numero.id, "dodici").contains("Numero d'ordine"));
        assert!(errato(&data.id, "15/01/2027").contains("Prova estetica"));
        assert!(errato(&ritenzione.id, "Incollata").contains("Ritenzione"));
        // Un campo dei clienti non si salva su una lavorazione.
        let mut v = HashMap::new();
        v.insert(sdi.id.clone(), "ABC1234".to_string());
        assert_eq!(salva_valori(&conn, Entita::Lavorazione, "lavoro-1", &v).unwrap_err().codice(), "CAMPO_NON_TROVATO");

        // Un valore vuoto cancella; un campo usato non cambia tipo e non si elimina.
        let mut v = HashMap::new();
        v.insert(sino.id.clone(), String::new());
        salva_valori(&conn, Entita::Lavorazione, "lavoro-1", &v).unwrap();
        assert!(!valori(&conn, "lavoro-1").unwrap().contains_key(&sino.id));
        assert_eq!(
            salva_campo(&conn, Some(&numero.id), &dati(Entita::Lavorazione, "Numero d'ordine", TipoCampo::Testo), &titolare).unwrap_err().codice(),
            "TIPO"
        );
        assert_eq!(elimina_campo(&conn, &numero.id, &titolare).unwrap_err().codice(), "IN_USO");
        elimina_campo(&conn, &sino.id, &titolare).unwrap();

        // Disattivato: i valori restano, ma non si modificano più.
        salva_campo(&conn, Some(&numero.id), &DatiCampo { attivo: Some(false), ..dati(Entita::Lavorazione, "Numero d'ordine", TipoCampo::Numero) }, &titolare).unwrap();
        let mut v = HashMap::new();
        v.insert(numero.id.clone(), "99".to_string());
        salva_valori(&conn, Entita::Lavorazione, "lavoro-1", &v).unwrap();
        assert_eq!(valori(&conn, "lavoro-1").unwrap()[&numero.id], "1250.5");

        elimina_valori(&conn, "lavoro-1").unwrap();
        assert!(valori(&conn, "lavoro-1").unwrap().is_empty());
    }
}
