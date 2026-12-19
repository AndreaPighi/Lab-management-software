//! Comandi del modulo 4: pagina Oggi, ricerca globale, riepiloghi, statistiche ed esportazioni in Excel.

use std::path::PathBuf;

use chrono::Local;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::errore::{Errore, Risultato};
use crate::services::accesso::{Permesso, Sessione, richiedi};
use crate::services::cruscotto::{self, Cruscotto, Riquadro};
use crate::services::esporta;
use crate::services::impostazioni;
use crate::services::registro::registra;
use crate::services::ricerca::{self, Trovato};
use crate::services::riepiloghi::{self, FiltroStatistiche, RiepilogoMensile, Statistiche, nome_mese};
use crate::stato::Stato;

fn vede_prezzi(s: &Sessione) -> bool {
    Permesso::Prezzi.concesso(&s.permessi)
}

/* ------------------------------------------------------------------ Oggi */

#[tauri::command]
pub async fn oggi(stato: State<'_, Stato>) -> Risultato<Cruscotto> {
    let s = stato.sessione()?;
    let adesso = Local::now();
    stato.con_db(|conn| cruscotto::cruscotto(conn, adesso.date_naive(), adesso.time(), vede_prezzi(&s)))
}

#[tauri::command]
pub async fn riquadri_oggi(stato: State<'_, Stato>) -> Risultato<Vec<Riquadro>> {
    let s = stato.sessione()?;
    stato.con_db(|conn| cruscotto::riquadri(conn, &s.utente.id))
}

#[tauri::command]
pub async fn salva_riquadri_oggi(stato: State<'_, Stato>, riquadri: Vec<Riquadro>) -> Risultato<Vec<Riquadro>> {
    let s = stato.sessione()?;
    stato.con_db(|conn| cruscotto::salva_riquadri(conn, &riquadri, &s))
}

/* ------------------------------------------------------------------ Ricerca */

#[tauri::command]
pub async fn cerca(stato: State<'_, Stato>, testo: String) -> Risultato<Vec<Trovato>> {
    stato.sessione()?;
    stato.con_db(|conn| ricerca::cerca(conn, &testo))
}

/* ------------------------------------------------------------------ Riepiloghi */

#[tauri::command]
pub async fn riepilogo_mensile(stato: State<'_, Stato>, anno: i32, mese: u32) -> Risultato<RiepilogoMensile> {
    let s = stato.sessione()?;
    richiedi(&s, Permesso::Riepiloghi)?;
    stato.con_db(|conn| riepiloghi::mensile(conn, anno, mese, vede_prezzi(&s)))
}

#[tauri::command]
pub async fn statistiche(stato: State<'_, Stato>, da: String, a: String, filtro: Option<FiltroStatistiche>) -> Risultato<Statistiche> {
    let s = stato.sessione()?;
    richiedi(&s, Permesso::Riepiloghi)?;
    stato.con_db(|conn| riepiloghi::statistiche(conn, &da, &a, &filtro.unwrap_or_default(), vede_prezzi(&s)))
}

/* ------------------------------------------------------------------ Esportazioni */

/// Il file appena salvato: il nome, la cartella e se Windows è riuscito ad aprirlo.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Esportato {
    nome: String,
    cartella: String,
    aperto: bool,
}

/// Solo in sviluppo: le prove automatiche non toccano la cartella Download e non aprono Excel.
fn in_prova() -> bool {
    cfg!(debug_assertions) && std::env::var("GESTIONALE_CARTELLA_PROVA").is_ok_and(|v| !v.is_empty())
}

/// La cartella Download dell'utente di Windows; se non c'è, una cartella "esportazioni" accanto ai dati.
/// I file della modalità dimostrativa restano con i dati inventati, per non confonderli con quelli veri.
fn cartella_esportazioni(app: &AppHandle, stato: &Stato) -> PathBuf {
    let accanto = stato.cartella().join("esportazioni");
    if in_prova() || stato.dimostrativo() {
        return accanto;
    }
    app.path().download_dir().unwrap_or(accanto)
}

/// Salva il file, lo registra (senza dati dei pazienti) e prova ad aprirlo con Excel.
fn consegna(
    app: &AppHandle,
    stato: &Stato,
    s: &Sessione,
    mut libro: rust_xlsxwriter::Workbook,
    nome: &str,
    cosa: &str,
) -> Risultato<Esportato> {
    let cartella = cartella_esportazioni(app, stato);
    let percorso = esporta::salva(&mut libro, &cartella, nome)?;
    stato.con_db(|conn| registra(conn, Some(&s.utente.id), "esportazione", None, None, Some(cosa)))?;
    let aperto = !in_prova()
        && tauri_plugin_opener::open_path(&percorso, None::<&str>)
            .map_err(|e| log::warn!("file esportato non aperto: {e}"))
            .is_ok();
    Ok(Esportato {
        nome: percorso.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
        cartella: cartella.to_string_lossy().into_owned(),
        aperto,
    })
}

#[tauri::command]
pub async fn esporta_riepilogo(app: AppHandle, stato: State<'_, Stato>, anno: i32, mese: u32) -> Risultato<Esportato> {
    let s = stato.sessione()?;
    richiedi(&s, Permesso::Riepiloghi)?;
    let (r, laboratorio) = stato.con_db(|conn| Ok((riepiloghi::mensile(conn, anno, mese, vede_prezzi(&s))?, impostazioni::laboratorio(conn)?.nome)))?;
    let libro = esporta::riepilogo(&r, &laboratorio)?;
    let nome = format!("Riepilogo {}", nome_mese(anno, mese));
    consegna(&app, &stato, &s, libro, &nome, &format!("riepilogo {anno}-{mese:02}: {} lavorazioni", r.quante))
}

#[tauri::command]
pub async fn esporta_lavorazioni(app: AppHandle, stato: State<'_, Stato>, ids: Vec<String>) -> Risultato<Esportato> {
    let s = stato.sessione()?;
    richiedi(&s, Permesso::Riepiloghi)?;
    let libro = stato.con_db(|conn| esporta::lavorazioni(conn, &ids, vede_prezzi(&s)))?;
    let nome = format!("Lavorazioni {}", Local::now().format("%d-%m-%Y"));
    consegna(&app, &stato, &s, libro, &nome, &format!("elenco lavorazioni: {}", ids.len()))
}

#[tauri::command]
pub async fn esporta_clienti(app: AppHandle, stato: State<'_, Stato>, ids: Vec<String>) -> Risultato<Esportato> {
    let s = stato.sessione()?;
    richiedi(&s, Permesso::Riepiloghi)?;
    let libro = stato.con_db(|conn| esporta::clienti(conn, &ids))?;
    let nome = format!("Clienti {}", Local::now().format("%d-%m-%Y"));
    consegna(&app, &stato, &s, libro, &nome, &format!("elenco clienti: {}", ids.len()))
}

/// Mostra in Esplora file un file appena esportato (solo nella cartella delle esportazioni).
#[tauri::command]
pub async fn mostra_esportazione(app: AppHandle, stato: State<'_, Stato>, nome: String) -> Risultato<()> {
    stato.sessione()?;
    let valido = !nome.is_empty() && !nome.contains(['/', '\\', ':']) && !nome.contains("..") && nome.ends_with(".xlsx");
    let percorso = cartella_esportazioni(&app, &stato).join(&nome);
    if !valido || !percorso.is_file() {
        return Err(Errore::dominio("FILE_NON_TROVATO", "Il file non c'è più nella cartella."));
    }
    tauri_plugin_opener::reveal_item_in_dir(&percorso).map_err(|e| Errore::Interno(format!("cartella non aperta: {e}")))
}
