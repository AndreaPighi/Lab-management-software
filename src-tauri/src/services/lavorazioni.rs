//! Lavorazioni (docs §3.1 "Lavorazioni", §4.2 ciclo di vita, §4.3 prove e rifacimenti, §8.4 regole).
//!
//! - Codice automatico annuale (2026-0001), assegnato nella stessa transazione: mai doppioni, mai riusato.
//! - Ogni cambio di stato finisce nello storico, con chi e quando.
//! - Passando a "Consegnata" si registra l'istante della consegna; "Sospesa" chiede motivo e data per sollecitare;
//!   "Presso laboratorio esterno" chiede il laboratorio e il rientro previsto.
//! - Chi non ha il permesso "prezzi" non riceve i prezzi e non li cambia: li mette il programma, dal listino.

use std::collections::{BTreeMap, HashMap, HashSet};

use chrono::{Datelike, NaiveDate, NaiveTime};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use super::accesso::{Permesso, Sessione, richiedi};
use super::attivita;
use super::campi::{self, Entita};
use super::clienti::{self, TipoCliente, nome_contatto};
use super::elenchi::{self, Fase};
use super::listino;
use super::pazienti::{self, DatiPaziente};
use super::registro::registra;
use super::testo;
use super::{adesso_utc, nuovo_id};
use crate::errore::{Errore, Risultato};

pub(crate) const FORMATO_DATA: &str = "%Y-%m-%d";
const VOCI_MASSIME: usize = 30;

/* ------------------------------------------------------------------ Tipi */

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Arcata {
    Superiore,
    Inferiore,
    Entrambe,
}

impl Arcata {
    fn in_db(self) -> &'static str {
        match self {
            Arcata::Superiore => "upper",
            Arcata::Inferiore => "lower",
            Arcata::Entrambe => "both",
        }
    }
    fn da_db(v: &str) -> Option<Self> {
        match v {
            "upper" => Some(Arcata::Superiore),
            "lower" => Some(Arcata::Inferiore),
            "both" => Some(Arcata::Entrambe),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Voce {
    pub id: String,
    pub tipologia_id: String,
    /// Elementi dentali FDI (11–48), in ordine.
    pub elementi: Vec<u8>,
    pub arcata: Option<Arcata>,
    pub materiale: String,
    pub colore: String,
    pub quantita: i64,
    /// Assente per chi non può vedere i prezzi.
    pub prezzo_cent: Option<i64>,
    pub note: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DatiVoce {
    /// Presente per le voci già salvate.
    pub id: Option<String>,
    pub tipologia_id: String,
    pub elementi: Vec<u8>,
    pub arcata: Option<Arcata>,
    pub materiale: String,
    pub colore: String,
    pub quantita: Option<i64>,
    pub prezzo_cent: Option<i64>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MaterialeRicevuto {
    pub id: String,
    pub nome: String,
    pub da_restituire: bool,
    /// Data in cui è stato restituito allo studio.
    pub restituito_il: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DatiMateriale {
    pub id: Option<String>,
    pub nome: String,
    pub da_restituire: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Esterno {
    pub laboratorio_id: String,
    pub laboratorio: String,
    pub inviata_il: Option<String>,
    pub rientro_previsto: Option<String>,
    pub rientrata_il: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sospensione {
    pub motivo: String,
    pub sollecitare_il: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Lavorazione {
    pub id: String,
    pub codice: String,
    pub cliente_id: String,
    pub prescrittore_id: Option<String>,
    pub paziente_id: Option<String>,
    pub eta_paziente: Option<i64>,
    pub ricevuta_il: String,
    pub consegna_il: String,
    pub consegna_ora: Option<String>,
    pub stato_id: String,
    pub fase: Fase,
    pub priorita_id: String,
    pub descrizione: String,
    pub note: String,
    pub voci: Vec<Voce>,
    pub materiale: Vec<MaterialeRicevuto>,
    /// Somma delle voci; assente per chi non può vedere i prezzi.
    pub totale_cent: Option<i64>,
    pub esterno: Option<Esterno>,
    pub rifacimento_di: Option<String>,
    pub motivo_rifacimento: Option<String>,
    pub sospensione: Option<Sospensione>,
    /// Istante UTC della consegna effettiva.
    pub consegnata_il: Option<String>,
    pub creata_il: String,
    /// Campi personalizzati: id del campo → valore.
    pub campi: campi::Valori,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DatiLavorazione {
    pub cliente_id: String,
    pub prescrittore_id: Option<String>,
    pub paziente_id: Option<String>,
    /// Paziente nuovo, registrato insieme alla lavorazione.
    pub nuovo_paziente: Option<DatiPaziente>,
    pub eta_paziente: Option<i64>,
    pub ricevuta_il: String,
    pub consegna_il: String,
    pub consegna_ora: Option<String>,
    pub priorita_id: Option<String>,
    pub descrizione: String,
    pub note: String,
    pub voci: Vec<DatiVoce>,
    pub materiale: Vec<DatiMateriale>,
    /// Lavorazione registrata dalla comanda di un ritiro appena fatto (§4.1): il ritiro si collega a lei.
    pub da_ritiro_id: Option<String>,
    /// Campi personalizzati da salvare (id → valore; vuoto = cancella). Quelli assenti restano com'erano.
    pub campi: HashMap<String, String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DatiCambioStato {
    pub stato_id: String,
    pub nota: String,
    /// Per sospendere: motivo e data per sollecitare.
    pub motivo: String,
    pub sollecitare_il: Option<String>,
    /// Per affidare a un laboratorio esterno: laboratorio e rientro previsto.
    pub laboratorio_id: Option<String>,
    pub rientro_previsto: Option<String>,
}

/// Una riga dello storico: un cambio di stato, oppure un altro evento (stesso stato prima e dopo).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EventoStorico {
    pub id: String,
    pub da_stato_id: Option<String>,
    pub a_stato_id: String,
    /// Istante UTC.
    pub quando: String,
    pub autore: Option<String>,
    pub nota: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoceBreve {
    pub tipologia_id: String,
    pub elementi: Vec<u8>,
    pub arcata: Option<Arcata>,
}

/// Riga dell'elenco e scheda della lavagna: il necessario per riconoscere il lavoro e la sua scadenza.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LavorazioneInElenco {
    pub id: String,
    pub codice: String,
    pub cliente_id: String,
    pub cliente: String,
    pub cliente_tipo: TipoCliente,
    pub dentista: Option<String>,
    pub paziente: Option<String>,
    pub eta_paziente: Option<i64>,
    pub ricevuta_il: String,
    pub consegna_il: String,
    pub consegna_ora: Option<String>,
    pub stato_id: String,
    pub fase: Fase,
    pub priorita_id: String,
    pub voci: Vec<VoceBreve>,
    pub totale_cent: Option<i64>,
    pub rifacimento: bool,
    /// C'è materiale dello studio ancora da restituire.
    pub da_restituire: bool,
    pub consegnata_il: Option<String>,
    pub sollecitare_il: Option<String>,
}

/// Per il menu laterale: lavorazioni aperte (sospese escluse) e quante sono già in ritardo.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Conteggi {
    pub aperte: i64,
    pub in_ritardo: i64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FiltroLavorazioni {
    pub cliente_id: Option<String>,
    pub paziente_id: Option<String>,
    /// Solo quelle non ancora consegnate né annullate (sospese comprese).
    pub aperte: bool,
}

/* ------------------------------------------------------------------ Controlli dei dati */

pub(crate) fn data(valore: &str, codice: &'static str, nome: &str) -> Risultato<NaiveDate> {
    NaiveDate::parse_from_str(valore.trim(), FORMATO_DATA).map_err(|_| Errore::dominio(codice, format!("{nome}: data non valida.")))
}

pub(crate) fn data_facoltativa(valore: Option<&str>, codice: &'static str, nome: &str) -> Risultato<Option<NaiveDate>> {
    match valore.map(str::trim).filter(|v| !v.is_empty()) {
        Some(v) => Ok(Some(data(v, codice, nome)?)),
        None => Ok(None),
    }
}

pub(crate) fn ora(valore: Option<&str>) -> Risultato<Option<String>> {
    match valore.map(str::trim).filter(|v| !v.is_empty()) {
        Some(v) => {
            let t = NaiveTime::parse_from_str(v, "%H:%M").map_err(|_| Errore::dominio("ORA", "Ora non valida: scrivila come 12:30."))?;
            Ok(Some(t.format("%H:%M").to_string()))
        }
        None => Ok(None),
    }
}

/// Data italiana per le note dello storico: 18/12/2026.
pub(crate) fn data_it(d: NaiveDate) -> String {
    d.format("%d/%m/%Y").to_string()
}

/// Elementi dentali con numerazione FDI: quadranti 1–4, elementi 1–8. Ordinati e senza ripetizioni.
fn elementi_validi(elementi: &[u8]) -> Risultato<Vec<u8>> {
    let mut v: Vec<u8> = Vec::new();
    for &n in elementi {
        let (quadrante, dente) = (n / 10, n % 10);
        if !(1..=4).contains(&quadrante) || !(1..=8).contains(&dente) {
            return Err(Errore::dominio("ELEMENTI", format!("L'elemento {n} non esiste nella numerazione FDI.")));
        }
        if !v.contains(&n) {
            v.push(n);
        }
    }
    v.sort_unstable();
    Ok(v)
}

fn elementi_in_db(elementi: &[u8]) -> String {
    elementi.iter().map(u8::to_string).collect::<Vec<_>>().join(",")
}

fn elementi_da_db(v: &str) -> Vec<u8> {
    v.split(',').filter_map(|s| s.trim().parse().ok()).collect()
}

/* ------------------------------------------------------------------ Lettura */

const COLONNE: &str = "j.id, j.code, j.client_id, j.prescriber_id, j.patient_id, j.patient_age, j.received_on, j.due_on, j.due_time,
    j.status_id, s.phase, j.priority_id, j.description, j.notes, j.external_lab_id, e.name, j.external_sent_on,
    j.external_expected_on, j.external_returned_on, j.remake_of_id, j.remake_reason, j.suspended_reason, j.follow_up_on,
    j.delivered_at, j.created_at";

fn da_riga(r: &Row) -> rusqlite::Result<Lavorazione> {
    let laboratorio_id: Option<String> = r.get(14)?;
    let motivo_sospensione: Option<String> = r.get(21)?;
    Ok(Lavorazione {
        id: r.get(0)?,
        codice: r.get(1)?,
        cliente_id: r.get(2)?,
        prescrittore_id: r.get(3)?,
        paziente_id: r.get(4)?,
        eta_paziente: r.get(5)?,
        ricevuta_il: r.get(6)?,
        consegna_il: r.get(7)?,
        consegna_ora: r.get(8)?,
        stato_id: r.get(9)?,
        fase: Fase::da_db(&r.get::<_, String>(10)?),
        priorita_id: r.get(11)?,
        descrizione: r.get(12)?,
        note: r.get(13)?,
        voci: Vec::new(),
        materiale: Vec::new(),
        totale_cent: None,
        esterno: match laboratorio_id {
            Some(id) => Some(Esterno {
                laboratorio_id: id,
                laboratorio: r.get::<_, Option<String>>(15)?.unwrap_or_default(),
                inviata_il: r.get(16)?,
                rientro_previsto: r.get(17)?,
                rientrata_il: r.get(18)?,
            }),
            None => None,
        },
        rifacimento_di: r.get(19)?,
        motivo_rifacimento: r.get(20)?,
        sospensione: match motivo_sospensione {
            Some(motivo) => Some(Sospensione { motivo, sollecitare_il: r.get(22)? }),
            None => None,
        },
        consegnata_il: r.get(23)?,
        creata_il: r.get(24)?,
        campi: campi::Valori::new(),
    })
}

pub(crate) fn voci(conn: &Connection, id: &str, vede_prezzi: bool) -> Risultato<Vec<Voce>> {
    let mut st = conn.prepare(
        "SELECT id, job_type_id, teeth, arch, material, shade, quantity, price_cents, notes FROM job_items WHERE job_id = ?1 ORDER BY sort_order",
    )?;
    let v = st
        .query_map([id], |r| {
            Ok(Voce {
                id: r.get(0)?,
                tipologia_id: r.get(1)?,
                elementi: elementi_da_db(&r.get::<_, String>(2)?),
                arcata: r.get::<_, Option<String>>(3)?.as_deref().and_then(Arcata::da_db),
                materiale: r.get(4)?,
                colore: r.get(5)?,
                quantita: r.get(6)?,
                prezzo_cent: if vede_prezzi { Some(r.get(7)?) } else { None },
                note: r.get(8)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

pub(crate) fn materiale(conn: &Connection, id: &str) -> Risultato<Vec<MaterialeRicevuto>> {
    let mut st = conn.prepare("SELECT id, name, to_return, returned_at FROM job_received_items WHERE job_id = ?1 ORDER BY sort_order")?;
    let v = st
        .query_map([id], |r| Ok(MaterialeRicevuto { id: r.get(0)?, nome: r.get(1)?, da_restituire: r.get(2)?, restituito_il: r.get(3)? }))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

pub fn lavorazione(conn: &Connection, id: &str, vede_prezzi: bool) -> Risultato<Lavorazione> {
    let mut l = conn
        .query_row(
            &format!(
                "SELECT {COLONNE} FROM jobs j JOIN job_statuses s ON s.id = j.status_id
                 LEFT JOIN external_labs e ON e.id = j.external_lab_id WHERE j.id = ?1"
            ),
            [id],
            da_riga,
        )
        .optional()?
        .ok_or_else(|| Errore::dominio("LAVORAZIONE_NON_TROVATA", "Questa lavorazione non esiste più."))?;
    l.voci = voci(conn, id, vede_prezzi)?;
    l.materiale = materiale(conn, id)?;
    l.campi = campi::valori(conn, id)?;
    l.totale_cent = if vede_prezzi { Some(l.voci.iter().filter_map(|v| v.prezzo_cent).sum()) } else { None };
    Ok(l)
}

pub fn storico(conn: &Connection, id: &str) -> Risultato<Vec<EventoStorico>> {
    let mut st = conn.prepare(
        "SELECT h.id, h.from_status_id, h.to_status_id, h.changed_at, u.display_name, h.note
         FROM job_status_history h LEFT JOIN users u ON u.id = h.changed_by
         WHERE h.job_id = ?1 ORDER BY h.changed_at, h.rowid",
    )?;
    let v = st
        .query_map([id], |r| {
            Ok(EventoStorico { id: r.get(0)?, da_stato_id: r.get(1)?, a_stato_id: r.get(2)?, quando: r.get(3)?, autore: r.get(4)?, nota: r.get(5)? })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

/// Lavorazioni (tutte, o di un cliente o di un paziente), per consegna: le più urgenti prima.
pub fn elenco(conn: &Connection, filtro: &FiltroLavorazioni, vede_prezzi: bool) -> Risultato<Vec<LavorazioneInElenco>> {
    let cliente = filtro.cliente_id.as_deref().filter(|s| !s.is_empty());
    let paziente = filtro.paziente_id.as_deref().filter(|s| !s.is_empty());
    let aperte = filtro.aperte;
    const FILTRO: &str = "(?1 IS NULL OR j.client_id = ?1) AND (?2 IS NULL OR j.patient_id = ?2)
        AND (?3 = 0 OR s.phase NOT IN ('delivered', 'cancelled'))";

    let mut voci: HashMap<String, Vec<(VoceBreve, i64)>> = HashMap::new();
    let mut st = conn.prepare(&format!(
        "SELECT i.job_id, i.job_type_id, i.teeth, i.arch, i.price_cents FROM job_items i JOIN jobs j ON j.id = i.job_id
         JOIN job_statuses s ON s.id = j.status_id WHERE {FILTRO} ORDER BY i.job_id, i.sort_order"
    ))?;
    for r in st.query_map(params![cliente, paziente, aperte], |r| {
        Ok((
            r.get::<_, String>(0)?,
            VoceBreve {
                tipologia_id: r.get(1)?,
                elementi: elementi_da_db(&r.get::<_, String>(2)?),
                arcata: r.get::<_, Option<String>>(3)?.as_deref().and_then(Arcata::da_db),
            },
            r.get::<_, i64>(4)?,
        ))
    })? {
        let (job, voce, prezzo) = r?;
        voci.entry(job).or_default().push((voce, prezzo));
    }

    let mut st = conn.prepare(&format!(
        "SELECT DISTINCT r.job_id FROM job_received_items r JOIN jobs j ON j.id = r.job_id JOIN job_statuses s ON s.id = j.status_id
         WHERE r.to_return = 1 AND r.returned_at IS NULL AND {FILTRO}"
    ))?;
    let da_restituire =
        st.query_map(params![cliente, paziente, aperte], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<HashSet<_>>>()?;

    let mut st = conn.prepare(&format!(
        "SELECT j.id, j.code, j.client_id, c.name, c.kind, k.title, k.first_name, k.last_name, p.first_name, p.last_name,
                j.patient_age, j.received_on, j.due_on, j.due_time, j.status_id, s.phase, j.priority_id,
                j.remake_of_id IS NOT NULL, j.delivered_at, j.follow_up_on
         FROM jobs j JOIN clients c ON c.id = j.client_id JOIN job_statuses s ON s.id = j.status_id
         LEFT JOIN client_contacts k ON k.id = j.prescriber_id LEFT JOIN patients p ON p.id = j.patient_id
         WHERE {FILTRO}
         ORDER BY j.due_on, j.due_time IS NULL, j.due_time, j.code"
    ))?;
    let righe = st.query_map(params![cliente, paziente, aperte], |r| {
        let dentista = match r.get::<_, Option<String>>(5)? {
            Some(titolo) => Some(nome_contatto(&titolo, &r.get::<_, String>(6)?, &r.get::<_, String>(7)?)),
            None => None,
        };
        let paziente = match r.get::<_, Option<String>>(8)? {
            Some(nome) => Some(format!("{} {}", nome, r.get::<_, String>(9)?).trim().to_string()),
            None => None,
        };
        Ok(LavorazioneInElenco {
            id: r.get(0)?,
            codice: r.get(1)?,
            cliente_id: r.get(2)?,
            cliente: r.get(3)?,
            cliente_tipo: TipoCliente::da_db(&r.get::<_, String>(4)?),
            dentista,
            paziente,
            eta_paziente: r.get(10)?,
            ricevuta_il: r.get(11)?,
            consegna_il: r.get(12)?,
            consegna_ora: r.get(13)?,
            stato_id: r.get(14)?,
            fase: Fase::da_db(&r.get::<_, String>(15)?),
            priorita_id: r.get(16)?,
            voci: Vec::new(),
            totale_cent: None,
            rifacimento: r.get(17)?,
            da_restituire: false,
            consegnata_il: r.get(18)?,
            sollecitare_il: r.get(19)?,
        })
    })?;
    let mut elenco = Vec::new();
    for r in righe {
        let mut l = r?;
        let v = voci.remove(&l.id).unwrap_or_default();
        l.totale_cent = if vede_prezzi { Some(v.iter().map(|(_, p)| p).sum()) } else { None };
        l.voci = v.into_iter().map(|(voce, _)| voce).collect();
        l.da_restituire = da_restituire.contains(&l.id);
        elenco.push(l);
    }
    Ok(elenco)
}

/// In ritardo: aperta e con la consegna già passata (oggi conta l'orario, se indicato).
pub fn conteggi(conn: &Connection, oggi: NaiveDate, ora: NaiveTime) -> Risultato<Conteggi> {
    let oggi = oggi.format(FORMATO_DATA).to_string();
    let ora = ora.format("%H:%M").to_string();
    Ok(conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(j.due_on < ?1 OR (j.due_on = ?1 AND j.due_time IS NOT NULL AND j.due_time < ?2)), 0)
         FROM jobs j JOIN job_statuses s ON s.id = j.status_id
         WHERE s.phase IN ('to_start', 'in_progress', 'try_in', 'external', 'ready')",
        params![oggi, ora],
        |r| Ok(Conteggi { aperte: r.get(0)?, in_ritardo: r.get(1)? }),
    )?)
}

/// Quante consegne ci sono già in ogni giorno, da oggi in poi: per non riempire troppo una giornata.
/// Le sospese non contano (la loro data è in forse), e nemmeno la lavorazione che si sta modificando.
pub fn carico_consegne(conn: &Connection, oggi: NaiveDate, escludi: Option<&str>) -> Risultato<BTreeMap<String, i64>> {
    let mut st = conn.prepare(
        "SELECT j.due_on, COUNT(*) FROM jobs j JOIN job_statuses s ON s.id = j.status_id
         WHERE s.phase IN ('to_start', 'in_progress', 'try_in', 'external', 'ready') AND j.due_on >= ?1 AND j.id IS NOT ?2
         GROUP BY j.due_on",
    )?;
    let v = st
        .query_map(params![oggi.format(FORMATO_DATA).to_string(), escludi], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<BTreeMap<_, _>>>()?;
    Ok(v)
}

/* ------------------------------------------------------------------ Codice */

fn codice(anno: i32, numero: i64) -> String {
    format!("{anno}-{numero:04}")
}

/// Il codice che avrà la prossima lavorazione ricevuta in quell'anno (solo per mostrarlo: si assegna al salvataggio).
pub fn prossimo_codice(conn: &Connection, anno: i32) -> Risultato<String> {
    let ultimo: Option<i64> = conn.query_row("SELECT last_number FROM job_counters WHERE year = ?1", [anno], |r| r.get(0)).optional()?;
    Ok(codice(anno, ultimo.unwrap_or(0) + 1))
}

fn assegna_numero(conn: &Connection, anno: i32) -> Risultato<(i64, String)> {
    let numero: i64 = conn.query_row(
        "INSERT INTO job_counters (year, last_number) VALUES (?1, 1)
         ON CONFLICT (year) DO UPDATE SET last_number = last_number + 1 RETURNING last_number",
        [anno],
        |r| r.get(0),
    )?;
    Ok((numero, codice(anno, numero)))
}

/* ------------------------------------------------------------------ Scrittura */

fn aggiungi_storico(conn: &Connection, job: &str, da: Option<&str>, a: &str, nota: &str, autore: &Sessione) -> Risultato<()> {
    conn.execute(
        "INSERT INTO job_status_history (id, job_id, from_status_id, to_status_id, changed_at, changed_by, note)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![nuovo_id(), job, da, a, adesso_utc(), autore.utente.id, nota],
    )?;
    Ok(())
}

/// Salva voci e materiale ricevuto di una lavorazione: aggiorna quelli esistenti, aggiunge i nuovi, toglie gli altri.
fn salva_voci(conn: &Connection, job: &str, voci: &[(Option<String>, VoceControllata)]) -> Risultato<()> {
    let tenute: Vec<&str> = voci.iter().filter_map(|(id, _)| id.as_deref()).collect();
    let mut st = conn.prepare("SELECT id FROM job_items WHERE job_id = ?1")?;
    let esistenti = st.query_map([job], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
    for id in esistenti.iter().filter(|id| !tenute.contains(&id.as_str())) {
        conn.execute("DELETE FROM job_items WHERE id = ?1", [id])?;
    }
    for (ordine, (id, v)) in voci.iter().enumerate() {
        let arcata = v.arcata.map(Arcata::in_db);
        match id.as_deref().filter(|id| esistenti.iter().any(|e| e == id)) {
            Some(id) => {
                conn.execute(
                    "UPDATE job_items SET job_type_id = ?2, teeth = ?3, arch = ?4, material = ?5, shade = ?6, quantity = ?7,
                            price_cents = coalesce(?8, price_cents), notes = ?9, sort_order = ?10 WHERE id = ?1",
                    params![id, v.tipologia_id, elementi_in_db(&v.elementi), arcata, v.materiale, v.colore, v.quantita, v.prezzo_cent, v.note, ordine as i64],
                )?;
            }
            None => {
                conn.execute(
                    "INSERT INTO job_items (id, job_id, job_type_id, teeth, arch, material, shade, quantity, price_cents, notes, sort_order)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                    params![
                        nuovo_id(), job, v.tipologia_id, elementi_in_db(&v.elementi), arcata, v.materiale, v.colore, v.quantita,
                        v.prezzo_cent.unwrap_or(0), v.note, ordine as i64
                    ],
                )?;
            }
        }
    }
    Ok(())
}

fn salva_materiale(conn: &Connection, job: &str, materiale: &[(Option<String>, String, bool)]) -> Risultato<()> {
    let tenuti: Vec<&str> = materiale.iter().filter_map(|(id, _, _)| id.as_deref()).collect();
    let mut st = conn.prepare("SELECT id FROM job_received_items WHERE job_id = ?1")?;
    let esistenti = st.query_map([job], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
    for id in esistenti.iter().filter(|id| !tenuti.contains(&id.as_str())) {
        conn.execute("DELETE FROM job_received_items WHERE id = ?1", [id])?;
    }
    for (ordine, (id, nome, da_restituire)) in materiale.iter().enumerate() {
        match id.as_deref().filter(|id| esistenti.iter().any(|e| e == id)) {
            // Se non va più restituito, la data di restituzione non ha più senso.
            Some(id) => conn.execute(
                "UPDATE job_received_items SET name = ?2, to_return = ?3, returned_at = CASE WHEN ?3 THEN returned_at END, sort_order = ?4 WHERE id = ?1",
                params![id, nome, da_restituire, ordine as i64],
            )?,
            None => conn.execute(
                "INSERT INTO job_received_items (id, job_id, name, to_return, sort_order) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![nuovo_id(), job, nome, da_restituire, ordine as i64],
            )?,
        };
    }
    Ok(())
}

struct VoceControllata {
    tipologia_id: String,
    elementi: Vec<u8>,
    arcata: Option<Arcata>,
    materiale: String,
    colore: String,
    quantita: i64,
    /// None: prezzo non modificato (chi non vede i prezzi, su un prezzo che non è di listino).
    prezzo_cent: Option<i64>,
    note: String,
}

fn controlla_voce(conn: &Connection, v: &DatiVoce, vede_prezzi: bool) -> Risultato<VoceControllata> {
    let tipologia = elenchi::tipologia(conn, v.tipologia_id.trim())?;
    let (elementi, arcata, quantita) = if tipologia.per_elementi {
        let elementi = elementi_validi(&v.elementi)?;
        let quantita = if elementi.is_empty() { v.quantita.unwrap_or(1) } else { elementi.len() as i64 };
        (elementi, None, quantita)
    } else {
        (Vec::new(), v.arcata.filter(|_| !tipologia.a_pezzi), v.quantita.unwrap_or(1))
    };
    if !(1..=99).contains(&quantita) {
        return Err(Errore::dominio("QUANTITA", "La quantità va da 1 a 99."));
    }
    let prezzo_cent = if vede_prezzi { Some(listino::controlla_prezzo(v.prezzo_cent.unwrap_or(0))?) } else { None };
    Ok(VoceControllata {
        tipologia_id: tipologia.id,
        elementi,
        arcata,
        materiale: testo::riga(&v.materiale, 60, "MATERIALE", "Materiale")?,
        colore: testo::riga(&v.colore, 20, "COLORE", "Colore")?,
        quantita,
        prezzo_cent,
        note: testo::riga(&v.note, 200, "NOTE_VOCE", "Note della voce")?,
    })
}

/// Il prezzo di una voce salvata da chi non vede i prezzi. Se è nuova, quello di listino (o concordato col cliente).
/// Se c'era già, si ricalcola solo quando era di listino: un prezzo deciso a mano non si tocca (None).
fn prezzo_automatico(conn: &Connection, cliente: &str, id: Option<&str>, v: &VoceControllata) -> Risultato<Option<i64>> {
    let nuovo = listino::prezzo(conn, cliente, &v.tipologia_id)?.map(|p| p * listino::volte(v.quantita, v.arcata));
    let Some(id) = id else { return Ok(nuovo) };
    let prima = conn
        .query_row(
            "SELECT j.client_id, i.job_type_id, i.quantity, i.arch, i.price_cents FROM job_items i JOIN jobs j ON j.id = i.job_id WHERE i.id = ?1",
            [id],
            |r| {
                let arcata = r.get::<_, Option<String>>(3)?.as_deref().and_then(Arcata::da_db);
                Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, listino::volte(r.get(2)?, arcata), r.get::<_, i64>(4)?))
            },
        )
        .optional()?;
    let Some((cliente, tipologia, volte, prezzo)) = prima else { return Ok(nuovo) };
    let di_listino = listino::prezzo(conn, &cliente, &tipologia)?.is_some_and(|p| p * volte == prezzo);
    Ok(if di_listino { Some(nuovo.unwrap_or(0)) } else { None })
}

/// Scrive una lavorazione nuova (id assente) o modificata, dentro una transazione già aperta.
fn scrivi(conn: &Connection, id: Option<&str>, d: &DatiLavorazione, autore: &Sessione) -> Risultato<String> {
    let vede_prezzi = Permesso::Prezzi.concesso(&autore.permessi);
    let cliente = clienti::cliente(conn, d.cliente_id.trim()).map_err(|_| Errore::dominio("CLIENTE", "Scegli il cliente."))?;
    if id.is_none() && cliente.archiviato_il.is_some() {
        return Err(Errore::dominio("CLIENTE", "Questo cliente è archiviato: ripristinalo prima di registrare un lavoro."));
    }

    let prescrittore = match d.prescrittore_id.as_deref().filter(|s| !s.is_empty()) {
        Some(k) => {
            let k = clienti::contatto(conn, k).map_err(|_| Errore::dominio("PRESCRITTORE", "Il dentista scelto non esiste più."))?;
            if k.cliente_id != cliente.id {
                return Err(Errore::dominio("PRESCRITTORE", "Il dentista scelto non è di questo cliente."));
            }
            Some(k.id)
        }
        None => None,
    };

    let ricevuta = data(&d.ricevuta_il, "RICEVUTA", "Ricevuta il")?;
    let consegna = data(&d.consegna_il, "CONSEGNA", "Consegna")?;
    if consegna < ricevuta {
        return Err(Errore::dominio("CONSEGNA", "La consegna non può precedere la ricezione."));
    }
    let consegna_ora = ora(d.consegna_ora.as_deref())?;
    if let Some(eta) = d.eta_paziente {
        if !(0..=120).contains(&eta) {
            return Err(Errore::dominio("ETA", "Età non valida."));
        }
    }
    let priorita = match d.priorita_id.as_deref().filter(|s| !s.is_empty()) {
        Some(p) if elenchi::esiste_priorita(conn, p)? => p.to_string(),
        Some(_) => return Err(Errore::dominio("PRIORITA", "Priorità non valida.")),
        None => elenchi::priorita_predefinita(conn)?,
    };
    let descrizione = testo::paragrafo(&d.descrizione, 2000, "DESCRIZIONE", "Descrizione")?;
    let note = testo::paragrafo(&d.note, 4000, "NOTE", "Note")?;

    if d.voci.is_empty() {
        return Err(Errore::dominio("VOCI", "Aggiungi almeno una voce: cosa c'è da fare?"));
    }
    if d.voci.len() > VOCI_MASSIME {
        return Err(Errore::dominio("VOCI", format!("Al massimo {VOCI_MASSIME} voci per lavorazione.")));
    }
    let mut voci = d
        .voci
        .iter()
        .map(|v| Ok((v.id.clone(), controlla_voce(conn, v, vede_prezzi)?)))
        .collect::<Risultato<Vec<_>>>()?;
    if !vede_prezzi {
        for (id, v) in &mut voci {
            v.prezzo_cent = prezzo_automatico(conn, &cliente.id, id.as_deref(), v)?;
        }
    }

    let mut materiale: Vec<(Option<String>, String, bool)> = Vec::new();
    for m in &d.materiale {
        let nome = testo::riga(&m.nome, 60, "MATERIALE_RICEVUTO", "Materiale ricevuto")?;
        if !nome.is_empty() && !materiale.iter().any(|(_, n, _)| n.to_lowercase() == nome.to_lowercase()) {
            materiale.push((m.id.clone(), nome, m.da_restituire));
        }
    }

    // Il paziente: uno già registrato per questo cliente, oppure uno nuovo da registrare ora.
    let paziente = match d.paziente_id.as_deref().filter(|s| !s.is_empty()) {
        Some(p) => {
            let p = pazienti::paziente(conn, p).map_err(|_| Errore::dominio("PAZIENTE", "Il paziente scelto non esiste più."))?;
            if p.cliente_id != cliente.id {
                return Err(Errore::dominio("PAZIENTE", "Il paziente scelto non è di questo cliente."));
            }
            Some(p.id)
        }
        None => match &d.nuovo_paziente {
            Some(nuovo) if !(nuovo.nome.trim().is_empty() && nuovo.cognome.trim().is_empty()) => {
                Some(pazienti::salva(conn, None, &cliente.id, nuovo, autore)?.id)
            }
            _ => None,
        },
    };

    let ora_adesso = adesso_utc();
    let id = match id {
        Some(id) => {
            let n = conn.execute(
                "UPDATE jobs SET client_id = ?2, prescriber_id = ?3, patient_id = ?4, patient_age = ?5, received_on = ?6, due_on = ?7,
                        due_time = ?8, priority_id = ?9, description = ?10, notes = ?11, updated_at = ?12, updated_by = ?13
                 WHERE id = ?1",
                params![
                    id, cliente.id, prescrittore, paziente, d.eta_paziente, ricevuta.format(FORMATO_DATA).to_string(),
                    consegna.format(FORMATO_DATA).to_string(), consegna_ora, priorita, descrizione, note, ora_adesso, autore.utente.id
                ],
            )?;
            if n == 0 {
                return Err(Errore::dominio("LAVORAZIONE_NON_TROVATA", "Questa lavorazione non esiste più."));
            }
            registra(conn, Some(&autore.utente.id), "lavorazione_modificata", Some("jobs"), Some(id), None)?;
            id.to_string()
        }
        None => {
            let id = nuovo_id();
            let (numero, codice) = assegna_numero(conn, ricevuta.year())?;
            let iniziale = elenchi::primo_stato(conn, Fase::DaIniziare)?;
            conn.execute(
                "INSERT INTO jobs (id, code, year, number, client_id, prescriber_id, patient_id, patient_age, received_on, due_on, due_time,
                                   status_id, priority_id, description, notes, created_at, updated_at, created_by, updated_by)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?16, ?17, ?17)",
                params![
                    id, codice, ricevuta.year(), numero, cliente.id, prescrittore, paziente, d.eta_paziente,
                    ricevuta.format(FORMATO_DATA).to_string(), consegna.format(FORMATO_DATA).to_string(), consegna_ora,
                    iniziale.id, priorita, descrizione, note, ora_adesso, autore.utente.id
                ],
            )?;
            aggiungi_storico(conn, &id, None, &iniziale.id, "", autore)?;
            registra(conn, Some(&autore.utente.id), "lavorazione_creata", Some("jobs"), Some(&id), Some(&codice))?;
            id
        }
    };
    salva_voci(conn, &id, &voci)?;
    salva_materiale(conn, &id, &materiale)?;
    Ok(id)
}

/// Crea (id assente) o modifica una lavorazione con le sue voci e il materiale ricevuto.
/// Lo stato si cambia a parte, con `cambia_stato`, così ogni cambio resta nello storico.
pub fn salva(conn: &Connection, id: Option<&str>, dati: &DatiLavorazione, autore: &Sessione) -> Risultato<Lavorazione> {
    let tx = conn.unchecked_transaction()?;
    let nuova = id.is_none();
    let id = scrivi(&tx, id, dati, autore)?;
    campi::salva_valori(&tx, Entita::Lavorazione, &id, &dati.campi)?;
    if let Some(ritiro) = dati.da_ritiro_id.as_deref().filter(|r| nuova && !r.is_empty()) {
        attivita::collega_ritiro(&tx, ritiro, &id)?;
    }
    tx.commit()?;
    lavorazione(conn, &id, Permesso::Prezzi.concesso(&autore.permessi))
}

/// Cambio di stato con le regole del §4.2. `oggi` è la data locale.
pub fn cambia_stato(conn: &Connection, id: &str, d: &DatiCambioStato, autore: &Sessione, oggi: NaiveDate) -> Risultato<Lavorazione> {
    let vede_prezzi = Permesso::Prezzi.concesso(&autore.permessi);
    let l = lavorazione(conn, id, true)?;
    let prima = elenchi::stato(conn, &l.stato_id)?;
    let dopo = elenchi::stato(conn, d.stato_id.trim())?;
    if dopo.id == prima.id {
        return lavorazione(conn, id, vede_prezzi);
    }
    if !dopo.attivo {
        return Err(Errore::dominio("STATO_NON_ATTIVO", "Questo stato non è più in uso."));
    }
    let mut nota = testo::paragrafo(&d.nota, 300, "NOTA", "Nota")?;
    let oggi_txt = oggi.format(FORMATO_DATA).to_string();
    let ora_adesso = adesso_utc();

    let tx = conn.unchecked_transaction()?;
    match dopo.fase {
        Fase::Sospesa => {
            let motivo = testo::riga(&d.motivo, 200, "MOTIVO", "Motivo")?;
            if motivo.is_empty() {
                return Err(Errore::dominio("MOTIVO", "Scrivi il motivo della sospensione."));
            }
            let sollecitare = data_facoltativa(d.sollecitare_il.as_deref(), "SOLLECITARE", "Sollecitare il")?
                .ok_or_else(|| Errore::dominio("SOLLECITARE", "Indica quando sollecitare."))?;
            tx.execute(
                "UPDATE jobs SET suspended_reason = ?2, follow_up_on = ?3 WHERE id = ?1",
                params![id, motivo, sollecitare.format(FORMATO_DATA).to_string()],
            )?;
            nota = if nota.is_empty() { motivo } else { format!("{motivo}. {nota}") };
        }
        Fase::Esterna => {
            let laboratorio = d.laboratorio_id.as_deref().filter(|s| !s.is_empty()).ok_or_else(|| Errore::dominio("LABORATORIO", "Scegli il laboratorio esterno."))?;
            let laboratorio = elenchi::laboratorio_esterno(conn, laboratorio)?;
            if !laboratorio.attivo {
                return Err(Errore::dominio("LABORATORIO", "Questo laboratorio esterno non è più attivo."));
            }
            let rientro = data_facoltativa(d.rientro_previsto.as_deref(), "RIENTRO", "Rientro previsto")?
                .ok_or_else(|| Errore::dominio("RIENTRO", "Indica il rientro previsto."))?;
            if rientro < oggi {
                return Err(Errore::dominio("RIENTRO", "Il rientro previsto non può essere già passato."));
            }
            tx.execute(
                "UPDATE jobs SET external_lab_id = ?2, external_sent_on = ?3, external_expected_on = ?4, external_returned_on = NULL WHERE id = ?1",
                params![id, laboratorio.id, oggi_txt, rientro.format(FORMATO_DATA).to_string()],
            )?;
            let affidata = format!("Affidata a {}, rientro previsto il {}", laboratorio.nome, data_it(rientro));
            nota = if nota.is_empty() { affidata } else { format!("{affidata}. {nota}") };
        }
        _ => {}
    }
    if prima.fase == Fase::Sospesa && dopo.fase != Fase::Sospesa {
        tx.execute("UPDATE jobs SET suspended_reason = NULL, follow_up_on = NULL WHERE id = ?1", [id])?;
    }
    if prima.fase == Fase::Esterna && dopo.fase != Fase::Esterna {
        tx.execute("UPDATE jobs SET external_returned_on = ?2 WHERE id = ?1", params![id, oggi_txt])?;
    }
    // La consegna effettiva serve al riepilogo mensile e alla puntualità; tornando indietro si cancella.
    let consegnata = if dopo.fase == Fase::Consegnata { Some(ora_adesso.clone()) } else { None };
    tx.execute(
        "UPDATE jobs SET status_id = ?2, delivered_at = ?3, updated_at = ?4, updated_by = ?5 WHERE id = ?1",
        params![id, dopo.id, consegnata, ora_adesso, autore.utente.id],
    )?;
    aggiungi_storico(&tx, id, Some(&prima.id), &dopo.id, &nota, autore)?;
    attivita::sincronizza(&tx, id, autore)?;
    registra(&tx, Some(&autore.utente.id), "stato_cambiato", Some("jobs"), Some(id), Some(&format!("{} → {}", prima.nome, dopo.nome)))?;
    tx.commit()?;
    lavorazione(conn, id, vede_prezzi)
}

/// Sposta la consegna (data e ora "entro le"); l'evento resta nello storico con l'eventuale motivo.
pub fn sposta_consegna(
    conn: &Connection,
    id: &str,
    consegna_il: &str,
    consegna_ora: Option<&str>,
    motivo: &str,
    autore: &Sessione,
) -> Risultato<Lavorazione> {
    let l = lavorazione(conn, id, true)?;
    let ricevuta = data(&l.ricevuta_il, "RICEVUTA", "Ricevuta il")?;
    let prima = data(&l.consegna_il, "CONSEGNA", "Consegna")?;
    let consegna = data(consegna_il, "CONSEGNA", "Consegna")?;
    if consegna < ricevuta {
        return Err(Errore::dominio("CONSEGNA", "La consegna non può precedere la ricezione."));
    }
    let consegna_ora = ora(consegna_ora)?;
    let motivo = testo::riga(motivo, 200, "MOTIVO", "Motivo")?;
    let mut nota = if consegna == prima {
        format!("Consegna del {}: {}", data_it(consegna), consegna_ora.as_deref().map_or("in giornata".to_string(), |o| format!("entro le {o}")))
    } else {
        format!("Consegna spostata dal {} al {}", data_it(prima), data_it(consegna))
    };
    if !motivo.is_empty() {
        nota = format!("{nota}. {motivo}");
    }
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "UPDATE jobs SET due_on = ?2, due_time = ?3, updated_at = ?4, updated_by = ?5 WHERE id = ?1",
        params![id, consegna.format(FORMATO_DATA).to_string(), consegna_ora, adesso_utc(), autore.utente.id],
    )?;
    aggiungi_storico(&tx, id, Some(&l.stato_id), &l.stato_id, &nota, autore)?;
    registra(&tx, Some(&autore.utente.id), "consegna_spostata", Some("jobs"), Some(id), None)?;
    tx.commit()?;
    lavorazione(conn, id, Permesso::Prezzi.concesso(&autore.permessi))
}

/// Segna il materiale ricevuto come restituito allo studio (o annulla la restituzione).
pub fn segna_restituito(conn: &Connection, materiale_id: &str, restituito: bool, autore: &Sessione, oggi: NaiveDate) -> Risultato<Lavorazione> {
    let job: String = conn
        .query_row("SELECT job_id FROM job_received_items WHERE id = ?1", [materiale_id], |r| r.get(0))
        .optional()?
        .ok_or_else(|| Errore::dominio("MATERIALE_NON_TROVATO", "Questo materiale non è più nella lavorazione."))?;
    conn.execute(
        "UPDATE job_received_items SET to_return = 1, returned_at = ?2 WHERE id = ?1",
        params![materiale_id, restituito.then(|| oggi.format(FORMATO_DATA).to_string())],
    )?;
    registra(conn, Some(&autore.utente.id), "materiale_restituito", Some("jobs"), Some(&job), None)?;
    lavorazione(conn, &job, Permesso::Prezzi.concesso(&autore.permessi))
}

/// Rifacimento (§4.3): una nuova lavorazione collegata all'originale, con il motivo.
/// Gratuito: prezzi a zero; altrimenti gli stessi prezzi dell'originale (anche se chi lo crea non li vede).
pub fn crea_rifacimento(
    conn: &Connection,
    id: &str,
    motivo: &str,
    gratuito: bool,
    consegna_il: &str,
    autore: &Sessione,
    oggi: NaiveDate,
) -> Risultato<Lavorazione> {
    let motivo = testo::riga(motivo, 60, "MOTIVO", "Motivo")?;
    if motivo.is_empty() {
        return Err(Errore::dominio("MOTIVO", "Scegli il motivo del rifacimento."));
    }
    let o = lavorazione(conn, id, true)?;
    let dati = DatiLavorazione {
        cliente_id: o.cliente_id.clone(),
        prescrittore_id: o.prescrittore_id.clone(),
        paziente_id: o.paziente_id.clone(),
        nuovo_paziente: None,
        eta_paziente: o.eta_paziente,
        ricevuta_il: oggi.format(FORMATO_DATA).to_string(),
        consegna_il: consegna_il.to_string(),
        consegna_ora: None,
        priorita_id: Some(o.priorita_id.clone()),
        descrizione: o.descrizione.clone(),
        note: String::new(),
        da_ritiro_id: None,
        // Il rifacimento ripete le informazioni in più dell'originale.
        campi: o.campi.clone().into_iter().collect(),
        voci: o
            .voci
            .iter()
            .map(|v| DatiVoce {
                id: None,
                tipologia_id: v.tipologia_id.clone(),
                elementi: v.elementi.clone(),
                arcata: v.arcata,
                materiale: v.materiale.clone(),
                colore: v.colore.clone(),
                quantita: Some(v.quantita),
                prezzo_cent: Some(0),
                note: v.note.clone(),
            })
            .collect(),
        materiale: Vec::new(),
    };
    let tx = conn.unchecked_transaction()?;
    // Il rifacimento si registra anche per un cliente archiviato nel frattempo.
    let archiviato: Option<String> = tx.query_row("SELECT archived_at FROM clients WHERE id = ?1", [&o.cliente_id], |r| r.get(0))?;
    if archiviato.is_some() {
        tx.execute("UPDATE clients SET archived_at = NULL WHERE id = ?1", [&o.cliente_id])?;
    }
    let nuovo = scrivi(&tx, None, &dati, autore)?;
    if archiviato.is_some() {
        tx.execute("UPDATE clients SET archived_at = ?2 WHERE id = ?1", params![o.cliente_id, archiviato])?;
    }
    tx.execute("UPDATE jobs SET remake_of_id = ?2, remake_reason = ?3 WHERE id = ?1", params![nuovo, id, motivo])?;
    if gratuito {
        tx.execute("UPDATE job_items SET price_cents = 0 WHERE job_id = ?1", [&nuovo])?;
    } else {
        tx.execute(
            "UPDATE job_items SET price_cents = coalesce(
                (SELECT o.price_cents FROM job_items o WHERE o.job_id = ?2 AND o.sort_order = job_items.sort_order), 0)
             WHERE job_id = ?1",
            params![nuovo, id],
        )?;
    }
    registra(&tx, Some(&autore.utente.id), "rifacimento_creato", Some("jobs"), Some(&nuovo), Some(&o.codice))?;
    tx.commit()?;
    lavorazione(conn, &nuovo, Permesso::Prezzi.concesso(&autore.permessi))
}

/// Rifacimenti nati da una lavorazione: (id, codice, motivo, stato).
pub fn rifacimenti(conn: &Connection, id: &str) -> Risultato<Vec<(String, String, String, String)>> {
    let mut st = conn.prepare("SELECT id, code, coalesce(remake_reason, ''), status_id FROM jobs WHERE remake_of_id = ?1 ORDER BY code")?;
    let v = st.query_map([id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

pub fn codice_di(conn: &Connection, id: &str) -> Risultato<Option<String>> {
    Ok(conn.query_row("SELECT code FROM jobs WHERE id = ?1", [id], |r| r.get(0)).optional()?)
}

/// Eliminazione definitiva con voci, materiale e storico. `conferma` è il codice, riscritto da chi elimina.
/// Il codice non si riusa: la numerazione prosegue.
pub fn elimina(conn: &Connection, id: &str, conferma: &str, autore: &Sessione) -> Risultato<()> {
    richiedi(autore, Permesso::Eliminazioni)?;
    let codice = codice_di(conn, id)?.ok_or_else(|| Errore::dominio("LAVORAZIONE_NON_TROVATA", "Questa lavorazione non esiste più."))?;
    if conferma.trim() != codice {
        return Err(Errore::dominio("CONFERMA_ERRATA", "Il codice scritto non corrisponde: la lavorazione non è stata eliminata."));
    }
    let tx = conn.unchecked_transaction()?;
    tx.execute("DELETE FROM jobs WHERE id = ?1", [id])?;
    campi::elimina_valori(&tx, id)?;
    registra(&tx, Some(&autore.utente.id), "lavorazione_eliminata", Some("jobs"), Some(id), Some(&codice))?;
    tx.commit()?;
    Ok(())
}

/// Quante lavorazioni ha un cliente, un dentista o un paziente: chi ne ha non si elimina.
pub fn conta(conn: &Connection, colonna: &str, id: &str) -> Risultato<i64> {
    let sql = match colonna {
        "client_id" => "SELECT count(*) FROM jobs WHERE client_id = ?1",
        "prescriber_id" => "SELECT count(*) FROM jobs WHERE prescriber_id = ?1",
        "patient_id" => "SELECT count(*) FROM jobs WHERE patient_id = ?1",
        _ => return Err(Errore::Interno(format!("colonna non prevista: {colonna}"))),
    };
    Ok(conn.query_row(sql, [id], |r| r.get(0))?)
}

/* ------------------------------------------------------------------ Test */

#[cfg(test)]
pub(crate) mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::clienti::test::sessioni;
    use crate::services::clienti::{DatiCliente, DatiContatto, RuoloContatto};
    use crate::services::elenchi::{DatiLaboratorioEsterno, salva_laboratorio_esterno};

    fn giorno(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, FORMATO_DATA).unwrap()
    }

    pub fn studio(conn: &Connection, s: &Sessione, nome: &str) -> (String, String) {
        let c = clienti::salva(conn, None, &DatiCliente { nome: nome.into(), ..Default::default() }, s).unwrap();
        let k = clienti::salva_contatto(conn, None, &c.id, &DatiContatto {
            ruolo: RuoloContatto::Dentista, titolo: "Dott.".into(), nome: "Anna".into(), cognome: "Verdi".into(),
            telefono: String::new(), whatsapp: String::new(), email: String::new(), note: String::new(), attivo: true,
        }, s).unwrap();
        (c.id, k.id)
    }

    fn corona(elementi: Vec<u8>, prezzo: i64) -> DatiVoce {
        DatiVoce { tipologia_id: "tp-corona".into(), elementi, materiale: "Zirconia".into(), colore: "A2".into(), prezzo_cent: Some(prezzo), ..Default::default() }
    }

    pub fn lavoro(cliente: &str, dentista: Option<&str>) -> DatiLavorazione {
        DatiLavorazione {
            cliente_id: cliente.into(),
            prescrittore_id: dentista.map(Into::into),
            nuovo_paziente: Some(DatiPaziente { nome: "Maria".into(), cognome: "Bianchi".into(), sesso: Some("F".into()) }),
            eta_paziente: Some(54),
            ricevuta_il: "2026-12-18".into(),
            consegna_il: "2026-12-23".into(),
            consegna_ora: Some("12:00".into()),
            voci: vec![corona(vec![21, 11, 11], 18000)],
            materiale: vec![DatiMateriale { id: None, nome: "Modello".into(), da_restituire: true }],
            ..Default::default()
        }
    }

    #[test]
    fn codici_annuali_senza_doppioni() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        let (c, k) = studio(&conn, &titolare, "Studio Rossi");
        assert_eq!(prossimo_codice(&conn, 2026).unwrap(), "2026-0001");
        let a = salva(&conn, None, &lavoro(&c, Some(&k)), &titolare).unwrap();
        let b = salva(&conn, None, &lavoro(&c, Some(&k)), &titolare).unwrap();
        assert_eq!((a.codice.as_str(), b.codice.as_str()), ("2026-0001", "2026-0002"));
        let nuovo_anno = salva(&conn, None, &DatiLavorazione { ricevuta_il: "2027-01-04".into(), consegna_il: "2027-01-08".into(), ..lavoro(&c, None) }, &titolare).unwrap();
        assert_eq!(nuovo_anno.codice, "2027-0001");
        // Un codice eliminato non si riusa.
        elimina(&conn, &b.id, "2026-0002", &titolare).unwrap();
        assert_eq!(salva(&conn, None, &lavoro(&c, None), &titolare).unwrap().codice, "2026-0003");
    }

    #[test]
    fn dati_controllati() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        let (c, _) = studio(&conn, &titolare, "Studio Rossi");
        let (_, k_altro) = studio(&conn, &titolare, "Studio Verdi");
        let prova = |d: DatiLavorazione| salva(&conn, None, &d, &titolare).unwrap_err().codice();
        assert_eq!(prova(DatiLavorazione { cliente_id: String::new(), ..lavoro(&c, None) }), "CLIENTE");
        assert_eq!(prova(DatiLavorazione { voci: vec![], ..lavoro(&c, None) }), "VOCI");
        assert_eq!(prova(DatiLavorazione { consegna_il: "2026-12-10".into(), ..lavoro(&c, None) }), "CONSEGNA");
        assert_eq!(prova(DatiLavorazione { ricevuta_il: "18/12/2026".into(), ..lavoro(&c, None) }), "RICEVUTA");
        assert_eq!(prova(DatiLavorazione { consegna_ora: Some("25:00".into()), ..lavoro(&c, None) }), "ORA");
        assert_eq!(prova(DatiLavorazione { eta_paziente: Some(130), ..lavoro(&c, None) }), "ETA");
        assert_eq!(prova(lavoro(&c, Some(&k_altro))), "PRESCRITTORE");
        assert_eq!(prova(DatiLavorazione { voci: vec![corona(vec![19], 0)], ..lavoro(&c, None) }), "ELEMENTI");
        assert_eq!(prova(DatiLavorazione { voci: vec![DatiVoce { tipologia_id: "tp-inesistente".into(), ..Default::default() }], ..lavoro(&c, None) }), "TIPOLOGIA");
        assert_eq!(prova(DatiLavorazione { voci: vec![corona(vec![11], -5)], ..lavoro(&c, None) }), "PREZZO");
        // Nessuna lavorazione è stata scritta a metà.
        let n: i64 = conn.query_row("SELECT count(*) FROM jobs", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 0);
    }

    #[test]
    fn voci_paziente_e_materiale() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        let (c, k) = studio(&conn, &titolare, "Studio Rossi");
        let mut d = lavoro(&c, Some(&k));
        d.voci.push(DatiVoce { tipologia_id: "tp-totale".into(), elementi: vec![11], arcata: Some(Arcata::Superiore), prezzo_cent: Some(50000), ..Default::default() });
        let l = salva(&conn, None, &d, &titolare).unwrap();
        // Elementi ordinati e senza ripetizioni; la quantità è il numero di elementi.
        assert_eq!(l.voci[0].elementi, vec![11, 21]);
        assert_eq!(l.voci[0].quantita, 2);
        // Le protesi su arcata non hanno elementi.
        assert!(l.voci[1].elementi.is_empty());
        assert_eq!(l.voci[1].arcata, Some(Arcata::Superiore));
        assert_eq!(l.totale_cent, Some(68000));
        assert_eq!(l.fase, Fase::DaIniziare);
        // Il paziente nuovo è registrato nello studio.
        let p = pazienti::pazienti(&conn, &c).unwrap();
        assert_eq!(p.len(), 1);
        assert_eq!(l.paziente_id.as_deref(), Some(p[0].id.as_str()));

        let e = elenco(&conn, &FiltroLavorazioni { cliente_id: Some(c.clone()), ..Default::default() }, true).unwrap();
        assert_eq!(e.len(), 1);
        assert_eq!(e[0].paziente.as_deref(), Some("Maria Bianchi"));
        assert_eq!(e[0].dentista.as_deref(), Some("Dott. Anna Verdi"));
        assert!(e[0].da_restituire);
        let l = segna_restituito(&conn, &l.materiale[0].id, true, &titolare, giorno("2026-12-20")).unwrap();
        assert_eq!(l.materiale[0].restituito_il.as_deref(), Some("2026-12-20"));
        assert!(!elenco(&conn, &FiltroLavorazioni::default(), true).unwrap()[0].da_restituire);

        // Modifica: una voce tolta, il materiale resta con la sua restituzione.
        let mut m = lavoro(&c, Some(&k));
        m.paziente_id = l.paziente_id.clone();
        m.nuovo_paziente = None;
        m.voci = vec![DatiVoce { id: Some(l.voci[0].id.clone()), ..corona(vec![11, 12, 21], 27000) }];
        m.materiale = vec![DatiMateriale { id: Some(l.materiale[0].id.clone()), nome: "Modello".into(), da_restituire: true }];
        let l2 = salva(&conn, Some(&l.id), &m, &titolare).unwrap();
        assert_eq!(l2.voci.len(), 1);
        assert_eq!(l2.voci[0].id, l.voci[0].id);
        assert_eq!(l2.voci[0].quantita, 3);
        assert_eq!(l2.materiale[0].restituito_il.as_deref(), Some("2026-12-20"));
        assert_eq!(pazienti::pazienti(&conn, &c).unwrap().len(), 1);
    }

    #[test]
    fn prezzi_solo_per_chi_li_vede() {
        let conn = in_memoria();
        let (titolare, segreteria) = sessioni(&conn);
        let mut senza_prezzi = segreteria.clone();
        senza_prezzi.permessi.prezzi = false;
        let (c, k) = studio(&conn, &titolare, "Studio Rossi");
        let l = salva(&conn, None, &lavoro(&c, Some(&k)), &titolare).unwrap();

        let vista = lavorazione(&conn, &l.id, false).unwrap();
        assert_eq!(vista.totale_cent, None);
        assert!(vista.voci.iter().all(|v| v.prezzo_cent.is_none()));
        assert!(elenco(&conn, &FiltroLavorazioni::default(), false).unwrap()[0].totale_cent.is_none());

        // Chi non vede i prezzi modifica la lavorazione senza azzerarli, anche se prova a mandarne uno.
        let mut d = lavoro(&c, Some(&k));
        d.paziente_id = l.paziente_id.clone();
        d.nuovo_paziente = None;
        d.descrizione = "Aggiunta nota".into();
        d.voci = vec![
            DatiVoce { id: Some(l.voci[0].id.clone()), prezzo_cent: Some(1), ..corona(vec![11, 21], 0) },
            corona(vec![36], 99999),
        ];
        let m = salva(&conn, Some(&l.id), &d, &senza_prezzi).unwrap();
        assert_eq!(m.totale_cent, None);
        let m = lavorazione(&conn, &l.id, true).unwrap();
        assert_eq!(m.voci[0].prezzo_cent, Some(18000));
        assert_eq!(m.voci[1].prezzo_cent, Some(0));
    }

    #[test]
    fn stati_e_storico() {
        let conn = in_memoria();
        let (titolare, segreteria) = sessioni(&conn);
        let (c, k) = studio(&conn, &titolare, "Studio Rossi");
        let l = salva(&conn, None, &lavoro(&c, Some(&k)), &titolare).unwrap();
        let oggi = giorno("2026-12-19");
        let cambia = |stato: &str, extra: DatiCambioStato| cambia_stato(&conn, &l.id, &DatiCambioStato { stato_id: stato.into(), ..extra }, &segreteria, oggi);

        let x = cambia("st-lavorazione", DatiCambioStato::default()).unwrap();
        assert_eq!(x.fase, Fase::InCorso);

        // Sospensione: servono motivo e data; riprendendo il lavoro si tolgono.
        assert_eq!(cambia("st-sospesa", DatiCambioStato::default()).unwrap_err().codice(), "MOTIVO");
        assert_eq!(cambia("st-sospesa", DatiCambioStato { motivo: "Attesa impronta".into(), ..Default::default() }).unwrap_err().codice(), "SOLLECITARE");
        let x = cambia("st-sospesa", DatiCambioStato { motivo: "Attesa impronta".into(), sollecitare_il: Some("2026-12-21".into()), ..Default::default() }).unwrap();
        assert_eq!(x.sospensione.as_ref().unwrap().sollecitare_il.as_deref(), Some("2026-12-21"));
        assert!(cambia("st-lavorazione", DatiCambioStato::default()).unwrap().sospensione.is_none());

        // Laboratorio esterno: laboratorio e rientro; al rientro si segna la data.
        assert_eq!(cambia("st-esterno", DatiCambioStato::default()).unwrap_err().codice(), "LABORATORIO");
        let lab = salva_laboratorio_esterno(&conn, None, &DatiLaboratorioEsterno { nome: "Fresaggio Alfa".into(), ..Default::default() }, &titolare).unwrap();
        assert_eq!(cambia("st-esterno", DatiCambioStato { laboratorio_id: Some(lab.id.clone()), ..Default::default() }).unwrap_err().codice(), "RIENTRO");
        let x = cambia("st-esterno", DatiCambioStato { laboratorio_id: Some(lab.id.clone()), rientro_previsto: Some("2026-12-22".into()), ..Default::default() }).unwrap();
        let e = x.esterno.unwrap();
        assert_eq!((e.laboratorio.as_str(), e.inviata_il.as_deref()), ("Fresaggio Alfa", Some("2026-12-19")));
        let x = cambia("st-pronta", DatiCambioStato::default()).unwrap();
        assert_eq!(x.esterno.unwrap().rientrata_il.as_deref(), Some("2026-12-19"));

        // Consegnata: si registra quando; tornando indietro si cancella.
        assert!(cambia("st-consegnata", DatiCambioStato::default()).unwrap().consegnata_il.is_some());
        assert!(cambia("st-pronta", DatiCambioStato::default()).unwrap().consegnata_il.is_none());

        sposta_consegna(&conn, &l.id, "2026-12-24", Some("10:00"), "Richiesto dal dentista", &segreteria).unwrap();
        let s = storico(&conn, &l.id).unwrap();
        assert_eq!(s.len(), 9);
        assert_eq!(s[0].da_stato_id, None);
        assert_eq!(s[0].autore.as_deref(), Some("Christian"));
        assert!(s[2].nota.starts_with("Attesa impronta"));
        assert_eq!(s[8].nota, "Consegna spostata dal 23/12/2026 al 24/12/2026. Richiesto dal dentista");
        assert_eq!(s[8].da_stato_id, Some(s[8].a_stato_id.clone()));
    }

    #[test]
    fn conteggi_aperte_e_in_ritardo() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        let (c, k) = studio(&conn, &titolare, "Studio Rossi");
        let ora = |s: &str| NaiveTime::parse_from_str(s, "%H:%M").unwrap();
        // Consegna il 23/12 entro le 12:00.
        let l = salva(&conn, None, &lavoro(&c, Some(&k)), &titolare).unwrap();
        salva(&conn, None, &DatiLavorazione { consegna_ora: None, ..lavoro(&c, Some(&k)) }, &titolare).unwrap();

        // Il carico conta le consegne di ogni giorno, senza la lavorazione che si sta modificando.
        let carico = |oggi: &str, escludi: Option<&str>| carico_consegne(&conn, giorno(oggi), escludi).unwrap().into_iter().collect::<Vec<_>>();
        assert_eq!(carico("2026-12-18", None), vec![("2026-12-23".to_string(), 2)]);
        assert_eq!(carico("2026-12-18", Some(&l.id)), vec![("2026-12-23".to_string(), 1)]);
        assert!(carico("2026-12-24", None).is_empty());

        let n = conteggi(&conn, giorno("2026-12-22"), ora("18:00")).unwrap();
        assert_eq!((n.aperte, n.in_ritardo), (2, 0));
        // Il giorno della consegna conta l'orario; senza orario, c'è tempo fino a sera.
        let n = conteggi(&conn, giorno("2026-12-23"), ora("12:30")).unwrap();
        assert_eq!((n.aperte, n.in_ritardo), (2, 1));
        let n = conteggi(&conn, giorno("2026-12-24"), ora("08:00")).unwrap();
        assert_eq!(n.in_ritardo, 2);
        // Le consegnate non contano.
        cambia_stato(&conn, &l.id, &DatiCambioStato { stato_id: "st-consegnata".into(), ..Default::default() }, &titolare, giorno("2026-12-23")).unwrap();
        let n = conteggi(&conn, giorno("2026-12-24"), ora("08:00")).unwrap();
        assert_eq!((n.aperte, n.in_ritardo), (1, 1));
    }

    #[test]
    fn rifacimenti_collegati() {
        let conn = in_memoria();
        let (titolare, segreteria) = sessioni(&conn);
        let mut senza_prezzi = segreteria.clone();
        senza_prezzi.permessi.prezzi = false;
        let (c, k) = studio(&conn, &titolare, "Studio Rossi");
        let l = salva(&conn, None, &lavoro(&c, Some(&k)), &titolare).unwrap();
        let oggi = giorno("2026-12-28");
        let gratis = crea_rifacimento(&conn, &l.id, "Non calza", true, "2027-01-05", &titolare, oggi).unwrap();
        assert_eq!(gratis.codice, "2026-0002");
        assert_eq!(gratis.rifacimento_di.as_deref(), Some(l.id.as_str()));
        assert_eq!(gratis.motivo_rifacimento.as_deref(), Some("Non calza"));
        assert_eq!(gratis.totale_cent, Some(0));
        assert_eq!(gratis.paziente_id, l.paziente_id);
        assert_eq!(gratis.voci[0].elementi, vec![11, 21]);
        // Chi non vede i prezzi può comunque creare un rifacimento "come l'originale".
        let pagato = crea_rifacimento(&conn, &l.id, "Colore", false, "2027-01-05", &senza_prezzi, oggi).unwrap();
        assert_eq!(lavorazione(&conn, &pagato.id, true).unwrap().totale_cent, Some(18000));
        assert_eq!(rifacimenti(&conn, &l.id).unwrap().len(), 2);
        assert!(elenco(&conn, &FiltroLavorazioni::default(), true).unwrap().iter().filter(|x| x.rifacimento).count() == 2);
        assert_eq!(crea_rifacimento(&conn, &l.id, " ", true, "2027-01-05", &titolare, oggi).unwrap_err().codice(), "MOTIVO");
    }

    #[test]
    fn chi_ha_lavorazioni_non_si_elimina() {
        let conn = in_memoria();
        let (titolare, segreteria) = sessioni(&conn);
        let (c, k) = studio(&conn, &titolare, "Studio Rossi");
        let l = salva(&conn, None, &lavoro(&c, Some(&k)), &titolare).unwrap();
        assert_eq!(clienti::elimina(&conn, &c, "Studio Rossi", &titolare).unwrap_err().codice(), "CLIENTE_CON_LAVORAZIONI");
        assert_eq!(clienti::elimina_contatto(&conn, &k, &titolare).unwrap_err().codice(), "CONTATTO_CON_LAVORAZIONI");
        assert_eq!(pazienti::elimina(&conn, l.paziente_id.as_deref().unwrap(), &titolare).unwrap_err().codice(), "PAZIENTE_CON_LAVORAZIONI");

        // Eliminare una lavorazione: permesso e codice riscritto.
        assert_eq!(elimina(&conn, &l.id, &l.codice, &segreteria).unwrap_err().codice(), "NON_PERMESSO");
        assert_eq!(elimina(&conn, &l.id, "2026-0009", &titolare).unwrap_err().codice(), "CONFERMA_ERRATA");
        elimina(&conn, &l.id, &l.codice, &titolare).unwrap();
        let resti: i64 = conn
            .query_row("SELECT (SELECT count(*) FROM job_items) + (SELECT count(*) FROM job_received_items) + (SELECT count(*) FROM job_status_history)", [], |r| r.get(0))
            .unwrap();
        assert_eq!(resti, 0);
        clienti::elimina(&conn, &c, "Studio Rossi", &titolare).unwrap();
    }
}
