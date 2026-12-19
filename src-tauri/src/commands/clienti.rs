//! Comandi del modulo Clienti: clienti, dentisti e contatti, pazienti, comunicazioni.

use chrono::Local;
use serde::Serialize;
use tauri::State;

use crate::errore::Risultato;
use crate::services::accesso::{Permesso, richiedi};
use crate::services::attivita::{self, Attivita, FiltroAttivita};
use crate::services::clienti::{
    self, Cliente, ClienteInElenco, ClienteSimile, Comunicazione, Contatto, DatiCliente, DatiComunicazione, DatiContatto,
};
use crate::services::copie::{self, TipoCopia};
use crate::services::listino::{self, PrezzoCliente};
use crate::services::pazienti::{self, DatiPaziente, Paziente};
use crate::stato::Stato;

/// Tutto ciò che serve alla scheda di un cliente, in una sola chiamata.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SchedaCliente {
    cliente: Cliente,
    contatti: Vec<Contatto>,
    pazienti: Vec<Paziente>,
    comunicazioni: Vec<Comunicazione>,
    /// Attività, ritiri e tappe del cliente (da fare e completate di recente).
    attivita: Vec<Attivita>,
    /// Prezzi concordati con il cliente, diversi dal listino; vuoto per chi non vede i prezzi.
    prezzi: Vec<PrezzoCliente>,
}

#[tauri::command]
pub async fn clienti(stato: State<'_, Stato>) -> Risultato<Vec<ClienteInElenco>> {
    stato.sessione()?;
    stato.con_db(clienti::elenco)
}

#[tauri::command]
pub async fn scheda_cliente(stato: State<'_, Stato>, id: String) -> Risultato<SchedaCliente> {
    let s = stato.sessione()?;
    stato.con_db(|conn| {
        Ok(SchedaCliente {
            prezzi: if Permesso::Prezzi.concesso(&s.permessi) { listino::prezzi_cliente(conn, &id)? } else { Vec::new() },
            cliente: clienti::cliente(conn, &id)?,
            contatti: clienti::contatti(conn, &id)?,
            pazienti: pazienti::pazienti(conn, &id)?,
            comunicazioni: clienti::comunicazioni(conn, &id)?,
            attivita: attivita::elenco(conn, &FiltroAttivita { cliente_id: Some(id.clone()), tappe: true, ..Default::default() }, Local::now().date_naive())?,
        })
    })
}

#[tauri::command]
pub async fn clienti_simili(stato: State<'_, Stato>, nome: String, escluso: Option<String>) -> Risultato<Vec<ClienteSimile>> {
    stato.sessione()?;
    stato.con_db(|conn| clienti::simili(conn, &nome, escluso.as_deref()))
}

#[tauri::command]
pub async fn etichette(stato: State<'_, Stato>) -> Risultato<Vec<String>> {
    stato.sessione()?;
    stato.con_db(clienti::etichette)
}

#[tauri::command]
pub async fn salva_cliente(stato: State<'_, Stato>, id: Option<String>, dati: DatiCliente) -> Risultato<Cliente> {
    let s = stato.sessione()?;
    stato.con_db(|conn| clienti::salva(conn, id.as_deref(), &dati, &s))
}

/// Prezzo concordato con un cliente per una tipologia; senza prezzo, torna a valere il listino.
#[tauri::command]
pub async fn salva_prezzo_cliente(
    stato: State<'_, Stato>,
    cliente_id: String,
    tipologia_id: String,
    prezzo_cent: Option<i64>,
) -> Risultato<Vec<PrezzoCliente>> {
    let s = stato.sessione()?;
    stato.con_db(|conn| listino::salva_prezzo_cliente(conn, &cliente_id, &tipologia_id, prezzo_cent, &s))
}

#[tauri::command]
pub async fn archivia_cliente(stato: State<'_, Stato>, id: String, archiviato: bool) -> Risultato<Cliente> {
    let s = stato.sessione()?;
    stato.con_db(|conn| clienti::archivia(conn, &id, archiviato, &s))
}

/// Prima di un'eliminazione definitiva il programma fa una copia di sicurezza: si può sempre tornare indietro.
#[tauri::command]
pub async fn elimina_cliente(stato: State<'_, Stato>, id: String, conferma: String) -> Risultato<()> {
    let s = stato.sessione()?;
    richiedi(&s, Permesso::Eliminazioni)?;
    stato.con_db(|conn| {
        clienti::cliente(conn, &id)?;
        copie::crea(conn, &stato.cartella_copie(), TipoCopia::Sicurezza, &stato.programma, Local::now().naive_local())?;
        clienti::elimina(conn, &id, &conferma, &s)
    })
}

#[tauri::command]
pub async fn salva_contatto(stato: State<'_, Stato>, id: Option<String>, cliente_id: String, dati: DatiContatto) -> Risultato<Contatto> {
    let s = stato.sessione()?;
    stato.con_db(|conn| clienti::salva_contatto(conn, id.as_deref(), &cliente_id, &dati, &s))
}

#[tauri::command]
pub async fn elimina_contatto(stato: State<'_, Stato>, id: String) -> Risultato<()> {
    let s = stato.sessione()?;
    stato.con_db(|conn| clienti::elimina_contatto(conn, &id, &s))
}

#[tauri::command]
pub async fn salva_paziente(stato: State<'_, Stato>, id: Option<String>, cliente_id: String, dati: DatiPaziente) -> Risultato<Paziente> {
    let s = stato.sessione()?;
    stato.con_db(|conn| pazienti::salva(conn, id.as_deref(), &cliente_id, &dati, &s))
}

#[tauri::command]
pub async fn pazienti_simili(
    stato: State<'_, Stato>,
    cliente_id: String,
    nome: String,
    cognome: String,
    escluso: Option<String>,
) -> Risultato<Vec<Paziente>> {
    stato.sessione()?;
    stato.con_db(|conn| pazienti::simili(conn, &cliente_id, &nome, &cognome, escluso.as_deref()))
}

#[tauri::command]
pub async fn elimina_paziente(stato: State<'_, Stato>, id: String) -> Risultato<()> {
    let s = stato.sessione()?;
    stato.con_db(|conn| pazienti::elimina(conn, &id, &s))
}

#[tauri::command]
pub async fn registra_comunicazione(stato: State<'_, Stato>, cliente_id: String, dati: DatiComunicazione) -> Risultato<Comunicazione> {
    let s = stato.sessione()?;
    stato.con_db(|conn| clienti::registra_comunicazione(conn, &cliente_id, &dati, &s, clienti::adesso_locale()))
}

#[tauri::command]
pub async fn elimina_comunicazione(stato: State<'_, Stato>, id: String) -> Risultato<()> {
    let s = stato.sessione()?;
    stato.con_db(|conn| clienti::elimina_comunicazione(conn, &id, &s))
}
