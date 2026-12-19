//! Schermata del laboratorio: i lavori da consegnare, in grande, per un monitor al banco (docs §3.1 "Oggi").
//!
//! Resta accesa anche con il programma bloccato e la vede chiunque entri in laboratorio: per questo non
//! contiene né pazienti né prezzi. Di un privato, che è lui stesso il paziente, si scrive solo "Privato".

use chrono::{NaiveDate, NaiveTime};
use rusqlite::{Connection, params};
use serde::Serialize;

use super::elenchi::Fase;
use super::impostazioni::{self, Calendario};
use super::lavorazioni::FORMATO_DATA;
use super::riepiloghi::descrivi_voce;
use crate::errore::Risultato;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LavoroSchermo {
    pub codice: String,
    pub cliente: String,
    /// "Corona · 11, 21": una riga per voce.
    pub voci: Vec<String>,
    pub consegna_il: String,
    pub consegna_ora: Option<String>,
    pub in_ritardo: bool,
    pub livello_priorita: i64,
    pub fase: Fase,
    pub stato: String,
    pub tono: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Schermo {
    pub laboratorio: String,
    /// Giorni lavorativi e chiusure: servono a scegliere i giorni da mostrare.
    pub calendario: Calendario,
    pub dimostrativo: bool,
    /// Aperte, in ordine di consegna. Le sospese non ci sono: la loro data è in forse.
    pub lavori: Vec<LavoroSchermo>,
    pub sospese: i64,
}

pub fn schermo(conn: &Connection, oggi: NaiveDate, ora: NaiveTime, dimostrativo: bool) -> Risultato<Schermo> {
    let mut st = conn.prepare(
        "SELECT j.id, j.code, CASE c.kind WHEN 'private' THEN 'Privato' ELSE c.name END, j.due_on, j.due_time,
                j.due_on < ?1 OR (j.due_on = ?1 AND j.due_time IS NOT NULL AND j.due_time < ?2),
                p.level, s.phase, s.name, s.tone
         FROM jobs j JOIN job_statuses s ON s.id = j.status_id JOIN clients c ON c.id = j.client_id
         JOIN priorities p ON p.id = j.priority_id
         WHERE s.phase IN ('to_start', 'in_progress', 'try_in', 'external', 'ready')
         ORDER BY j.due_on, p.level DESC, coalesce(j.due_time, '99'), j.code",
    )?;
    let mut lavori = st
        .query_map(params![oggi.format(FORMATO_DATA).to_string(), ora.format("%H:%M").to_string()], |r| {
            Ok((
                r.get::<_, String>(0)?,
                LavoroSchermo {
                    codice: r.get(1)?,
                    cliente: r.get(2)?,
                    voci: Vec::new(),
                    consegna_il: r.get(3)?,
                    consegna_ora: r.get(4)?,
                    in_ritardo: r.get(5)?,
                    livello_priorita: r.get(6)?,
                    fase: Fase::da_db(&r.get::<_, String>(7)?),
                    stato: r.get(8)?,
                    tono: r.get(9)?,
                },
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut voci = conn.prepare(
        "SELECT t.name, i.teeth, i.arch, i.quantity, t.by_piece FROM job_items i JOIN job_types t ON t.id = i.job_type_id
         WHERE i.job_id = ?1 ORDER BY i.sort_order",
    )?;
    for (id, l) in &mut lavori {
        l.voci = voci
            .query_map([&*id], |r| {
                let voce = descrivi_voce(&r.get::<_, String>(0)?, &r.get::<_, String>(1)?, r.get::<_, Option<String>>(2)?.as_deref());
                let pezzi: i64 = r.get(3)?;
                Ok(if r.get(4)? && pezzi > 1 { format!("{voce} · {pezzi} pezzi") } else { voce })
            })?
            .collect::<rusqlite::Result<_>>()?;
    }

    let sospese = conn.query_row(
        "SELECT COUNT(*) FROM jobs j JOIN job_statuses s ON s.id = j.status_id WHERE s.phase = 'suspended'",
        [],
        |r| r.get(0),
    )?;
    Ok(Schermo {
        laboratorio: impostazioni::laboratorio(conn)?.nome,
        calendario: impostazioni::calendario(conn)?,
        dimostrativo,
        lavori: lavori.into_iter().map(|(_, l)| l).collect(),
        sospese,
    })
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::clienti::test::sessioni;
    use crate::services::lavorazioni::test::{lavoro, studio};
    use crate::services::lavorazioni::{DatiCambioStato, DatiLavorazione, cambia_stato, salva};

    #[test]
    fn solo_lavori_aperti_senza_pazienti_ne_prezzi() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        let (c, k) = studio(&conn, &titolare, "Studio Rossi");
        let (privato, _) = studio(&conn, &titolare, "Giovanna Neri");
        conn.execute("UPDATE clients SET kind = 'private' WHERE id = ?1", [&privato]).unwrap();
        let oggi = NaiveDate::from_ymd_opt(2026, 12, 18).unwrap();
        let nuova = |cliente: &str, consegna: &str, ora: Option<&str>| {
            salva(&conn, None, &DatiLavorazione { consegna_il: consegna.into(), consegna_ora: ora.map(Into::into), ..lavoro(cliente, None) }, &titolare).unwrap()
        };
        let domani = nuova(&c, "2026-12-19", None);
        let mattina = nuova(&c, "2026-12-18", Some("09:00"));
        let sera = nuova(&privato, "2026-12-18", Some("18:00"));
        for stato in ["st-consegnata", "st-sospesa"] {
            let l = nuova(&c, "2026-12-18", None);
            cambia_stato(&conn, &l.id, &DatiCambioStato { stato_id: stato.into(), motivo: "Attesa".into(), sollecitare_il: Some("2026-12-21".into()), ..Default::default() }, &titolare, oggi).unwrap();
        }
        salva(&conn, Some(&domani.id), &DatiLavorazione { consegna_il: "2026-12-19".into(), consegna_ora: None, ..lavoro(&c, Some(&k)) }, &titolare).unwrap();

        let x = schermo(&conn, oggi, NaiveTime::from_hms_opt(10, 0, 0).unwrap(), false).unwrap();
        let codici: Vec<_> = x.lavori.iter().map(|l| (l.codice.as_str(), l.in_ritardo)).collect();
        assert_eq!(codici, vec![(mattina.codice.as_str(), true), (sera.codice.as_str(), false), (domani.codice.as_str(), false)]);
        assert_eq!(x.sospese, 1);
        assert_eq!(x.lavori[0].voci, vec!["Corona · 11, 21"]);
        assert_eq!((x.lavori[0].cliente.as_str(), x.lavori[1].cliente.as_str()), ("Studio Rossi", "Privato"));
        let testo = serde_json::to_string(&x).unwrap();
        for riservato in ["Maria", "Bianchi", "Giovanna", "Neri", "180", "rezz"] {
            assert!(!testo.contains(riservato), "non deve comparire: {riservato}");
        }
    }
}
