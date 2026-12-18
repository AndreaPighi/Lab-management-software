//! Attività e promemoria, ritiri e altre tappe del giro (docs §3.1, §4.1, §4.7).
//!
//! Un'attività può essere collegata a un cliente, a un dentista e a una lavorazione, oppure no.
//! I tipi con `route_kind` sono tappe del giro: il **ritiro** (quando il dentista chiama) e
//! l'**altra tappa** (es. passare dal laboratorio esterno). Le consegne non sono attività:
//! si ricavano dalle lavorazioni (vedi `giro`).
//!
//! Alcune attività nascono da sole da una lavorazione e restano allineate a lei:
//! sospesa → "Sollecitare" alla data indicata; affidata a un laboratorio esterno →
//! "Verificare il rientro" alla data prevista. Quando la lavorazione esce da quello stato,
//! l'attività ancora da fare sparisce.

use chrono::{NaiveDate, NaiveDateTime};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use super::accesso::Sessione;
use super::clienti::nome_contatto;
use super::elenchi::{self, Fase};
use super::lavorazioni::{FORMATO_DATA, data_facoltativa, ora};
use super::registro::registra;
use super::testo;
use super::{adesso_utc, nuovo_id};
use crate::errore::{Errore, Risultato};

#[cfg(test)]
pub const TIPO_RITIRO: &str = "ta-ritiro";
const TIPO_SOLLECITO: &str = "ta-sollecito";
const TIPO_CONTROLLO: &str = "ta-controllo";
/// Le attività completate restano visibili per due settimane, poi escono dagli elenchi.
const GIORNI_COMPLETATE: i64 = 14;

/// Tappa del giro: ritiro, consegna (ricavata dalla lavorazione) o altra tappa.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TipoTappa {
    Ritiro,
    Consegna,
    Tappa,
}

impl TipoTappa {
    fn da_db(v: Option<&str>) -> Option<Self> {
        match v {
            Some("pickup") => Some(Self::Ritiro),
            Some("stop") => Some(Self::Tappa),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TipoAttivita {
    pub id: String,
    pub nome: String,
    pub tono: String,
    pub tappa: Option<TipoTappa>,
    pub attivo: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TipoImpegno {
    pub id: String,
    pub nome: String,
    pub tono: String,
    pub attivo: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ElenchiAgenda {
    pub tipi_attivita: Vec<TipoAttivita>,
    pub tipi_impegno: Vec<TipoImpegno>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Attivita {
    pub id: String,
    pub tipo_id: String,
    pub tappa: Option<TipoTappa>,
    pub titolo: String,
    pub scadenza: Option<String>,
    pub ora: Option<String>,
    pub cliente_id: Option<String>,
    pub cliente: Option<String>,
    pub contatto_id: Option<String>,
    pub contatto: Option<String>,
    pub lavorazione_id: Option<String>,
    pub lavorazione: Option<String>,
    pub assegnata_a: Option<String>,
    pub assegnata_a_nome: Option<String>,
    pub priorita_id: String,
    pub promemoria: bool,
    pub note: String,
    /// Creata da una lavorazione sospesa o affidata all'esterno.
    pub automatica: bool,
    /// Ritiro per cui si è scelto di non registrare una lavorazione.
    pub senza_lavorazione: bool,
    /// Istante UTC.
    pub fatta_il: Option<String>,
    pub fatta_da: Option<String>,
    pub creata_il: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DatiAttivita {
    pub tipo_id: String,
    pub titolo: String,
    pub scadenza: Option<String>,
    pub ora: Option<String>,
    pub cliente_id: Option<String>,
    pub contatto_id: Option<String>,
    pub lavorazione_id: Option<String>,
    pub assegnata_a: Option<String>,
    pub priorita_id: Option<String>,
    pub promemoria: bool,
    pub note: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FiltroAttivita {
    pub cliente_id: Option<String>,
    pub lavorazione_id: Option<String>,
    /// Comprende anche ritiri e altre tappe (nella pagina Attività restano fuori: sono nel giro).
    pub tappe: bool,
}

/* ------------------------------------------------------------------ Elenchi */

pub fn elenchi(conn: &Connection) -> Risultato<ElenchiAgenda> {
    let mut st = conn.prepare("SELECT id, name, tone, route_kind, active FROM activity_types ORDER BY sort_order, name")?;
    let tipi_attivita = st
        .query_map([], |r| {
            Ok(TipoAttivita {
                id: r.get(0)?,
                nome: r.get(1)?,
                tono: r.get(2)?,
                tappa: TipoTappa::da_db(r.get::<_, Option<String>>(3)?.as_deref()),
                attivo: r.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    let mut st = conn.prepare("SELECT id, name, tone, active FROM event_types ORDER BY sort_order, name")?;
    let tipi_impegno = st
        .query_map([], |r| Ok(TipoImpegno { id: r.get(0)?, nome: r.get(1)?, tono: r.get(2)?, attivo: r.get(3)? }))?
        .collect::<rusqlite::Result<_>>()?;
    Ok(ElenchiAgenda { tipi_attivita, tipi_impegno })
}

/* ------------------------------------------------------------------ Lettura */

pub(crate) const SELEZIONE: &str = "SELECT t.id, t.activity_type_id, ty.route_kind, t.title, t.due_on, t.due_time, t.client_id, c.name,
        t.contact_id, k.title, k.first_name, k.last_name, t.job_id, j.code, t.assigned_to, ua.display_name, t.priority_id,
        t.remind, t.notes, t.origin IS NOT NULL, t.no_job, t.completed_at, uc.display_name, t.created_at
    FROM tasks t JOIN activity_types ty ON ty.id = t.activity_type_id
    LEFT JOIN clients c ON c.id = t.client_id
    LEFT JOIN client_contacts k ON k.id = t.contact_id
    LEFT JOIN jobs j ON j.id = t.job_id
    LEFT JOIN users ua ON ua.id = t.assigned_to
    LEFT JOIN users uc ON uc.id = t.completed_by";

pub(crate) fn da_riga(r: &Row) -> rusqlite::Result<Attivita> {
    let contatto = match r.get::<_, Option<String>>(9)? {
        Some(titolo) => Some(nome_contatto(&titolo, &r.get::<_, String>(10)?, &r.get::<_, String>(11)?)),
        None => None,
    };
    Ok(Attivita {
        id: r.get(0)?,
        tipo_id: r.get(1)?,
        tappa: TipoTappa::da_db(r.get::<_, Option<String>>(2)?.as_deref()),
        titolo: r.get(3)?,
        scadenza: r.get(4)?,
        ora: r.get(5)?,
        cliente_id: r.get(6)?,
        cliente: r.get(7)?,
        contatto_id: r.get(8)?,
        contatto,
        lavorazione_id: r.get(12)?,
        lavorazione: r.get(13)?,
        assegnata_a: r.get(14)?,
        assegnata_a_nome: r.get(15)?,
        priorita_id: r.get(16)?,
        promemoria: r.get(17)?,
        note: r.get(18)?,
        automatica: r.get(19)?,
        senza_lavorazione: r.get(20)?,
        fatta_il: r.get(21)?,
        fatta_da: r.get(22)?,
        creata_il: r.get(23)?,
    })
}

pub fn attivita(conn: &Connection, id: &str) -> Risultato<Attivita> {
    conn.query_row(&format!("{SELEZIONE} WHERE t.id = ?1"), [id], da_riga)
        .optional()?
        .ok_or_else(|| Errore::dominio("ATTIVITA_NON_TROVATA", "Questa attività non esiste più."))
}

/// Attività da fare e quelle completate negli ultimi 14 giorni, le più urgenti prima.
pub fn elenco(conn: &Connection, filtro: &FiltroAttivita, oggi: NaiveDate) -> Risultato<Vec<Attivita>> {
    let cliente = filtro.cliente_id.as_deref().filter(|s| !s.is_empty());
    let lavorazione = filtro.lavorazione_id.as_deref().filter(|s| !s.is_empty());
    let limite = (oggi - chrono::Duration::days(GIORNI_COMPLETATE)).format(FORMATO_DATA).to_string();
    let mut st = conn.prepare(&format!(
        "{SELEZIONE}
         WHERE (?1 IS NULL OR t.client_id = ?1) AND (?2 IS NULL OR t.job_id = ?2) AND (?3 OR ty.route_kind IS NULL)
           AND (t.completed_at IS NULL OR t.completed_at >= ?4)
         ORDER BY t.completed_at IS NOT NULL, t.due_on IS NULL, t.due_on, t.due_time IS NULL, t.due_time, t.created_at"
    ))?;
    let v = st.query_map(params![cliente, lavorazione, filtro.tappe, limite], da_riga)?.collect::<rusqlite::Result<_>>()?;
    Ok(v)
}

/// Quante attività (escluse le tappe del giro) sono scadute o da fare oggi, per chi è collegato
/// o per nessuno in particolare: il numero accanto ad "Attività" nel menu.
pub fn da_fare_entro(conn: &Connection, oggi: NaiveDate, utente: &str) -> Risultato<i64> {
    Ok(conn.query_row(
        "SELECT COUNT(*) FROM tasks t JOIN activity_types ty ON ty.id = t.activity_type_id
         WHERE t.completed_at IS NULL AND ty.route_kind IS NULL AND t.due_on <= ?1
           AND (t.assigned_to IS NULL OR t.assigned_to = ?2)",
        params![oggi.format(FORMATO_DATA).to_string(), utente],
        |r| r.get(0),
    )?)
}

/// Ritiri fatti per cui non è ancora stata registrata la lavorazione (§4.1).
pub fn ritiri_da_registrare(conn: &Connection) -> Risultato<Vec<Attivita>> {
    let mut st = conn.prepare(&format!(
        "{SELEZIONE} WHERE ty.route_kind = 'pickup' AND t.completed_at IS NOT NULL AND t.job_id IS NULL AND t.no_job = 0
         ORDER BY t.completed_at"
    ))?;
    let v = st.query_map([], da_riga)?.collect::<rusqlite::Result<_>>()?;
    Ok(v)
}

/* ------------------------------------------------------------------ Scrittura */

struct Esistente {
    tipo_id: String,
    origine: Option<String>,
    lavorazione_id: Option<String>,
    scadenza: Option<String>,
    ora: Option<String>,
}

fn esistente(conn: &Connection, id: &str) -> Risultato<Esistente> {
    conn.query_row("SELECT activity_type_id, origin, job_id, due_on, due_time FROM tasks WHERE id = ?1", [id], |r| {
        Ok(Esistente { tipo_id: r.get(0)?, origine: r.get(1)?, lavorazione_id: r.get(2)?, scadenza: r.get(3)?, ora: r.get(4)? })
    })
    .optional()?
    .ok_or_else(|| Errore::dominio("ATTIVITA_NON_TROVATA", "Questa attività non esiste più."))
}

fn facoltativo(v: &Option<String>) -> Option<&str> {
    v.as_deref().map(str::trim).filter(|s| !s.is_empty())
}

/// Crea (id assente) o modifica un'attività, un ritiro o un'altra tappa.
pub fn salva(conn: &Connection, id: Option<&str>, d: &DatiAttivita, autore: &Sessione) -> Risultato<Attivita> {
    let prima = id.map(|id| esistente(conn, id)).transpose()?;
    // Il tipo di un'attività automatica non cambia: è legata alla sua lavorazione.
    let tipo_id = match &prima {
        Some(p) if p.origine.is_some() => p.tipo_id.clone(),
        _ => d.tipo_id.trim().to_string(),
    };
    let (route_kind, attivo): (Option<String>, bool) = conn
        .query_row("SELECT route_kind, active FROM activity_types WHERE id = ?1", [&tipo_id], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()?
        .ok_or_else(|| Errore::dominio("TIPO", "Scegli il tipo di attività."))?;
    if !attivo && prima.as_ref().is_none_or(|p| p.tipo_id != tipo_id) {
        return Err(Errore::dominio("TIPO", "Questo tipo di attività non è più in uso."));
    }
    let tappa = TipoTappa::da_db(route_kind.as_deref());

    let mut titolo = testo::riga(&d.titolo, 200, "TITOLO", "Titolo")?;
    if titolo.is_empty() {
        titolo = match tappa {
            Some(TipoTappa::Ritiro) => "Ritiro".into(),
            _ => return Err(Errore::dominio("TITOLO", "Scrivi cosa c'è da fare.")),
        };
    }
    let scadenza = data_facoltativa(d.scadenza.as_deref(), "SCADENZA", "Scadenza")?;
    let orario = ora(d.ora.as_deref())?;
    if tappa.is_some() && scadenza.is_none() {
        return Err(Errore::dominio("SCADENZA", "Scegli il giorno del giro."));
    }
    if orario.is_some() && scadenza.is_none() {
        return Err(Errore::dominio("ORA", "Per indicare l'ora serve anche il giorno."));
    }
    if d.promemoria && scadenza.is_none() {
        return Err(Errore::dominio("SCADENZA", "Per avere il promemoria serve una scadenza."));
    }
    if prima.as_ref().is_some_and(|p| p.origine.is_some()) && scadenza.is_none() {
        return Err(Errore::dominio("SCADENZA", "Questa attività segue la lavorazione: serve una data."));
    }

    // Lavorazione e cliente: se manca il cliente, si prende quello della lavorazione.
    let lavorazione = match facoltativo(&d.lavorazione_id) {
        Some(j) => Some(
            conn.query_row("SELECT id, client_id FROM jobs WHERE id = ?1", [j], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
                .optional()?
                .ok_or_else(|| Errore::dominio("LAVORAZIONE", "La lavorazione scelta non esiste più."))?,
        ),
        None => None,
    };
    let cliente_id = match (facoltativo(&d.cliente_id), &lavorazione) {
        (Some(c), Some((_, cl))) if c != cl => {
            return Err(Errore::dominio("LAVORAZIONE", "La lavorazione scelta non è di questo cliente."));
        }
        (Some(c), _) => Some(c.to_string()),
        (None, Some((_, cl))) => Some(cl.clone()),
        (None, None) => None,
    };
    if let Some(c) = &cliente_id {
        let archiviato: Option<Option<String>> =
            conn.query_row("SELECT archived_at FROM clients WHERE id = ?1", [c], |r| r.get(0)).optional()?;
        match archiviato {
            None => return Err(Errore::dominio("CLIENTE", "Il cliente scelto non esiste più.")),
            Some(Some(_)) if id.is_none() => {
                return Err(Errore::dominio("CLIENTE", "Questo cliente è archiviato: ripristinalo prima di aggiungere attività."));
            }
            _ => {}
        }
    }
    if tappa == Some(TipoTappa::Ritiro) && cliente_id.is_none() {
        return Err(Errore::dominio("CLIENTE", "Scegli lo studio da cui ritirare."));
    }
    let contatto = match facoltativo(&d.contatto_id) {
        Some(k) => {
            let del_cliente: Option<String> =
                conn.query_row("SELECT client_id FROM client_contacts WHERE id = ?1", [k], |r| r.get(0)).optional()?;
            if del_cliente.is_none() || del_cliente.as_deref() != cliente_id.as_deref() {
                return Err(Errore::dominio("CONTATTO", "Il contatto scelto non è di questo cliente."));
            }
            Some(k.to_string())
        }
        None => None,
    };
    let assegnata = match facoltativo(&d.assegnata_a) {
        Some(u) => {
            let attivo: Option<bool> = conn.query_row("SELECT active FROM users WHERE id = ?1", [u], |r| r.get(0)).optional()?;
            if attivo != Some(true) {
                return Err(Errore::dominio("ASSEGNATA", "Il profilo scelto non è attivo."));
            }
            Some(u.to_string())
        }
        None => None,
    };
    let priorita = match facoltativo(&d.priorita_id) {
        Some(p) if elenchi::esiste_priorita(conn, p)? => p.to_string(),
        Some(_) => return Err(Errore::dominio("PRIORITA", "Priorità non valida.")),
        None => elenchi::priorita_predefinita(conn)?,
    };
    let note = testo::paragrafo(&d.note, 1000, "NOTE", "Note")?;
    let scadenza_txt = scadenza.map(|s| s.format(FORMATO_DATA).to_string());
    let adesso = adesso_utc();

    let tx = conn.unchecked_transaction()?;
    let id = match (id, &prima) {
        (Some(id), Some(p)) => {
            // Cambiando data o ora il promemoria torna da mostrare.
            let ripeti = p.scadenza != scadenza_txt || p.ora != orario;
            tx.execute(
                "UPDATE tasks SET activity_type_id = ?2, title = ?3, due_on = ?4, due_time = ?5, client_id = ?6, contact_id = ?7,
                        job_id = ?8, assigned_to = ?9, priority_id = ?10, remind = ?11, notes = ?12, updated_at = ?13, updated_by = ?14,
                        reminded_at = CASE WHEN ?15 THEN NULL ELSE reminded_at END
                 WHERE id = ?1",
                params![
                    id, tipo_id, titolo, scadenza_txt, orario, cliente_id, contatto, lavorazione.as_ref().map(|l| &l.0),
                    assegnata, priorita, d.promemoria, note, adesso, autore.utente.id, ripeti
                ],
            )?;
            // Spostare un'attività automatica sposta la data della lavorazione a cui è legata.
            if let (Some(origine), Some(job), Some(nuova)) = (&p.origine, &p.lavorazione_id, &scadenza_txt) {
                if p.scadenza.as_ref() != Some(nuova) {
                    let colonna = if origine == "suspension" { "follow_up_on" } else { "external_expected_on" };
                    tx.execute(&format!("UPDATE jobs SET {colonna} = ?2 WHERE id = ?1"), params![job, nuova])?;
                }
            }
            registra(&tx, Some(&autore.utente.id), "attivita_modificata", Some("tasks"), Some(id), None)?;
            id.to_string()
        }
        _ => {
            let id = nuovo_id();
            tx.execute(
                "INSERT INTO tasks (id, activity_type_id, title, due_on, due_time, client_id, contact_id, job_id, assigned_to,
                                    priority_id, remind, notes, created_at, updated_at, created_by, updated_by)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13, ?14, ?14)",
                params![
                    id, tipo_id, titolo, scadenza_txt, orario, cliente_id, contatto, lavorazione.as_ref().map(|l| &l.0),
                    assegnata, priorita, d.promemoria, note, adesso, autore.utente.id
                ],
            )?;
            registra(&tx, Some(&autore.utente.id), "attivita_creata", Some("tasks"), Some(&id), Some(&tipo_id))?;
            id
        }
    };
    tx.commit()?;
    attivita(conn, &id)
}

/// Segna come fatta (o di nuovo da fare).
pub fn completa(conn: &Connection, id: &str, fatta: bool, autore: &Sessione) -> Risultato<Attivita> {
    esistente(conn, id)?;
    let (quando, chi) = if fatta { (Some(adesso_utc()), Some(autore.utente.id.as_str())) } else { (None, None) };
    conn.execute(
        "UPDATE tasks SET completed_at = ?2, completed_by = ?3, updated_at = ?4, updated_by = ?5 WHERE id = ?1",
        params![id, quando, chi, adesso_utc(), autore.utente.id],
    )?;
    registra(conn, Some(&autore.utente.id), if fatta { "attivita_completata" } else { "attivita_riaperta" }, Some("tasks"), Some(id), None)?;
    attivita(conn, id)
}

pub fn elimina(conn: &Connection, id: &str, autore: &Sessione) -> Risultato<()> {
    esistente(conn, id)?;
    let tx = conn.unchecked_transaction()?;
    tx.execute("DELETE FROM tasks WHERE id = ?1", [id])?;
    tx.execute("DELETE FROM route_order WHERE stop = ?1", [format!("task:{id}")])?;
    registra(&tx, Some(&autore.utente.id), "attivita_eliminata", Some("tasks"), Some(id), None)?;
    tx.commit()?;
    Ok(())
}

/// Ritiro fatto che non porta una lavorazione nuova (es. un lavoro rientrato dalla prova).
pub fn ritiro_senza_lavorazione(conn: &Connection, id: &str, autore: &Sessione) -> Risultato<Attivita> {
    let n = conn.execute(
        "UPDATE tasks SET no_job = 1, updated_at = ?2, updated_by = ?3
         WHERE id = ?1 AND activity_type_id IN (SELECT id FROM activity_types WHERE route_kind = 'pickup')",
        params![id, adesso_utc(), autore.utente.id],
    )?;
    if n == 0 {
        return Err(Errore::dominio("ATTIVITA_NON_TROVATA", "Questo ritiro non esiste più."));
    }
    attivita(conn, id)
}

/// Collega il ritiro alla lavorazione appena registrata dalla sua comanda (§4.1).
pub fn collega_ritiro(conn: &Connection, ritiro: &str, lavorazione: &str) -> Risultato<()> {
    let n = conn.execute(
        "UPDATE tasks SET job_id = ?2 WHERE id = ?1 AND job_id IS NULL
            AND activity_type_id IN (SELECT id FROM activity_types WHERE route_kind = 'pickup')",
        params![ritiro, lavorazione],
    )?;
    if n == 0 {
        return Err(Errore::dominio("RITIRO", "Il ritiro indicato non esiste più o ha già una lavorazione."));
    }
    Ok(())
}

/* ------------------------------------------------------------------ Attività automatiche */

/// Allinea le attività automatiche di una lavorazione al suo stato (§4.2, §4.7). Va chiamata dopo
/// ogni cambio di stato. Un'attività già completata non si ricrea; quelle da fare che non servono più
/// spariscono.
pub fn sincronizza(conn: &Connection, lavorazione: &str, autore: &Sessione) -> Risultato<()> {
    let (codice, cliente, dentista, fase, sollecitare, laboratorio, rientro, rientrata): (
        String,
        String,
        Option<String>,
        String,
        Option<String>,
        Option<String>,
        Option<String>,
        Option<String>,
    ) = conn.query_row(
        "SELECT j.code, j.client_id, j.prescriber_id, s.phase, j.follow_up_on, e.name, j.external_expected_on, j.external_returned_on
         FROM jobs j JOIN job_statuses s ON s.id = j.status_id LEFT JOIN external_labs e ON e.id = j.external_lab_id
         WHERE j.id = ?1",
        [lavorazione],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?)),
    )?;
    let fase = Fase::da_db(&fase);
    let volute: [(&str, &str, Option<String>, String); 2] = [
        (
            "suspension",
            TIPO_SOLLECITO,
            sollecitare.filter(|_| fase == Fase::Sospesa),
            format!("Sollecitare la lavorazione {codice}"),
        ),
        (
            "external",
            TIPO_CONTROLLO,
            rientro.filter(|_| fase == Fase::Esterna && rientrata.is_none()),
            format!("Verificare il rientro di {codice} da {}", laboratorio.unwrap_or_default()),
        ),
    ];
    let priorita = elenchi::priorita_predefinita(conn)?;
    let adesso = adesso_utc();
    for (origine, tipo, data, titolo) in volute {
        conn.execute(
            "DELETE FROM tasks WHERE job_id = ?1 AND origin = ?2 AND completed_at IS NULL AND (?3 IS NULL OR due_on <> ?3)",
            params![lavorazione, origine, data],
        )?;
        let Some(data) = data else { continue };
        let presente: bool = conn.query_row(
            "SELECT EXISTS (SELECT 1 FROM tasks WHERE job_id = ?1 AND origin = ?2 AND due_on = ?3)",
            params![lavorazione, origine, data],
            |r| r.get(0),
        )?;
        if !presente {
            conn.execute(
                "INSERT INTO tasks (id, activity_type_id, title, due_on, client_id, contact_id, job_id, priority_id, origin,
                                    created_at, updated_at, created_by, updated_by)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10, ?11, ?11)",
                params![nuovo_id(), tipo, titolo, data, cliente, dentista, lavorazione, priorita, origine, adesso, autore.utente.id],
            )?;
        }
    }
    Ok(())
}

/* ------------------------------------------------------------------ Promemoria */

/// Le attività con promemoria arrivate alla scadenza e non ancora avvisate (§3.1): si segnano come
/// avvisate, così la notifica di Windows compare una volta sola. Senza ora, l'avviso è alle 9.
/// Quelle scadute da più di una settimana non si avvisano più: restano negli elenchi.
/// Solo quelle di chi è collegato o di nessuno in particolare: le altre aspettano il loro profilo.
pub fn promemoria_da_mostrare(conn: &Connection, adesso: NaiveDateTime, utente: &str) -> Risultato<Vec<Attivita>> {
    let ora = adesso.format("%Y-%m-%dT%H:%M").to_string();
    let limite = (adesso.date() - chrono::Duration::days(7)).format(FORMATO_DATA).to_string();
    let mut st = conn.prepare(&format!(
        "{SELEZIONE} WHERE t.remind = 1 AND t.reminded_at IS NULL AND t.completed_at IS NULL AND t.due_on >= ?2
           AND t.due_on || 'T' || COALESCE(t.due_time, '09:00') <= ?1
           AND (t.assigned_to IS NULL OR t.assigned_to = ?3)
         ORDER BY t.due_on, t.due_time"
    ))?;
    let v: Vec<Attivita> = st.query_map(params![ora, limite, utente], da_riga)?.collect::<rusqlite::Result<_>>()?;
    let quando = adesso_utc();
    for a in &v {
        conn.execute("UPDATE tasks SET reminded_at = ?2 WHERE id = ?1", params![a.id, quando])?;
    }
    Ok(v)
}

/* ------------------------------------------------------------------ Test */

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::clienti::test::sessioni;
    use crate::services::lavorazioni::test::{lavoro, studio};
    use crate::services::lavorazioni::{self, DatiCambioStato};

    fn giorno(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, FORMATO_DATA).unwrap()
    }

    fn ritiro(cliente: &str, il: &str) -> DatiAttivita {
        DatiAttivita { tipo_id: TIPO_RITIRO.into(), scadenza: Some(il.into()), cliente_id: Some(cliente.into()), ..Default::default() }
    }

    #[test]
    fn controlli_sui_dati() {
        let conn = in_memoria();
        let (t, _) = sessioni(&conn);
        let (c, k) = studio(&conn, &t, "Studio Rossi");
        let (c2, _) = studio(&conn, &t, "Studio Verdi");
        let prova = |d: DatiAttivita| salva(&conn, None, &d, &t).unwrap_err().codice();
        assert_eq!(prova(DatiAttivita { tipo_id: "ta-chiamata".into(), ..Default::default() }), "TITOLO");
        assert_eq!(prova(DatiAttivita { tipo_id: "inventato".into(), titolo: "x".into(), ..Default::default() }), "TIPO");
        assert_eq!(prova(DatiAttivita { tipo_id: TIPO_RITIRO.into(), cliente_id: Some(c.clone()), ..Default::default() }), "SCADENZA");
        assert_eq!(prova(DatiAttivita { cliente_id: None, ..ritiro(&c, "2026-12-18") }), "CLIENTE");
        assert_eq!(prova(DatiAttivita { contatto_id: Some(k.clone()), ..ritiro(&c2, "2026-12-18") }), "CONTATTO");
        assert_eq!(prova(DatiAttivita { tipo_id: "ta-chiamata".into(), titolo: "x".into(), ora: Some("10:00".into()), ..Default::default() }), "ORA");
        assert_eq!(prova(DatiAttivita { tipo_id: "ta-chiamata".into(), titolo: "x".into(), promemoria: true, ..Default::default() }), "SCADENZA");
        assert_eq!(prova(DatiAttivita { ora: Some("25:00".into()), ..ritiro(&c, "2026-12-18") }), "ORA");

        // Un ritiro senza titolo si chiama "Ritiro"; la lavorazione porta con sé il cliente.
        let r = salva(&conn, None, &DatiAttivita { contatto_id: Some(k.clone()), ..ritiro(&c, "2026-12-18") }, &t).unwrap();
        assert_eq!((r.titolo.as_str(), r.tappa, r.contatto.as_deref()), ("Ritiro", Some(TipoTappa::Ritiro), Some("Dott. Anna Verdi")));
        let l = lavorazioni::salva(&conn, None, &lavoro(&c, Some(&k)), &t).unwrap();
        let a = salva(
            &conn,
            None,
            &DatiAttivita { tipo_id: "ta-ordine".into(), titolo: "Ordinare i componenti".into(), lavorazione_id: Some(l.id.clone()), ..Default::default() },
            &t,
        )
        .unwrap();
        assert_eq!((a.cliente_id.as_deref(), a.lavorazione.as_deref()), (Some(c.as_str()), Some("2026-0001")));
        assert_eq!(
            prova(DatiAttivita { tipo_id: "ta-ordine".into(), titolo: "x".into(), cliente_id: Some(c2), lavorazione_id: Some(l.id), ..Default::default() }),
            "LAVORAZIONE"
        );
    }

    #[test]
    fn elenco_completate_e_ritiri_da_registrare() {
        let conn = in_memoria();
        let (t, s) = sessioni(&conn);
        let (c, k) = studio(&conn, &t, "Studio Rossi");
        let chiamata = salva(&conn, None, &DatiAttivita { tipo_id: "ta-chiamata".into(), titolo: "Chiamare per il colore".into(), ..Default::default() }, &t).unwrap();
        let r = salva(&conn, None, &ritiro(&c, "2026-12-18"), &s).unwrap();
        let oggi = giorno("2026-12-18");

        // La pagina Attività non mostra i ritiri: sono nel giro.
        let v = elenco(&conn, &FiltroAttivita::default(), oggi).unwrap();
        assert_eq!(v.iter().map(|a| a.id.as_str()).collect::<Vec<_>>(), vec![chiamata.id.as_str()]);
        assert_eq!(elenco(&conn, &FiltroAttivita { tappe: true, ..Default::default() }, oggi).unwrap().len(), 2);

        // Il numero del menu conta solo le attività con scadenza entro oggi, di chi guarda o di nessuno.
        assert_eq!(da_fare_entro(&conn, oggi, &t.utente.id).unwrap(), 0);
        let per_oggi = |titolo: &str, a: Option<&str>| DatiAttivita {
            tipo_id: "ta-ordine".into(),
            titolo: titolo.into(),
            scadenza: Some("2026-12-18".into()),
            assegnata_a: a.map(Into::into),
            ..Default::default()
        };
        let mia = salva(&conn, None, &per_oggi("Ordinare la zirconia", None), &t).unwrap();
        let sua = salva(&conn, None, &per_oggi("Ordinare i dischi", Some(&s.utente.id)), &t).unwrap();
        assert_eq!(da_fare_entro(&conn, oggi, &t.utente.id).unwrap(), 1);
        assert_eq!(da_fare_entro(&conn, oggi, &s.utente.id).unwrap(), 2);
        assert_eq!(da_fare_entro(&conn, giorno("2026-12-17"), &s.utente.id).unwrap(), 0);
        elimina(&conn, &mia.id, &t).unwrap();
        elimina(&conn, &sua.id, &t).unwrap();

        let fatta = completa(&conn, &chiamata.id, true, &s).unwrap();
        assert_eq!(fatta.fatta_da.as_deref(), Some("Segretario"));
        assert!(completa(&conn, &chiamata.id, false, &s).unwrap().fatta_il.is_none());

        // Ritiro fatto: resta "da registrare" finché non nasce la lavorazione o si sceglie "non serve".
        completa(&conn, &r.id, true, &s).unwrap();
        assert_eq!(ritiri_da_registrare(&conn).unwrap().len(), 1);
        let l = lavorazioni::salva(&conn, None, &lavoro(&c, Some(&k)), &t).unwrap();
        collega_ritiro(&conn, &r.id, &l.id).unwrap();
        assert!(ritiri_da_registrare(&conn).unwrap().is_empty());
        assert_eq!(collega_ritiro(&conn, &r.id, &l.id).unwrap_err().codice(), "RITIRO");

        let r2 = salva(&conn, None, &ritiro(&c, "2026-12-18"), &s).unwrap();
        completa(&conn, &r2.id, true, &s).unwrap();
        ritiro_senza_lavorazione(&conn, &r2.id, &s).unwrap();
        assert!(ritiri_da_registrare(&conn).unwrap().is_empty());
        assert_eq!(ritiro_senza_lavorazione(&conn, &chiamata.id, &s).unwrap_err().codice(), "ATTIVITA_NON_TROVATA");

        elimina(&conn, &chiamata.id, &s).unwrap();
        assert_eq!(attivita(&conn, &chiamata.id).unwrap_err().codice(), "ATTIVITA_NON_TROVATA");
    }

    #[test]
    fn promemoria_una_volta_sola() {
        let conn = in_memoria();
        let (t, s) = sessioni(&conn);
        let istante = |s: &str| NaiveDateTime::parse_from_str(s, "%Y-%m-%dT%H:%M").unwrap();
        let promemoria_da_mostrare = |conn: &Connection, adesso| promemoria_da_mostrare(conn, adesso, &t.utente.id);
        let dati = |titolo: &str, giorno: &str, ora: Option<&str>| DatiAttivita {
            tipo_id: "ta-chiamata".into(),
            titolo: titolo.into(),
            scadenza: Some(giorno.into()),
            ora: ora.map(Into::into),
            promemoria: true,
            ..Default::default()
        };
        let a = salva(&conn, None, &dati("Chiamare alle 10", "2026-12-18", Some("10:00")), &t).unwrap();
        salva(&conn, None, &dati("Senza ora", "2026-12-18", None), &t).unwrap();
        salva(&conn, None, &dati("Vecchia", "2026-12-01", None), &t).unwrap();
        salva(&conn, None, &DatiAttivita { promemoria: false, ..dati("Senza promemoria", "2026-12-18", None) }, &t).unwrap();

        assert!(promemoria_da_mostrare(&conn, istante("2026-12-18T08:00")).unwrap().is_empty());
        assert_eq!(promemoria_da_mostrare(&conn, istante("2026-12-18T09:30")).unwrap().iter().map(|x| x.titolo.as_str()).collect::<Vec<_>>(), vec!["Senza ora"]);
        assert_eq!(promemoria_da_mostrare(&conn, istante("2026-12-18T10:00")).unwrap().len(), 1);
        assert!(promemoria_da_mostrare(&conn, istante("2026-12-18T11:00")).unwrap().is_empty());
        // Spostata a più tardi: avvisa di nuovo alla nuova ora.
        salva(&conn, Some(&a.id), &dati("Chiamare alle 10", "2026-12-18", Some("15:00")), &t).unwrap();
        assert_eq!(promemoria_da_mostrare(&conn, istante("2026-12-18T15:00")).unwrap().len(), 1);

        // Assegnata al segretario: aspetta lui, anche se intanto è collegato il titolare.
        salva(&conn, None, &DatiAttivita { assegnata_a: Some(s.utente.id.clone()), ..dati("Per il segretario", "2026-12-18", Some("16:00")) }, &t).unwrap();
        assert!(promemoria_da_mostrare(&conn, istante("2026-12-18T16:30")).unwrap().is_empty());
        assert_eq!(super::promemoria_da_mostrare(&conn, istante("2026-12-18T16:30"), &s.utente.id).unwrap().len(), 1);
    }

    #[test]
    fn attivita_automatiche_seguono_la_lavorazione() {
        let conn = in_memoria();
        let (t, _) = sessioni(&conn);
        let (c, k) = studio(&conn, &t, "Studio Rossi");
        let l = lavorazioni::salva(&conn, None, &lavoro(&c, Some(&k)), &t).unwrap();
        let oggi = giorno("2026-12-18");
        let automatiche = || {
            elenco(&conn, &FiltroAttivita { lavorazione_id: Some(l.id.clone()), ..Default::default() }, oggi)
                .unwrap()
                .into_iter()
                .filter(|a| a.automatica)
                .collect::<Vec<_>>()
        };
        let sospendi = DatiCambioStato {
            stato_id: "st-sospesa".into(),
            motivo: "Attesa del colore".into(),
            sollecitare_il: Some("2026-12-22".into()),
            ..Default::default()
        };
        lavorazioni::cambia_stato(&conn, &l.id, &sospendi, &t, oggi).unwrap();
        let v = automatiche();
        assert_eq!(v.len(), 1);
        assert_eq!((v[0].titolo.as_str(), v[0].scadenza.as_deref()), ("Sollecitare la lavorazione 2026-0001", Some("2026-12-22")));

        // Spostare l'attività sposta la data per sollecitare.
        let mut dati = DatiAttivita {
            tipo_id: "ta-altro".into(),
            titolo: v[0].titolo.clone(),
            scadenza: Some("2026-12-23".into()),
            lavorazione_id: Some(l.id.clone()),
            ..Default::default()
        };
        let spostata = salva(&conn, Some(&v[0].id), &dati, &t).unwrap();
        assert_eq!(spostata.tipo_id, TIPO_SOLLECITO);
        assert_eq!(lavorazioni::lavorazione(&conn, &l.id, false).unwrap().sospensione.unwrap().sollecitare_il.as_deref(), Some("2026-12-23"));
        dati.scadenza = None;
        assert_eq!(salva(&conn, Some(&v[0].id), &dati, &t).unwrap_err().codice(), "SCADENZA");

        // Ripresa: il sollecito da fare sparisce. Affidata all'esterno: "Verificare il rientro".
        lavorazioni::cambia_stato(&conn, &l.id, &DatiCambioStato { stato_id: "st-lavorazione".into(), ..Default::default() }, &t, oggi).unwrap();
        assert!(automatiche().is_empty());
        let lab = elenchi::salva_laboratorio_esterno(&conn, None, &elenchi::DatiLaboratorioEsterno { nome: "Lab Scheletrati".into(), ..Default::default() }, &t).unwrap();
        let esterno = DatiCambioStato {
            stato_id: "st-esterno".into(),
            laboratorio_id: Some(lab.id),
            rientro_previsto: Some("2026-12-21".into()),
            ..Default::default()
        };
        lavorazioni::cambia_stato(&conn, &l.id, &esterno, &t, oggi).unwrap();
        let v = automatiche();
        assert_eq!(v.len(), 1);
        assert_eq!(v[0].titolo, "Verificare il rientro di 2026-0001 da Lab Scheletrati");
        // Completata, non si ricrea a ogni cambio di stato; rientrata, non ne nascono altre.
        completa(&conn, &v[0].id, true, &t).unwrap();
        sincronizza(&conn, &l.id, &t).unwrap();
        assert_eq!(automatiche().len(), 1);
        lavorazioni::cambia_stato(&conn, &l.id, &DatiCambioStato { stato_id: "st-pronta".into(), ..Default::default() }, &t, oggi).unwrap();
        assert_eq!(automatiche().iter().filter(|a| a.fatta_il.is_none()).count(), 0);
    }
}
