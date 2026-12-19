//! Listino prezzi (docs §3.1 "Lavorazioni").
//!
//! - Ogni tipologia può avere un prezzo: per elemento, per arcata o a pezzo, secondo come si indica.
//! - Con un cliente si possono concordare prezzi diversi: per quelle tipologie vincono sul listino.
//! - Il prezzo si propone quando si registra il lavoro e resta scritto sulla voce: cambiare il listino
//!   non altera mai i lavori già registrati.

use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

use super::accesso::{Permesso, Sessione, richiedi};
use super::lavorazioni::Arcata;
use super::registro::registra;
use super::{adesso_utc, clienti, elenchi};
use crate::errore::{Errore, Risultato};

/// Un milione di euro, in centesimi: oltre è certamente un errore di battitura.
pub const PREZZO_MASSIMO: i64 = 100_000_000;

/// Un prezzo concordato con un cliente, al posto di quello di listino.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrezzoCliente {
    pub tipologia_id: String,
    pub prezzo_cent: i64,
}

pub fn controlla_prezzo(p: i64) -> Risultato<i64> {
    if (0..=PREZZO_MASSIMO).contains(&p) { Ok(p) } else { Err(Errore::dominio("PREZZO", "Prezzo non valido.")) }
}

/// Quante volte si conta il prezzo: gli elementi, i pezzi, oppure le arcate.
pub fn volte(quantita: i64, arcata: Option<Arcata>) -> i64 {
    if arcata == Some(Arcata::Entrambe) { quantita * 2 } else { quantita }
}

/// Il prezzo di una tipologia per quel cliente: quello concordato o, se non c'è, quello di listino.
pub fn prezzo(conn: &Connection, cliente_id: &str, tipologia_id: &str) -> Risultato<Option<i64>> {
    let p: Option<Option<i64>> = conn
        .query_row(
            "SELECT coalesce(p.price_cents, t.price_cents) FROM job_types t
             LEFT JOIN client_prices p ON p.job_type_id = t.id AND p.client_id = ?1 WHERE t.id = ?2",
            params![cliente_id, tipologia_id],
            |r| r.get(0),
        )
        .optional()?;
    Ok(p.flatten())
}

/// I prezzi concordati con un cliente, nell'ordine del listino.
pub fn prezzi_cliente(conn: &Connection, cliente_id: &str) -> Risultato<Vec<PrezzoCliente>> {
    let mut st = conn.prepare(
        "SELECT p.job_type_id, p.price_cents FROM client_prices p JOIN job_types t ON t.id = p.job_type_id
         JOIN job_categories c ON c.id = t.category_id WHERE p.client_id = ?1 ORDER BY c.sort_order, t.sort_order, t.name",
    )?;
    let v = st
        .query_map([cliente_id], |r| Ok(PrezzoCliente { tipologia_id: r.get(0)?, prezzo_cent: r.get(1)? }))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

/// Salva un prezzo concordato; senza prezzo lo toglie, e per quella tipologia torna a valere il listino.
pub fn salva_prezzo_cliente(
    conn: &Connection,
    cliente_id: &str,
    tipologia_id: &str,
    prezzo_cent: Option<i64>,
    autore: &Sessione,
) -> Risultato<Vec<PrezzoCliente>> {
    richiedi(autore, Permesso::Prezzi)?;
    clienti::cliente(conn, cliente_id)?;
    elenchi::tipologia(conn, tipologia_id)?;
    let tx = conn.unchecked_transaction()?;
    match prezzo_cent {
        Some(p) => tx.execute(
            "INSERT INTO client_prices (client_id, job_type_id, price_cents, updated_at) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT (client_id, job_type_id) DO UPDATE SET price_cents = excluded.price_cents, updated_at = excluded.updated_at",
            params![cliente_id, tipologia_id, controlla_prezzo(p)?, adesso_utc()],
        )?,
        None => tx.execute("DELETE FROM client_prices WHERE client_id = ?1 AND job_type_id = ?2", [cliente_id, tipologia_id])?,
    };
    let azione = if prezzo_cent.is_some() { "prezzo_concordato" } else { "prezzo_concordato_tolto" };
    registra(&tx, Some(&autore.utente.id), azione, Some("clients"), Some(cliente_id), None)?;
    tx.commit()?;
    prezzi_cliente(conn, cliente_id)
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::clienti::test::sessioni;
    use crate::services::configurazione::{DatiVoce as DatiElenco, Elenco, salva_voce};
    use crate::services::lavorazioni::test::{lavoro, studio};
    use crate::services::lavorazioni::{DatiLavorazione, DatiVoce, lavorazione, salva};

    fn a_listino(conn: &Connection, s: &Sessione, id: &str, nome: &str, euro: i64) {
        salva_voce(conn, Elenco::Tipologie, Some(id), &DatiElenco { nome: nome.into(), prezzo_cent: Some(Some(euro * 100)), ..Default::default() }, s).unwrap();
    }

    #[test]
    fn listino_e_prezzi_concordati() {
        let conn = in_memoria();
        let (titolare, segreteria) = sessioni(&conn);
        let (rossi, _) = studio(&conn, &titolare, "Studio Rossi");
        let (verdi, _) = studio(&conn, &titolare, "Studio Verdi");
        assert_eq!(prezzo(&conn, &rossi, "tp-corona").unwrap(), None);
        a_listino(&conn, &titolare, "tp-corona", "Corona", 150);
        assert_eq!(prezzo(&conn, &rossi, "tp-corona").unwrap(), Some(15000));

        // Il prezzo concordato vale solo per quel cliente; tolto, torna il listino.
        let p = salva_prezzo_cliente(&conn, &rossi, "tp-corona", Some(13000), &titolare).unwrap();
        assert_eq!(p, vec![PrezzoCliente { tipologia_id: "tp-corona".into(), prezzo_cent: 13000 }]);
        assert_eq!(salva_prezzo_cliente(&conn, &rossi, "tp-corona", Some(12000), &titolare).unwrap().len(), 1);
        assert_eq!(prezzo(&conn, &rossi, "tp-corona").unwrap(), Some(12000));
        assert_eq!(prezzo(&conn, &verdi, "tp-corona").unwrap(), Some(15000));
        assert!(salva_prezzo_cliente(&conn, &rossi, "tp-corona", None, &titolare).unwrap().is_empty());
        assert_eq!(prezzo(&conn, &rossi, "tp-corona").unwrap(), Some(15000));

        assert_eq!(salva_prezzo_cliente(&conn, &rossi, "tp-corona", Some(-1), &titolare).unwrap_err().codice(), "PREZZO");
        assert_eq!(salva_prezzo_cliente(&conn, "nessuno", "tp-corona", Some(1), &titolare).unwrap_err().codice(), "CLIENTE_NON_TROVATO");
        let mut senza = segreteria.clone();
        senza.permessi.prezzi = false;
        assert_eq!(salva_prezzo_cliente(&conn, &rossi, "tp-corona", Some(1), &senza).unwrap_err().codice(), "NON_PERMESSO");
    }

    #[test]
    fn chi_non_vede_i_prezzi_registra_con_il_listino() {
        let conn = in_memoria();
        let (titolare, segreteria) = sessioni(&conn);
        let mut senza = segreteria.clone();
        senza.permessi.prezzi = false;
        let (c, k) = studio(&conn, &titolare, "Studio Rossi");
        a_listino(&conn, &titolare, "tp-corona", "Corona", 150);
        a_listino(&conn, &titolare, "tp-totale", "Protesi totale", 350);
        salva_prezzo_cliente(&conn, &c, "tp-corona", Some(14000), &titolare).unwrap();

        let mut d = lavoro(&c, Some(&k));
        d.voci = vec![
            DatiVoce { tipologia_id: "tp-corona".into(), elementi: vec![11, 21], ..Default::default() },
            DatiVoce { tipologia_id: "tp-totale".into(), arcata: Some(Arcata::Entrambe), ..Default::default() },
            DatiVoce { tipologia_id: "tp-bite".into(), arcata: Some(Arcata::Superiore), ..Default::default() },
        ];
        let l = salva(&conn, None, &d, &senza).unwrap();
        assert_eq!(l.totale_cent, None);
        let l = lavorazione(&conn, &l.id, true).unwrap();
        let prezzi: Vec<_> = l.voci.iter().map(|v| v.prezzo_cent.unwrap()).collect();
        // Due corone al prezzo concordato, due arcate, e una tipologia senza prezzo.
        assert_eq!(prezzi, vec![28000, 70000, 0]);

        // Il listino che cambia non tocca il lavoro registrato.
        salva_prezzo_cliente(&conn, &c, "tp-corona", None, &titolare).unwrap();
        assert_eq!(lavorazione(&conn, &l.id, true).unwrap().voci[0].prezzo_cent, Some(28000));
        salva_prezzo_cliente(&conn, &c, "tp-corona", Some(14000), &titolare).unwrap();

        // Aggiungendo un elemento, un prezzo di listino si ricalcola; uno scritto a mano resta.
        let modifica = |voci: Vec<DatiVoce>, s: &Sessione| {
            let m = DatiLavorazione { paziente_id: l.paziente_id.clone(), nuovo_paziente: None, voci, ..lavoro(&c, Some(&k)) };
            salva(&conn, Some(&l.id), &m, s).unwrap();
            lavorazione(&conn, &l.id, true).unwrap().voci[0].prezzo_cent
        };
        let corona = |elementi: Vec<u8>, prezzo: Option<i64>| DatiVoce {
            id: Some(l.voci[0].id.clone()), tipologia_id: "tp-corona".into(), elementi, prezzo_cent: prezzo, ..Default::default()
        };
        assert_eq!(modifica(vec![corona(vec![11, 12, 21], None)], &senza), Some(42000));
        assert_eq!(modifica(vec![corona(vec![11, 12, 21], Some(40000))], &titolare), Some(40000));
        assert_eq!(modifica(vec![corona(vec![11], None)], &senza), Some(40000));
    }
}
