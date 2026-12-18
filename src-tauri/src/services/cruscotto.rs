//! Pagina Oggi (docs §3.1 "Dashboard"): indicatori, consegne vicine, lavorazioni per stato, andamento
//! delle ultime settimane, lavori sospesi o presso laboratori esterni. Giro, appuntamenti, attività e
//! ritiri da registrare arrivano dai loro servizi.
//!
//! Ogni profilo sceglie quali riquadri vedere e in che ordine: la scelta si salva nelle impostazioni.

use std::collections::BTreeMap;

use chrono::{Datelike, Duration, NaiveDate, NaiveTime};
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

use super::accesso::Sessione;
use super::elenchi::Fase;
use super::impostazioni::{leggi, scrivi};
use super::lavorazioni::{self, FORMATO_DATA, FiltroLavorazioni, LavorazioneInElenco};
use crate::errore::{Errore, Risultato};

/// Settimane mostrate nel grafico dell'andamento.
const SETTIMANE: i64 = 6;
/// Consegne mostrate tra quelle vicine: fino a due settimane (l'interfaccia ne sceglie i giorni lavorativi).
const GIORNI_SCADENZE: i64 = 14;
const RIQUADRI_MASSIMI: usize = 20;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Indicatori {
    pub aperte: i64,
    pub in_ritardo: i64,
    /// Aperte (non sospese) con la consegna da oggi a domenica.
    pub da_consegnare_settimana: i64,
    pub consegnate_mese: i64,
    /// Consegnate nel mese entro il giorno previsto.
    pub puntuali_mese: i64,
    /// Solo per chi vede i prezzi.
    pub valore_mese_cent: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settimana {
    /// Lunedì della settimana.
    pub inizio: String,
    pub ricevute: i64,
    pub consegnate: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PerStato {
    pub stato_id: String,
    pub quante: i64,
}

/// Lavorazione ferma: sospesa (con il motivo e quando sollecitare) o presso un laboratorio esterno.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Ferma {
    pub id: String,
    pub codice: String,
    pub cliente: String,
    pub paziente: Option<String>,
    pub fase: Fase,
    /// Motivo della sospensione, o nome del laboratorio esterno.
    pub motivo: String,
    /// Da sollecitare il, o rientro previsto il.
    pub giorno: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Cruscotto {
    pub indicatori: Indicatori,
    /// Aperte, non sospese, con la consegna passata o entro due settimane: le più urgenti prima.
    pub scadenze: Vec<LavorazioneInElenco>,
    /// Aperte e sospese, per stato.
    pub per_stato: Vec<PerStato>,
    pub andamento: Vec<Settimana>,
    pub ferme: Vec<Ferma>,
}

fn d(g: NaiveDate) -> String {
    g.format(FORMATO_DATA).to_string()
}

pub fn cruscotto(conn: &Connection, oggi: NaiveDate, ora: NaiveTime, vede_prezzi: bool) -> Risultato<Cruscotto> {
    let conteggi = lavorazioni::conteggi(conn, oggi, ora)?;
    let aperte = lavorazioni::elenco(conn, &FiltroLavorazioni { aperte: true, ..Default::default() }, vede_prezzi)?;

    let domenica = oggi + Duration::days(6 - i64::from(oggi.weekday().num_days_from_monday()));
    let (oggi_s, domenica_s, limite) = (d(oggi), d(domenica), d(oggi + Duration::days(GIORNI_SCADENZE)));
    let da_consegnare_settimana = aperte
        .iter()
        .filter(|l| l.fase != Fase::Sospesa && l.consegna_il >= oggi_s && l.consegna_il <= domenica_s)
        .count() as i64;

    let mut per_stato: BTreeMap<String, i64> = BTreeMap::new();
    for l in &aperte {
        *per_stato.entry(l.stato_id.clone()).or_default() += 1;
    }

    let inizio_mese = oggi.with_day(1).unwrap_or(oggi);
    let (consegnate_mese, puntuali_mese, valore): (i64, i64, i64) = conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(date(j.delivered_at, 'localtime') <= j.due_on), 0),
                COALESCE(SUM((SELECT COALESCE(SUM(i.price_cents), 0) FROM job_items i WHERE i.job_id = j.id)), 0)
         FROM jobs j JOIN job_statuses s ON s.id = j.status_id
         WHERE s.phase = 'delivered' AND date(j.delivered_at, 'localtime') BETWEEN ?1 AND ?2",
        params![d(inizio_mese), oggi_s],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;

    let lunedi = oggi - Duration::days(i64::from(oggi.weekday().num_days_from_monday()));
    let mut andamento = Vec::new();
    for i in (0..SETTIMANE).rev() {
        let inizio = lunedi - Duration::weeks(i);
        let fine = inizio + Duration::days(6);
        let (ricevute, consegnate): (i64, i64) = conn.query_row(
            "SELECT (SELECT COUNT(*) FROM jobs WHERE received_on BETWEEN ?1 AND ?2),
                    (SELECT COUNT(*) FROM jobs j JOIN job_statuses s ON s.id = j.status_id
                     WHERE s.phase = 'delivered' AND date(j.delivered_at, 'localtime') BETWEEN ?1 AND ?2)",
            params![d(inizio), d(fine)],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        andamento.push(Settimana { inizio: d(inizio), ricevute, consegnate });
    }

    let mut st = conn.prepare(
        "SELECT j.id, j.code, c.name, p.first_name, p.last_name, s.phase, j.suspended_reason, j.follow_up_on, e.name,
                j.external_expected_on
         FROM jobs j JOIN job_statuses s ON s.id = j.status_id JOIN clients c ON c.id = j.client_id
         LEFT JOIN patients p ON p.id = j.patient_id LEFT JOIN external_labs e ON e.id = j.external_lab_id
         WHERE s.phase IN ('suspended', 'external')
         ORDER BY coalesce(CASE s.phase WHEN 'suspended' THEN j.follow_up_on ELSE j.external_expected_on END, '9999'), j.code",
    )?;
    let ferme = st
        .query_map([], |r| {
            let fase = Fase::da_db(&r.get::<_, String>(5)?);
            let sospesa = fase == Fase::Sospesa;
            let paziente = format!("{} {}", r.get::<_, Option<String>>(3)?.unwrap_or_default(), r.get::<_, Option<String>>(4)?.unwrap_or_default());
            Ok(Ferma {
                id: r.get(0)?,
                codice: r.get(1)?,
                cliente: r.get(2)?,
                paziente: Some(paziente.trim().to_string()).filter(|p| !p.is_empty()),
                fase,
                motivo: r.get::<_, Option<String>>(if sospesa { 6 } else { 8 })?.unwrap_or_default(),
                giorno: r.get(if sospesa { 7 } else { 9 })?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let scadenze = aperte.into_iter().filter(|l| l.fase != Fase::Sospesa && l.consegna_il <= limite).collect();

    Ok(Cruscotto {
        indicatori: Indicatori {
            aperte: conteggi.aperte,
            in_ritardo: conteggi.in_ritardo,
            da_consegnare_settimana,
            consegnate_mese,
            puntuali_mese,
            valore_mese_cent: vede_prezzi.then_some(valore),
        },
        scadenze,
        per_stato: per_stato.into_iter().map(|(stato_id, quante)| PerStato { stato_id, quante }).collect(),
        andamento,
        ferme,
    })
}

/* ------------------------------------------------------------------ Riquadri scelti */

/// Un riquadro della pagina Oggi, nell'ordine scelto.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Riquadro {
    pub id: String,
    pub visibile: bool,
}

fn chiave(utente: &str) -> String {
    format!("oggi:{utente}")
}

/// I riquadri scelti dal profilo; vuoto se non ha mai personalizzato (valgono quelli predefiniti).
pub fn riquadri(conn: &Connection, utente: &str) -> Risultato<Vec<Riquadro>> {
    leggi(conn, &chiave(utente))
}

pub fn salva_riquadri(conn: &Connection, riquadri: &[Riquadro], autore: &Sessione) -> Risultato<Vec<Riquadro>> {
    if riquadri.len() > RIQUADRI_MASSIMI
        || riquadri.iter().any(|r| r.id.is_empty() || r.id.len() > 30 || !r.id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'))
    {
        return Err(Errore::dominio("RIQUADRI", "Elenco dei riquadri non valido."));
    }
    let v: Vec<Riquadro> = riquadri.to_vec();
    scrivi(conn, &chiave(&autore.utente.id), &v, Some(&autore.utente.id))?;
    Ok(v)
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::clienti::test::sessioni;
    use crate::services::elenchi::{DatiLaboratorioEsterno, salva_laboratorio_esterno};
    use crate::services::lavorazioni::test::{lavoro, studio};
    use crate::services::lavorazioni::{DatiCambioStato, DatiLavorazione, cambia_stato, salva};

    fn giorno(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, FORMATO_DATA).unwrap()
    }

    #[test]
    fn indicatori_scadenze_e_ferme() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        let (c, k) = studio(&conn, &titolare, "Studio Rossi");
        let oggi = giorno("2026-12-16"); // mercoledì
        let nuova = |ricevuta: &str, consegna: &str| {
            salva(&conn, None, &DatiLavorazione { ricevuta_il: ricevuta.into(), consegna_il: consegna.into(), consegna_ora: None, ..lavoro(&c, Some(&k)) }, &titolare).unwrap()
        };
        let ritardo = nuova("2026-12-10", "2026-12-15");
        let settimana = nuova("2026-12-14", "2026-12-20");
        let lontana = nuova("2026-12-14", "2027-01-20");
        let sospesa = nuova("2026-12-14", "2026-12-18");
        cambia_stato(&conn, &sospesa.id, &DatiCambioStato {
            stato_id: "st-sospesa".into(), motivo: "Attesa impronta".into(), sollecitare_il: Some("2026-12-21".into()), ..Default::default()
        }, &titolare, oggi).unwrap();
        let esterno = salva_laboratorio_esterno(&conn, None, &DatiLaboratorioEsterno { nome: "Lab Ceramiche".into(), ..Default::default() }, &titolare).unwrap();
        let fuori = nuova("2026-12-14", "2026-12-22");
        cambia_stato(&conn, &fuori.id, &DatiCambioStato {
            stato_id: "st-esterno".into(), laboratorio_id: Some(esterno.id.clone()), rientro_previsto: Some("2026-12-19".into()), ..Default::default()
        }, &titolare, oggi).unwrap();
        // Consegnata in questo mese, in ritardo rispetto al giorno previsto (1/12): conta ma non è puntuale.
        let consegnata = nuova("2026-11-25", "2026-12-01");
        cambia_stato(&conn, &consegnata.id, &DatiCambioStato { stato_id: "st-consegnata".into(), ..Default::default() }, &titolare, oggi).unwrap();
        conn.execute("UPDATE jobs SET delivered_at = '2026-12-03T09:00:00Z' WHERE id = ?1", [&consegnata.id]).unwrap();

        let x = cruscotto(&conn, oggi, NaiveTime::from_hms_opt(10, 0, 0).unwrap(), true).unwrap();
        assert_eq!(x.indicatori.aperte, 4, "la sospesa non conta tra le aperte del menu");
        assert_eq!(x.indicatori.in_ritardo, 1);
        assert_eq!(x.indicatori.da_consegnare_settimana, 1, "solo quella del 20: la sospesa resta fuori");
        assert_eq!((x.indicatori.consegnate_mese, x.indicatori.puntuali_mese), (1, 0));
        assert_eq!(x.indicatori.valore_mese_cent, Some(18000));
        let codici: Vec<_> = x.scadenze.iter().map(|l| l.id.as_str()).collect();
        assert_eq!(codici, vec![ritardo.id.as_str(), settimana.id.as_str(), fuori.id.as_str()], "niente sospese né lontane");
        assert!(!codici.contains(&lontana.id.as_str()));
        assert_eq!(x.per_stato.iter().map(|p| p.quante).sum::<i64>(), 5, "aperte e sospese");
        assert_eq!(x.ferme.iter().map(|f| (f.codice.as_str(), f.motivo.as_str(), f.giorno.as_deref())).collect::<Vec<_>>(), vec![
            (fuori.codice.as_str(), "Lab Ceramiche", Some("2026-12-19")),
            (sospesa.codice.as_str(), "Attesa impronta", Some("2026-12-21")),
        ]);
        // Andamento: sei settimane, l'ultima è quella di oggi (dal lunedì 14).
        assert_eq!(x.andamento.len(), 6);
        assert_eq!(x.andamento[5].inizio, "2026-12-14");
        assert_eq!(x.andamento[5].ricevute, 4);
        assert_eq!(x.andamento[2].consegnate, 0);
        assert_eq!(x.andamento.iter().map(|s| s.consegnate).sum::<i64>(), 1);
        // Senza il permesso dei prezzi, niente valore.
        assert_eq!(cruscotto(&conn, oggi, NaiveTime::MIN, false).unwrap().indicatori.valore_mese_cent, None);
    }

    #[test]
    fn riquadri_per_profilo() {
        let conn = in_memoria();
        let (titolare, segreteria) = sessioni(&conn);
        assert!(riquadri(&conn, &titolare.utente.id).unwrap().is_empty());
        let scelta = vec![Riquadro { id: "giro".into(), visibile: true }, Riquadro { id: "stati".into(), visibile: false }];
        salva_riquadri(&conn, &scelta, &titolare).unwrap();
        assert_eq!(riquadri(&conn, &titolare.utente.id).unwrap(), scelta);
        assert!(riquadri(&conn, &segreteria.utente.id).unwrap().is_empty(), "ogni profilo ha la sua scelta");
        let e = salva_riquadri(&conn, &[Riquadro { id: "x'; DROP".into(), visibile: true }], &titolare).unwrap_err();
        assert_eq!(e.codice(), "RIQUADRI");
    }
}
