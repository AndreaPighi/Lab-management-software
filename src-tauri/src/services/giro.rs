//! Il giro di un giorno (docs §4.4): ritiri, consegne e altre tappe, nell'ordine scelto trascinandole.
//!
//! - Ritiri e altre tappe sono attività con un giorno (vedi `attivita`).
//! - Le consegne si ricavano dalle lavorazioni aperte con consegna in quel giorno (le sospese no).
//!   Spostando la consegna della lavorazione, la tappa si sposta con lei.
//! - Nel giro di oggi restano anche ciò che è rimasto indietro: i ritiri e le tappe non fatte dei giorni
//!   passati e le lavorazioni pronte non ancora consegnate.
//! - Ciò che è stato fatto resta visibile nel giorno in cui è stato fatto, spuntato.

use std::collections::HashMap;

use chrono::NaiveDate;
use rusqlite::{Connection, params};
use serde::Serialize;

use super::attivita::TipoTappa;
use super::clienti::nome_contatto;
use super::elenchi::Fase;
use super::lavorazioni::{self, FORMATO_DATA, VoceBreve};
use crate::errore::{Errore, Risultato};

const GIORNI_MASSIMI: u32 = 31;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tappa {
    /// "task:<id>" per ritiri e altre tappe, "job:<id>" per le consegne: serve per l'ordine.
    pub chiave: String,
    pub tipo: TipoTappa,
    pub attivita_id: Option<String>,
    pub lavorazione_id: Option<String>,
    pub codice: Option<String>,
    pub cliente_id: Option<String>,
    pub cliente: Option<String>,
    pub indirizzo: String,
    /// Del dentista o del contatto, altrimenti dello studio.
    pub telefono: String,
    /// Chi ha chiamato per il ritiro, o il dentista della lavorazione da consegnare.
    pub contatto_id: Option<String>,
    pub contatto: Option<String>,
    /// "Entro le".
    pub ora: Option<String>,
    /// Ritiri e altre tappe: il titolo dell'attività.
    pub titolo: String,
    pub note: String,
    pub da_ricordare: String,
    /// Il giorno previsto: per ciò che è rimasto indietro, è precedente a quello del giro.
    pub giorno: String,
    pub in_ritardo: bool,
    pub fatta: bool,
    pub fatta_il: Option<String>,
    /// Consegne: stato attuale della lavorazione.
    pub stato_id: Option<String>,
    pub fase: Option<Fase>,
    pub voci: Vec<VoceBreve>,
    pub paziente: Option<String>,
    /// Consegne: materiale dello studio ancora da riportare.
    pub da_restituire: Vec<DaRiportare>,
    /// Ritiri: la lavorazione è già registrata (o si è scelto che non serve).
    pub registrata: bool,
}

/// Materiale dello studio da riportare con la consegna (es. il modello).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DaRiportare {
    pub id: String,
    pub nome: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GiornoGiro {
    pub giorno: String,
    pub da_fare: usize,
    pub totale: usize,
}

fn indirizzo(via: &str, cap: &str, citta: &str, provincia: &str) -> String {
    let luogo = [cap, citta].iter().filter(|s| !s.is_empty()).copied().collect::<Vec<_>>().join(" ");
    let luogo = if provincia.is_empty() || luogo.is_empty() { luogo } else { format!("{luogo} ({provincia})") };
    [via, luogo.as_str()].iter().filter(|s| !s.is_empty()).copied().collect::<Vec<_>>().join(", ")
}

/// Il giro di `giorno`. `oggi` serve per riportare nel giro di oggi ciò che è rimasto indietro.
pub fn giro(conn: &Connection, giorno: NaiveDate, oggi: NaiveDate) -> Risultato<Vec<Tappa>> {
    let g = giorno.format(FORMATO_DATA).to_string();
    let e_oggi = giorno == oggi;
    let mut tappe = Vec::new();

    let mut st = conn.prepare(
        "SELECT t.id, ty.route_kind, t.title, t.notes, t.due_on, t.due_time, t.client_id, c.name, c.street, c.zip, c.city,
                c.province, c.phone, c.always_remember, k.title, k.first_name, k.last_name, k.phone, t.job_id, j.code,
                t.completed_at, t.no_job, t.contact_id
         FROM tasks t JOIN activity_types ty ON ty.id = t.activity_type_id
         LEFT JOIN clients c ON c.id = t.client_id
         LEFT JOIN client_contacts k ON k.id = t.contact_id
         LEFT JOIN jobs j ON j.id = t.job_id
         WHERE ty.route_kind IS NOT NULL
           AND (t.due_on = ?1
                OR (?2 AND t.due_on < ?1 AND (t.completed_at IS NULL OR date(t.completed_at, 'localtime') = ?1)))",
    )?;
    let righe = st.query_map(params![g, e_oggi], |r| {
        let tipo = if r.get::<_, String>(1)? == "pickup" { TipoTappa::Ritiro } else { TipoTappa::Tappa };
        let contatto = match r.get::<_, Option<String>>(14)? {
            Some(titolo) => Some(nome_contatto(&titolo, &r.get::<_, String>(15)?, &r.get::<_, String>(16)?)),
            None => None,
        };
        let telefono_contatto: String = r.get::<_, Option<String>>(17)?.unwrap_or_default();
        let telefono_cliente: String = r.get::<_, Option<String>>(12)?.unwrap_or_default();
        let previsto: String = r.get(4)?;
        let id: String = r.get(0)?;
        let lavorazione_id: Option<String> = r.get(18)?;
        Ok(Tappa {
            chiave: format!("task:{id}"),
            tipo,
            attivita_id: Some(id),
            registrata: lavorazione_id.is_some() || r.get::<_, bool>(21)?,
            lavorazione_id,
            codice: r.get(19)?,
            cliente_id: r.get(6)?,
            cliente: r.get(7)?,
            indirizzo: indirizzo(
                &r.get::<_, Option<String>>(8)?.unwrap_or_default(),
                &r.get::<_, Option<String>>(9)?.unwrap_or_default(),
                &r.get::<_, Option<String>>(10)?.unwrap_or_default(),
                &r.get::<_, Option<String>>(11)?.unwrap_or_default(),
            ),
            telefono: if telefono_contatto.is_empty() { telefono_cliente } else { telefono_contatto },
            contatto_id: r.get(22)?,
            contatto,
            ora: r.get(5)?,
            titolo: r.get(2)?,
            note: r.get(3)?,
            da_ricordare: r.get::<_, Option<String>>(13)?.unwrap_or_default(),
            in_ritardo: previsto < g,
            giorno: previsto,
            fatta: r.get::<_, Option<String>>(20)?.is_some(),
            fatta_il: r.get(20)?,
            stato_id: None,
            fase: None,
            voci: Vec::new(),
            paziente: None,
            da_restituire: Vec::new(),
        })
    })?;
    for t in righe {
        tappe.push(t?);
    }

    let mut st = conn.prepare(
        "SELECT j.id, j.code, j.due_on, j.due_time, j.status_id, s.phase, j.client_id, c.name, c.street, c.zip, c.city,
                c.province, c.phone, c.always_remember, k.title, k.first_name, k.last_name, k.phone, p.first_name, p.last_name,
                j.delivered_at, j.prescriber_id
         FROM jobs j JOIN job_statuses s ON s.id = j.status_id JOIN clients c ON c.id = j.client_id
         LEFT JOIN client_contacts k ON k.id = j.prescriber_id
         LEFT JOIN patients p ON p.id = j.patient_id
         WHERE (j.due_on = ?1 AND s.phase IN ('to_start', 'in_progress', 'try_in', 'external', 'ready'))
            OR (?2 AND j.due_on < ?1 AND s.phase = 'ready')
            OR (s.phase = 'delivered' AND date(j.delivered_at, 'localtime') = ?1)",
    )?;
    let righe = st.query_map(params![g, e_oggi], |r| {
        let contatto = match r.get::<_, Option<String>>(14)? {
            Some(titolo) => Some(nome_contatto(&titolo, &r.get::<_, String>(15)?, &r.get::<_, String>(16)?)),
            None => None,
        };
        let paziente = match r.get::<_, Option<String>>(18)? {
            Some(nome) => Some(format!("{} {}", nome, r.get::<_, String>(19)?).trim().to_string()),
            None => None,
        };
        let telefono_contatto: String = r.get::<_, Option<String>>(17)?.unwrap_or_default();
        let telefono_cliente: String = r.get(12)?;
        let previsto: String = r.get(2)?;
        let id: String = r.get(0)?;
        let consegnata: Option<String> = r.get(20)?;
        let fase = Fase::da_db(&r.get::<_, String>(5)?);
        Ok(Tappa {
            chiave: format!("job:{id}"),
            tipo: TipoTappa::Consegna,
            attivita_id: None,
            lavorazione_id: Some(id),
            codice: Some(r.get(1)?),
            cliente_id: Some(r.get(6)?),
            cliente: Some(r.get(7)?),
            indirizzo: indirizzo(&r.get::<_, String>(8)?, &r.get::<_, String>(9)?, &r.get::<_, String>(10)?, &r.get::<_, String>(11)?),
            telefono: if telefono_contatto.is_empty() { telefono_cliente } else { telefono_contatto },
            contatto_id: r.get(21)?,
            contatto,
            ora: r.get(3)?,
            titolo: String::new(),
            note: String::new(),
            da_ricordare: r.get(13)?,
            in_ritardo: previsto < g && fase != Fase::Consegnata,
            giorno: previsto,
            fatta: fase == Fase::Consegnata,
            fatta_il: consegnata,
            stato_id: Some(r.get(4)?),
            fase: Some(fase),
            voci: Vec::new(),
            paziente,
            da_restituire: Vec::new(),
            registrata: true,
        })
    })?;
    for t in righe {
        let mut t = t?;
        let id = t.lavorazione_id.clone().unwrap_or_default();
        t.voci = lavorazioni::voci(conn, &id, false)?
            .into_iter()
            .map(|v| VoceBreve { tipologia_id: v.tipologia_id, elementi: v.elementi, arcata: v.arcata })
            .collect();
        t.da_restituire = lavorazioni::materiale(conn, &id)?
            .into_iter()
            .filter(|m| m.da_restituire && m.restituito_il.is_none())
            .map(|m| DaRiportare { id: m.id, nome: m.nome })
            .collect();
        tappe.push(t);
    }

    // Prima l'ordine scelto a mano; le altre in fondo, per orario, poi consegne, ritiri, tappe.
    let mut st = conn.prepare("SELECT stop, position FROM route_order WHERE day = ?1")?;
    let ordine: HashMap<String, i64> =
        st.query_map([&g], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
    let peso = |t: &TipoTappa| match t {
        TipoTappa::Consegna => 0,
        TipoTappa::Ritiro => 1,
        TipoTappa::Tappa => 2,
    };
    tappe.sort_by(|a, b| {
        let pa = ordine.get(&a.chiave).copied().unwrap_or(i64::MAX);
        let pb = ordine.get(&b.chiave).copied().unwrap_or(i64::MAX);
        pa.cmp(&pb)
            .then_with(|| a.ora.is_none().cmp(&b.ora.is_none()))
            .then_with(|| a.ora.cmp(&b.ora))
            .then_with(|| peso(&a.tipo).cmp(&peso(&b.tipo)))
            .then_with(|| a.cliente.cmp(&b.cliente))
            .then_with(|| a.chiave.cmp(&b.chiave))
    });
    Ok(tappe)
}

/// Quante tappe ha ciascun giorno a partire da `da` (per la striscia dei giorni).
pub fn giorni(conn: &Connection, da: NaiveDate, quanti: u32, oggi: NaiveDate) -> Risultato<Vec<GiornoGiro>> {
    let quanti = quanti.clamp(1, GIORNI_MASSIMI);
    (0..quanti)
        .map(|i| {
            let g = da + chrono::Duration::days(i64::from(i));
            let tappe = giro(conn, g, oggi)?;
            Ok(GiornoGiro {
                giorno: g.format(FORMATO_DATA).to_string(),
                da_fare: tappe.iter().filter(|t| !t.fatta).count(),
                totale: tappe.len(),
            })
        })
        .collect()
}

/// Salva l'ordine delle tappe di un giorno, così come sono state trascinate.
pub fn ordina(conn: &Connection, giorno: NaiveDate, chiavi: &[String]) -> Risultato<()> {
    if chiavi.len() > 200 || chiavi.iter().any(|c| !(c.starts_with("task:") || c.starts_with("job:")) || c.len() > 80) {
        return Err(Errore::Interno("ordine del giro non valido".into()));
    }
    let g = giorno.format(FORMATO_DATA).to_string();
    let tx = conn.unchecked_transaction()?;
    tx.execute("DELETE FROM route_order WHERE day = ?1", [&g])?;
    for (i, c) in chiavi.iter().enumerate() {
        tx.execute("INSERT OR REPLACE INTO route_order (day, stop, position) VALUES (?1, ?2, ?3)", params![g, c, i as i64])?;
    }
    tx.commit()?;
    Ok(())
}

/* ------------------------------------------------------------------ Test */

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::attivita::{self, DatiAttivita, TIPO_RITIRO};
    use crate::services::clienti::test::sessioni;
    use crate::services::lavorazioni::test::{lavoro, studio};
    use crate::services::lavorazioni::{DatiCambioStato, DatiLavorazione};
    use chrono::Local;

    fn giorno(s: &str) -> NaiveDate {
        NaiveDate::parse_from_str(s, FORMATO_DATA).unwrap()
    }

    #[test]
    fn ritiri_consegne_e_ordine() {
        let conn = in_memoria();
        let (t, _) = sessioni(&conn);
        let (c, k) = studio(&conn, &t, "Studio Rossi");
        conn.execute("UPDATE clients SET street = 'Via Roma 1', zip = '40100', city = 'Bologna', province = 'BO' WHERE id = ?1", [&c]).unwrap();
        // Consegna il 23 entro le 12 (vedi `lavoro`); ritiro il 23 entro le 10; un'altra tappa senza ora.
        let l = lavorazioni::salva(&conn, None, &lavoro(&c, Some(&k)), &t).unwrap();
        let r = attivita::salva(
            &conn,
            None,
            &DatiAttivita { tipo_id: TIPO_RITIRO.into(), scadenza: Some("2026-12-23".into()), ora: Some("10:00".into()), cliente_id: Some(c.clone()), contatto_id: Some(k.clone()), ..Default::default() },
            &t,
        )
        .unwrap();
        let altra = attivita::salva(
            &conn,
            None,
            &DatiAttivita { tipo_id: "ta-tappa".into(), titolo: "Passare dal laboratorio esterno".into(), scadenza: Some("2026-12-23".into()), ..Default::default() },
            &t,
        )
        .unwrap();
        let oggi = giorno("2026-12-18");
        let g = giro(&conn, giorno("2026-12-23"), oggi).unwrap();
        assert_eq!(g.iter().map(|x| x.tipo).collect::<Vec<_>>(), vec![TipoTappa::Ritiro, TipoTappa::Consegna, TipoTappa::Tappa]);
        let consegna = &g[1];
        assert_eq!(consegna.indirizzo, "Via Roma 1, 40100 Bologna (BO)");
        assert_eq!((consegna.paziente.as_deref(), consegna.da_restituire.iter().map(|m| m.nome.as_str()).collect::<Vec<_>>()), (Some("Maria Bianchi"), vec!["Modello"]));
        assert_eq!(consegna.voci.len(), 1);
        assert!(!g[0].registrata);

        // Ordine scelto a mano; le tappe nuove vanno in fondo.
        ordina(&conn, giorno("2026-12-23"), &[altra_chiave(&altra.id), format!("job:{}", l.id)]).unwrap();
        let g = giro(&conn, giorno("2026-12-23"), oggi).unwrap();
        assert_eq!(g.iter().map(|x| x.chiave.clone()).collect::<Vec<_>>(), vec![altra_chiave(&altra.id), format!("job:{}", l.id), altra_chiave(&r.id)]);
        assert!(ordina(&conn, giorno("2026-12-23"), &["altro:1".into()]).is_err());

        let giorni = giorni(&conn, giorno("2026-12-22"), 3, oggi).unwrap();
        assert_eq!(giorni.iter().map(|x| x.da_fare).collect::<Vec<_>>(), vec![0, 3, 0]);

        // Sospesa: la consegna esce dal giro. Spostata: va nel nuovo giorno.
        let sospendi = DatiCambioStato { stato_id: "st-sospesa".into(), motivo: "Attesa".into(), sollecitare_il: Some("2026-12-21".into()), ..Default::default() };
        lavorazioni::cambia_stato(&conn, &l.id, &sospendi, &t, oggi).unwrap();
        assert_eq!(giro(&conn, giorno("2026-12-23"), oggi).unwrap().len(), 2);
        lavorazioni::cambia_stato(&conn, &l.id, &DatiCambioStato { stato_id: "st-pronta".into(), ..Default::default() }, &t, oggi).unwrap();
        lavorazioni::sposta_consegna(&conn, &l.id, "2026-12-22", None, "", &t).unwrap();
        assert!(giro(&conn, giorno("2026-12-22"), oggi).unwrap().iter().any(|x| x.tipo == TipoTappa::Consegna));
    }

    fn altra_chiave(id: &str) -> String {
        format!("task:{id}")
    }

    #[test]
    fn oggi_comprende_cio_che_e_rimasto_indietro() {
        let conn = in_memoria();
        let (t, _) = sessioni(&conn);
        let (c, k) = studio(&conn, &t, "Studio Rossi");
        let oggi = Local::now().date_naive();
        let ieri = (oggi - chrono::Duration::days(1)).format(FORMATO_DATA).to_string();
        let tre_giorni_fa = (oggi - chrono::Duration::days(3)).format(FORMATO_DATA).to_string();
        // Una pronta di ieri non consegnata e una ancora in lavorazione: nel giro di oggi solo la pronta.
        let dati = DatiLavorazione { ricevuta_il: tre_giorni_fa.clone(), consegna_il: ieri.clone(), ..lavoro(&c, Some(&k)) };
        let pronta = lavorazioni::salva(&conn, None, &dati, &t).unwrap();
        lavorazioni::cambia_stato(&conn, &pronta.id, &DatiCambioStato { stato_id: "st-pronta".into(), ..Default::default() }, &t, oggi).unwrap();
        lavorazioni::salva(&conn, None, &dati, &t).unwrap();
        let r = attivita::salva(
            &conn,
            None,
            &DatiAttivita { tipo_id: TIPO_RITIRO.into(), scadenza: Some(ieri.clone()), cliente_id: Some(c.clone()), ..Default::default() },
            &t,
        )
        .unwrap();
        let g = giro(&conn, oggi, oggi).unwrap();
        assert_eq!(g.len(), 2);
        assert!(g.iter().all(|x| x.in_ritardo && x.giorno == ieri));
        // Nel giro di ieri, visto oggi, ci sono entrambe le consegne e il ritiro, ma niente "ritardo".
        assert_eq!(giro(&conn, giorno(&ieri), oggi).unwrap().len(), 3);

        // Fatte oggi: restano nel giro di oggi, spuntate.
        attivita::completa(&conn, &r.id, true, &t).unwrap();
        lavorazioni::cambia_stato(&conn, &pronta.id, &DatiCambioStato { stato_id: "st-consegnata".into(), ..Default::default() }, &t, oggi).unwrap();
        let g = giro(&conn, oggi, oggi).unwrap();
        assert_eq!(g.len(), 2);
        assert!(g.iter().all(|x| x.fatta));
        assert!(g.iter().all(|x| !(x.tipo == TipoTappa::Consegna && x.in_ritardo)));
    }
}
