//! Ricerca globale (docs §3.1 "Ricerca globale"): lavorazioni (anche per codice), clienti, dentisti e
//! contatti, pazienti, appuntamenti e attività, mentre si scrive.
//!
//! Il testo si confronta parola per parola con `normalizza()` (registrata in `db::registra_funzioni`):
//! maiuscole, accenti e punteggiatura non contano, e ogni parola deve comparire.

use rusqlite::{Connection, Row, params_from_iter};
use serde::Serialize;

use super::clienti::nome_contatto;
use super::elenchi::Fase;
use super::testo::normalizza;
use crate::errore::Risultato;

/// Oltre queste parole il resto del testo si ignora: bastano a restringere.
const PAROLE_MASSIME: usize = 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Tipo {
    Lavorazione,
    Cliente,
    Contatto,
    Paziente,
    Impegno,
    Attivita,
}

/// Un risultato: cosa mostrare e dove portare.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Trovato {
    pub tipo: Tipo,
    pub id: String,
    pub titolo: String,
    pub dettaglio: String,
    /// Il cliente a cui appartiene (contatti, pazienti, lavorazioni, attività).
    pub cliente_id: Option<String>,
    /// La lavorazione da aprire: per un paziente è la più recente.
    pub lavorazione_id: Option<String>,
    /// Lavorazioni: lo stato; impegni e attività: il giorno (2026-12-18).
    pub stato_id: Option<String>,
    pub giorno: Option<String>,
    /// Lavorazione consegnata o annullata, cliente archiviato, attività fatta, contatto disattivato.
    pub chiuso: bool,
    /// Attività: il tipo di tappa del giro, se lo è.
    pub tappa: Option<String>,
}

/// Le parole da cercare, già normalizzate. Testo troppo corto: nessuna ricerca.
fn parole(testo: &str) -> Vec<String> {
    let n = normalizza(testo);
    if n.chars().count() < 2 {
        return Vec::new();
    }
    n.split(' ').take(PAROLE_MASSIME).map(String::from).collect()
}

/// `instr(t, ?1) > 0 AND instr(t, ?2) > 0 …`: ogni parola compare nel testo normalizzato `t`.
fn condizione(quante: usize) -> String {
    (1..=quante).map(|i| format!("instr(t, ?{i}) > 0")).collect::<Vec<_>>().join(" AND ")
}

fn cerca_in<T>(
    conn: &Connection,
    parole: &[String],
    sql: &str,
    riga: impl FnMut(&Row) -> rusqlite::Result<T>,
) -> Risultato<Vec<T>> {
    let sql = sql.replace("{CONDIZIONE}", &condizione(parole.len()));
    let mut st = conn.prepare(&sql)?;
    let v = st.query_map(params_from_iter(parole.iter()), riga)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

fn persona(nome: Option<String>, cognome: Option<String>) -> Option<String> {
    let p = format!("{} {}", nome.unwrap_or_default(), cognome.unwrap_or_default()).trim().to_string();
    (!p.is_empty()).then_some(p)
}

pub fn cerca(conn: &Connection, testo: &str) -> Risultato<Vec<Trovato>> {
    let parole = parole(testo);
    if parole.is_empty() {
        return Ok(Vec::new());
    }
    let mut r = Vec::new();

    // Lavorazioni: codice, studio, paziente, dentista, descrizione e tipi di lavoro.
    // Prima le aperte (la consegna più vicina in cima), poi le altre (le più recenti in cima).
    r.extend(cerca_in(
        conn,
        &parole,
        "SELECT id, code, client_id, cliente, nome, cognome, due_on, status_id, phase FROM (
           SELECT j.id, j.code, j.client_id, c.name AS cliente, p.first_name AS nome, p.last_name AS cognome, j.due_on,
                  j.status_id, s.phase,
                  normalizza(j.code || ' ' || c.name || ' ' || coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')
                    || ' ' || coalesce(k.first_name, '') || ' ' || coalesce(k.last_name, '') || ' ' || j.description || ' '
                    || coalesce((SELECT group_concat(t.name, ' ') FROM job_items i JOIN job_types t ON t.id = i.job_type_id
                                 WHERE i.job_id = j.id), '')) AS t
           FROM jobs j JOIN clients c ON c.id = j.client_id JOIN job_statuses s ON s.id = j.status_id
           LEFT JOIN patients p ON p.id = j.patient_id LEFT JOIN client_contacts k ON k.id = j.prescriber_id)
         WHERE {CONDIZIONE}
         ORDER BY phase IN ('delivered', 'cancelled'),
                  CASE WHEN phase IN ('delivered', 'cancelled') THEN 0 ELSE julianday(due_on) END, due_on DESC, code DESC
         LIMIT 8",
        |x| {
            let fase = Fase::da_db(&x.get::<_, String>(8)?);
            let cliente: String = x.get(3)?;
            let paziente = persona(x.get(4)?, x.get(5)?);
            Ok(Trovato {
                tipo: Tipo::Lavorazione,
                id: x.get(0)?,
                titolo: match &paziente {
                    Some(p) => format!("{} · {p}", x.get::<_, String>(1)?),
                    None => x.get(1)?,
                },
                dettaglio: cliente,
                cliente_id: x.get(2)?,
                lavorazione_id: x.get(0)?,
                stato_id: x.get(7)?,
                giorno: x.get(6)?,
                chiuso: matches!(fase, Fase::Consegnata | Fase::Annullata),
                tappa: None,
            })
        },
    )?);

    // Clienti: nome e località.
    r.extend(cerca_in(
        conn,
        &parole,
        "SELECT id, name, city, province, archived FROM (
           SELECT id, name, city, province, archived_at IS NOT NULL AS archived,
                  normalizza(name || ' ' || city || ' ' || province) AS t FROM clients)
         WHERE {CONDIZIONE} ORDER BY archived, name COLLATE NOCASE LIMIT 5",
        |x| {
            let citta: String = x.get(2)?;
            let provincia: String = x.get(3)?;
            Ok(Trovato {
                tipo: Tipo::Cliente,
                id: x.get(0)?,
                titolo: x.get(1)?,
                dettaglio: if provincia.is_empty() { citta } else { format!("{citta} ({provincia})") },
                cliente_id: x.get(0)?,
                lavorazione_id: None,
                stato_id: None,
                giorno: None,
                chiuso: x.get(4)?,
                tappa: None,
            })
        },
    )?);

    // Dentisti e altri contatti: solo il nome della persona (cercando lo studio si trova lo studio).
    r.extend(cerca_in(
        conn,
        &parole,
        "SELECT id, client_id, title, first_name, last_name, role, cliente, active FROM (
           SELECT k.id, k.client_id, k.title, k.first_name, k.last_name, k.role, c.name AS cliente, k.active,
                  normalizza(k.title || ' ' || k.first_name || ' ' || k.last_name) AS t
           FROM client_contacts k JOIN clients c ON c.id = k.client_id)
         WHERE {CONDIZIONE} ORDER BY active DESC, role <> 'dentist', last_name COLLATE NOCASE LIMIT 5",
        |x| {
            let ruolo: String = x.get(5)?;
            let cliente: String = x.get(6)?;
            Ok(Trovato {
                tipo: Tipo::Contatto,
                id: x.get(0)?,
                titolo: nome_contatto(&x.get::<_, String>(2)?, &x.get::<_, String>(3)?, &x.get::<_, String>(4)?),
                dettaglio: match ruolo.as_str() {
                    "dentist" => cliente,
                    "secretary" => format!("Segreteria · {cliente}"),
                    "admin" => format!("Amministrazione · {cliente}"),
                    _ => format!("Contatto · {cliente}"),
                },
                cliente_id: x.get(1)?,
                lavorazione_id: None,
                stato_id: None,
                giorno: None,
                chiuso: !x.get::<_, bool>(7)?,
                tappa: None,
            })
        },
    )?);

    // Pazienti: nome e cognome; si apre la lavorazione più recente.
    r.extend(cerca_in(
        conn,
        &parole,
        "SELECT id, client_id, first_name, last_name, cliente, lavorazione, codice FROM (
           SELECT p.id, p.client_id, p.first_name, p.last_name, c.name AS cliente,
                  (SELECT j.id FROM jobs j WHERE j.patient_id = p.id ORDER BY j.received_on DESC, j.code DESC LIMIT 1) AS lavorazione,
                  (SELECT j.code FROM jobs j WHERE j.patient_id = p.id ORDER BY j.received_on DESC, j.code DESC LIMIT 1) AS codice,
                  normalizza(p.first_name || ' ' || p.last_name) AS t
           FROM patients p JOIN clients c ON c.id = p.client_id WHERE p.anonymized_at IS NULL)
         WHERE {CONDIZIONE} ORDER BY last_name COLLATE NOCASE, first_name COLLATE NOCASE LIMIT 5",
        |x| {
            let cliente: String = x.get(4)?;
            let codice: Option<String> = x.get(6)?;
            Ok(Trovato {
                tipo: Tipo::Paziente,
                id: x.get(0)?,
                titolo: persona(x.get(2)?, x.get(3)?).unwrap_or_default(),
                dettaglio: match codice {
                    Some(c) => format!("{cliente} · ultima lavorazione {c}"),
                    None => cliente,
                },
                cliente_id: x.get(1)?,
                lavorazione_id: x.get(5)?,
                stato_id: None,
                giorno: None,
                chiuso: false,
                tappa: None,
            })
        },
    )?);

    // Appuntamenti: titolo e luogo; i più vicini a oggi in cima.
    r.extend(cerca_in(
        conn,
        &parole,
        "SELECT id, title, starts_at, all_day, location, cliente, client_id, done FROM (
           SELECT e.id, e.title, e.starts_at, e.all_day, e.location, c.name AS cliente, e.client_id, e.done,
                  normalizza(e.title || ' ' || e.location || ' ' || coalesce(c.name, '')) AS t
           FROM events e LEFT JOIN clients c ON c.id = e.client_id)
         WHERE {CONDIZIONE} ORDER BY abs(julianday(starts_at) - julianday('now', 'localtime')) LIMIT 4",
        |x| {
            let inizio: String = x.get(2)?;
            let luogo: String = x.get(4)?;
            let cliente: Option<String> = x.get(5)?;
            let ora = if x.get::<_, bool>(3)? { String::new() } else { inizio.get(11..16).unwrap_or_default().to_string() };
            Ok(Trovato {
                tipo: Tipo::Impegno,
                id: x.get(0)?,
                titolo: x.get(1)?,
                dettaglio: [Some(ora).filter(|o| !o.is_empty()), cliente, Some(luogo).filter(|l| !l.is_empty())]
                    .into_iter()
                    .flatten()
                    .collect::<Vec<_>>()
                    .join(" · "),
                cliente_id: x.get(6)?,
                lavorazione_id: None,
                stato_id: None,
                giorno: inizio.get(..10).map(String::from),
                chiuso: x.get(7)?,
                tappa: None,
            })
        },
    )?);

    // Attività, ritiri e altre tappe: titolo, note e cliente; prima quelle da fare.
    r.extend(cerca_in(
        conn,
        &parole,
        "SELECT id, title, due_on, cliente, client_id, job_id, completed, route_kind FROM (
           SELECT a.id, a.title, a.due_on, c.name AS cliente, a.client_id, a.job_id, a.completed_at IS NOT NULL AS completed,
                  y.route_kind, normalizza(a.title || ' ' || a.notes || ' ' || coalesce(c.name, '')) AS t
           FROM tasks a JOIN activity_types y ON y.id = a.activity_type_id LEFT JOIN clients c ON c.id = a.client_id)
         WHERE {CONDIZIONE} ORDER BY completed, due_on IS NULL, due_on DESC LIMIT 4",
        |x| {
            let route: Option<String> = x.get(7)?;
            Ok(Trovato {
                tipo: Tipo::Attivita,
                id: x.get(0)?,
                titolo: x.get(1)?,
                dettaglio: x.get::<_, Option<String>>(3)?.unwrap_or_default(),
                cliente_id: x.get(4)?,
                lavorazione_id: x.get(5)?,
                stato_id: None,
                giorno: x.get(2)?,
                chiuso: x.get(6)?,
                tappa: route.map(|r| if r == "pickup" { "ritiro".to_string() } else { "tappa".to_string() }),
            })
        },
    )?);

    Ok(r)
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::clienti::test::sessioni;
    use crate::services::clienti::{self, DatiCliente};
    use crate::services::lavorazioni::test::{lavoro, studio};
    use crate::services::lavorazioni::{self, DatiCambioStato};
    use crate::services::pazienti::DatiPaziente;

    fn titoli(conn: &Connection, testo: &str) -> Vec<(Tipo, String)> {
        cerca(conn, testo).unwrap().into_iter().map(|t| (t.tipo, t.titolo)).collect()
    }

    #[test]
    fn senza_accenti_ne_maiuscole_e_per_parole() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        let (c, k) = studio(&conn, &titolare, "Studio Dentistico Niccolò");
        clienti::salva(&conn, None, &DatiCliente { nome: "Studio Bianchi".into(), citta: "Forlì".into(), ..Default::default() }, &titolare).unwrap();
        let l = lavorazioni::salva(
            &conn,
            None,
            &lavorazioni::DatiLavorazione {
                nuovo_paziente: Some(DatiPaziente { nome: "José".into(), cognome: "D'Amico".into(), sesso: None }),
                descrizione: "Corona su impianto".into(),
                ..lavoro(&c, Some(&k))
            },
            &titolare,
        )
        .unwrap();

        // Troppo corto: niente.
        assert!(cerca(&conn, "a").unwrap().is_empty());
        // Accenti, maiuscole e apostrofi non contano.
        assert_eq!(titoli(&conn, "NICCOLO"), vec![
            (Tipo::Lavorazione, format!("{} · José D'Amico", l.codice)),
            (Tipo::Cliente, "Studio Dentistico Niccolò".into()),
        ]);
        assert_eq!(titoli(&conn, "forli").len(), 1);
        assert!(titoli(&conn, "damico").is_empty(), "le parole restano separate: d amico");
        assert_eq!(titoli(&conn, "jose amico"), vec![
            (Tipo::Lavorazione, format!("{} · José D'Amico", l.codice)),
            (Tipo::Paziente, "José D'Amico".into()),
        ]);
        // Il codice, anche solo il numero; il tipo di lavoro; il dentista (che compare anche come contatto).
        assert_eq!(titoli(&conn, &l.codice).len(), 1);
        assert_eq!(titoli(&conn, "0001")[0].0, Tipo::Lavorazione);
        assert_eq!(titoli(&conn, "corona impianto").len(), 1);
        assert_eq!(titoli(&conn, "anna verdi"), vec![
            (Tipo::Lavorazione, format!("{} · José D'Amico", l.codice)),
            (Tipo::Contatto, "Dott. Anna Verdi".into()),
        ]);
        // Ogni parola deve comparire.
        assert!(titoli(&conn, "jose bianchi").is_empty());

        // Il paziente porta all'ultima lavorazione; le consegnate scendono sotto le aperte.
        let p = cerca(&conn, "jose").unwrap().into_iter().find(|t| t.tipo == Tipo::Paziente).unwrap();
        assert_eq!(p.lavorazione_id.as_deref(), Some(l.id.as_str()));
        let altra = lavorazioni::salva(&conn, None, &lavoro(&c, Some(&k)), &titolare).unwrap();
        lavorazioni::cambia_stato(
            &conn,
            &l.id,
            &DatiCambioStato { stato_id: "st-consegnata".into(), ..Default::default() },
            &titolare,
            chrono::Local::now().date_naive(),
        )
        .unwrap();
        let trovate: Vec<_> = cerca(&conn, "niccolo").unwrap().into_iter().filter(|t| t.tipo == Tipo::Lavorazione).collect();
        assert_eq!(trovate.iter().map(|t| (t.id.as_str(), t.chiuso)).collect::<Vec<_>>(), vec![(altra.id.as_str(), false), (l.id.as_str(), true)]);
    }
}
