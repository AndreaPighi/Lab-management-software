//! Finestra della schermata del laboratorio: si apre dalla pagina Oggi, sul secondo schermo se c'è.
//!
//! Per aprirla bisogna essere entrati nel programma; poi resta accesa anche quando il programma si blocca,
//! perché non mostra pazienti né prezzi. Si chiude con Esc, con il programma, o quando cambiano tutti i dati.

use chrono::Local;
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::errore::{Errore, Risultato};
use crate::services::schermo::{self, Schermo};
use crate::stato::Stato;

const FINESTRA: &str = "laboratorio";

fn interno(e: tauri::Error) -> Errore {
    Errore::Interno(format!("schermata del laboratorio: {e}"))
}

#[tauri::command]
pub async fn apri_schermo(app: AppHandle, stato: State<'_, Stato>) -> Risultato<()> {
    stato.sessione()?;
    if let Some(aperta) = app.get_webview_window(FINESTRA) {
        aperta.unminimize().map_err(interno)?;
        return aperta.set_focus().map_err(interno);
    }
    let finestra = WebviewWindowBuilder::new(&app, FINESTRA, WebviewUrl::App("index.html#/laboratorio".into()))
        .title("Schermata del laboratorio")
        .inner_size(1280.0, 720.0)
        .min_inner_size(900.0, 560.0)
        .visible(false)
        .build()
        .map_err(interno)?;

    // Nelle prove automatiche la finestra resta fuori dallo schermo, accanto a quella principale.
    if crate::in_prova() {
        finestra.set_position(tauri::PhysicalPosition::new(-4000, 1000)).map_err(interno)?;
        finestra.set_size(tauri::PhysicalSize::new(1920, 1080)).map_err(interno)?;
        return finestra.show().map_err(interno);
    }

    // Con due schermi va su quello libero, così il programma resta utilizzabile.
    if let Some(principale) = app.get_webview_window("main") {
        let qui = principale.current_monitor().map_err(interno)?.map(|m| *m.position());
        let schermi = principale.available_monitors().map_err(interno)?;
        if let Some(altro) = schermi.iter().find(|m| Some(*m.position()) != qui) {
            finestra.set_position(*altro.position()).map_err(interno)?;
        }
    }
    finestra.set_fullscreen(true).map_err(interno)?;
    finestra.show().map_err(interno)?;
    finestra.set_focus().map_err(interno)
}

/// I lavori da mostrare. Risponde solo alla finestra del laboratorio, che si apre solo dopo il PIN.
#[tauri::command]
pub async fn schermo(finestra: WebviewWindow, stato: State<'_, Stato>) -> Risultato<Schermo> {
    if finestra.label() != FINESTRA {
        stato.sessione()?;
    }
    let adesso = Local::now();
    let dimostrativo = stato.dimostrativo();
    stato.con_db(|conn| schermo::schermo(conn, adesso.date_naive(), adesso.time(), dimostrativo))
}

/// Schermo intero oppure finestra normale.
#[tauri::command]
pub async fn schermo_intero(app: AppHandle) -> Risultato<()> {
    let Some(finestra) = app.get_webview_window(FINESTRA) else { return Ok(()) };
    let intero = finestra.is_fullscreen().map_err(interno)?;
    finestra.set_fullscreen(!intero).map_err(interno)
}

#[tauri::command]
pub async fn chiudi_schermo(app: AppHandle) {
    chiudi(&app);
}

/// Chiude la schermata, se è aperta: quando si chiude il programma o cambiano tutti i dati.
pub fn chiudi(app: &AppHandle) {
    if let Some(Err(e)) = app.get_webview_window(FINESTRA).map(|f| f.close()) {
        log::warn!("schermata del laboratorio non chiusa: {e}");
    }
}
