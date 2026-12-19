//! Elenchi modificabili dalle Impostazioni (docs §3.1 "Impostazioni"): stati e priorità, categorie e
//! tipologie, materiali, colori, materiale ricevuto, motivi di rifacimento, tipi di attività e di impegno.
//!
//! Regole:
//! - una voce usata non si elimina: si disattiva, così i lavori già registrati restano leggibili;
//! - ogni gruppo di stati (da iniziare, consegnata…) conserva almeno uno stato attivo;
//! - i tipi di attività del giro (ritiro, altra tappa) restano sempre attivi;
//! - materiali, colori, materiale ricevuto e motivi si salvano come testo sulle lavorazioni:
//!   cambiarli o eliminarli non altera i lavori registrati.

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Deserializer, Serialize};

use super::accesso::{Permesso, Sessione, richiedi};
use super::elenchi::Fase;
use super::listino;
use super::registro::registra;
use super::testo;
use super::{adesso_utc, nuovo_id};
use crate::errore::{Errore, Risultato};

/// I colori delle etichette, uguali a quelli dell'interfaccia.
pub const TONI: [&str; 11] = ["slate", "blue", "sky", "violet", "amber", "orange", "teal", "green", "red", "pink", "gray"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Elenco {
    Stati,
    Priorita,
    Categorie,
    Tipologie,
    Materiali,
    Colori,
    MaterialeRicevuto,
    MotiviRifacimento,
    TipiAttivita,
    TipiImpegno,
}

impl Elenco {
    /// Stati e priorità reggono tutto il programma: li cambia chi gestisce il sistema.
    /// Tipologie, listino e gli altri elenchi sono il lavoro di tutti i giorni del laboratorio.
    fn permesso(self) -> Permesso {
        if matches!(self, Elenco::Stati | Elenco::Priorita) { Permesso::Sistema } else { Permesso::Impostazioni }
    }

    fn tabella(self) -> &'static str {
        match self {
            Elenco::Stati => "job_statuses",
            Elenco::Priorita => "priorities",
            Elenco::Categorie => "job_categories",
            Elenco::Tipologie => "job_types",
            Elenco::Materiali | Elenco::Colori | Elenco::MaterialeRicevuto | Elenco::MotiviRifacimento => "lookup_values",
            Elenco::TipiAttivita => "activity_types",
            Elenco::TipiImpegno => "event_types",
        }
    }

    /// Per gli elenchi semplici, il valore della colonna `list`.
    fn lista(self) -> Option<&'static str> {
        match self {
            Elenco::Materiali => Some("material"),
            Elenco::Colori => Some("shade"),
            Elenco::MaterialeRicevuto => Some("received_item"),
            Elenco::MotiviRifacimento => Some("remake_reason"),
            _ => None,
        }
    }

    fn lunghezza(self) -> usize {
        match self {
            Elenco::Priorita => 30,
            Elenco::Stati | Elenco::Categorie | Elenco::TipiAttivita | Elenco::TipiImpegno => 40,
            _ => 60,
        }
    }

    fn ha_tono(self) -> bool {
        matches!(self, Elenco::Stati | Elenco::Priorita | Elenco::Categorie | Elenco::TipiAttivita | Elenco::TipiImpegno)
    }
}

/// Una voce di qualsiasi elenco; i campi che non riguardano quell'elenco restano vuoti.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoceElenco {
    pub id: String,
    pub nome: String,
    pub tono: Option<String>,
    pub attiva: bool,
    pub fase: Option<Fase>,
    pub categoria_id: Option<String>,
    pub per_elementi: Option<bool>,
    pub a_pezzi: Option<bool>,
    /// Prezzo di listino di una tipologia; assente se non c'è o se chi guarda non vede i prezzi.
    pub prezzo_cent: Option<i64>,
    pub da_restituire: Option<bool>,
    pub predefinita: Option<bool>,
    /// Per i tipi di attività del giro: "ritiro" o "tappa".
    pub tappa: Option<String>,
    /// Quante lavorazioni, voci, attività o impegni la usano (per le categorie: quante tipologie contiene).
    pub usata: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Configurazione {
    pub stati: Vec<VoceElenco>,
    pub priorita: Vec<VoceElenco>,
    pub categorie: Vec<VoceElenco>,
    pub tipologie: Vec<VoceElenco>,
    pub materiali: Vec<VoceElenco>,
    pub colori: Vec<VoceElenco>,
    pub materiale_ricevuto: Vec<VoceElenco>,
    pub motivi_rifacimento: Vec<VoceElenco>,
    pub tipi_attivita: Vec<VoceElenco>,
    pub tipi_impegno: Vec<VoceElenco>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DatiVoce {
    pub nome: String,
    pub tono: Option<String>,
    pub attiva: Option<bool>,
    /// Solo per gli stati nuovi: il gruppo non cambia più dopo la creazione.
    pub fase: Option<Fase>,
    pub categoria_id: Option<String>,
    pub per_elementi: Option<bool>,
    pub a_pezzi: Option<bool>,
    /// Non indicato: il prezzo di listino resta com'è. `null`: si toglie.
    #[serde(deserialize_with = "indicato")]
    pub prezzo_cent: Option<Option<i64>>,
    pub da_restituire: Option<bool>,
    pub predefinita: Option<bool>,
}

/// Distingue un valore mandato vuoto (`null`) da uno non mandato.
fn indicato<'de, D: Deserializer<'de>>(d: D) -> Result<Option<Option<i64>>, D::Error> {
    Option::deserialize(d).map(Some)
}

fn voce_vuota(id: String, nome: String, attiva: bool, usata: i64) -> VoceElenco {
    VoceElenco {
        id,
        nome,
        tono: None,
        attiva,
        fase: None,
        categoria_id: None,
        per_elementi: None,
        a_pezzi: None,
        prezzo_cent: None,
        da_restituire: None,
        predefinita: None,
        tappa: None,
        usata,
    }
}

/* ------------------------------------------------------------------ Lettura */

pub fn configurazione(conn: &Connection) -> Risultato<Configurazione> {
    let mut st = conn.prepare(
        "SELECT s.id, s.name, s.tone, s.active, s.phase, (SELECT count(*) FROM jobs j WHERE j.status_id = s.id)
         FROM job_statuses s ORDER BY s.sort_order, s.name",
    )?;
    let stati = st
        .query_map([], |r| {
            Ok(VoceElenco {
                tono: Some(r.get(2)?),
                fase: Some(Fase::da_db(&r.get::<_, String>(4)?)),
                ..voce_vuota(r.get(0)?, r.get(1)?, r.get(3)?, r.get(5)?)
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut st = conn.prepare(
        "SELECT p.id, p.name, p.tone, p.is_default,
                (SELECT count(*) FROM jobs j WHERE j.priority_id = p.id) + (SELECT count(*) FROM tasks t WHERE t.priority_id = p.id)
         FROM priorities p ORDER BY p.level",
    )?;
    let priorita = st
        .query_map([], |r| {
            Ok(VoceElenco { tono: Some(r.get(2)?), predefinita: Some(r.get(3)?), ..voce_vuota(r.get(0)?, r.get(1)?, true, r.get(4)?) })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut st = conn.prepare(
        "SELECT c.id, c.name, c.tone, c.active, (SELECT count(*) FROM job_types t WHERE t.category_id = c.id)
         FROM job_categories c ORDER BY c.sort_order, c.name",
    )?;
    let categorie = st
        .query_map([], |r| Ok(VoceElenco { tono: Some(r.get(2)?), ..voce_vuota(r.get(0)?, r.get(1)?, r.get(3)?, r.get(4)?) }))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut st = conn.prepare(
        "SELECT t.id, t.name, t.active, t.category_id, t.per_tooth, (SELECT count(*) FROM job_items i WHERE i.job_type_id = t.id),
                t.by_piece, t.price_cents
         FROM job_types t JOIN job_categories c ON c.id = t.category_id ORDER BY c.sort_order, t.sort_order, t.name",
    )?;
    let tipologie = st
        .query_map([], |r| {
            Ok(VoceElenco {
                categoria_id: Some(r.get(3)?),
                per_elementi: Some(r.get(4)?),
                a_pezzi: Some(r.get(6)?),
                prezzo_cent: r.get(7)?,
                ..voce_vuota(r.get(0)?, r.get(1)?, r.get(2)?, r.get(5)?)
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let valori = |lista: &str| -> Risultato<Vec<VoceElenco>> {
        let mut st = conn.prepare("SELECT id, name, active, default_to_return FROM lookup_values WHERE list = ?1 ORDER BY sort_order, name")?;
        let v = st
            .query_map([lista], |r| {
                let mut v = voce_vuota(r.get(0)?, r.get(1)?, r.get(2)?, 0);
                if lista == "received_item" {
                    v.da_restituire = Some(r.get(3)?);
                }
                Ok(v)
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(v)
    };

    let mut st = conn.prepare(
        "SELECT a.id, a.name, a.tone, a.active, a.route_kind, (SELECT count(*) FROM tasks t WHERE t.activity_type_id = a.id)
         FROM activity_types a ORDER BY a.sort_order, a.name",
    )?;
    let tipi_attivita = st
        .query_map([], |r| {
            let tappa: Option<String> = r.get(4)?;
            Ok(VoceElenco {
                tono: Some(r.get(2)?),
                tappa: tappa.map(|t| if t == "pickup" { "ritiro".into() } else { "tappa".into() }),
                ..voce_vuota(r.get(0)?, r.get(1)?, r.get(3)?, r.get(5)?)
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut st = conn.prepare(
        "SELECT e.id, e.name, e.tone, e.active, (SELECT count(*) FROM events v WHERE v.event_type_id = e.id)
         FROM event_types e ORDER BY e.sort_order, e.name",
    )?;
    let tipi_impegno = st
        .query_map([], |r| Ok(VoceElenco { tono: Some(r.get(2)?), ..voce_vuota(r.get(0)?, r.get(1)?, r.get(3)?, r.get(4)?) }))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(Configurazione {
        stati,
        priorita,
        categorie,
        tipologie,
        materiali: valori("material")?,
        colori: valori("shade")?,
        materiale_ricevuto: valori("received_item")?,
        motivi_rifacimento: valori("remake_reason")?,
        tipi_attivita,
        tipi_impegno,
    })
}

fn voce(conn: &Connection, elenco: Elenco, id: &str) -> Risultato<VoceElenco> {
    let c = configurazione(conn)?;
    let tutte = match elenco {
        Elenco::Stati => c.stati,
        Elenco::Priorita => c.priorita,
        Elenco::Categorie => c.categorie,
        Elenco::Tipologie => c.tipologie,
        Elenco::Materiali => c.materiali,
        Elenco::Colori => c.colori,
        Elenco::MaterialeRicevuto => c.materiale_ricevuto,
        Elenco::MotiviRifacimento => c.motivi_rifacimento,
        Elenco::TipiAttivita => c.tipi_attivita,
        Elenco::TipiImpegno => c.tipi_impegno,
    };
    tutte.into_iter().find(|v| v.id == id).ok_or_else(|| Errore::dominio("VOCE_NON_TROVATA", "Questa voce non esiste più."))
}

/* ------------------------------------------------------------------ Modifica */

fn controlla_tono(t: &str) -> Risultato<()> {
    if TONI.contains(&t) { Ok(()) } else { Err(Errore::dominio("TONO", "Scegli uno dei colori proposti.")) }
}

/// Un nome uguale (maiuscole a parte) nello stesso elenco, esclusa la voce che si sta modificando.
fn nome_doppio(conn: &Connection, elenco: Elenco, nome: &str, id: Option<&str>, categoria: Option<&str>) -> Risultato<bool> {
    let sql = match elenco {
        Elenco::Tipologie => "SELECT id FROM job_types WHERE name = ?1 COLLATE NOCASE AND id IS NOT ?2 AND category_id = ?3",
        _ if elenco.lista().is_some() => "SELECT id FROM lookup_values WHERE name = ?1 COLLATE NOCASE AND id IS NOT ?2 AND list = ?3",
        _ => "",
    };
    let trovato: Option<String> = if sql.is_empty() {
        let sql = format!("SELECT id FROM {} WHERE name = ?1 COLLATE NOCASE AND id IS NOT ?2", elenco.tabella());
        conn.query_row(&sql, params![nome, id], |r| r.get(0)).optional()?
    } else {
        let terzo = if elenco == Elenco::Tipologie { categoria.unwrap_or_default() } else { elenco.lista().unwrap_or_default() };
        conn.query_row(sql, params![nome, id, terzo], |r| r.get(0)).optional()?
    };
    Ok(trovato.is_some())
}

/// Ogni gruppo deve avere almeno uno stato attivo, oltre a quello indicato.
fn altri_stati_attivi(conn: &Connection, fase: Fase, escluso: &str) -> Risultato<i64> {
    Ok(conn.query_row(
        "SELECT count(*) FROM job_statuses WHERE phase = ?1 AND active = 1 AND id <> ?2",
        params![fase.in_db(), escluso],
        |r| r.get(0),
    )?)
}

fn nome_fase(f: Fase) -> &'static str {
    match f {
        Fase::DaIniziare => "Da iniziare",
        Fase::InCorso => "In corso",
        Fase::InProva => "In prova",
        Fase::Esterna => "Presso un laboratorio esterno",
        Fase::Pronta => "Pronta",
        Fase::Consegnata => "Consegnata",
        Fase::Sospesa => "Sospesa",
        Fase::Annullata => "Annullata",
    }
}

fn prossimo_ordine(conn: &Connection, elenco: Elenco, categoria: Option<&str>) -> Risultato<i64> {
    let n: Option<i64> = match (elenco, elenco.lista()) {
        (Elenco::Tipologie, _) => {
            conn.query_row("SELECT max(sort_order) FROM job_types WHERE category_id = ?1", [categoria.unwrap_or_default()], |r| r.get(0))?
        }
        (_, Some(lista)) => conn.query_row("SELECT max(sort_order) FROM lookup_values WHERE list = ?1", [lista], |r| r.get(0))?,
        _ => conn.query_row(&format!("SELECT max(sort_order) FROM {}", elenco.tabella()), [], |r| r.get(0))?,
    };
    Ok(n.unwrap_or(0) + 1)
}

/// Crea (id assente) o modifica una voce. Restituisce la voce salvata.
pub fn salva_voce(conn: &Connection, elenco: Elenco, id: Option<&str>, dati: &DatiVoce, autore: &Sessione) -> Risultato<VoceElenco> {
    richiedi(autore, elenco.permesso())?;
    let nome = testo::riga(&dati.nome, elenco.lunghezza(), "NOME", "Nome")?;
    if nome.is_empty() {
        return Err(Errore::dominio("NOME", "Scrivi il nome."));
    }
    let prima = id.map(|id| voce(conn, elenco, id)).transpose()?;
    let tono = match (&dati.tono, &prima) {
        (Some(t), _) => t.clone(),
        (None, Some(p)) => p.tono.clone().unwrap_or_else(|| "slate".into()),
        (None, None) => "slate".into(),
    };
    if elenco.ha_tono() {
        controlla_tono(&tono)?;
    }
    let attiva = dati.attiva.or(prima.as_ref().map(|p| p.attiva)).unwrap_or(true);

    // Controlli propri di ciascun elenco.
    let categoria = match elenco {
        Elenco::Tipologie => {
            let c = dati.categoria_id.clone().or_else(|| prima.as_ref().and_then(|p| p.categoria_id.clone()));
            let c = c.ok_or_else(|| Errore::dominio("CATEGORIA", "Scegli la categoria."))?;
            let esiste: i64 = conn.query_row("SELECT count(*) FROM job_categories WHERE id = ?1", [&c], |r| r.get(0))?;
            if esiste == 0 {
                return Err(Errore::dominio("CATEGORIA", "Questa categoria non esiste più."));
            }
            Some(c)
        }
        _ => None,
    };
    if nome_doppio(conn, elenco, &nome, id, categoria.as_deref())? {
        return Err(Errore::dominio("NOME", "Esiste già una voce con questo nome."));
    }
    let fase = match (elenco, &prima) {
        (Elenco::Stati, Some(p)) => p.fase,
        (Elenco::Stati, None) => Some(dati.fase.ok_or_else(|| Errore::dominio("FASE", "Scegli il gruppo dello stato."))?),
        _ => None,
    };
    if let (Elenco::Stati, Some(p), Some(f)) = (elenco, &prima, fase) {
        if p.attiva && !attiva && altri_stati_attivi(conn, f, &p.id)? == 0 {
            return Err(Errore::dominio(
                "ULTIMO_STATO",
                format!("Serve almeno uno stato attivo nel gruppo «{}»: attivane un altro prima di disattivare questo.", nome_fase(f)),
            ));
        }
    }
    if let (Elenco::TipiAttivita, Some(p)) = (elenco, &prima) {
        if p.tappa.is_some() && !attiva {
            return Err(Errore::dominio("TIPO_DEL_GIRO", "Ritiri e altre tappe servono al giro: questo tipo resta sempre attivo."));
        }
    }
    let per_elementi = dati.per_elementi.or(prima.as_ref().and_then(|p| p.per_elementi)).unwrap_or(true);
    let a_pezzi = !per_elementi && dati.a_pezzi.or(prima.as_ref().and_then(|p| p.a_pezzi)).unwrap_or(false);
    if let (Elenco::Tipologie, Some(p)) = (elenco, &prima) {
        if p.usata > 0 && (p.per_elementi, p.a_pezzi) != (Some(per_elementi), Some(a_pezzi)) {
            return Err(Errore::dominio(
                "TIPOLOGIA_USATA",
                "Questa tipologia è già usata: non si può cambiare il modo di indicarla (elementi, arcata o quantità). Creane una nuova.",
            ));
        }
    }
    // Chi non vede i prezzi può rinominare una tipologia, ma il suo prezzo resta quello che era.
    let prezzo = match dati.prezzo_cent {
        Some(p) if Permesso::Prezzi.concesso(&autore.permessi) => p.map(listino::controlla_prezzo).transpose()?,
        _ => prima.as_ref().and_then(|p| p.prezzo_cent),
    };
    if elenco == Elenco::Priorita && prima.is_none() {
        return Err(Errore::dominio("PRIORITA", "Le priorità sono tre: si possono rinominare, non aggiungere."));
    }
    if elenco == Elenco::Categorie {
        if let Some(p) = &prima {
            if p.attiva && !attiva {
                let attive: i64 = conn.query_row(
                    "SELECT count(*) FROM job_categories WHERE active = 1 AND id <> ?1",
                    [&p.id],
                    |r| r.get(0),
                )?;
                if attive == 0 {
                    return Err(Errore::dominio("ULTIMA_CATEGORIA", "Serve almeno una categoria attiva."));
                }
            }
        }
    }

    let tx = conn.unchecked_transaction()?;
    let ora = adesso_utc();
    let id = match id {
        Some(id) => {
            let n = match elenco {
                Elenco::Stati | Elenco::TipiAttivita | Elenco::TipiImpegno => tx.execute(
                    &format!("UPDATE {} SET name = ?2, tone = ?3, active = ?4, updated_at = ?5 WHERE id = ?1", elenco.tabella()),
                    params![id, nome, tono, attiva, ora],
                )?,
                Elenco::Priorita => {
                    if dati.predefinita == Some(true) {
                        tx.execute("UPDATE priorities SET is_default = (id = ?1)", [id])?;
                    }
                    tx.execute("UPDATE priorities SET name = ?2, tone = ?3 WHERE id = ?1", params![id, nome, tono])?
                }
                Elenco::Categorie => {
                    tx.execute("UPDATE job_categories SET name = ?2, tone = ?3, active = ?4 WHERE id = ?1", params![id, nome, tono, attiva])?
                }
                Elenco::Tipologie => tx.execute(
                    "UPDATE job_types SET name = ?2, category_id = ?3, per_tooth = ?4, active = ?5, by_piece = ?6, price_cents = ?7 WHERE id = ?1",
                    params![id, nome, categoria, per_elementi, attiva, a_pezzi, prezzo],
                )?,
                _ => {
                    let da_restituire = dati.da_restituire.or(prima.as_ref().and_then(|p| p.da_restituire)).unwrap_or(false);
                    tx.execute(
                        "UPDATE lookup_values SET name = ?2, active = ?3, default_to_return = ?4 WHERE id = ?1 AND list = ?5",
                        params![id, nome, attiva, da_restituire && elenco == Elenco::MaterialeRicevuto, elenco.lista()],
                    )?
                }
            };
            if n == 0 {
                return Err(Errore::dominio("VOCE_NON_TROVATA", "Questa voce non esiste più."));
            }
            registra(&tx, Some(&autore.utente.id), "elenco_voce_modificata", Some(elenco.tabella()), Some(id), None)?;
            id.to_string()
        }
        None => {
            let id = nuovo_id();
            let ordine = prossimo_ordine(&tx, elenco, categoria.as_deref())?;
            match elenco {
                Elenco::Stati => tx.execute(
                    "INSERT INTO job_statuses (id, name, phase, tone, sort_order, active, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
                    params![id, nome, fase.map(|f| f.in_db()), tono, ordine, attiva, ora],
                )?,
                Elenco::TipiAttivita | Elenco::TipiImpegno => tx.execute(
                    &format!(
                        "INSERT INTO {} (id, name, tone, sort_order, active, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
                        elenco.tabella()
                    ),
                    params![id, nome, tono, ordine, attiva, ora],
                )?,
                Elenco::Categorie => tx.execute(
                    "INSERT INTO job_categories (id, name, tone, sort_order, active) VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![id, nome, tono, ordine, attiva],
                )?,
                Elenco::Tipologie => tx.execute(
                    "INSERT INTO job_types (id, category_id, name, per_tooth, sort_order, active, by_piece, price_cents)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![id, categoria, nome, per_elementi, ordine, attiva, a_pezzi, prezzo],
                )?,
                Elenco::Priorita => unreachable!("controllato sopra"),
                _ => tx.execute(
                    "INSERT INTO lookup_values (id, list, name, default_to_return, sort_order, active) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![id, elenco.lista(), nome, dati.da_restituire.unwrap_or(false) && elenco == Elenco::MaterialeRicevuto, ordine, attiva],
                )?,
            };
            registra(&tx, Some(&autore.utente.id), "elenco_voce_creata", Some(elenco.tabella()), Some(&id), None)?;
            id
        }
    };
    let v = voce(&tx, elenco, &id)?;
    tx.commit()?;
    Ok(v)
}

/// Elimina una voce mai usata. Le voci usate si disattivano.
pub fn elimina_voce(conn: &Connection, elenco: Elenco, id: &str, autore: &Sessione) -> Risultato<()> {
    richiedi(autore, elenco.permesso())?;
    let v = voce(conn, elenco, id)?;
    match elenco {
        Elenco::Priorita => return Err(Errore::dominio("PRIORITA", "Le priorità si possono rinominare, non eliminare.")),
        Elenco::Categorie if v.usata > 0 => {
            return Err(Errore::dominio("IN_USO", "La categoria contiene delle tipologie: spostale o eliminale prima, oppure disattivala."));
        }
        Elenco::TipiAttivita if v.tappa.is_some() => {
            return Err(Errore::dominio("TIPO_DEL_GIRO", "Ritiri e altre tappe servono al giro: questo tipo non si elimina."));
        }
        _ if v.usata > 0 => return Err(Errore::dominio("IN_USO", "Questa voce è già usata: invece di eliminarla, disattivala.")),
        _ => {}
    }
    if elenco == Elenco::Stati {
        let storico: i64 = conn.query_row(
            "SELECT count(*) FROM job_status_history WHERE from_status_id = ?1 OR to_status_id = ?1",
            [id],
            |r| r.get(0),
        )?;
        if storico > 0 {
            return Err(Errore::dominio("IN_USO", "Questo stato compare nella storia di alcune lavorazioni: invece di eliminarlo, disattivalo."));
        }
        if let Some(f) = v.fase {
            if v.attiva && altri_stati_attivi(conn, f, id)? == 0 {
                return Err(Errore::dominio("ULTIMO_STATO", format!("Serve almeno uno stato attivo nel gruppo «{}».", nome_fase(f))));
            }
        }
    }
    let tx = conn.unchecked_transaction()?;
    tx.execute(&format!("DELETE FROM {} WHERE id = ?1", elenco.tabella()), [id])?;
    registra(&tx, Some(&autore.utente.id), "elenco_voce_eliminata", Some(elenco.tabella()), Some(id), None)?;
    tx.commit()?;
    Ok(())
}

/// Nuovo ordine di un elenco (o delle tipologie di una categoria): gli id nell'ordine voluto.
pub fn riordina(conn: &Connection, elenco: Elenco, ids: &[String], autore: &Sessione) -> Risultato<()> {
    richiedi(autore, elenco.permesso())?;
    if elenco == Elenco::Priorita {
        return Err(Errore::dominio("PRIORITA", "Le priorità hanno un ordine fisso."));
    }
    let tx = conn.unchecked_transaction()?;
    for (i, id) in ids.iter().enumerate() {
        let ordine = i as i64 + 1;
        match elenco.lista() {
            Some(lista) => tx.execute("UPDATE lookup_values SET sort_order = ?2 WHERE id = ?1 AND list = ?3", params![id, ordine, lista])?,
            None => tx.execute(&format!("UPDATE {} SET sort_order = ?2 WHERE id = ?1", elenco.tabella()), params![id, ordine])?,
        };
    }
    registra(&tx, Some(&autore.utente.id), "elenco_riordinato", Some(elenco.tabella()), None, None)?;
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::clienti::test::sessioni;

    fn dati(nome: &str) -> DatiVoce {
        DatiVoce { nome: nome.into(), ..Default::default() }
    }

    #[test]
    fn crea_rinomina_riordina_elimina() {
        let conn = in_memoria();
        let (titolare, segretario) = sessioni(&conn);
        let c = configurazione(&conn).unwrap();
        assert_eq!(c.stati.len(), 8);
        assert_eq!(c.priorita.len(), 3);
        assert_eq!(c.colori.len(), 18);
        assert_eq!(c.tipi_attivita.iter().filter(|t| t.tappa.is_some()).count(), 2);

        // Il segretario, senza il permesso, non modifica gli elenchi.
        assert_eq!(salva_voce(&conn, Elenco::Materiali, None, &dati("Oro"), &segretario).unwrap_err().codice(), "NON_PERMESSO");

        let oro = salva_voce(&conn, Elenco::Materiali, None, &dati("  Oro  "), &titolare).unwrap();
        assert_eq!(oro.nome, "Oro");
        assert_eq!(salva_voce(&conn, Elenco::Materiali, None, &dati("oro"), &titolare).unwrap_err().codice(), "NOME");
        // Lo stesso nome in un altro elenco va bene.
        salva_voce(&conn, Elenco::MotiviRifacimento, None, &dati("Oro"), &titolare).unwrap();

        let rinominato = salva_voce(&conn, Elenco::Materiali, Some(&oro.id), &dati("Oro giallo"), &titolare).unwrap();
        assert_eq!(rinominato.nome, "Oro giallo");
        let materiali = configurazione(&conn).unwrap().materiali;
        assert_eq!(materiali.last().unwrap().nome, "Oro giallo");

        let mut ids: Vec<String> = materiali.iter().map(|v| v.id.clone()).collect();
        ids.rotate_right(1);
        riordina(&conn, Elenco::Materiali, &ids, &titolare).unwrap();
        assert_eq!(configurazione(&conn).unwrap().materiali[0].nome, "Oro giallo");
        // Gli elenchi delle lavorazioni lo propongono per primo.
        assert_eq!(crate::services::elenchi::elenchi(&conn).unwrap().materiali[0], "Oro giallo");

        elimina_voce(&conn, Elenco::Materiali, &oro.id, &titolare).unwrap();
        assert!(!configurazione(&conn).unwrap().materiali.iter().any(|v| v.id == oro.id));
    }

    #[test]
    fn stati_e_gruppi() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        // Uno stato nuovo richiede il gruppo.
        assert_eq!(salva_voce(&conn, Elenco::Stati, None, &dati("Rifinitura"), &titolare).unwrap_err().codice(), "FASE");
        let rifinitura = salva_voce(
            &conn,
            Elenco::Stati,
            None,
            &DatiVoce { fase: Some(Fase::InCorso), tono: Some("sky".into()), ..dati("Rifinitura") },
            &titolare,
        )
        .unwrap();
        assert_eq!(rifinitura.fase, Some(Fase::InCorso));
        assert_eq!(
            salva_voce(&conn, Elenco::Stati, Some(&rifinitura.id), &DatiVoce { tono: Some("viola".into()), ..dati("Rifinitura") }, &titolare)
                .unwrap_err()
                .codice(),
            "TONO"
        );
        // Il gruppo non cambia dopo la creazione.
        let v = salva_voce(&conn, Elenco::Stati, Some(&rifinitura.id), &DatiVoce { fase: Some(Fase::Consegnata), ..dati("Rifinitura") }, &titolare)
            .unwrap();
        assert_eq!(v.fase, Some(Fase::InCorso));

        // "Consegnata" è l'unico stato del suo gruppo: non si disattiva né si elimina.
        let spenta = DatiVoce { attiva: Some(false), ..dati("Consegnata") };
        assert_eq!(salva_voce(&conn, Elenco::Stati, Some("st-consegnata"), &spenta, &titolare).unwrap_err().codice(), "ULTIMO_STATO");
        assert_eq!(elimina_voce(&conn, Elenco::Stati, "st-consegnata", &titolare).unwrap_err().codice(), "ULTIMO_STATO");
        // "In lavorazione" sì, perché ora c'è anche "Rifinitura".
        salva_voce(&conn, Elenco::Stati, Some("st-lavorazione"), &DatiVoce { attiva: Some(false), ..dati("In lavorazione") }, &titolare)
            .unwrap();
        // Ora "Rifinitura" è l'unico stato attivo del gruppo "In corso".
        assert_eq!(elimina_voce(&conn, Elenco::Stati, &rifinitura.id, &titolare).unwrap_err().codice(), "ULTIMO_STATO");
    }

    #[test]
    fn prezzo_di_listino() {
        let conn = in_memoria();
        let (titolare, segretario) = sessioni(&conn);
        let letta = |testo: &str| serde_json::from_str::<DatiVoce>(testo).unwrap().prezzo_cent;
        assert_eq!(letta(r#"{"nome":"x"}"#), None);
        assert_eq!(letta(r#"{"nome":"x","prezzoCent":null}"#), Some(None));
        assert_eq!(letta(r#"{"nome":"x","prezzoCent":15000}"#), Some(Some(15000)));

        let con = |prezzo: Option<Option<i64>>| DatiVoce { prezzo_cent: prezzo, ..dati("Corona") };
        let salva = |d: &DatiVoce, s: &Sessione| salva_voce(&conn, Elenco::Tipologie, Some("tp-corona"), d, s);
        assert_eq!(salva(&con(Some(Some(15000))), &titolare).unwrap().prezzo_cent, Some(15000));
        // Senza indicarlo resta; con null si toglie; fuori misura si rifiuta.
        assert_eq!(salva(&con(None), &titolare).unwrap().prezzo_cent, Some(15000));
        assert_eq!(salva(&con(Some(Some(-1))), &titolare).unwrap_err().codice(), "PREZZO");
        let mut senza_prezzi = segretario.clone();
        senza_prezzi.permessi.impostazioni = true;
        senza_prezzi.permessi.prezzi = false;
        assert_eq!(salva(&con(Some(Some(1))), &senza_prezzi).unwrap().prezzo_cent, Some(15000));
        assert_eq!(salva(&con(Some(None)), &titolare).unwrap().prezzo_cent, None);

        // Una tipologia a pezzi non ha né elementi né arcata.
        let nuova = DatiVoce { categoria_id: Some("cat-mobile".into()), per_elementi: Some(false), a_pezzi: Some(true), ..dati("Saldatura") };
        let v = salva_voce(&conn, Elenco::Tipologie, None, &nuova, &titolare).unwrap();
        assert_eq!((v.per_elementi, v.a_pezzi), (Some(false), Some(true)));
        let v = salva_voce(&conn, Elenco::Tipologie, Some(&v.id), &DatiVoce { per_elementi: Some(true), ..dati("Saldatura") }, &titolare).unwrap();
        assert_eq!((v.per_elementi, v.a_pezzi), (Some(true), Some(false)));
    }

    #[test]
    fn regole_speciali() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        // Priorità: si rinominano e si sceglie la predefinita, non si aggiungono né si eliminano.
        assert_eq!(salva_voce(&conn, Elenco::Priorita, None, &dati("Bassa"), &titolare).unwrap_err().codice(), "PRIORITA");
        salva_voce(&conn, Elenco::Priorita, Some("pr-alta"), &DatiVoce { predefinita: Some(true), ..dati("Alta") }, &titolare).unwrap();
        assert_eq!(crate::services::elenchi::priorita_predefinita(&conn).unwrap(), "pr-alta");
        assert_eq!(elimina_voce(&conn, Elenco::Priorita, "pr-alta", &titolare).unwrap_err().codice(), "PRIORITA");

        // I tipi del giro restano attivi.
        let spento = DatiVoce { attiva: Some(false), ..dati("Ritiro") };
        assert_eq!(salva_voce(&conn, Elenco::TipiAttivita, Some("ta-ritiro"), &spento, &titolare).unwrap_err().codice(), "TIPO_DEL_GIRO");
        assert_eq!(elimina_voce(&conn, Elenco::TipiAttivita, "ta-ritiro", &titolare).unwrap_err().codice(), "TIPO_DEL_GIRO");

        // Una categoria con tipologie non si elimina; una tipologia nuova va nella sua categoria, in fondo.
        assert_eq!(elimina_voce(&conn, Elenco::Categorie, "cat-fissa", &titolare).unwrap_err().codice(), "IN_USO");
        let t = salva_voce(
            &conn,
            Elenco::Tipologie,
            None,
            &DatiVoce { categoria_id: Some("cat-fissa".into()), per_elementi: Some(true), ..dati("Onlay") },
            &titolare,
        )
        .unwrap();
        let e = crate::services::elenchi::elenchi(&conn).unwrap();
        let fissa: Vec<_> = e.tipologie.iter().filter(|x| x.categoria_id == "cat-fissa").collect();
        assert_eq!(fissa.last().unwrap().id, t.id);
        assert_eq!(salva_voce(&conn, Elenco::Tipologie, None, &dati("Senza categoria"), &titolare).unwrap_err().codice(), "CATEGORIA");
        assert_eq!(
            salva_voce(&conn, Elenco::Tipologie, None, &DatiVoce { categoria_id: Some("cat-fissa".into()), ..dati("corona") }, &titolare)
                .unwrap_err()
                .codice(),
            "NOME"
        );
    }
}
