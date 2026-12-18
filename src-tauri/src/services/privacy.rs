//! Privacy (docs §9.2): anonimizzazione facoltativa dei pazienti nei lavori vecchi.
//!
//! Se attivata, nome e cognome dei pazienti diventano le iniziali ("Mario Rossi" → "M. R.") quando
//! tutte le loro lavorazioni sono chiuse (consegnate o annullate) da più di N mesi. Le lavorazioni,
//! i prezzi e le statistiche restano come sono. Non si torna indietro.

use chrono::{Months, NaiveDate};
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

use super::accesso::{Permesso, Sessione, richiedi};
use super::adesso_utc;
use super::impostazioni::{leggi, scrivi};
use super::registro::registra;
use super::testo::normalizza;
use crate::errore::{Errore, Risultato};

const CHIAVE: &str = "privacy";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Privacy {
    /// Disattivata in partenza.
    pub anonimizza: bool,
    pub dopo_mesi: u32,
}

impl Default for Privacy {
    fn default() -> Self {
        Privacy { anonimizza: false, dopo_mesi: 24 }
    }
}

pub const MESI_PROPOSTI: [u32; 5] = [12, 24, 36, 60, 120];

pub fn privacy(conn: &Connection) -> Risultato<Privacy> {
    leggi(conn, CHIAVE)
}

pub fn salva_privacy(conn: &Connection, dati: &Privacy, autore: &Sessione) -> Risultato<Privacy> {
    richiedi(autore, Permesso::Impostazioni)?;
    if !MESI_PROPOSTI.contains(&dati.dopo_mesi) {
        return Err(Errore::dominio("MESI", "Scegli uno dei periodi proposti."));
    }
    scrivi(conn, CHIAVE, dati, Some(&autore.utente.id))?;
    Ok(dati.clone())
}

/// Pazienti non ancora anonimizzati con tutte le lavorazioni chiuse prima del limite
/// (o, senza lavorazioni, registrati prima del limite).
const CANDIDATI: &str = "
    SELECT p.id, p.first_name, p.last_name FROM patients p
    WHERE p.anonymized_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM jobs j JOIN job_statuses s ON s.id = j.status_id
        WHERE j.patient_id = p.id
          AND (s.phase NOT IN ('delivered', 'cancelled')
               OR coalesce(substr(j.delivered_at, 1, 10), j.due_on) >= ?1
               OR j.received_on >= ?1))
      AND (EXISTS (SELECT 1 FROM jobs j WHERE j.patient_id = p.id) OR substr(p.created_at, 1, 10) < ?1)";

fn limite(oggi: NaiveDate, mesi: u32) -> String {
    oggi.checked_sub_months(Months::new(mesi)).unwrap_or(oggi).format("%Y-%m-%d").to_string()
}

/// Quanti pazienti si anonimizzerebbero oggi con questo periodo.
pub fn da_anonimizzare(conn: &Connection, oggi: NaiveDate, mesi: u32) -> Risultato<i64> {
    Ok(conn.query_row(&format!("SELECT count(*) FROM ({CANDIDATI})"), [limite(oggi, mesi)], |r| r.get(0))?)
}

/// "Maria Grazia" → "M. G."
fn iniziali(v: &str) -> String {
    v.split_whitespace().filter_map(|p| p.chars().next()).map(|c| format!("{}.", c.to_uppercase())).collect::<Vec<_>>().join(" ")
}

/// Anonimizza i pazienti dei lavori vecchi. Restituisce quanti ne ha cambiati.
pub fn anonimizza(conn: &Connection, oggi: NaiveDate, mesi: u32, autore: Option<&str>) -> Risultato<usize> {
    let tx = conn.unchecked_transaction()?;
    let candidati: Vec<(String, String, String)> = {
        let mut st = tx.prepare(CANDIDATI)?;
        st.query_map([limite(oggi, mesi)], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<rusqlite::Result<Vec<_>>>()?
    };
    let ora = adesso_utc();
    for (id, nome, cognome) in &candidati {
        let (n, c) = (iniziali(nome), iniziali(cognome));
        let (n, c) = if n.is_empty() && c.is_empty() { ("—".to_string(), String::new()) } else { (n, c) };
        tx.execute(
            "UPDATE patients SET first_name = ?2, last_name = ?3, search_name = ?4, anonymized_at = ?5, updated_at = ?5 WHERE id = ?1",
            params![id, n, c, normalizza(&format!("{n} {c}")), ora],
        )?;
    }
    if !candidati.is_empty() {
        // Nel registro solo quanti, mai i nomi.
        registra(&tx, autore, "pazienti_anonimizzati", Some("patients"), None, Some(&format!("{} pazienti", candidati.len())))?;
    }
    tx.commit()?;
    Ok(candidati.len())
}

/// Controllo automatico (all'avvio e ogni ora), solo se l'anonimizzazione è attiva.
pub fn anonimizza_se_attiva(conn: &Connection, oggi: NaiveDate) -> Risultato<usize> {
    let p = privacy(conn)?;
    if !p.anonimizza {
        return Ok(0);
    }
    anonimizza(conn, oggi, p.dopo_mesi, None)
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::clienti::test::sessioni;
    use crate::services::lavorazioni::{self, DatiCambioStato};
    use crate::services::pazienti::DatiPaziente;

    #[test]
    fn iniziali_dei_nomi() {
        assert_eq!(iniziali("Maria Grazia"), "M. G.");
        assert_eq!(iniziali(" elena "), "E.");
        assert_eq!(iniziali(""), "");
    }

    #[test]
    fn solo_i_lavori_chiusi_e_vecchi() {
        let conn = in_memoria();
        let (titolare, segretario) = sessioni(&conn);
        let (c, _) = lavorazioni::test::studio(&conn, &titolare, "Studio Rossi");
        // Due lavori consegnati a dicembre 2026 e uno ancora aperto, ognuno con il suo paziente.
        let nuovo = |nome: &str| {
            let (n, cognome) = nome.rsplit_once(' ').unwrap();
            let d = lavorazioni::DatiLavorazione {
                nuovo_paziente: Some(DatiPaziente { nome: n.into(), cognome: cognome.into(), sesso: None }),
                ..lavorazioni::test::lavoro(&c, None)
            };
            lavorazioni::salva(&conn, None, &d, &titolare).unwrap()
        };
        let vecchio = nuovo("Mario Rossi");
        let altro = nuovo("Anna Maria Bianchi");
        let aperto = nuovo("Luca Verdi");
        let oggi = NaiveDate::from_ymd_opt(2026, 12, 18).unwrap();
        for l in [&vecchio, &altro] {
            let d = DatiCambioStato { stato_id: "st-consegnata".into(), ..Default::default() };
            lavorazioni::cambia_stato(&conn, &l.id, &d, &titolare, oggi).unwrap();
        }

        // Oggi nessuno è "vecchio"; tra 25 mesi i due consegnati sì, quello aperto mai.
        assert_eq!(da_anonimizzare(&conn, oggi, 24).unwrap(), 0);
        let dopo = NaiveDate::from_ymd_opt(2029, 1, 31).unwrap();
        assert_eq!(da_anonimizzare(&conn, dopo, 24).unwrap(), 2);

        // Disattivata in partenza: il controllo automatico non fa niente.
        assert_eq!(anonimizza_se_attiva(&conn, dopo).unwrap(), 0);
        assert_eq!(salva_privacy(&conn, &Privacy { anonimizza: true, dopo_mesi: 24 }, &segretario).unwrap_err().codice(), "NON_PERMESSO");
        assert_eq!(salva_privacy(&conn, &Privacy { anonimizza: true, dopo_mesi: 7 }, &titolare).unwrap_err().codice(), "MESI");
        salva_privacy(&conn, &Privacy { anonimizza: true, dopo_mesi: 24 }, &titolare).unwrap();
        assert_eq!(anonimizza_se_attiva(&conn, dopo).unwrap(), 2);
        assert_eq!(da_anonimizzare(&conn, dopo, 24).unwrap(), 0);

        let nome = |id: &str| -> String {
            conn.query_row("SELECT first_name || ' ' || last_name FROM patients WHERE id = ?1", [id], |r| r.get(0)).unwrap()
        };
        assert_eq!(nome(vecchio.paziente_id.as_deref().unwrap()), "M. R.");
        assert_eq!(nome(altro.paziente_id.as_deref().unwrap()), "A. M. B.");
        assert_eq!(nome(aperto.paziente_id.as_deref().unwrap()), "Luca Verdi");
        // Le lavorazioni restano, con i loro prezzi.
        assert_eq!(lavorazioni::lavorazione(&conn, &vecchio.id, true).unwrap().totale_cent, vecchio.totale_cent);
        // Nel registro c'è solo il numero.
        let dettagli: String =
            conn.query_row("SELECT details FROM audit_log WHERE action = 'pazienti_anonimizzati'", [], |r| r.get(0)).unwrap();
        assert_eq!(dettagli, "2 pazienti");
    }
}
