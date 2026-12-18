//! Agenda (docs §3.1 "Agenda", §4.6): gli impegni, e la lettura di un periodo con insieme
//! impegni, consegne delle lavorazioni e attività con scadenza.
//!
//! Gli orari sono quelli locali del PC ("2026-12-18T09:30"). Un impegno di tutto il giorno va dalla
//! mezzanotte del primo giorno alla mezzanotte del giorno dopo l'ultimo.

use chrono::{Duration, NaiveDate, NaiveDateTime};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use super::accesso::Sessione;
use super::attivita::{self, Attivita};
use super::clienti::nome_contatto;
use super::elenchi::Fase;
use super::lavorazioni::{self, FORMATO_DATA, VoceBreve};
use super::registro::registra;
use super::testo;
use super::{adesso_utc, nuovo_id};
use crate::errore::{Errore, Risultato};

const FORMATO_ORA: &str = "%Y-%m-%dT%H:%M";
const GIORNI_MASSIMI_IMPEGNO: i64 = 31;
const GIORNI_MASSIMI_PERIODO: i64 = 62;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Impegno {
    pub id: String,
    pub tipo_id: String,
    pub titolo: String,
    pub inizio: String,
    pub fine: String,
    pub tutto_il_giorno: bool,
    pub cliente_id: Option<String>,
    pub cliente: Option<String>,
    pub contatto_id: Option<String>,
    pub contatto: Option<String>,
    pub lavorazione_id: Option<String>,
    pub lavorazione: Option<String>,
    pub luogo: String,
    pub descrizione: String,
    pub fatto: bool,
    pub creato_da: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DatiImpegno {
    pub tipo_id: String,
    pub titolo: String,
    pub inizio: String,
    pub fine: String,
    pub tutto_il_giorno: bool,
    pub cliente_id: Option<String>,
    pub contatto_id: Option<String>,
    pub lavorazione_id: Option<String>,
    pub luogo: String,
    pub descrizione: String,
}

/// Una consegna nell'agenda: la scadenza di una lavorazione aperta.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Consegna {
    pub lavorazione_id: String,
    pub codice: String,
    pub cliente: String,
    pub paziente: Option<String>,
    pub consegna_il: String,
    pub consegna_ora: Option<String>,
    pub stato_id: String,
    pub fase: Fase,
    pub voci: Vec<VoceBreve>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Periodo {
    pub impegni: Vec<Impegno>,
    pub consegne: Vec<Consegna>,
    /// Attività, ritiri e tappe con scadenza nel periodo.
    pub attivita: Vec<Attivita>,
}

/* ------------------------------------------------------------------ Lettura */

const SELEZIONE: &str = "SELECT e.id, e.event_type_id, e.title, e.starts_at, e.ends_at, e.all_day, e.client_id, c.name, e.contact_id,
        k.title, k.first_name, k.last_name, e.job_id, j.code, e.location, e.description, e.done, u.display_name
    FROM events e
    LEFT JOIN clients c ON c.id = e.client_id
    LEFT JOIN client_contacts k ON k.id = e.contact_id
    LEFT JOIN jobs j ON j.id = e.job_id
    LEFT JOIN users u ON u.id = e.created_by";

fn da_riga(r: &Row) -> rusqlite::Result<Impegno> {
    let contatto = match r.get::<_, Option<String>>(9)? {
        Some(titolo) => Some(nome_contatto(&titolo, &r.get::<_, String>(10)?, &r.get::<_, String>(11)?)),
        None => None,
    };
    Ok(Impegno {
        id: r.get(0)?,
        tipo_id: r.get(1)?,
        titolo: r.get(2)?,
        inizio: r.get(3)?,
        fine: r.get(4)?,
        tutto_il_giorno: r.get(5)?,
        cliente_id: r.get(6)?,
        cliente: r.get(7)?,
        contatto_id: r.get(8)?,
        contatto,
        lavorazione_id: r.get(12)?,
        lavorazione: r.get(13)?,
        luogo: r.get(14)?,
        descrizione: r.get(15)?,
        fatto: r.get(16)?,
        creato_da: r.get(17)?,
    })
}

pub fn impegno(conn: &Connection, id: &str) -> Risultato<Impegno> {
    conn.query_row(&format!("{SELEZIONE} WHERE e.id = ?1"), [id], da_riga)
        .optional()?
        .ok_or_else(|| Errore::dominio("IMPEGNO_NON_TROVATO", "Questo impegno non esiste più."))
}

fn controlla_periodo(da: NaiveDate, a: NaiveDate) -> Risultato<()> {
    if a < da || (a - da).num_days() > GIORNI_MASSIMI_PERIODO {
        return Err(Errore::Interno(format!("periodo non valido: {da} – {a}")));
    }
    Ok(())
}

/// Impegni che toccano i giorni da `da` ad `a` compresi.
pub fn impegni(conn: &Connection, da: NaiveDate, a: NaiveDate) -> Risultato<Vec<Impegno>> {
    controlla_periodo(da, a)?;
    let inizio = da.format("%Y-%m-%dT00:00").to_string();
    let fine = (a + Duration::days(1)).format("%Y-%m-%dT00:00").to_string();
    let mut st = conn.prepare(&format!("{SELEZIONE} WHERE e.starts_at < ?2 AND e.ends_at > ?1 ORDER BY e.starts_at, e.id"))?;
    let v = st.query_map(params![inizio, fine], da_riga)?.collect::<rusqlite::Result<_>>()?;
    Ok(v)
}

/// Le consegne delle lavorazioni aperte (sospese escluse) tra `da` e `a`, comprese quelle già passate
/// se il periodo le include: in agenda si vede anche ciò che è in ritardo.
pub fn consegne(conn: &Connection, da: NaiveDate, a: NaiveDate) -> Risultato<Vec<Consegna>> {
    controlla_periodo(da, a)?;
    let mut st = conn.prepare(
        "SELECT j.id, j.code, c.name, p.first_name, p.last_name, j.due_on, j.due_time, j.status_id, s.phase
         FROM jobs j JOIN job_statuses s ON s.id = j.status_id JOIN clients c ON c.id = j.client_id
         LEFT JOIN patients p ON p.id = j.patient_id
         WHERE j.due_on BETWEEN ?1 AND ?2 AND s.phase IN ('to_start', 'in_progress', 'try_in', 'external', 'ready')
         ORDER BY j.due_on, j.due_time IS NULL, j.due_time, j.code",
    )?;
    let righe = st.query_map(params![da.format(FORMATO_DATA).to_string(), a.format(FORMATO_DATA).to_string()], |r| {
        let paziente = match r.get::<_, Option<String>>(3)? {
            Some(nome) => Some(format!("{} {}", nome, r.get::<_, String>(4)?).trim().to_string()),
            None => None,
        };
        Ok(Consegna {
            lavorazione_id: r.get(0)?,
            codice: r.get(1)?,
            cliente: r.get(2)?,
            paziente,
            consegna_il: r.get(5)?,
            consegna_ora: r.get(6)?,
            stato_id: r.get(7)?,
            fase: Fase::da_db(&r.get::<_, String>(8)?),
            voci: Vec::new(),
        })
    })?;
    let mut v = Vec::new();
    for c in righe {
        let mut c = c?;
        c.voci = lavorazioni::voci(conn, &c.lavorazione_id, false)?
            .into_iter()
            .map(|x| VoceBreve { tipologia_id: x.tipologia_id, elementi: x.elementi, arcata: x.arcata })
            .collect();
        v.push(c);
    }
    Ok(v)
}

/// Tutto ciò che l'agenda mostra in un periodo, in una sola lettura.
pub fn periodo(conn: &Connection, da: NaiveDate, a: NaiveDate) -> Risultato<Periodo> {
    controlla_periodo(da, a)?;
    let mut st = conn.prepare(&format!(
        "{} WHERE t.due_on BETWEEN ?1 AND ?2 ORDER BY t.due_on, t.due_time IS NULL, t.due_time, t.created_at",
        attivita::SELEZIONE
    ))?;
    let attivita = st
        .query_map(params![da.format(FORMATO_DATA).to_string(), a.format(FORMATO_DATA).to_string()], attivita::da_riga)?
        .collect::<rusqlite::Result<_>>()?;
    Ok(Periodo { impegni: impegni(conn, da, a)?, consegne: consegne(conn, da, a)?, attivita })
}

/* ------------------------------------------------------------------ Scrittura */

fn istante(valore: &str, codice: &'static str, nome: &str) -> Risultato<NaiveDateTime> {
    let v = valore.trim();
    NaiveDateTime::parse_from_str(v, FORMATO_ORA)
        .or_else(|_| NaiveDate::parse_from_str(v, FORMATO_DATA).map(|d| d.and_hms_opt(0, 0, 0).unwrap_or_default()))
        .map_err(|_| Errore::dominio(codice, format!("{nome}: data o ora non valida.")))
}

/// Inizio e fine controllati; per tutto il giorno, da mezzanotte a mezzanotte (fine esclusa).
fn orario(inizio: &str, fine: &str, tutto_il_giorno: bool) -> Risultato<(String, String)> {
    let mut i = istante(inizio, "INIZIO", "Inizio")?;
    let mut f = istante(fine, "FINE", "Fine")?;
    if tutto_il_giorno {
        i = i.date().and_hms_opt(0, 0, 0).unwrap_or(i);
        f = f.date().and_hms_opt(0, 0, 0).unwrap_or(f);
        if f <= i {
            f = i + Duration::days(1);
        }
    }
    if f <= i {
        return Err(Errore::dominio("FINE", "L'ora di fine deve seguire quella di inizio."));
    }
    if f - i > Duration::days(GIORNI_MASSIMI_IMPEGNO) {
        return Err(Errore::dominio("FINE", "Un impegno può durare al massimo un mese."));
    }
    Ok((i.format(FORMATO_ORA).to_string(), f.format(FORMATO_ORA).to_string()))
}

fn facoltativo(v: &Option<String>) -> Option<&str> {
    v.as_deref().map(str::trim).filter(|s| !s.is_empty())
}

pub fn salva(conn: &Connection, id: Option<&str>, d: &DatiImpegno, autore: &Sessione) -> Risultato<Impegno> {
    let tipo_prima: Option<String> = match id {
        Some(id) => Some(
            conn.query_row("SELECT event_type_id FROM events WHERE id = ?1", [id], |r| r.get(0))
                .optional()?
                .ok_or_else(|| Errore::dominio("IMPEGNO_NON_TROVATO", "Questo impegno non esiste più."))?,
        ),
        None => None,
    };
    let tipo = d.tipo_id.trim();
    let attivo: bool = conn
        .query_row("SELECT active FROM event_types WHERE id = ?1", [tipo], |r| r.get(0))
        .optional()?
        .ok_or_else(|| Errore::dominio("TIPO", "Scegli il tipo di impegno."))?;
    if !attivo && tipo_prima.as_deref() != Some(tipo) {
        return Err(Errore::dominio("TIPO", "Questo tipo di impegno non è più in uso."));
    }
    let titolo = testo::riga(&d.titolo, 200, "TITOLO", "Titolo")?;
    if titolo.is_empty() {
        return Err(Errore::dominio("TITOLO", "Scrivi un titolo."));
    }
    let (inizio, fine) = orario(&d.inizio, &d.fine, d.tutto_il_giorno)?;

    let lavorazione = match facoltativo(&d.lavorazione_id) {
        Some(j) => Some(
            conn.query_row("SELECT id, client_id FROM jobs WHERE id = ?1", [j], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
                .optional()?
                .ok_or_else(|| Errore::dominio("LAVORAZIONE", "La lavorazione scelta non esiste più."))?,
        ),
        None => None,
    };
    let cliente = match (facoltativo(&d.cliente_id), &lavorazione) {
        (Some(c), Some((_, cl))) if c != cl => return Err(Errore::dominio("LAVORAZIONE", "La lavorazione scelta non è di questo cliente.")),
        (Some(c), _) => Some(c.to_string()),
        (None, Some((_, cl))) => Some(cl.clone()),
        (None, None) => None,
    };
    if let Some(c) = &cliente {
        let esiste: bool = conn.query_row("SELECT EXISTS (SELECT 1 FROM clients WHERE id = ?1)", [c], |r| r.get(0))?;
        if !esiste {
            return Err(Errore::dominio("CLIENTE", "Il cliente scelto non esiste più."));
        }
    }
    let contatto = match facoltativo(&d.contatto_id) {
        Some(k) => {
            let del_cliente: Option<String> = conn.query_row("SELECT client_id FROM client_contacts WHERE id = ?1", [k], |r| r.get(0)).optional()?;
            if del_cliente.is_none() || del_cliente.as_deref() != cliente.as_deref() {
                return Err(Errore::dominio("CONTATTO", "Il contatto scelto non è di questo cliente."));
            }
            Some(k.to_string())
        }
        None => None,
    };
    let luogo = testo::riga(&d.luogo, 120, "LUOGO", "Luogo")?;
    let descrizione = testo::paragrafo(&d.descrizione, 1000, "DESCRIZIONE", "Descrizione")?;
    let adesso = adesso_utc();

    let id = match id {
        Some(id) => {
            conn.execute(
                "UPDATE events SET event_type_id = ?2, title = ?3, starts_at = ?4, ends_at = ?5, all_day = ?6, client_id = ?7, contact_id = ?8,
                        job_id = ?9, location = ?10, description = ?11, updated_at = ?12, updated_by = ?13
                 WHERE id = ?1",
                params![id, tipo, titolo, inizio, fine, d.tutto_il_giorno, cliente, contatto, lavorazione.as_ref().map(|l| &l.0), luogo, descrizione, adesso, autore.utente.id],
            )?;
            registra(conn, Some(&autore.utente.id), "impegno_modificato", Some("events"), Some(id), None)?;
            id.to_string()
        }
        None => {
            let id = nuovo_id();
            conn.execute(
                "INSERT INTO events (id, event_type_id, title, starts_at, ends_at, all_day, client_id, contact_id, job_id, location, description,
                                     created_at, updated_at, created_by, updated_by)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12, ?13, ?13)",
                params![id, tipo, titolo, inizio, fine, d.tutto_il_giorno, cliente, contatto, lavorazione.as_ref().map(|l| &l.0), luogo, descrizione, adesso, autore.utente.id],
            )?;
            registra(conn, Some(&autore.utente.id), "impegno_creato", Some("events"), Some(&id), None)?;
            id
        }
    };
    impegno(conn, &id)
}

/// Spostato o allungato trascinandolo nell'agenda.
pub fn sposta(conn: &Connection, id: &str, inizio: &str, fine: &str, tutto_il_giorno: bool, autore: &Sessione) -> Risultato<Impegno> {
    impegno(conn, id)?;
    let (inizio, fine) = orario(inizio, fine, tutto_il_giorno)?;
    conn.execute(
        "UPDATE events SET starts_at = ?2, ends_at = ?3, all_day = ?4, updated_at = ?5, updated_by = ?6 WHERE id = ?1",
        params![id, inizio, fine, tutto_il_giorno, adesso_utc(), autore.utente.id],
    )?;
    registra(conn, Some(&autore.utente.id), "impegno_spostato", Some("events"), Some(id), None)?;
    impegno(conn, id)
}

pub fn completa(conn: &Connection, id: &str, fatto: bool, autore: &Sessione) -> Risultato<Impegno> {
    impegno(conn, id)?;
    conn.execute("UPDATE events SET done = ?2, updated_at = ?3, updated_by = ?4 WHERE id = ?1", params![id, fatto, adesso_utc(), autore.utente.id])?;
    impegno(conn, id)
}

pub fn elimina(conn: &Connection, id: &str, autore: &Sessione) -> Risultato<()> {
    impegno(conn, id)?;
    conn.execute("DELETE FROM events WHERE id = ?1", [id])?;
    registra(conn, Some(&autore.utente.id), "impegno_eliminato", Some("events"), Some(id), None)?;
    Ok(())
}

/* ------------------------------------------------------------------ Test */

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::attivita::{DatiAttivita, TIPO_RITIRO};
    use crate::services::clienti::test::sessioni;
    use crate::services::lavorazioni::test::{lavoro, studio};

    fn giorno(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, FORMATO_DATA).unwrap()
    }

    fn appuntamento(inizio: &str, fine: &str) -> DatiImpegno {
        DatiImpegno { tipo_id: "ti-dentista".into(), titolo: "Scelta del colore".into(), inizio: inizio.into(), fine: fine.into(), ..Default::default() }
    }

    #[test]
    fn crea_sposta_e_controlla() {
        let conn = in_memoria();
        let (t, _) = sessioni(&conn);
        let (c, k) = studio(&conn, &t, "Studio Rossi");
        let (c2, _) = studio(&conn, &t, "Studio Verdi");
        let a = salva(&conn, None, &DatiImpegno { cliente_id: Some(c.clone()), contatto_id: Some(k.clone()), ..appuntamento("2026-12-21T09:30", "2026-12-21T10:00") }, &t).unwrap();
        assert_eq!((a.inizio.as_str(), a.contatto.as_deref(), a.creato_da.as_deref()), ("2026-12-21T09:30", Some("Dott. Anna Verdi"), Some("Christian")));

        let prova = |d: DatiImpegno| salva(&conn, None, &d, &t).unwrap_err().codice();
        assert_eq!(prova(appuntamento("2026-12-21T10:00", "2026-12-21T09:00")), "FINE");
        assert_eq!(prova(appuntamento("2026-12-21T10:00", "2027-03-01T09:00")), "FINE");
        assert_eq!(prova(appuntamento("ieri", "2026-12-21T09:00")), "INIZIO");
        assert_eq!(prova(DatiImpegno { titolo: " ".into(), ..appuntamento("2026-12-21T09:00", "2026-12-21T10:00") }), "TITOLO");
        assert_eq!(prova(DatiImpegno { tipo_id: "x".into(), ..appuntamento("2026-12-21T09:00", "2026-12-21T10:00") }), "TIPO");
        assert_eq!(prova(DatiImpegno { cliente_id: Some(c2), contatto_id: Some(k), ..appuntamento("2026-12-21T09:00", "2026-12-21T10:00") }), "CONTATTO");

        // Tutto il giorno: da mezzanotte a mezzanotte del giorno dopo.
        let ferie = salva(&conn, None, &DatiImpegno { tutto_il_giorno: true, ..appuntamento("2026-12-24", "2026-12-24") }, &t).unwrap();
        assert_eq!((ferie.inizio.as_str(), ferie.fine.as_str()), ("2026-12-24T00:00", "2026-12-25T00:00"));

        let spostato = sposta(&conn, &a.id, "2026-12-22T15:00", "2026-12-22T16:30", false, &t).unwrap();
        assert_eq!((spostato.inizio.as_str(), spostato.fine.as_str()), ("2026-12-22T15:00", "2026-12-22T16:30"));
        assert!(completa(&conn, &a.id, true, &t).unwrap().fatto);

        assert_eq!(impegni(&conn, giorno("2026-12-21"), giorno("2026-12-21")).unwrap().len(), 0);
        assert_eq!(impegni(&conn, giorno("2026-12-22"), giorno("2026-12-24")).unwrap().len(), 2);
        assert_eq!(impegni(&conn, giorno("2026-12-25"), giorno("2026-12-31")).unwrap().len(), 0);
        assert!(impegni(&conn, giorno("2026-12-25"), giorno("2027-06-01")).is_err());
        elimina(&conn, &a.id, &t).unwrap();
        assert_eq!(impegno(&conn, &a.id).unwrap_err().codice(), "IMPEGNO_NON_TROVATO");
    }

    #[test]
    fn periodo_con_consegne_e_attivita() {
        let conn = in_memoria();
        let (t, _) = sessioni(&conn);
        let (c, k) = studio(&conn, &t, "Studio Rossi");
        lavorazioni::salva(&conn, None, &lavoro(&c, Some(&k)), &t).unwrap();
        attivita::salva(&conn, None, &DatiAttivita { tipo_id: TIPO_RITIRO.into(), scadenza: Some("2026-12-22".into()), cliente_id: Some(c), ..Default::default() }, &t).unwrap();
        attivita::salva(&conn, None, &DatiAttivita { tipo_id: "ta-altro".into(), titolo: "Senza data".into(), ..Default::default() }, &t).unwrap();
        let p = periodo(&conn, giorno("2026-12-21"), giorno("2026-12-27")).unwrap();
        assert_eq!((p.consegne.len(), p.attivita.len(), p.impegni.len()), (1, 1, 0));
        assert_eq!((p.consegne[0].consegna_ora.as_deref(), p.consegne[0].paziente.as_deref()), (Some("12:00"), Some("Maria Bianchi")));
        assert_eq!(periodo(&conn, giorno("2026-12-24"), giorno("2026-12-27")).unwrap().consegne.len(), 0);
    }
}
