//! Clienti (studi e privati), dentisti e contatti, etichette, comunicazioni (docs §3.1 "Clienti").
//!
//! - Un cliente si archivia: sparisce dagli elenchi ma resta tutto, e si può ripristinare.
//! - L'eliminazione definitiva richiede il permesso e il nome del cliente riscritto per conferma.
//! - Alla creazione il programma segnala i clienti con un nome molto simile (avviso, non blocco).

use std::collections::HashMap;

use chrono::{Local, NaiveDateTime};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use super::accesso::{Permesso, Sessione, richiedi};
use super::campi::{self, Entita};
use super::registro::registra;
use super::lavorazioni;
use super::testo::{self, normalizza, nomi_cliente_simili};
use super::{adesso_utc, nuovo_id};
use crate::errore::{Errore, Risultato};

/* ------------------------------------------------------------------ Tipi */

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TipoCliente {
    Studio,
    Privato,
}

impl TipoCliente {
    fn in_db(self) -> &'static str {
        match self {
            TipoCliente::Studio => "studio",
            TipoCliente::Privato => "private",
        }
    }
    pub(crate) fn da_db(v: &str) -> Self {
        if v == "private" { TipoCliente::Privato } else { TipoCliente::Studio }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Cliente {
    pub id: String,
    pub tipo: TipoCliente,
    pub nome: String,
    pub via: String,
    pub cap: String,
    pub citta: String,
    pub provincia: String,
    pub telefono: String,
    pub whatsapp: String,
    pub email: String,
    pub da_ricordare: String,
    pub condizioni: String,
    pub note: String,
    pub etichette: Vec<String>,
    pub archiviato_il: Option<String>,
    pub creato_il: String,
    /// Campi personalizzati: id del campo → valore.
    pub campi: campi::Valori,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DatiCliente {
    pub tipo: Option<TipoCliente>,
    pub nome: String,
    pub via: String,
    pub cap: String,
    pub citta: String,
    pub provincia: String,
    pub telefono: String,
    pub whatsapp: String,
    pub email: String,
    pub da_ricordare: String,
    pub condizioni: String,
    pub note: String,
    pub etichette: Vec<String>,
    /// Campi personalizzati da salvare (id → valore; vuoto = cancella).
    pub campi: HashMap<String, String>,
}

/// Riga dell'elenco clienti: il necessario per cercare e riconoscere il cliente.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClienteInElenco {
    pub id: String,
    pub tipo: TipoCliente,
    pub nome: String,
    pub citta: String,
    pub provincia: String,
    pub telefono: String,
    pub etichette: Vec<String>,
    pub archiviato: bool,
    /// Nomi dei dentisti attivi, es. "Dott. Mario Rossi".
    pub dentisti: Vec<String>,
    pub pazienti: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClienteSimile {
    pub id: String,
    pub nome: String,
    pub citta: String,
    pub archiviato: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RuoloContatto {
    Dentista,
    Segreteria,
    Amministrazione,
    Altro,
}

impl RuoloContatto {
    fn in_db(self) -> &'static str {
        match self {
            RuoloContatto::Dentista => "dentist",
            RuoloContatto::Segreteria => "secretary",
            RuoloContatto::Amministrazione => "admin",
            RuoloContatto::Altro => "other",
        }
    }
    fn da_db(v: &str) -> Self {
        match v {
            "dentist" => RuoloContatto::Dentista,
            "secretary" => RuoloContatto::Segreteria,
            "admin" => RuoloContatto::Amministrazione,
            _ => RuoloContatto::Altro,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Contatto {
    pub id: String,
    pub cliente_id: String,
    pub ruolo: RuoloContatto,
    pub titolo: String,
    pub nome: String,
    pub cognome: String,
    pub telefono: String,
    pub whatsapp: String,
    pub email: String,
    pub note: String,
    pub attivo: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatiContatto {
    pub ruolo: RuoloContatto,
    #[serde(default)]
    pub titolo: String,
    #[serde(default)]
    pub nome: String,
    #[serde(default)]
    pub cognome: String,
    #[serde(default)]
    pub telefono: String,
    #[serde(default)]
    pub whatsapp: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub note: String,
    #[serde(default = "vero")]
    pub attivo: bool,
}

fn vero() -> bool {
    true
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Canale {
    Telefono,
    Whatsapp,
    Email,
    Persona,
}

impl Canale {
    fn in_db(self) -> &'static str {
        match self {
            Canale::Telefono => "phone",
            Canale::Whatsapp => "whatsapp",
            Canale::Email => "email",
            Canale::Persona => "in_person",
        }
    }
    fn da_db(v: &str) -> Self {
        match v {
            "whatsapp" => Canale::Whatsapp,
            "email" => Canale::Email,
            "in_person" => Canale::Persona,
            _ => Canale::Telefono,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Comunicazione {
    pub id: String,
    pub cliente_id: String,
    pub contatto_id: Option<String>,
    pub canale: Canale,
    /// Ora locale, es. 2026-12-16T10:30
    pub quando: String,
    pub testo: String,
    /// Nome del profilo che l'ha registrata.
    pub autore: Option<String>,
    pub lavorazione_id: Option<String>,
    /// Codice della lavorazione collegata, es. 2026-0001.
    pub lavorazione: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatiComunicazione {
    pub contatto_id: Option<String>,
    pub canale: Canale,
    /// Se manca: adesso.
    pub quando: Option<String>,
    pub testo: String,
    /// Lavorazione a cui si riferisce, se c'è.
    #[serde(default)]
    pub lavorazione_id: Option<String>,
}

/* ------------------------------------------------------------------ Clienti */

const COLONNE_CLIENTE: &str = "id, kind, name, street, zip, city, province, phone, whatsapp, email, always_remember, commercial_terms, notes, archived_at, created_at";

fn cliente_da_riga(r: &Row) -> rusqlite::Result<Cliente> {
    Ok(Cliente {
        id: r.get(0)?,
        tipo: TipoCliente::da_db(&r.get::<_, String>(1)?),
        nome: r.get(2)?,
        via: r.get(3)?,
        cap: r.get(4)?,
        citta: r.get(5)?,
        provincia: r.get(6)?,
        telefono: r.get(7)?,
        whatsapp: r.get(8)?,
        email: r.get(9)?,
        da_ricordare: r.get(10)?,
        condizioni: r.get(11)?,
        note: r.get(12)?,
        etichette: Vec::new(),
        archiviato_il: r.get(13)?,
        creato_il: r.get(14)?,
        campi: campi::Valori::new(),
    })
}

fn etichette_di(conn: &Connection, cliente_id: &str) -> Risultato<Vec<String>> {
    let mut st = conn.prepare(
        "SELECT t.name FROM client_tags ct JOIN tags t ON t.id = ct.tag_id WHERE ct.client_id = ?1 ORDER BY t.name COLLATE NOCASE",
    )?;
    let v = st.query_map([cliente_id], |r| r.get(0))?.collect::<rusqlite::Result<Vec<String>>>()?;
    Ok(v)
}

pub fn cliente(conn: &Connection, id: &str) -> Risultato<Cliente> {
    let mut c = conn
        .query_row(&format!("SELECT {COLONNE_CLIENTE} FROM clients WHERE id = ?1"), [id], cliente_da_riga)
        .optional()?
        .ok_or_else(|| Errore::dominio("CLIENTE_NON_TROVATO", "Questo cliente non esiste più."))?;
    c.etichette = etichette_di(conn, id)?;
    c.campi = campi::valori(conn, id)?;
    Ok(c)
}

pub fn nome_contatto(titolo: &str, nome: &str, cognome: &str) -> String {
    [titolo, nome, cognome].iter().filter(|s| !s.is_empty()).copied().collect::<Vec<_>>().join(" ")
}

/// Tutti i clienti, archiviati compresi (l'interfaccia filtra), in ordine alfabetico.
pub fn elenco(conn: &Connection) -> Risultato<Vec<ClienteInElenco>> {
    let mut etichette: HashMap<String, Vec<String>> = HashMap::new();
    let mut st = conn.prepare(
        "SELECT ct.client_id, t.name FROM client_tags ct JOIN tags t ON t.id = ct.tag_id ORDER BY t.name COLLATE NOCASE",
    )?;
    for r in st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))? {
        let (c, t) = r?;
        etichette.entry(c).or_default().push(t);
    }

    let mut dentisti: HashMap<String, Vec<String>> = HashMap::new();
    let mut st = conn.prepare(
        "SELECT client_id, title, first_name, last_name FROM client_contacts
         WHERE role = 'dentist' AND active = 1 ORDER BY last_name COLLATE NOCASE, first_name COLLATE NOCASE",
    )?;
    for r in st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?)))? {
        let (c, t, n, cg) = r?;
        dentisti.entry(c).or_default().push(nome_contatto(&t, &n, &cg));
    }

    let mut pazienti: HashMap<String, i64> = HashMap::new();
    let mut st = conn.prepare("SELECT client_id, count(*) FROM patients GROUP BY client_id")?;
    for r in st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))? {
        let (c, n) = r?;
        pazienti.insert(c, n);
    }

    let mut st = conn.prepare(
        "SELECT id, kind, name, city, province, phone, archived_at IS NOT NULL FROM clients ORDER BY name COLLATE NOCASE",
    )?;
    let righe = st.query_map([], |r| {
        Ok(ClienteInElenco {
            id: r.get(0)?,
            tipo: TipoCliente::da_db(&r.get::<_, String>(1)?),
            nome: r.get(2)?,
            citta: r.get(3)?,
            provincia: r.get(4)?,
            telefono: r.get(5)?,
            archiviato: r.get(6)?,
            etichette: Vec::new(),
            dentisti: Vec::new(),
            pazienti: 0,
        })
    })?;
    let mut elenco = Vec::new();
    for r in righe {
        let mut c = r?;
        c.etichette = etichette.remove(&c.id).unwrap_or_default();
        c.dentisti = dentisti.remove(&c.id).unwrap_or_default();
        c.pazienti = pazienti.get(&c.id).copied().unwrap_or(0);
        elenco.push(c);
    }
    Ok(elenco)
}

/// Clienti con un nome molto simile: si propongono prima di crearne uno nuovo.
pub fn simili(conn: &Connection, nome: &str, escluso: Option<&str>) -> Risultato<Vec<ClienteSimile>> {
    if normalizza(nome).len() < 2 {
        return Ok(Vec::new());
    }
    let mut st = conn.prepare("SELECT id, name, city, archived_at IS NOT NULL FROM clients WHERE id IS NOT ?1")?;
    let tutti = st
        .query_map([escluso], |r| {
            Ok(ClienteSimile { id: r.get(0)?, nome: r.get(1)?, citta: r.get(2)?, archiviato: r.get(3)? })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(tutti.into_iter().filter(|c| nomi_cliente_simili(nome, &c.nome)).take(5).collect())
}

fn normalizza_cliente(d: &DatiCliente) -> Risultato<DatiCliente> {
    let nome = testo::riga(&d.nome, 120, "NOME_CLIENTE", "Nome")?;
    if nome.is_empty() {
        return Err(Errore::dominio("NOME_CLIENTE", "Scrivi il nome del cliente."));
    }
    let cap = testo::riga(&d.cap, 5, "CAP", "CAP")?;
    if !cap.is_empty() && !(cap.len() == 5 && cap.bytes().all(|c| c.is_ascii_digit())) {
        return Err(Errore::dominio("CAP", "Il CAP deve avere 5 cifre."));
    }
    let provincia = testo::riga(&d.provincia, 2, "PROVINCIA", "Provincia")?.to_uppercase();
    if !provincia.is_empty() && !(provincia.len() == 2 && provincia.chars().all(|c| c.is_ascii_alphabetic())) {
        return Err(Errore::dominio("PROVINCIA", "La provincia è la sigla di 2 lettere, es. BO."));
    }
    let mut etichette: Vec<String> = Vec::new();
    for e in &d.etichette {
        let e = testo::riga(e, 30, "ETICHETTA", "Etichetta")?;
        if !e.is_empty() && !etichette.iter().any(|x| x.to_lowercase() == e.to_lowercase()) {
            etichette.push(e);
        }
    }
    if etichette.len() > 10 {
        return Err(Errore::dominio("ETICHETTA", "Al massimo 10 etichette per cliente."));
    }
    Ok(DatiCliente {
        tipo: Some(d.tipo.unwrap_or(TipoCliente::Studio)),
        nome,
        via: testo::riga(&d.via, 120, "VIA", "Indirizzo")?,
        cap,
        citta: testo::riga(&d.citta, 60, "CITTA", "Città")?,
        provincia,
        telefono: testo::telefono(&d.telefono, "TELEFONO", "Telefono")?,
        whatsapp: testo::telefono(&d.whatsapp, "WHATSAPP", "WhatsApp")?,
        email: testo::email(&d.email, "EMAIL")?,
        da_ricordare: testo::paragrafo(&d.da_ricordare, 300, "DA_RICORDARE", "Da ricordare")?,
        condizioni: testo::paragrafo(&d.condizioni, 2000, "CONDIZIONI", "Condizioni commerciali")?,
        note: testo::paragrafo(&d.note, 4000, "NOTE", "Note")?,
        etichette,
        campi: d.campi.clone(),
    })
}

fn salva_etichette(conn: &Connection, cliente_id: &str, etichette: &[String]) -> Risultato<()> {
    conn.execute("DELETE FROM client_tags WHERE client_id = ?1", [cliente_id])?;
    for e in etichette {
        conn.execute("INSERT INTO tags (id, name, created_at) VALUES (?1, ?2, ?3) ON CONFLICT (name) DO NOTHING", params![nuovo_id(), e, adesso_utc()])?;
        conn.execute(
            "INSERT INTO client_tags (client_id, tag_id) SELECT ?1, id FROM tags WHERE name = ?2",
            params![cliente_id, e],
        )?;
    }
    pulisci_etichette(conn)
}

fn pulisci_etichette(conn: &Connection) -> Risultato<()> {
    conn.execute("DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM client_tags)", [])?;
    Ok(())
}

/// Tutte le etichette in uso, per i suggerimenti.
pub fn etichette(conn: &Connection) -> Risultato<Vec<String>> {
    let mut st = conn.prepare("SELECT name FROM tags ORDER BY name COLLATE NOCASE")?;
    let v = st.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<Vec<String>>>()?;
    Ok(v)
}

/// Crea (id assente) o modifica un cliente.
pub fn salva(conn: &Connection, id: Option<&str>, dati: &DatiCliente, autore: &Sessione) -> Risultato<Cliente> {
    let d = normalizza_cliente(dati)?;
    let tipo = d.tipo.unwrap_or(TipoCliente::Studio);
    let ora = adesso_utc();
    let tx = conn.unchecked_transaction()?;
    let id = match id {
        Some(id) => {
            let n = tx.execute(
                "UPDATE clients SET kind = ?2, name = ?3, search_name = ?4, street = ?5, zip = ?6, city = ?7, province = ?8,
                        phone = ?9, whatsapp = ?10, email = ?11, always_remember = ?12, commercial_terms = ?13, notes = ?14,
                        updated_at = ?15, updated_by = ?16
                 WHERE id = ?1",
                params![
                    id, tipo.in_db(), d.nome, normalizza(&d.nome), d.via, d.cap, d.citta, d.provincia, d.telefono, d.whatsapp,
                    d.email, d.da_ricordare, d.condizioni, d.note, ora, autore.utente.id
                ],
            )?;
            if n == 0 {
                return Err(Errore::dominio("CLIENTE_NON_TROVATO", "Questo cliente non esiste più."));
            }
            registra(&tx, Some(&autore.utente.id), "cliente_modificato", Some("clients"), Some(id), None)?;
            id.to_string()
        }
        None => {
            let id = nuovo_id();
            tx.execute(
                "INSERT INTO clients (id, kind, name, search_name, street, zip, city, province, phone, whatsapp, email,
                                      always_remember, commercial_terms, notes, created_at, updated_at, created_by, updated_by)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?15, ?16, ?16)",
                params![
                    id, tipo.in_db(), d.nome, normalizza(&d.nome), d.via, d.cap, d.citta, d.provincia, d.telefono, d.whatsapp,
                    d.email, d.da_ricordare, d.condizioni, d.note, ora, autore.utente.id
                ],
            )?;
            registra(&tx, Some(&autore.utente.id), "cliente_creato", Some("clients"), Some(&id), None)?;
            id
        }
    };
    salva_etichette(&tx, &id, &d.etichette)?;
    campi::salva_valori(&tx, Entita::Cliente, &id, &d.campi)?;
    tx.commit()?;
    cliente(conn, &id)
}

pub fn archivia(conn: &Connection, id: &str, archiviato: bool, autore: &Sessione) -> Risultato<Cliente> {
    let n = conn.execute(
        "UPDATE clients SET archived_at = CASE WHEN ?2 THEN coalesce(archived_at, ?3) ELSE NULL END, updated_at = ?3, updated_by = ?4 WHERE id = ?1",
        params![id, archiviato, adesso_utc(), autore.utente.id],
    )?;
    if n == 0 {
        return Err(Errore::dominio("CLIENTE_NON_TROVATO", "Questo cliente non esiste più."));
    }
    let azione = if archiviato { "cliente_archiviato" } else { "cliente_ripristinato" };
    registra(conn, Some(&autore.utente.id), azione, Some("clients"), Some(id), None)?;
    cliente(conn, id)
}

/// Eliminazione definitiva con dentisti, contatti, pazienti e comunicazioni.
/// `conferma` deve essere il nome del cliente, riscritto da chi elimina.
pub fn elimina(conn: &Connection, id: &str, conferma: &str, autore: &Sessione) -> Risultato<()> {
    richiedi(autore, Permesso::Eliminazioni)?;
    let c = cliente(conn, id)?;
    if lavorazioni::conta(conn, "client_id", id)? > 0 {
        return Err(Errore::dominio(
            "CLIENTE_CON_LAVORAZIONI",
            "Questo cliente ha delle lavorazioni registrate: non si può eliminare. Si può archiviare.",
        ));
    }
    if normalizza(conferma) != normalizza(&c.nome) {
        return Err(Errore::dominio("CONFERMA_ERRATA", "Il nome scritto non corrisponde: il cliente non è stato eliminato."));
    }
    let tx = conn.unchecked_transaction()?;
    tx.execute("DELETE FROM clients WHERE id = ?1", [id])?;
    campi::elimina_valori(&tx, id)?;
    pulisci_etichette(&tx)?;
    registra(&tx, Some(&autore.utente.id), "cliente_eliminato", Some("clients"), Some(id), None)?;
    tx.commit()?;
    Ok(())
}

/* ------------------------------------------------------------------ Contatti */

const COLONNE_CONTATTO: &str = "id, client_id, role, title, first_name, last_name, phone, whatsapp, email, notes, active";

fn contatto_da_riga(r: &Row) -> rusqlite::Result<Contatto> {
    Ok(Contatto {
        id: r.get(0)?,
        cliente_id: r.get(1)?,
        ruolo: RuoloContatto::da_db(&r.get::<_, String>(2)?),
        titolo: r.get(3)?,
        nome: r.get(4)?,
        cognome: r.get(5)?,
        telefono: r.get(6)?,
        whatsapp: r.get(7)?,
        email: r.get(8)?,
        note: r.get(9)?,
        attivo: r.get(10)?,
    })
}

/// Dentisti prima, poi gli altri contatti; i disattivati in fondo.
pub fn contatti(conn: &Connection, cliente_id: &str) -> Risultato<Vec<Contatto>> {
    let mut st = conn.prepare(&format!(
        "SELECT {COLONNE_CONTATTO} FROM client_contacts WHERE client_id = ?1
         ORDER BY active DESC, role <> 'dentist', last_name COLLATE NOCASE, first_name COLLATE NOCASE"
    ))?;
    let v = st.query_map([cliente_id], contatto_da_riga)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

pub(crate) fn contatto(conn: &Connection, id: &str) -> Risultato<Contatto> {
    conn.query_row(&format!("SELECT {COLONNE_CONTATTO} FROM client_contacts WHERE id = ?1"), [id], contatto_da_riga)
        .optional()?
        .ok_or_else(|| Errore::dominio("CONTATTO_NON_TROVATO", "Questo contatto non esiste più."))
}

pub fn salva_contatto(
    conn: &Connection,
    id: Option<&str>,
    cliente_id: &str,
    dati: &DatiContatto,
    autore: &Sessione,
) -> Risultato<Contatto> {
    cliente(conn, cliente_id)?;
    let titolo = testo::riga(&dati.titolo, 15, "TITOLO", "Titolo")?;
    let nome = testo::riga(&dati.nome, 60, "NOME", "Nome")?;
    let cognome = testo::riga(&dati.cognome, 60, "COGNOME", "Cognome")?;
    if nome.is_empty() && cognome.is_empty() {
        return Err(Errore::dominio("COGNOME", "Scrivi almeno il cognome."));
    }
    let telefono = testo::telefono(&dati.telefono, "TELEFONO", "Telefono")?;
    let whatsapp = testo::telefono(&dati.whatsapp, "WHATSAPP", "WhatsApp")?;
    let email = testo::email(&dati.email, "EMAIL")?;
    let note = testo::paragrafo(&dati.note, 1000, "NOTE", "Note")?;
    let ora = adesso_utc();
    let id = match id {
        Some(id) => {
            let n = conn.execute(
                "UPDATE client_contacts SET role = ?3, title = ?4, first_name = ?5, last_name = ?6, phone = ?7, whatsapp = ?8,
                        email = ?9, notes = ?10, active = ?11, updated_at = ?12, updated_by = ?13
                 WHERE id = ?1 AND client_id = ?2",
                params![id, cliente_id, dati.ruolo.in_db(), titolo, nome, cognome, telefono, whatsapp, email, note, dati.attivo, ora, autore.utente.id],
            )?;
            if n == 0 {
                return Err(Errore::dominio("CONTATTO_NON_TROVATO", "Questo contatto non esiste più."));
            }
            registra(conn, Some(&autore.utente.id), "contatto_modificato", Some("client_contacts"), Some(id), None)?;
            id.to_string()
        }
        None => {
            let id = nuovo_id();
            conn.execute(
                "INSERT INTO client_contacts (id, client_id, role, title, first_name, last_name, phone, whatsapp, email, notes, active,
                                              created_at, updated_at, created_by, updated_by)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12, ?13, ?13)",
                params![id, cliente_id, dati.ruolo.in_db(), titolo, nome, cognome, telefono, whatsapp, email, note, dati.attivo, ora, autore.utente.id],
            )?;
            registra(conn, Some(&autore.utente.id), "contatto_creato", Some("client_contacts"), Some(&id), None)?;
            id
        }
    };
    contatto(conn, &id)
}

/// Un contatto inserito per errore si elimina; chi ha smesso di lavorare con lo studio si disattiva.
pub fn elimina_contatto(conn: &Connection, id: &str, autore: &Sessione) -> Risultato<()> {
    if lavorazioni::conta(conn, "prescriber_id", id)? > 0 {
        return Err(Errore::dominio(
            "CONTATTO_CON_LAVORAZIONI",
            "Ha prescritto delle lavorazioni: non si può eliminare. Si può segnare come non più attivo.",
        ));
    }
    if conn.execute("DELETE FROM client_contacts WHERE id = ?1", [id])? == 0 {
        return Err(Errore::dominio("CONTATTO_NON_TROVATO", "Questo contatto non esiste più."));
    }
    registra(conn, Some(&autore.utente.id), "contatto_eliminato", Some("client_contacts"), Some(id), None)
}

/* ------------------------------------------------------------------ Comunicazioni */

const FORMATO_QUANDO: &str = "%Y-%m-%dT%H:%M";

fn leggi_comunicazioni(conn: &Connection, condizione: &str, id: &str) -> Risultato<Vec<Comunicazione>> {
    let mut st = conn.prepare(&format!(
        "SELECT c.id, c.client_id, c.contact_id, c.channel, c.occurred_at, c.summary, u.display_name, c.job_id, j.code
         FROM communications c LEFT JOIN users u ON u.id = c.created_by LEFT JOIN jobs j ON j.id = c.job_id
         WHERE {condizione} ORDER BY c.occurred_at DESC, c.created_at DESC"
    ))?;
    let v = st
        .query_map([id], |r| {
            Ok(Comunicazione {
                id: r.get(0)?,
                cliente_id: r.get(1)?,
                contatto_id: r.get(2)?,
                canale: Canale::da_db(&r.get::<_, String>(3)?),
                quando: r.get(4)?,
                testo: r.get(5)?,
                autore: r.get(6)?,
                lavorazione_id: r.get(7)?,
                lavorazione: r.get(8)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(v)
}

pub fn comunicazioni(conn: &Connection, cliente_id: &str) -> Risultato<Vec<Comunicazione>> {
    leggi_comunicazioni(conn, "c.client_id = ?1", cliente_id)
}

/// Comunicazioni collegate a una lavorazione.
pub fn comunicazioni_lavorazione(conn: &Connection, lavorazione_id: &str) -> Risultato<Vec<Comunicazione>> {
    leggi_comunicazioni(conn, "c.job_id = ?1", lavorazione_id)
}

pub fn registra_comunicazione(
    conn: &Connection,
    cliente_id: &str,
    dati: &DatiComunicazione,
    autore: &Sessione,
    adesso: NaiveDateTime,
) -> Risultato<Comunicazione> {
    cliente(conn, cliente_id)?;
    let testo_c = testo::paragrafo(&dati.testo, 500, "TESTO", "Testo")?;
    if testo_c.is_empty() {
        return Err(Errore::dominio("TESTO", "Scrivi cosa è stato detto."));
    }
    if let Some(k) = &dati.contatto_id {
        if contatto(conn, k)?.cliente_id != cliente_id {
            return Err(Errore::dominio("CONTATTO_NON_TROVATO", "Il contatto scelto non è di questo cliente."));
        }
    }
    let lavorazione_id = dati.lavorazione_id.as_deref().filter(|s| !s.is_empty());
    if let Some(l) = lavorazione_id {
        let di: Option<String> = conn.query_row("SELECT client_id FROM jobs WHERE id = ?1", [l], |r| r.get(0)).optional()?;
        if di.as_deref() != Some(cliente_id) {
            return Err(Errore::dominio("LAVORAZIONE_NON_TROVATA", "La lavorazione scelta non è di questo cliente."));
        }
    }
    let quando = match dati.quando.as_deref().filter(|q| !q.is_empty()) {
        Some(q) => NaiveDateTime::parse_from_str(q, FORMATO_QUANDO)
            .map_err(|_| Errore::dominio("QUANDO", "Data e ora non valide."))?,
        None => adesso,
    };
    let id = nuovo_id();
    conn.execute(
        "INSERT INTO communications (id, client_id, contact_id, channel, occurred_at, summary, created_at, created_by, job_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            id, cliente_id, dati.contatto_id, dati.canale.in_db(), quando.format(FORMATO_QUANDO).to_string(), testo_c, adesso_utc(),
            autore.utente.id, lavorazione_id
        ],
    )?;
    registra(conn, Some(&autore.utente.id), "comunicazione_registrata", Some("communications"), Some(&id), None)?;
    Ok(comunicazioni(conn, cliente_id)?.into_iter().find(|c| c.id == id).expect("appena inserita"))
}

pub fn elimina_comunicazione(conn: &Connection, id: &str, autore: &Sessione) -> Risultato<()> {
    if conn.execute("DELETE FROM communications WHERE id = ?1", [id])? == 0 {
        return Err(Errore::dominio("COMUNICAZIONE_NON_TROVATA", "Questa comunicazione non esiste più."));
    }
    registra(conn, Some(&autore.utente.id), "comunicazione_eliminata", Some("communications"), Some(id), None)
}

/// Ora locale adesso, per le comunicazioni registrate "ora".
pub fn adesso_locale() -> NaiveDateTime {
    Local::now().naive_local()
}

/* ------------------------------------------------------------------ Test */

#[cfg(test)]
pub(crate) mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::accesso::{self, DatiProfilo, Ruolo};
    use chrono::Utc;

    pub fn sessioni(conn: &Connection) -> (Sessione, Sessione) {
        let d = |nome: &str, ruolo| DatiProfilo { nome: nome.into(), qualifica: String::new(), ruolo, tono: "teal".into(), persona: true, attivo: true, senza_pin: false };
        let t = accesso::crea_profilo(conn, &d("Christian", Ruolo::Titolare), "1234", None).unwrap();
        let s = accesso::crea_profilo(conn, &d("Segretario", Ruolo::Segreteria), "5678", None).unwrap();
        (accesso::accedi(conn, &t.id, "1234", Utc::now()).unwrap(), accesso::accedi(conn, &s.id, "5678", Utc::now()).unwrap())
    }

    fn studio(nome: &str) -> DatiCliente {
        DatiCliente { nome: nome.into(), citta: "Bologna".into(), provincia: "bo".into(), etichette: vec!["Catena".into()], ..Default::default() }
    }

    #[test]
    fn crea_modifica_elenco_ed_etichette() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        let c = salva(&conn, None, &studio("  Studio  Dentistico Rossi "), &titolare).unwrap();
        assert_eq!(c.nome, "Studio Dentistico Rossi");
        assert_eq!(c.provincia, "BO");
        assert_eq!(c.etichette, vec!["Catena"]);

        let mut d = studio("Studio Dentistico Rossi");
        d.etichette = vec!["catena".into(), "Implantologia".into(), "CATENA".into()];
        let c = salva(&conn, Some(&c.id), &d, &titolare).unwrap();
        // L'etichetta esistente resta scritta come la prima volta: niente doppioni per maiuscole diverse.
        assert_eq!(c.etichette, vec!["Catena", "Implantologia"]);

        salva_contatto(&conn, None, &c.id, &DatiContatto {
            ruolo: RuoloContatto::Dentista, titolo: "Dott.".into(), nome: "Mario".into(), cognome: "Rossi".into(),
            telefono: "333 1234567".into(), whatsapp: String::new(), email: String::new(), note: String::new(), attivo: true,
        }, &titolare).unwrap();
        let e = elenco(&conn).unwrap();
        assert_eq!(e.len(), 1);
        assert_eq!(e[0].dentisti, vec!["Dott. Mario Rossi"]);

        // Dati non validi.
        let prova = |d: DatiCliente| salva(&conn, None, &d, &titolare).unwrap_err().codice();
        assert_eq!(prova(DatiCliente { nome: " ".into(), ..Default::default() }), "NOME_CLIENTE");
        assert_eq!(prova(DatiCliente { cap: "401".into(), ..studio("X") }), "CAP");
        assert_eq!(prova(DatiCliente { provincia: "Bol".into(), ..studio("X") }), "PROVINCIA");
    }

    #[test]
    fn avviso_dei_doppioni() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        let c = salva(&conn, None, &studio("Studio Dentistico Rossi"), &titolare).unwrap();
        salva(&conn, None, &studio("Studio Verdi"), &titolare).unwrap();
        let s = simili(&conn, "studio rossi", None).unwrap();
        assert_eq!(s.len(), 1);
        assert_eq!(s[0].id, c.id);
        assert!(simili(&conn, "studio rossi", Some(&c.id)).unwrap().is_empty());
        assert!(simili(&conn, "Studio Neri", None).unwrap().is_empty());
    }

    #[test]
    fn archiviazione_ed_eliminazione() {
        let conn = in_memoria();
        let (titolare, segreteria) = sessioni(&conn);
        let c = salva(&conn, None, &studio("Studio Rossi"), &titolare).unwrap();
        let k = salva_contatto(&conn, None, &c.id, &DatiContatto {
            ruolo: RuoloContatto::Dentista, titolo: String::new(), nome: String::new(), cognome: "Rossi".into(),
            telefono: String::new(), whatsapp: String::new(), email: String::new(), note: String::new(), attivo: true,
        }, &titolare).unwrap();
        registra_comunicazione(&conn, &c.id, &DatiComunicazione {
            contatto_id: Some(k.id.clone()), canale: Canale::Telefono, quando: Some("2026-12-16T10:30".into()), testo: "Anticipare a giovedì".into(), lavorazione_id: None,
        }, &segreteria, adesso_locale()).unwrap();

        assert!(archivia(&conn, &c.id, true, &segreteria).unwrap().archiviato_il.is_some());
        assert!(elenco(&conn).unwrap()[0].archiviato);
        assert!(archivia(&conn, &c.id, false, &segreteria).unwrap().archiviato_il.is_none());

        // La segreteria non elimina; il titolare sì, ma solo riscrivendo il nome.
        assert_eq!(elimina(&conn, &c.id, "Studio Rossi", &segreteria).unwrap_err().codice(), "NON_PERMESSO");
        assert_eq!(elimina(&conn, &c.id, "Studio Bianchi", &titolare).unwrap_err().codice(), "CONFERMA_ERRATA");
        elimina(&conn, &c.id, "studio rossi", &titolare).unwrap();
        assert!(elenco(&conn).unwrap().is_empty());
        let resti: i64 = conn
            .query_row("SELECT (SELECT count(*) FROM client_contacts) + (SELECT count(*) FROM communications) + (SELECT count(*) FROM tags)", [], |r| r.get(0))
            .unwrap();
        assert_eq!(resti, 0);
    }

    #[test]
    fn comunicazioni_controllate() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        let a = salva(&conn, None, &studio("Studio A"), &titolare).unwrap();
        let b = salva(&conn, None, &studio("Studio B"), &titolare).unwrap();
        let kb = salva_contatto(&conn, None, &b.id, &DatiContatto {
            ruolo: RuoloContatto::Segreteria, titolo: String::new(), nome: "Anna".into(), cognome: String::new(),
            telefono: String::new(), whatsapp: String::new(), email: String::new(), note: String::new(), attivo: true,
        }, &titolare).unwrap();
        let dati = |contatto: Option<String>, testo: &str| DatiComunicazione { contatto_id: contatto, canale: Canale::Whatsapp, quando: None, testo: testo.into(), lavorazione_id: None };
        assert_eq!(registra_comunicazione(&conn, &a.id, &dati(None, "  "), &titolare, adesso_locale()).unwrap_err().codice(), "TESTO");
        assert_eq!(registra_comunicazione(&conn, &a.id, &dati(Some(kb.id), "x"), &titolare, adesso_locale()).unwrap_err().codice(), "CONTATTO_NON_TROVATO");
        let m = registra_comunicazione(&conn, &a.id, &dati(None, "Pronto il lavoro"), &titolare, adesso_locale()).unwrap();
        assert_eq!(m.autore.as_deref(), Some("Christian"));
    }
}
