//! Riepiloghi e statistiche (docs §3.1 "Riepiloghi e statistiche", §4.5 chiusura del mese).
//!
//! - Riepilogo mensile: per ogni dentista (o cliente privato) le lavorazioni consegnate nel mese,
//!   con voci, prezzi e totale: è la base per preparare la fattura nel programma delle fatture.
//! - Statistiche di un periodo: ricevute e consegnate, puntualità, tempo medio, rifacimenti e motivi,
//!   lavori per tipologia, per cliente e per dentista, andamento mese per mese.
//!
//! "Consegnata nel mese" usa il giorno della consegna sull'orologio del PC (l'istante è salvato in UTC).
//! I prezzi arrivano solo a chi ha il permesso di vederli.

use std::collections::HashMap;

use chrono::{Datelike, Duration, Months, NaiveDate};
use rusqlite::{Connection, ToSql, params};
use serde::{Deserialize, Serialize};

use super::clienti::nome_contatto;
use super::lavorazioni::{FORMATO_DATA, data};
use crate::errore::{Errore, Risultato};

/// Le statistiche coprono al massimo due anni: oltre i grafici non si leggono più.
const GIORNI_MASSIMI: i64 = 731;
const VOCI_IN_CLASSIFICA: usize = 12;

const MESI: [&str; 12] = [
    "gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre",
];

/// "dicembre 2026"
pub fn nome_mese(anno: i32, mese: u32) -> String {
    format!("{} {anno}", MESI[(mese.clamp(1, 12) - 1) as usize])
}

/* ------------------------------------------------------------------ Descrizioni */

/// "14–16", "11, 12, 21, 22": per quadrante, in ordine (come nell'interfaccia).
pub fn formatta_elementi(elementi: &[u8]) -> String {
    let mut ordinati = elementi.to_vec();
    ordinati.sort_unstable();
    ordinati.dedup();
    let mut gruppi: Vec<Vec<u8>> = Vec::new();
    for n in ordinati {
        match gruppi.last_mut() {
            Some(g) if g.last().is_some_and(|&u| u / 10 == n / 10 && n - u == 1) => g.push(n),
            _ => gruppi.push(vec![n]),
        }
    }
    gruppi
        .iter()
        .map(|g| {
            if g.len() > 2 {
                format!("{}–{}", g[0], g[g.len() - 1])
            } else {
                g.iter().map(u8::to_string).collect::<Vec<_>>().join(", ")
            }
        })
        .collect::<Vec<_>>()
        .join(", ")
}

/// "Corona · 11, 21", "Protesi totale · arcata superiore".
pub fn descrivi_voce(tipologia: &str, elementi: &str, arcata: Option<&str>) -> String {
    let elementi: Vec<u8> = elementi.split(',').filter_map(|s| s.trim().parse().ok()).collect();
    let dove = if !elementi.is_empty() {
        formatta_elementi(&elementi)
    } else {
        match arcata {
            Some("upper") => "arcata superiore".into(),
            Some("lower") => "arcata inferiore".into(),
            Some("both") => "entrambe le arcate".into(),
            _ => String::new(),
        }
    };
    if dove.is_empty() { tipologia.to_string() } else { format!("{tipologia} · {dove}") }
}

fn persona(nome: Option<String>, cognome: Option<String>) -> Option<String> {
    let p = format!("{} {}", nome.unwrap_or_default(), cognome.unwrap_or_default()).trim().to_string();
    (!p.is_empty()).then_some(p)
}

/* ------------------------------------------------------------------ Riepilogo mensile */

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoceRiepilogo {
    pub descrizione: String,
    pub quantita: i64,
    pub prezzo_cent: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LavoroRiepilogo {
    pub id: String,
    pub codice: String,
    pub ricevuta_il: String,
    pub consegnata_il: String,
    pub paziente: Option<String>,
    pub voci: Vec<VoceRiepilogo>,
    pub rifacimento: bool,
    pub totale_cent: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GruppoRiepilogo {
    /// Il dentista, oppure il cliente quando la lavorazione non ha un dentista (privati).
    pub chiave: String,
    pub dentista: Option<String>,
    pub cliente_id: String,
    pub cliente: String,
    pub privato: bool,
    pub lavori: Vec<LavoroRiepilogo>,
    pub totale_cent: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RiepilogoMensile {
    pub anno: i32,
    pub mese: u32,
    pub gruppi: Vec<GruppoRiepilogo>,
    pub quante: usize,
    pub totale_cent: Option<i64>,
}

fn limiti_mese(anno: i32, mese: u32) -> Risultato<(NaiveDate, NaiveDate)> {
    let inizio = NaiveDate::from_ymd_opt(anno, mese, 1)
        .filter(|_| (2000..=2100).contains(&anno))
        .ok_or_else(|| Errore::dominio("MESE", "Mese non valido."))?;
    let fine = inizio.checked_add_months(Months::new(1)).map(|d| d - Duration::days(1)).unwrap_or(inizio);
    Ok((inizio, fine))
}

/// Voci di ogni lavorazione consegnata nel periodo: (descrizione, quantità, prezzo).
fn voci_consegnate(conn: &Connection, da: &str, a: &str) -> Risultato<HashMap<String, Vec<(String, i64, i64)>>> {
    let mut st = conn.prepare(
        "SELECT i.job_id, t.name, i.teeth, i.arch, i.quantity, i.price_cents
         FROM job_items i JOIN job_types t ON t.id = i.job_type_id JOIN jobs j ON j.id = i.job_id
         JOIN job_statuses s ON s.id = j.status_id
         WHERE s.phase = 'delivered' AND date(j.delivered_at, 'localtime') BETWEEN ?1 AND ?2
         ORDER BY i.job_id, i.sort_order",
    )?;
    let mut voci: HashMap<String, Vec<(String, i64, i64)>> = HashMap::new();
    for r in st.query_map(params![da, a], |r| {
        Ok((
            r.get::<_, String>(0)?,
            descrivi_voce(&r.get::<_, String>(1)?, &r.get::<_, String>(2)?, r.get::<_, Option<String>>(3)?.as_deref()),
            r.get::<_, i64>(4)?,
            r.get::<_, i64>(5)?,
        ))
    })? {
        let (job, descrizione, quantita, prezzo) = r?;
        voci.entry(job).or_default().push((descrizione, quantita, prezzo));
    }
    Ok(voci)
}

pub fn mensile(conn: &Connection, anno: i32, mese: u32, vede_prezzi: bool) -> Risultato<RiepilogoMensile> {
    let (inizio, fine) = limiti_mese(anno, mese)?;
    let (da, a) = (inizio.format(FORMATO_DATA).to_string(), fine.format(FORMATO_DATA).to_string());
    let mut voci = voci_consegnate(conn, &da, &a)?;

    let mut st = conn.prepare(
        "SELECT j.id, j.code, j.received_on, date(j.delivered_at, 'localtime'), j.client_id, c.name, c.kind, j.prescriber_id,
                k.title, k.first_name, k.last_name, p.first_name, p.last_name, j.remake_of_id IS NOT NULL
         FROM jobs j JOIN job_statuses s ON s.id = j.status_id JOIN clients c ON c.id = j.client_id
         LEFT JOIN client_contacts k ON k.id = j.prescriber_id LEFT JOIN patients p ON p.id = j.patient_id
         WHERE s.phase = 'delivered' AND date(j.delivered_at, 'localtime') BETWEEN ?1 AND ?2
         ORDER BY c.name COLLATE NOCASE, c.id, k.last_name COLLATE NOCASE, k.first_name COLLATE NOCASE, k.id,
                  date(j.delivered_at, 'localtime'), j.code",
    )?;
    let righe = st.query_map(params![da, a], |r| {
        let dentista_id: Option<String> = r.get(7)?;
        let dentista = match &dentista_id {
            Some(_) => Some(nome_contatto(
                &r.get::<_, Option<String>>(8)?.unwrap_or_default(),
                &r.get::<_, Option<String>>(9)?.unwrap_or_default(),
                &r.get::<_, Option<String>>(10)?.unwrap_or_default(),
            )),
            None => None,
        };
        Ok((
            dentista_id,
            dentista,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, String>(6)? == "private",
            LavoroRiepilogo {
                id: r.get(0)?,
                codice: r.get(1)?,
                ricevuta_il: r.get(2)?,
                consegnata_il: r.get(3)?,
                paziente: persona(r.get(11)?, r.get(12)?),
                voci: Vec::new(),
                rifacimento: r.get(13)?,
                totale_cent: None,
            },
        ))
    })?;

    let mut gruppi: Vec<GruppoRiepilogo> = Vec::new();
    let mut posizione: HashMap<String, usize> = HashMap::new();
    let mut quante = 0;
    for r in righe {
        let (dentista_id, dentista, cliente_id, cliente, privato, mut lavoro) = r?;
        let v = voci.remove(&lavoro.id).unwrap_or_default();
        let totale: i64 = v.iter().map(|(_, _, p)| p).sum();
        lavoro.voci = v
            .into_iter()
            .map(|(descrizione, quantita, prezzo)| VoceRiepilogo { descrizione, quantita, prezzo_cent: vede_prezzi.then_some(prezzo) })
            .collect();
        lavoro.totale_cent = vede_prezzi.then_some(totale);
        let chiave = dentista_id.unwrap_or_else(|| format!("cliente:{cliente_id}"));
        let i = *posizione.entry(chiave.clone()).or_insert_with(|| {
            gruppi.push(GruppoRiepilogo {
                chiave,
                dentista,
                cliente_id,
                cliente,
                privato,
                lavori: Vec::new(),
                totale_cent: vede_prezzi.then_some(0),
            });
            gruppi.len() - 1
        });
        let g = &mut gruppi[i];
        g.totale_cent = g.totale_cent.map(|t| t + totale);
        g.lavori.push(lavoro);
        quante += 1;
    }
    let totale_cent = vede_prezzi.then(|| gruppi.iter().filter_map(|g| g.totale_cent).sum());
    Ok(RiepilogoMensile { anno, mese, gruppi, quante, totale_cent })
}

/* ------------------------------------------------------------------ Statistiche */

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Conteggio {
    pub nome: String,
    pub quante: i64,
}

/// Consegnate nel periodo per un cliente o per un dentista.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Consegnate {
    pub id: String,
    pub nome: String,
    /// Per i dentisti: lo studio.
    pub dettaglio: String,
    pub quante: i64,
    pub valore_cent: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Mese {
    /// "2026-12"
    pub mese: String,
    pub ricevute: i64,
    pub consegnate: i64,
    pub valore_cent: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Statistiche {
    pub da: String,
    pub a: String,
    pub ricevute: i64,
    pub consegnate: i64,
    /// Consegnate entro il giorno previsto.
    pub puntuali: i64,
    /// Giorni medi dalla ricezione alla consegna.
    pub giorni_medi: Option<f64>,
    pub valore_cent: Option<i64>,
    /// Rifacimenti ricevuti nel periodo, con i motivi più frequenti.
    pub rifacimenti: i64,
    pub motivi_rifacimento: Vec<Conteggio>,
    /// Lavorazioni ricevute per tipologia (una lavorazione con più tipologie conta in ciascuna).
    pub per_tipologia: Vec<Conteggio>,
    pub per_cliente: Vec<Consegnate>,
    pub per_dentista: Vec<Consegnate>,
    pub per_mese: Vec<Mese>,
}

const CONSEGNATA: &str = "s.phase = 'delivered' AND date(j.delivered_at, 'localtime') BETWEEN ?1 AND ?2";
const VALORE: &str = "(SELECT COALESCE(SUM(i.price_cents), 0) FROM job_items i WHERE i.job_id = j.id)";

/// Solo le lavorazioni di un cliente o di un dentista; vuoto = tutte.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct FiltroStatistiche {
    pub cliente_id: Option<String>,
    pub dentista_id: Option<String>,
}

const FILTRO: &str = "(?3 IS NULL OR j.client_id = ?3) AND (?4 IS NULL OR j.prescriber_id = ?4)";

fn consegnate_per(conn: &Connection, sql: &str, parametri: &[&dyn ToSql], vede_prezzi: bool) -> Risultato<Vec<Consegnate>> {
    let mut st = conn.prepare(sql)?;
    let v = st
        .query_map(parametri, |r| {
            Ok(Consegnate {
                id: r.get(0)?,
                nome: r.get(1)?,
                dettaglio: r.get(2)?,
                quante: r.get(3)?,
                valore_cent: if vede_prezzi { Some(r.get(4)?) } else { None },
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

pub fn statistiche(conn: &Connection, da: &str, a: &str, filtro: &FiltroStatistiche, vede_prezzi: bool) -> Risultato<Statistiche> {
    let inizio = data(da, "DA", "Dal")?;
    let fine = data(a, "A", "Al")?;
    if fine < inizio {
        return Err(Errore::dominio("A", "La fine del periodo non può precedere l'inizio."));
    }
    if (fine - inizio).num_days() > GIORNI_MASSIMI {
        return Err(Errore::dominio("A", "Scegli un periodo di al massimo due anni."));
    }
    let (da, a) = (inizio.format(FORMATO_DATA).to_string(), fine.format(FORMATO_DATA).to_string());

    let parametri: &[&dyn ToSql] = params![da, a, filtro.cliente_id, filtro.dentista_id];

    let ricevute: i64 =
        conn.query_row(&format!("SELECT COUNT(*) FROM jobs j WHERE j.received_on BETWEEN ?1 AND ?2 AND {FILTRO}"), parametri, |r| r.get(0))?;
    let (consegnate, puntuali, giorni_medi, valore): (i64, i64, Option<f64>, i64) = conn.query_row(
        &format!(
            "SELECT COUNT(*), COALESCE(SUM(date(j.delivered_at, 'localtime') <= j.due_on), 0),
                    AVG(julianday(date(j.delivered_at, 'localtime')) - julianday(j.received_on)), COALESCE(SUM({VALORE}), 0)
             FROM jobs j JOIN job_statuses s ON s.id = j.status_id WHERE {CONSEGNATA} AND {FILTRO}"
        ),
        parametri,
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;

    let mut st = conn.prepare(&format!(
        "SELECT COALESCE(NULLIF(trim(j.remake_reason), ''), 'Senza motivo'), COUNT(*) FROM jobs j
         WHERE j.remake_of_id IS NOT NULL AND j.received_on BETWEEN ?1 AND ?2 AND {FILTRO} GROUP BY 1 ORDER BY 2 DESC, 1"
    ))?;
    let motivi_rifacimento = st
        .query_map(parametri, |r| Ok(Conteggio { nome: r.get(0)?, quante: r.get(1)? }))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let rifacimenti = motivi_rifacimento.iter().map(|m| m.quante).sum();

    let mut st = conn.prepare(&format!(
        "SELECT t.name, COUNT(DISTINCT j.id) FROM jobs j JOIN job_items i ON i.job_id = j.id JOIN job_types t ON t.id = i.job_type_id
         WHERE j.received_on BETWEEN ?1 AND ?2 AND {FILTRO} GROUP BY t.id ORDER BY 2 DESC, t.name LIMIT {VOCI_IN_CLASSIFICA}"
    ))?;
    let per_tipologia = st
        .query_map(parametri, |r| Ok(Conteggio { nome: r.get(0)?, quante: r.get(1)? }))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let ordine = if vede_prezzi { "5 DESC, 4 DESC" } else { "4 DESC" };
    let per_cliente = consegnate_per(
        conn,
        &format!(
            "SELECT c.id, c.name, c.city, COUNT(*), COALESCE(SUM({VALORE}), 0)
             FROM jobs j JOIN job_statuses s ON s.id = j.status_id JOIN clients c ON c.id = j.client_id
             WHERE {CONSEGNATA} AND {FILTRO} GROUP BY c.id ORDER BY {ordine}, 2 LIMIT {VOCI_IN_CLASSIFICA}"
        ),
        parametri,
        vede_prezzi,
    )?;
    let per_dentista = consegnate_per(
        conn,
        &format!(
            "SELECT k.id, trim(k.title || ' ' || k.first_name || ' ' || k.last_name), c.name, COUNT(*), COALESCE(SUM({VALORE}), 0)
             FROM jobs j JOIN job_statuses s ON s.id = j.status_id JOIN client_contacts k ON k.id = j.prescriber_id
             JOIN clients c ON c.id = k.client_id
             WHERE {CONSEGNATA} AND {FILTRO} GROUP BY k.id ORDER BY {ordine}, 2 LIMIT {VOCI_IN_CLASSIFICA}"
        ),
        parametri,
        vede_prezzi,
    )?;

    // Mese per mese: tutti i mesi del periodo, anche quelli senza lavori.
    let mut mesi: Vec<Mese> = Vec::new();
    let mut m = inizio.with_day(1).unwrap_or(inizio);
    while m <= fine {
        mesi.push(Mese { mese: m.format("%Y-%m").to_string(), ricevute: 0, consegnate: 0, valore_cent: vede_prezzi.then_some(0) });
        m = m.checked_add_months(Months::new(1)).unwrap_or(fine + Duration::days(1));
    }
    let indice: HashMap<String, usize> = mesi.iter().enumerate().map(|(i, m)| (m.mese.clone(), i)).collect();
    let mut st = conn.prepare(&format!(
        "SELECT substr(j.received_on, 1, 7), COUNT(*) FROM jobs j WHERE j.received_on BETWEEN ?1 AND ?2 AND {FILTRO} GROUP BY 1"
    ))?;
    for r in st.query_map(parametri, |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))? {
        let (mese, n) = r?;
        if let Some(&i) = indice.get(&mese) {
            mesi[i].ricevute = n;
        }
    }
    let mut st = conn.prepare(&format!(
        "SELECT substr(date(j.delivered_at, 'localtime'), 1, 7), COUNT(*), COALESCE(SUM({VALORE}), 0)
         FROM jobs j JOIN job_statuses s ON s.id = j.status_id WHERE {CONSEGNATA} AND {FILTRO} GROUP BY 1"
    ))?;
    for r in st.query_map(parametri, |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?)))? {
        let (mese, n, valore) = r?;
        if let Some(&i) = indice.get(&mese) {
            mesi[i].consegnate = n;
            mesi[i].valore_cent = vede_prezzi.then_some(valore);
        }
    }

    Ok(Statistiche {
        da: da.clone(),
        a: a.clone(),
        ricevute,
        consegnate,
        puntuali,
        giorni_medi,
        valore_cent: vede_prezzi.then_some(valore),
        rifacimenti,
        motivi_rifacimento,
        per_tipologia,
        per_cliente,
        per_dentista,
        per_mese: mesi,
    })
}

#[cfg(test)]
pub(crate) mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::clienti::test::sessioni;
    use crate::services::clienti::{self, DatiCliente, TipoCliente};
    use crate::services::lavorazioni::test::{lavoro, studio};
    use crate::services::lavorazioni::{self, DatiCambioStato, DatiLavorazione, DatiVoce, Lavorazione};
    use crate::services::accesso::Sessione;

    const TUTTE: FiltroStatistiche = FiltroStatistiche { cliente_id: None, dentista_id: None };

    /// Consegna la lavorazione e ne fissa l'istante di consegna (UTC).
    pub fn consegna(conn: &Connection, s: &Sessione, l: &Lavorazione, istante: &str) {
        let oggi = chrono::Local::now().date_naive();
        lavorazioni::cambia_stato(conn, &l.id, &DatiCambioStato { stato_id: "st-consegnata".into(), ..Default::default() }, s, oggi).unwrap();
        conn.execute("UPDATE jobs SET delivered_at = ?2 WHERE id = ?1", params![l.id, istante]).unwrap();
    }

    #[test]
    fn descrizioni_come_nell_interfaccia() {
        assert_eq!(formatta_elementi(&[16, 14, 15, 21, 22, 34]), "14–16, 21, 22, 34");
        assert_eq!(formatta_elementi(&[18, 21]), "18, 21");
        assert_eq!(descrivi_voce("Corona", "11,21", None), "Corona · 11, 21");
        assert_eq!(descrivi_voce("Protesi totale", "", Some("upper")), "Protesi totale · arcata superiore");
        assert_eq!(descrivi_voce("Bite", "", None), "Bite");
        assert_eq!(nome_mese(2026, 12), "dicembre 2026");
    }

    #[test]
    fn riepilogo_per_dentista_con_totali() {
        let conn = in_memoria();
        let (titolare, segreteria) = sessioni(&conn);
        let (rossi, verdi) = studio(&conn, &titolare, "Studio Rossi");
        let privato = clienti::salva(&conn, None, &DatiCliente { tipo: Some(TipoCliente::Privato), nome: "Carlo Neri".into(), ..Default::default() }, &titolare).unwrap();
        let nuova = |cliente: &str, dentista: Option<&str>, prezzo: i64| {
            let mut d = lavoro(cliente, dentista);
            d.materiale.clear();
            d.voci = vec![DatiVoce { tipologia_id: "tp-corona".into(), elementi: vec![11, 12, 13], prezzo_cent: Some(prezzo), ..Default::default() }];
            lavorazioni::salva(&conn, None, &DatiLavorazione { ricevuta_il: "2026-11-02".into(), consegna_il: "2026-11-30".into(), ..d }, &titolare).unwrap()
        };
        let a = nuova(&rossi, Some(&verdi), 30000);
        let b = nuova(&rossi, Some(&verdi), 12050);
        let p = nuova(&privato.id, None, 50000);
        let fuori = nuova(&rossi, Some(&verdi), 99900);
        let aperta = nuova(&rossi, Some(&verdi), 77700);
        consegna(&conn, &titolare, &a, "2026-11-20T10:00:00Z");
        consegna(&conn, &titolare, &b, "2026-11-05T10:00:00Z");
        consegna(&conn, &titolare, &p, "2026-11-30T22:30:00Z"); // in Italia è già il 1° dicembre? Dipende dal fuso del PC.
        consegna(&conn, &titolare, &fuori, "2026-10-31T09:00:00Z");
        let _ = aperta;

        // Il giorno della consegna è quello dell'orologio del PC: il caso di mezzanotte dipende dal fuso.
        let giorno_p: String = conn.query_row("SELECT date('2026-11-30T22:30:00Z', 'localtime')", [], |r| r.get(0)).unwrap();
        let r = mensile(&conn, 2026, 11, true).unwrap();
        let privato_a_novembre = giorno_p.starts_with("2026-11");
        assert_eq!(r.quante, if privato_a_novembre { 3 } else { 2 });
        let rossi_g = &r.gruppi.iter().find(|g| g.dentista.as_deref() == Some("Dott. Anna Verdi")).unwrap();
        assert_eq!(rossi_g.cliente, "Studio Rossi");
        assert_eq!(rossi_g.lavori.iter().map(|l| l.codice.as_str()).collect::<Vec<_>>(), vec![b.codice.as_str(), a.codice.as_str()], "per data di consegna");
        assert_eq!(rossi_g.totale_cent, Some(42050));
        assert_eq!(rossi_g.lavori[0].voci[0].descrizione, "Corona · 11–13");
        assert_eq!(rossi_g.lavori[0].consegnata_il, "2026-11-05");
        assert_eq!(r.totale_cent, Some(if privato_a_novembre { 92050 } else { 42050 }));
        if privato_a_novembre {
            let g = r.gruppi.iter().find(|g| g.privato).unwrap();
            assert_eq!((g.dentista.as_deref(), g.cliente.as_str()), (None, "Carlo Neri"));
        }

        // Senza permesso dei prezzi: stesse righe, nessun importo.
        let senza = mensile(&conn, 2026, 11, false).unwrap();
        assert_eq!(senza.quante, r.quante);
        assert!(senza.totale_cent.is_none() && senza.gruppi.iter().all(|g| g.totale_cent.is_none()));
        assert!(senza.gruppi[0].lavori[0].voci.iter().all(|v| v.prezzo_cent.is_none()));
        let _ = segreteria;

        assert_eq!(mensile(&conn, 2026, 13, true).unwrap_err().codice(), "MESE");
        assert_eq!(mensile(&conn, 2026, 9, true).unwrap().quante, 0);
    }

    #[test]
    fn statistiche_di_un_periodo() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        let (rossi, verdi) = studio(&conn, &titolare, "Studio Rossi");
        let nuova = |ricevuta: &str, consegna_il: &str, tipologia: &str, prezzo: i64| {
            let mut d = lavoro(&rossi, Some(&verdi));
            d.materiale.clear();
            d.voci = vec![DatiVoce { tipologia_id: tipologia.into(), elementi: vec![11], prezzo_cent: Some(prezzo), ..Default::default() }];
            lavorazioni::salva(&conn, None, &DatiLavorazione { ricevuta_il: ricevuta.into(), consegna_il: consegna_il.into(), ..d }, &titolare).unwrap()
        };
        let a = nuova("2026-10-01", "2026-10-10", "tp-corona", 20000);
        let b = nuova("2026-11-02", "2026-11-06", "tp-corona", 10000);
        let c = nuova("2026-11-10", "2026-11-20", "tp-intarsio", 5000);
        consegna(&conn, &titolare, &a, "2026-10-09T09:00:00Z"); // 8 giorni, puntuale
        consegna(&conn, &titolare, &b, "2026-11-09T09:00:00Z"); // 7 giorni, in ritardo
        let _ = c;
        let ricevuto_il = NaiveDate::from_ymd_opt(2026, 11, 15).unwrap();
        lavorazioni::crea_rifacimento(&conn, &a.id, "Colore non corretto", true, "2026-11-25", &titolare, ricevuto_il).unwrap();

        let s = statistiche(&conn, "2026-10-01", "2026-11-30", &TUTTE, true).unwrap();
        assert_eq!((s.ricevute, s.consegnate, s.puntuali), (4, 2, 1));
        assert_eq!(s.giorni_medi, Some(7.5));
        assert_eq!(s.valore_cent, Some(30000));
        assert_eq!(s.rifacimenti, 1);
        assert_eq!(s.motivi_rifacimento[0].nome, "Colore non corretto");
        assert_eq!(s.per_tipologia.iter().map(|t| t.quante).sum::<i64>(), 4);
        assert_eq!(s.per_cliente.len(), 1);
        assert_eq!((s.per_cliente[0].quante, s.per_cliente[0].valore_cent), (2, Some(30000)));
        assert_eq!(s.per_dentista[0].nome, "Dott. Anna Verdi");
        assert_eq!(s.per_mese.iter().map(|m| (m.mese.as_str(), m.ricevute, m.consegnate)).collect::<Vec<_>>(), vec![("2026-10", 1, 1), ("2026-11", 3, 1)]);

        // Di un solo cliente o di un solo dentista: gli altri non contano.
        let (bianchi, neri) = studio(&conn, &titolare, "Studio Bianchi");
        let d = lavorazioni::salva(&conn, None, &lavoro(&bianchi, Some(&neri)), &titolare).unwrap();
        conn.execute("UPDATE jobs SET received_on = '2026-10-05' WHERE id = ?1", [&d.id]).unwrap();
        let di = |cliente: Option<&str>, dentista: Option<&str>| {
            let f = FiltroStatistiche { cliente_id: cliente.map(Into::into), dentista_id: dentista.map(Into::into) };
            let s = statistiche(&conn, "2026-10-01", "2026-11-30", &f, true).unwrap();
            (s.ricevute, s.consegnate, s.rifacimenti, s.per_mese.iter().map(|m| m.ricevute).sum::<i64>(), s.per_cliente.len())
        };
        assert_eq!(di(None, None), (5, 2, 1, 5, 1));
        assert_eq!(di(Some(&rossi), None), (4, 2, 1, 4, 1));
        assert_eq!(di(Some(&bianchi), None), (1, 0, 0, 1, 0));
        assert_eq!(di(Some(&rossi), Some(&neri)), (0, 0, 0, 0, 0));
        assert_eq!(di(None, Some(&verdi)), (4, 2, 1, 4, 1));

        let senza = statistiche(&conn, "2026-10-01", "2026-11-30", &TUTTE, false).unwrap();
        assert!(senza.valore_cent.is_none() && senza.per_mese.iter().all(|m| m.valore_cent.is_none()));
        assert_eq!(statistiche(&conn, "2026-11-30", "2026-10-01", &TUTTE, true).unwrap_err().codice(), "A");
        assert_eq!(statistiche(&conn, "2020-01-01", "2026-10-01", &TUTTE, true).unwrap_err().codice(), "A");
    }
}
