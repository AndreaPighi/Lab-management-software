//! Comandi degli allegati delle lavorazioni: aggiungi, apri, mostra nella cartella, togli.
//!
//! Il file arriva dall'interfaccia così com'è (byte grezzi, senza conversioni in testo):
//! la lavorazione e il nome viaggiano nelle intestazioni della chiamata.

use chrono::Local;
use tauri::State;
use tauri::ipc::{InvokeBody, Request};

use crate::errore::{Errore, Risultato};
use crate::services::allegati::{self, Allegato};
use crate::stato::Stato;

/// Decodifica un testo scritto con `encodeURIComponent` (le intestazioni ammettono solo ASCII).
fn decodifica(testo: &str) -> Option<String> {
    let byte = testo.as_bytes();
    let mut uscita = Vec::with_capacity(byte.len());
    let mut i = 0;
    while i < byte.len() {
        if byte[i] == b'%' {
            let cifre = std::str::from_utf8(byte.get(i + 1..i + 3)?).ok()?;
            uscita.push(u8::from_str_radix(cifre, 16).ok()?);
            i += 3;
        } else {
            uscita.push(byte[i]);
            i += 1;
        }
    }
    String::from_utf8(uscita).ok()
}

fn intestazione(request: &Request<'_>, nome: &str) -> Risultato<String> {
    request
        .headers()
        .get(nome)
        .and_then(|v| v.to_str().ok())
        .and_then(decodifica)
        .ok_or_else(|| Errore::Interno(format!("intestazione mancante: {nome}")))
}

#[tauri::command]
pub async fn aggiungi_allegato(stato: State<'_, Stato>, request: Request<'_>) -> Risultato<Allegato> {
    let s = stato.sessione()?;
    let lavorazione = intestazione(&request, "x-lavorazione")?;
    let nome = intestazione(&request, "x-nome")?;
    let InvokeBody::Raw(contenuto) = request.body() else {
        return Err(Errore::Interno("allegato senza contenuto".into()));
    };
    stato.con_db(|conn| allegati::aggiungi(conn, &stato.cartella_allegati(), &lavorazione, &nome, contenuto, &s))
}

/// Apre il file con il programma predefinito di Windows (visualizzatore foto, lettore PDF…).
#[tauri::command]
pub async fn apri_allegato(stato: State<'_, Stato>, id: String) -> Risultato<()> {
    stato.sessione()?;
    let p = stato.con_db(|conn| allegati::percorso(conn, &stato.cartella_allegati(), &id))?;
    if allegati::vietato(&p) {
        return Err(Errore::dominio("TIPO_VIETATO", "Per sicurezza questo file non si apre dal programma."));
    }
    tauri_plugin_opener::open_path(&p, None::<&str>).map_err(|e| {
        log::warn!("allegato non aperto: {e}");
        Errore::dominio("NON_APRIBILE", "Windows non ha un programma per aprire questo file: usa «Mostra nella cartella».")
    })
}

/// Apre Esplora file con il file selezionato.
#[tauri::command]
pub async fn mostra_allegato(stato: State<'_, Stato>, id: String) -> Risultato<()> {
    stato.sessione()?;
    let p = stato.con_db(|conn| allegati::percorso(conn, &stato.cartella_allegati(), &id))?;
    tauri_plugin_opener::reveal_item_in_dir(&p).map_err(|e| Errore::Interno(format!("cartella non aperta: {e}")))
}

#[tauri::command]
pub async fn togli_allegato(stato: State<'_, Stato>, id: String) -> Risultato<()> {
    let s = stato.sessione()?;
    stato.con_db(|conn| allegati::togli(conn, &stato.cartella_allegati(), &id, &s, Local::now().date_naive()))
}

#[cfg(test)]
mod test {
    use super::decodifica;

    #[test]
    fn nomi_con_accenti_e_spazi() {
        assert_eq!(decodifica("foto%20arcata%20pi%C3%B9.jpg").as_deref(), Some("foto arcata più.jpg"));
        assert_eq!(decodifica("semplice.pdf").as_deref(), Some("semplice.pdf"));
        assert_eq!(decodifica("rotto%2"), None);
        assert_eq!(decodifica("%FF"), None);
    }
}
