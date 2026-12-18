//! Comandi del modulo 3: attività e promemoria, giro del giorno, agenda.

use chrono::{Local, NaiveDate};
use tauri::{AppHandle, State};
use tauri_plugin_notification::NotificationExt;

use crate::errore::Risultato;
use crate::services::agenda::{self, DatiImpegno, Impegno, Periodo};
use crate::services::attivita::{self, Attivita, DatiAttivita, ElenchiAgenda, FiltroAttivita};
use crate::services::giro::{self, GiornoGiro, Tappa};
use crate::services::lavorazioni;
use crate::stato::Stato;

fn oggi() -> NaiveDate {
    Local::now().date_naive()
}

fn giorno(valore: &str) -> Risultato<NaiveDate> {
    lavorazioni::data(valore, "GIORNO", "Giorno")
}

/* ------------------------------------------------------------------ Attività */

#[tauri::command]
pub async fn elenchi_agenda(stato: State<'_, Stato>) -> Risultato<ElenchiAgenda> {
    stato.sessione()?;
    stato.con_db(attivita::elenchi)
}

#[tauri::command]
pub async fn attivita(stato: State<'_, Stato>, filtro: Option<FiltroAttivita>) -> Risultato<Vec<Attivita>> {
    stato.sessione()?;
    stato.con_db(|conn| attivita::elenco(conn, &filtro.unwrap_or_default(), oggi()))
}

#[tauri::command]
pub async fn leggi_attivita(stato: State<'_, Stato>, id: String) -> Risultato<Attivita> {
    stato.sessione()?;
    stato.con_db(|conn| attivita::attivita(conn, &id))
}

#[tauri::command]
pub async fn salva_attivita(stato: State<'_, Stato>, id: Option<String>, dati: DatiAttivita) -> Risultato<Attivita> {
    let s = stato.sessione()?;
    stato.con_db(|conn| attivita::salva(conn, id.as_deref(), &dati, &s))
}

#[tauri::command]
pub async fn completa_attivita(stato: State<'_, Stato>, id: String, fatta: bool) -> Risultato<Attivita> {
    let s = stato.sessione()?;
    stato.con_db(|conn| attivita::completa(conn, &id, fatta, &s))
}

#[tauri::command]
pub async fn elimina_attivita(stato: State<'_, Stato>, id: String) -> Risultato<()> {
    let s = stato.sessione()?;
    stato.con_db(|conn| attivita::elimina(conn, &id, &s))
}

#[tauri::command]
pub async fn ritiri_da_registrare(stato: State<'_, Stato>) -> Risultato<Vec<Attivita>> {
    stato.sessione()?;
    stato.con_db(attivita::ritiri_da_registrare)
}

#[tauri::command]
pub async fn ritiro_senza_lavorazione(stato: State<'_, Stato>, id: String) -> Risultato<Attivita> {
    let s = stato.sessione()?;
    stato.con_db(|conn| attivita::ritiro_senza_lavorazione(conn, &id, &s))
}

/// Le attività con promemoria arrivate alla scadenza, per chi è collegato. Ognuna diventa una
/// notifica di Windows (una volta sola) e torna all'interfaccia, che la mostra anche nel programma.
#[tauri::command]
pub async fn promemoria(app: AppHandle, stato: State<'_, Stato>) -> Risultato<Vec<Attivita>> {
    let s = stato.sessione()?;
    let v = stato.con_db(|conn| attivita::promemoria_da_mostrare(conn, Local::now().naive_local(), &s.utente.id))?;
    for a in &v {
        let dettagli = [a.cliente.clone(), a.ora.as_ref().map(|o| format!("alle {o}"))].into_iter().flatten().collect::<Vec<_>>().join(" · ");
        let testo = if dettagli.is_empty() { a.titolo.clone() } else { format!("{}\n{dettagli}", a.titolo) };
        if let Err(e) = app.notification().builder().title("Promemoria").body(testo).show() {
            log::warn!("notifica del promemoria non mostrata: {e}");
        }
    }
    Ok(v)
}

/* ------------------------------------------------------------------ Giro */

#[tauri::command]
pub async fn giro(stato: State<'_, Stato>, giorno: String) -> Risultato<Vec<Tappa>> {
    stato.sessione()?;
    let g = self::giorno(&giorno)?;
    stato.con_db(|conn| giro::giro(conn, g, oggi()))
}

#[tauri::command]
pub async fn giorni_giro(stato: State<'_, Stato>, da: String, quanti: u32) -> Risultato<Vec<GiornoGiro>> {
    stato.sessione()?;
    let da = giorno(&da)?;
    stato.con_db(|conn| giro::giorni(conn, da, quanti, oggi()))
}

#[tauri::command]
pub async fn ordina_giro(stato: State<'_, Stato>, giorno: String, chiavi: Vec<String>) -> Risultato<()> {
    stato.sessione()?;
    let g = self::giorno(&giorno)?;
    stato.con_db(|conn| giro::ordina(conn, g, &chiavi))
}

/* ------------------------------------------------------------------ Agenda */

#[tauri::command]
pub async fn agenda(stato: State<'_, Stato>, da: String, a: String) -> Risultato<Periodo> {
    stato.sessione()?;
    let (da, a) = (giorno(&da)?, giorno(&a)?);
    stato.con_db(|conn| agenda::periodo(conn, da, a))
}

#[tauri::command]
pub async fn salva_impegno(stato: State<'_, Stato>, id: Option<String>, dati: DatiImpegno) -> Risultato<Impegno> {
    let s = stato.sessione()?;
    stato.con_db(|conn| agenda::salva(conn, id.as_deref(), &dati, &s))
}

#[tauri::command]
pub async fn sposta_impegno(
    stato: State<'_, Stato>,
    id: String,
    inizio: String,
    fine: String,
    tutto_il_giorno: bool,
) -> Risultato<Impegno> {
    let s = stato.sessione()?;
    stato.con_db(|conn| agenda::sposta(conn, &id, &inizio, &fine, tutto_il_giorno, &s))
}

#[tauri::command]
pub async fn completa_impegno(stato: State<'_, Stato>, id: String, fatto: bool) -> Risultato<Impegno> {
    let s = stato.sessione()?;
    stato.con_db(|conn| agenda::completa(conn, &id, fatto, &s))
}

#[tauri::command]
pub async fn elimina_impegno(stato: State<'_, Stato>, id: String) -> Risultato<()> {
    let s = stato.sessione()?;
    stato.con_db(|conn| agenda::elimina(conn, &id, &s))
}
