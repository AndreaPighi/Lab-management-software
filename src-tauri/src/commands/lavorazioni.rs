//! Comandi del modulo Lavorazioni: elenchi, elenco e scheda, salvataggio, stati, consegna,
//! materiale restituito, rifacimenti, eliminazione, laboratori esterni.

use std::collections::BTreeMap;

use chrono::{Datelike, Local, NaiveDate};
use serde::Serialize;
use tauri::State;

use crate::errore::{Errore, Risultato};
use crate::services::accesso::{Permesso, Sessione, richiedi};
use crate::services::allegati::{self, Allegato};
use crate::services::attivita::{self, Attivita, FiltroAttivita};
use crate::services::clienti::{self, Cliente, Comunicazione, Contatto};
use crate::services::copie::{self, TipoCopia};
use crate::services::elenchi::{self, DatiLaboratorioEsterno, Elenchi, LaboratorioEsterno};
use crate::services::giro;
use crate::services::lavorazioni::{
    self, Conteggi, DatiCambioStato, DatiLavorazione, EventoStorico, FiltroLavorazioni, Lavorazione, LavorazioneInElenco,
};
use crate::services::pazienti::{self, Paziente};
use crate::stato::Stato;

fn vede_prezzi(s: &Sessione) -> bool {
    Permesso::Prezzi.concesso(&s.permessi)
}

fn oggi() -> NaiveDate {
    Local::now().date_naive()
}

/// Un'altra lavorazione collegata: l'originale di un rifacimento, o i suoi rifacimenti.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Collegata {
    id: String,
    codice: String,
    motivo: Option<String>,
    stato_id: Option<String>,
}

/// Tutto ciò che serve alla scheda di una lavorazione, in una sola chiamata.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SchedaLavorazione {
    lavorazione: Lavorazione,
    storico: Vec<EventoStorico>,
    cliente: Cliente,
    /// Dentisti e contatti dello studio, per le comunicazioni.
    contatti: Vec<Contatto>,
    dentista: Option<Contatto>,
    paziente: Option<Paziente>,
    originale: Option<Collegata>,
    rifacimenti: Vec<Collegata>,
    comunicazioni: Vec<Comunicazione>,
    allegati: Vec<Allegato>,
    /// Attività, ritiri e tappe collegati alla lavorazione.
    attivita: Vec<Attivita>,
}

#[tauri::command]
pub async fn elenchi_lavorazioni(stato: State<'_, Stato>) -> Risultato<Elenchi> {
    let s = stato.sessione()?;
    let mut e = stato.con_db(elenchi::elenchi)?;
    if !vede_prezzi(&s) {
        e.tipologie.iter_mut().for_each(|t| t.prezzo_cent = None);
    }
    Ok(e)
}

#[tauri::command]
pub async fn lavorazioni(stato: State<'_, Stato>, filtro: Option<FiltroLavorazioni>) -> Risultato<Vec<LavorazioneInElenco>> {
    let s = stato.sessione()?;
    stato.con_db(|conn| lavorazioni::elenco(conn, &filtro.unwrap_or_default(), vede_prezzi(&s)))
}

#[tauri::command]
pub async fn scheda_lavorazione(stato: State<'_, Stato>, id: String) -> Risultato<SchedaLavorazione> {
    let s = stato.sessione()?;
    stato.con_db(|conn| {
        let l = lavorazioni::lavorazione(conn, &id, vede_prezzi(&s))?;
        let originale = match &l.rifacimento_di {
            Some(o) => lavorazioni::codice_di(conn, o)?.map(|codice| Collegata { id: o.clone(), codice, motivo: None, stato_id: None }),
            None => None,
        };
        let rifacimenti = lavorazioni::rifacimenti(conn, &id)?
            .into_iter()
            .map(|(id, codice, motivo, stato_id)| Collegata { id, codice, motivo: Some(motivo), stato_id: Some(stato_id) })
            .collect();
        Ok(SchedaLavorazione {
            storico: lavorazioni::storico(conn, &id)?,
            cliente: clienti::cliente(conn, &l.cliente_id)?,
            contatti: clienti::contatti(conn, &l.cliente_id)?,
            dentista: l.prescrittore_id.as_deref().map(|k| clienti::contatto(conn, k)).transpose()?,
            paziente: l.paziente_id.as_deref().map(|p| pazienti::paziente(conn, p)).transpose()?,
            originale,
            rifacimenti,
            comunicazioni: clienti::comunicazioni_lavorazione(conn, &id)?,
            allegati: allegati::elenco(conn, &id)?,
            attivita: attivita::elenco(conn, &FiltroAttivita { lavorazione_id: Some(id.clone()), tappe: true, ..Default::default() }, oggi())?,
            lavorazione: l,
        })
    })
}

/// Numeri del menu laterale.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConteggiMenu {
    /// Lavorazioni aperte e in ritardo.
    #[serde(flatten)]
    lavorazioni: Conteggi,
    /// Tappe del giro di oggi ancora da fare (compreso ciò che è rimasto indietro).
    giro: usize,
    /// Attività scadute o di oggi, di chi è collegato o di nessuno in particolare.
    attivita: i64,
}

#[tauri::command]
pub async fn conteggi_lavorazioni(stato: State<'_, Stato>) -> Risultato<ConteggiMenu> {
    let s = stato.sessione()?;
    let adesso = Local::now();
    let oggi = adesso.date_naive();
    stato.con_db(|conn| {
        Ok(ConteggiMenu {
            lavorazioni: lavorazioni::conteggi(conn, oggi, adesso.time())?,
            giro: giro::giro(conn, oggi, oggi)?.iter().filter(|t| !t.fatta).count(),
            attivita: attivita::da_fare_entro(conn, oggi, &s.utente.id)?,
        })
    })
}

/// Consegne già previste in ogni giorno, da oggi in poi (giorno → quante).
#[tauri::command]
pub async fn carico_consegne(stato: State<'_, Stato>, escludi: Option<String>) -> Risultato<BTreeMap<String, i64>> {
    stato.sessione()?;
    stato.con_db(|conn| lavorazioni::carico_consegne(conn, oggi(), escludi.as_deref()))
}

/// Il codice che avrà la prossima lavorazione ricevuta in quella data.
#[tauri::command]
pub async fn prossimo_codice(stato: State<'_, Stato>, ricevuta_il: Option<String>) -> Risultato<String> {
    stato.sessione()?;
    let anno = match ricevuta_il.as_deref().filter(|s| !s.is_empty()) {
        Some(d) => NaiveDate::parse_from_str(d, "%Y-%m-%d").map_err(|_| Errore::dominio("RICEVUTA", "Data non valida."))?.year(),
        None => oggi().year(),
    };
    stato.con_db(|conn| lavorazioni::prossimo_codice(conn, anno))
}

#[tauri::command]
pub async fn salva_lavorazione(stato: State<'_, Stato>, id: Option<String>, dati: DatiLavorazione) -> Risultato<Lavorazione> {
    let s = stato.sessione()?;
    stato.con_db(|conn| lavorazioni::salva(conn, id.as_deref(), &dati, &s))
}

#[tauri::command]
pub async fn cambia_stato_lavorazione(stato: State<'_, Stato>, id: String, dati: DatiCambioStato) -> Risultato<Lavorazione> {
    let s = stato.sessione()?;
    stato.con_db(|conn| lavorazioni::cambia_stato(conn, &id, &dati, &s, oggi()))
}

#[tauri::command]
pub async fn sposta_consegna(
    stato: State<'_, Stato>,
    id: String,
    consegna_il: String,
    consegna_ora: Option<String>,
    motivo: Option<String>,
) -> Risultato<Lavorazione> {
    let s = stato.sessione()?;
    stato.con_db(|conn| lavorazioni::sposta_consegna(conn, &id, &consegna_il, consegna_ora.as_deref(), motivo.as_deref().unwrap_or(""), &s))
}

#[tauri::command]
pub async fn segna_restituito(stato: State<'_, Stato>, materiale_id: String, restituito: bool) -> Risultato<Lavorazione> {
    let s = stato.sessione()?;
    stato.con_db(|conn| lavorazioni::segna_restituito(conn, &materiale_id, restituito, &s, oggi()))
}

#[tauri::command]
pub async fn crea_rifacimento(
    stato: State<'_, Stato>,
    id: String,
    motivo: String,
    gratuito: bool,
    consegna_il: String,
) -> Risultato<Lavorazione> {
    let s = stato.sessione()?;
    stato.con_db(|conn| lavorazioni::crea_rifacimento(conn, &id, &motivo, gratuito, &consegna_il, &s, oggi()))
}

/// Prima di un'eliminazione definitiva il programma fa una copia di sicurezza: si può sempre tornare indietro.
#[tauri::command]
pub async fn elimina_lavorazione(stato: State<'_, Stato>, id: String, conferma: String) -> Risultato<()> {
    let s = stato.sessione()?;
    richiedi(&s, Permesso::Eliminazioni)?;
    stato.con_db(|conn| {
        lavorazioni::lavorazione(conn, &id, false)?;
        copie::crea(conn, &stato.cartella_copie(), TipoCopia::Sicurezza, &stato.programma, Local::now().naive_local())?;
        let file = allegati::di_lavorazione(conn, &id)?;
        lavorazioni::elimina(conn, &id, &conferma, &s)?;
        // I file vanno nel cestino degli allegati: la copia appena fatta li ritrova per 14 giorni.
        allegati::cestina(&stato.cartella_allegati(), &file, oggi());
        Ok(())
    })
}

#[tauri::command]
pub async fn salva_laboratorio_esterno(
    stato: State<'_, Stato>,
    id: Option<String>,
    dati: DatiLaboratorioEsterno,
) -> Risultato<LaboratorioEsterno> {
    let s = stato.sessione()?;
    stato.con_db(|conn| elenchi::salva_laboratorio_esterno(conn, id.as_deref(), &dati, &s))
}
