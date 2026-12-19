//! Comandi chiamati dall'interfaccia. Sono sottili: controllano chi sta lavorando e passano ai servizi,
//! che validano sempre i dati ricevuti (docs §6.1).
//!
//! Sono `async` così girano fuori dal thread della finestra: la finestra non si blocca mai.

pub mod agenda;
pub mod allegati;
pub mod clienti;
pub mod lavorazioni;
pub mod riepiloghi;
pub mod schermo;

use chrono::{Local, Utc};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use tauri::ipc::{InvokeBody, Request};

use crate::errore::{Errore, Risultato};
use crate::services::accesso::{self, DatiProfilo, Permesso, PermessiRuoli, Profilo, Ruolo, Sessione};
use crate::services::aggiornamenti::{self, NuovaVersione};
use crate::services::controllo;
use crate::services::copie::{self, Contenuto, Copia, EsameCopia, TipoCopia};
use crate::services::campi::{self, Campo, DatiCampo};
use crate::services::privacy::{self, Privacy};
use crate::services::configurazione::{self, Configurazione, DatiVoce, Elenco, VoceElenco};
use crate::services::impostazioni::{self, Calendario, Laboratorio, Preferenze};
use crate::stato::Stato;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatoAvvio {
    /// "pronto", "primo_avvio" oppure "errore".
    stato: &'static str,
    errore: Option<String>,
    /// Con "errore": vero se si può ripristinare una copia di sicurezza.
    ripristinabile: bool,
    versione: String,
    /// Versione portatile: si aggiorna sostituendo il programma, non con l'installer.
    portatile: bool,
    /// Sono aperti i dati inventati della modalità dimostrativa.
    dimostrativo: bool,
    /// Solo nella modalità dimostrativa: chi è già dentro, così non serve il PIN.
    sessione: Option<Sessione>,
    cartella_dati: String,
    laboratorio: Option<Laboratorio>,
    /// Profili da scegliere all'accesso (attivi, senza l'assistenza).
    profili: Vec<Profilo>,
    /// Il nome di chi fa l'assistenza tecnica, se c'è: compare nelle Impostazioni.
    assistenza: Option<String>,
    preferenze: Option<Preferenze>,
    calendario: Option<Calendario>,
}

#[tauri::command]
pub async fn stato_avvio(stato: State<'_, Stato>) -> Risultato<StatoAvvio> {
    let mut risposta = StatoAvvio {
        stato: "errore",
        errore: stato.errore_avvio(),
        ripristinabile: stato.ripristinabile(),
        versione: stato.programma.clone(),
        portatile: stato.portatile,
        dimostrativo: stato.dimostrativo(),
        sessione: if stato.dimostrativo() { stato.sessione().ok() } else { None },
        cartella_dati: stato.cartella().to_string_lossy().into_owned(),
        laboratorio: None,
        profili: Vec::new(),
        assistenza: None,
        preferenze: None,
        calendario: None,
    };
    if risposta.errore.is_some() {
        return Ok(risposta);
    }
    stato.con_db(|conn| {
        risposta.stato = if accesso::ci_sono_profili(conn)? { "pronto" } else { "primo_avvio" };
        risposta.laboratorio = Some(impostazioni::laboratorio(conn)?);
        risposta.profili = accesso::profili_accesso(conn)?;
        risposta.assistenza = accesso::assistenza(conn)?.map(|p| p.nome);
        risposta.preferenze = Some(impostazioni::preferenze(conn)?);
        risposta.calendario = Some(impostazioni::calendario(conn)?);
        Ok(())
    })?;
    Ok(risposta)
}

/* ------------------------------------------------------------------ Primo avvio */

#[derive(Deserialize)]
pub struct NuovoAccesso {
    nome: String,
    pin: String,
}

#[derive(Deserialize)]
pub struct DatiPrimoAvvio {
    laboratorio: String,
    titolare: NuovoAccesso,
    segretario: Option<NuovoAccesso>,
}

/// Crea il laboratorio e i profili la prima volta che il programma si apre. Poi non è più possibile.
#[tauri::command]
pub async fn configura_primo_avvio(stato: State<'_, Stato>, dati: DatiPrimoAvvio) -> Risultato<Sessione> {
    let sessione = stato.con_db(|conn| {
        let tx = conn.unchecked_transaction()?;
        if accesso::ci_sono_profili(&tx)? {
            return Err(Errore::dominio("GIA_CONFIGURATO", "Il programma è già stato configurato."));
        }
        let titolare = accesso::crea_profilo(
            &tx,
            &DatiProfilo {
                nome: dati.titolare.nome,
                qualifica: "Titolare · odontotecnico".into(),
                ruolo: Ruolo::Titolare,
                tono: "teal".into(),
                persona: true,
                attivo: true,
                senza_pin: false,
            },
            &dati.titolare.pin,
            None,
        )?;
        impostazioni::scrivi_laboratorio(&tx, &Laboratorio { nome: dati.laboratorio, ..Default::default() }, Some(&titolare.id))?;
        if let Some(s) = dati.segretario {
            let generico = ["segretario", "segretaria", "segreteria"].contains(&s.nome.trim().to_lowercase().as_str());
            accesso::crea_profilo(
                &tx,
                &DatiProfilo {
                    nome: s.nome,
                    qualifica: "Segreteria · accettazione, agenda e consegne".into(),
                    ruolo: Ruolo::Segreteria,
                    tono: "amber".into(),
                    persona: !generico,
                    attivo: true,
                    senza_pin: false,
                },
                &s.pin,
                Some(&titolare.id),
            )?;
        }
        tx.commit()?;
        accesso::sessione(conn, &titolare.id)
    })?;
    stato.imposta_sessione(Some(sessione.clone()));
    // Prima copia subito: nessun dato deve esistere senza una copia.
    stato.copia_automatica_se_serve();
    Ok(sessione)
}

/* ------------------------------------------------------------------ Accesso */

#[tauri::command]
pub async fn accedi(stato: State<'_, Stato>, profilo_id: String, pin: String) -> Risultato<Sessione> {
    let s = stato.con_db(|conn| accesso::accedi(conn, &profilo_id, &pin, Utc::now()))?;
    stato.imposta_sessione(Some(s.clone()));
    Ok(s)
}

/// Accesso di assistenza (Ctrl+Maiusc+A): la password del profilo di assistenza.
#[tauri::command]
pub async fn accedi_assistenza(stato: State<'_, Stato>, password: String) -> Risultato<Sessione> {
    let s = stato.con_db(|conn| accesso::accedi_assistenza(conn, &password, Utc::now()))?;
    stato.imposta_sessione(Some(s.clone()));
    Ok(s)
}

/// Blocco del programma o uscita dal profilo: per continuare serve di nuovo il PIN.
#[tauri::command]
pub async fn esci(stato: State<'_, Stato>) -> Risultato<()> {
    stato.imposta_sessione(None);
    Ok(())
}

/* ------------------------------------------------------------------ Profili e permessi */

#[tauri::command]
pub async fn profili(stato: State<'_, Stato>) -> Risultato<Vec<Profilo>> {
    let s = stato.sessione()?;
    let tutti = stato.con_db(|conn| accesso::profili(conn, false))?;
    // L'assistenza la vede solo chi gestisce il sistema.
    Ok(if Permesso::Sistema.concesso(&s.permessi) { tutti } else { tutti.into_iter().filter(|p| p.ruolo != Ruolo::Assistenza).collect() })
}

#[tauri::command]
pub async fn crea_profilo(stato: State<'_, Stato>, dati: DatiProfilo, pin: String) -> Risultato<Profilo> {
    let s = stato.sessione()?;
    accesso::richiedi(&s, Permesso::Sistema)?;
    stato.con_db(|conn| accesso::crea_profilo(conn, &dati, &pin, Some(&s.utente.id)))
}

#[tauri::command]
pub async fn modifica_profilo(stato: State<'_, Stato>, id: String, dati: DatiProfilo) -> Risultato<Profilo> {
    let s = stato.sessione()?;
    let p = stato.con_db(|conn| accesso::modifica_profilo(conn, &id, &dati, &s))?;
    if p.id == s.utente.id {
        stato.imposta_sessione(Some(Sessione { utente: p.clone(), ..s }));
    }
    Ok(p)
}

#[tauri::command]
pub async fn cambia_pin(stato: State<'_, Stato>, id: String, attuale: Option<String>, nuovo: String) -> Risultato<()> {
    let s = stato.sessione()?;
    stato.con_db(|conn| accesso::cambia_pin(conn, &id, attuale.as_deref(), &nuovo, &s))
}

#[tauri::command]
pub async fn permessi(stato: State<'_, Stato>) -> Risultato<PermessiRuoli> {
    stato.sessione()?;
    stato.con_db(accesso::permessi_ruoli)
}

#[tauri::command]
pub async fn imposta_permesso(
    stato: State<'_, Stato>,
    ruolo: Ruolo,
    permesso: Permesso,
    valore: bool,
) -> Risultato<PermessiRuoli> {
    let s = stato.sessione()?;
    stato.con_db(|conn| {
        accesso::imposta_permesso(conn, ruolo, permesso, valore, &s)?;
        accesso::permessi_ruoli(conn)
    })
}

/* ------------------------------------------------------------------ Impostazioni */

#[tauri::command]
pub async fn salva_laboratorio(stato: State<'_, Stato>, dati: Laboratorio) -> Risultato<Laboratorio> {
    let s = stato.sessione()?;
    stato.con_db(|conn| impostazioni::salva_laboratorio(conn, &dati, &s))
}

#[tauri::command]
pub async fn salva_preferenze(stato: State<'_, Stato>, dati: Preferenze) -> Risultato<Preferenze> {
    let s = stato.sessione()?;
    stato.con_db(|conn| impostazioni::salva_preferenze(conn, &dati, &s))
}

#[tauri::command]
pub async fn salva_calendario(stato: State<'_, Stato>, dati: Calendario) -> Risultato<Calendario> {
    let s = stato.sessione()?;
    stato.con_db(|conn| impostazioni::salva_calendario(conn, &dati, &s))
}

/* ------------------------------------------------------------------ Privacy */

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatoPrivacy {
    impostazioni: Privacy,
    /// Pazienti che si anonimizzerebbero oggi con il periodo indicato (o con quello salvato).
    da_anonimizzare: i64,
}

#[tauri::command]
pub async fn privacy(stato: State<'_, Stato>, mesi: Option<u32>) -> Risultato<StatoPrivacy> {
    let s = stato.sessione()?;
    accesso::richiedi(&s, Permesso::Sistema)?;
    stato.con_db(|conn| {
        let impostazioni = privacy::privacy(conn)?;
        let mesi = mesi.unwrap_or(impostazioni.dopo_mesi);
        Ok(StatoPrivacy { da_anonimizzare: privacy::da_anonimizzare(conn, Local::now().date_naive(), mesi)?, impostazioni })
    })
}

/// Salva la scelta; se l'anonimizzazione è attiva, la applica subito. Restituisce quanti pazienti ha cambiato.
#[tauri::command]
pub async fn salva_privacy(stato: State<'_, Stato>, dati: Privacy) -> Risultato<usize> {
    let s = stato.sessione()?;
    stato.con_db(|conn| {
        privacy::salva_privacy(conn, &dati, &s)?;
        if dati.anonimizza {
            privacy::anonimizza(conn, Local::now().date_naive(), dati.dopo_mesi, Some(&s.utente.id))
        } else {
            Ok(0)
        }
    })
}

/* ------------------------------------------------------------------ Campi personalizzati */

/// Le definizioni servono a tutti i profili, per compilare le lavorazioni e i clienti.
#[tauri::command]
pub async fn campi_personalizzati(stato: State<'_, Stato>) -> Risultato<Vec<Campo>> {
    stato.sessione()?;
    stato.con_db(campi::campi)
}

#[tauri::command]
pub async fn salva_campo(stato: State<'_, Stato>, id: Option<String>, dati: DatiCampo) -> Risultato<Campo> {
    let s = stato.sessione()?;
    stato.con_db(|conn| campi::salva_campo(conn, id.as_deref(), &dati, &s))
}

#[tauri::command]
pub async fn elimina_campo(stato: State<'_, Stato>, id: String) -> Risultato<()> {
    let s = stato.sessione()?;
    stato.con_db(|conn| campi::elimina_campo(conn, &id, &s))
}

#[tauri::command]
pub async fn riordina_campi(stato: State<'_, Stato>, ids: Vec<String>) -> Risultato<()> {
    let s = stato.sessione()?;
    stato.con_db(|conn| campi::riordina_campi(conn, &ids, &s))
}

/* ------------------------------------------------------------------ Elenchi modificabili */

#[tauri::command]
pub async fn configurazione_elenchi(stato: State<'_, Stato>) -> Risultato<Configurazione> {
    let s = stato.sessione()?;
    accesso::richiedi(&s, Permesso::Impostazioni)?;
    let mut c = stato.con_db(configurazione::configurazione)?;
    if !Permesso::Prezzi.concesso(&s.permessi) {
        c.tipologie.iter_mut().for_each(|t| t.prezzo_cent = None);
    }
    Ok(c)
}

#[tauri::command]
pub async fn salva_voce_elenco(stato: State<'_, Stato>, elenco: Elenco, id: Option<String>, dati: DatiVoce) -> Risultato<VoceElenco> {
    let s = stato.sessione()?;
    let mut v = stato.con_db(|conn| configurazione::salva_voce(conn, elenco, id.as_deref(), &dati, &s))?;
    if !Permesso::Prezzi.concesso(&s.permessi) {
        v.prezzo_cent = None;
    }
    Ok(v)
}

#[tauri::command]
pub async fn elimina_voce_elenco(stato: State<'_, Stato>, elenco: Elenco, id: String) -> Risultato<()> {
    let s = stato.sessione()?;
    stato.con_db(|conn| configurazione::elimina_voce(conn, elenco, &id, &s))
}

#[tauri::command]
pub async fn riordina_elenco(stato: State<'_, Stato>, elenco: Elenco, ids: Vec<String>) -> Risultato<()> {
    let s = stato.sessione()?;
    stato.con_db(|conn| configurazione::riordina(conn, elenco, &ids, &s))
}

/* ------------------------------------------------------------------ Copie di sicurezza */

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ElencoCopie {
    cartella: String,
    copie: Vec<Copia>,
}

#[tauri::command]
pub async fn copie(stato: State<'_, Stato>) -> Risultato<ElencoCopie> {
    if !stato.ripristinabile() {
        stato.sessione()?;
    }
    let cartella = stato.cartella_copie();
    Ok(ElencoCopie { cartella: cartella.to_string_lossy().into_owned(), copie: copie::elenco(&cartella)? })
}

#[tauri::command]
pub async fn crea_copia(stato: State<'_, Stato>) -> Risultato<Copia> {
    stato.sessione()?;
    stato.con_db(|conn| {
        copie::crea(conn, &stato.cartella_copie(), TipoCopia::Manuale, &stato.programma, Local::now().naive_local())
    })
}

/// Apre la cartella dei dati o delle copie in Esplora file.
#[tauri::command]
pub async fn apri_cartella(stato: State<'_, Stato>, quale: String) -> Risultato<()> {
    stato.sessione()?;
    let cartella = if quale == "copie" { stato.cartella_copie() } else { stato.cartella() };
    std::fs::create_dir_all(&cartella)?;
    std::process::Command::new("explorer").arg(&cartella).spawn()?;
    Ok(())
}

/* ------------------------------------------------------------------ Pannello di controllo */

/// Lo stato del programma per l'assistenza: dati, copie, allegati, uso ed errori.
#[tauri::command]
pub async fn pannello_controllo(stato: State<'_, Stato>) -> Risultato<controllo::Pannello> {
    accesso::richiedi(&stato.sessione()?, Permesso::Sistema)?;
    let (dati, copie, allegati, log) = (stato.cartella(), stato.cartella_copie(), stato.cartella_allegati(), stato.cartella_log());
    let cartelle = controllo::Cartelle { dati: &dati, copie: &copie, allegati: &allegati, log: &log };
    stato.con_db(|conn| controllo::pannello(conn, &cartelle, crate::stato::DATABASE, chrono::Utc::now()))
}

/// Il registro delle operazioni, dalla più recente; `profilo` per vedere solo quelle di una persona.
#[tauri::command]
pub async fn registro_operazioni(stato: State<'_, Stato>, quante: u32, salta: u32, profilo: Option<String>) -> Risultato<Vec<controllo::VoceRegistro>> {
    accesso::richiedi(&stato.sessione()?, Permesso::Sistema)?;
    stato.con_db(|conn| {
        let profilo = match profilo.as_deref() {
            Some(id) if controllo::profilo_esiste(conn, id)? => Some(id),
            Some(_) => return Ok(Vec::new()),
            None => None,
        };
        controllo::registro(conn, quante.min(200), salta, profilo)
    })
}

/// Apre la cartella del registro tecnico (gli errori del programma) in Esplora file.
#[tauri::command]
pub async fn apri_cartella_log(stato: State<'_, Stato>) -> Risultato<()> {
    accesso::richiedi(&stato.sessione()?, Permesso::Sistema)?;
    let cartella = stato.cartella_log();
    std::fs::create_dir_all(&cartella)?;
    std::process::Command::new("explorer").arg(&cartella).spawn()?;
    Ok(())
}

/* ------------------------------------------------------------------ Ripristino di una copia */

/// Ripristinare è del titolare. Se i dati non si aprono non c'è nessun profilo con cui entrare:
/// in quel caso, e solo in quello, si può ripristinare senza PIN (dopo, serve il PIN della copia).
fn puo_ripristinare(stato: &Stato) -> Risultato<()> {
    if stato.ripristinabile() {
        return Ok(());
    }
    accesso::richiedi(&stato.sessione()?, Permesso::Sistema)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfrontoCopia {
    #[serde(flatten)]
    esame: EsameCopia,
    /// I dati di oggi; assente se non si aprono.
    attuale: Option<Contenuto>,
}

/// Verifica una copia e la confronta con i dati di oggi, senza cambiare niente.
#[tauri::command]
pub async fn esamina_copia(stato: State<'_, Stato>, nome_file: String) -> Risultato<ConfrontoCopia> {
    puo_ripristinare(&stato)?;
    let esame = copie::esamina(&stato.cartella_copie(), &nome_file)?;
    Ok(ConfrontoCopia { esame, attuale: stato.con_db(copie::contenuto).ok() })
}

/// Aggiunge all'elenco una copia scelta dall'utente; il file arriva come byte grezzi.
#[tauri::command]
pub async fn importa_copia(stato: State<'_, Stato>, request: Request<'_>) -> Risultato<Copia> {
    puo_ripristinare(&stato)?;
    let InvokeBody::Raw(contenuto) = request.body() else {
        return Err(Errore::Interno("copia senza contenuto".into()));
    };
    copie::importa(&stato.cartella_copie(), contenuto)
}

/// Sostituisce i dati con quelli della copia. Dopo, l'interfaccia si ricarica e chiede il PIN.
#[tauri::command]
pub async fn ripristina_copia(app: AppHandle, stato: State<'_, Stato>, nome_file: String) -> Risultato<()> {
    puo_ripristinare(&stato)?;
    schermo::chiudi(&app);
    stato.ripristina(&nome_file)
}

/* ------------------------------------------------------------------ Modalità dimostrativa */

/// Apre i dati inventati. Si può fare anche prima di entrare: non mostra e non tocca niente di vero.
#[tauri::command]
pub async fn entra_in_dimostrazione(app: AppHandle, stato: State<'_, Stato>) -> Risultato<()> {
    schermo::chiudi(&app);
    stato.entra_in_dimostrazione()
}

#[tauri::command]
pub async fn esci_da_dimostrazione(app: AppHandle, stato: State<'_, Stato>) -> Risultato<()> {
    schermo::chiudi(&app);
    stato.esci_da_dimostrazione()
}

/* ------------------------------------------------------------------ Aggiornamenti del programma */

fn puo_aggiornare(stato: &Stato) -> Risultato<()> {
    accesso::richiedi(&stato.sessione()?, Permesso::Sistema)?;
    if stato.dimostrativo() {
        return Err(Errore::dominio("DIMOSTRAZIONE", "Torna ai dati veri per aggiornare il programma."));
    }
    Ok(())
}

/// Chiede a GitHub se c'è una versione più recente. Solo quando si preme il pulsante.
#[tauri::command]
pub async fn controlla_aggiornamenti(stato: State<'_, Stato>) -> Risultato<Option<NuovaVersione>> {
    puo_aggiornare(&stato)?;
    let in_uso = stato.programma.clone();
    in_disparte(move || aggiornamenti::controlla(&in_uso)).await
}

/// Scarica e verifica l'installer, fa una copia di sicurezza, lo avvia e chiude il programma.
/// L'installer lo riapre da solo quando ha finito.
#[tauri::command]
pub async fn installa_aggiornamento(app: AppHandle, stato: State<'_, Stato>) -> Risultato<()> {
    puo_aggiornare(&stato)?;
    if stato.portatile {
        return Err(Errore::dominio("PORTATILE", "La versione portatile si aggiorna sostituendo il programma con quello nuovo."));
    }
    let in_uso = stato.programma.clone();
    let installer = in_disparte(move || aggiornamenti::scarica(&in_uso)).await?;
    if cfg!(debug_assertions) {
        return Err(Errore::dominio("SVILUPPO", "Installer scaricato e verificato. In sviluppo non si installa."));
    }
    stato.con_db(|conn| {
        copie::crea(conn, &stato.cartella_copie(), TipoCopia::Sicurezza, &stato.programma, Local::now().naive_local())
    })?;
    log::info!("aggiornamento: avvio dell'installer");
    aggiornamenti::avvia(&installer)?;
    app.exit(0);
    Ok(())
}

/// Un lavoro che aspetta la rete, senza fermare gli altri comandi.
async fn in_disparte<T: Send + 'static>(f: impl FnOnce() -> Risultato<T> + Send + 'static) -> Risultato<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| Errore::Interno(e.to_string()))?
}
