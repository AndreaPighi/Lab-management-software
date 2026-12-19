//! Gestionale del Laboratorio Odontotecnico Christian – logica applicativa e guscio desktop.

mod commands;
mod db;
mod errore;
mod services;
mod stato;

use std::path::PathBuf;
use std::time::Duration;

use tauri::{Manager, WindowEvent};
use tauri::utils::config::AppDirectoriesOverride;
use tauri_plugin_log::{RotationStrategy, Target, TargetKind};

use stato::Stato;

/// Cartella dei dati in %LOCALAPPDATA%, separata dal programma (docs §6.3).
/// Le prove di sviluppo usano una cartella a parte, così non toccano mai i dati veri.
const CARTELLA_DATI: &str = if cfg!(debug_assertions) { "GestionaleLab-sviluppo" } else { "GestionaleLab" };

/// Solo in sviluppo: GESTIONALE_CARTELLA_PROVA sceglie un'altra cartella per le prove automatiche.
fn cartella_prova() -> Option<String> {
    std::env::var("GESTIONALE_CARTELLA_PROVA").ok().filter(|c| cfg!(debug_assertions) && !c.is_empty())
}

/// Vero durante le prove automatiche, che girano con le finestre fuori dallo schermo.
pub(crate) fn in_prova() -> bool {
    cartella_prova().is_some()
}

/// Versione portatile (docs §11): il programma si chiama "… portatile.exe" e tiene tutto nella cartella
/// "dati" che ha accanto.
fn cartella_portatile() -> Option<PathBuf> {
    let programma = std::env::current_exe().ok()?;
    let nome = programma.file_stem()?.to_string_lossy().to_lowercase();
    if !nome.contains("portatile") {
        return None;
    }
    Some(programma.parent()?.join("dati"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut contesto: tauri::Context<tauri::Wry> = tauri::generate_context!();
    if let Some(dati) = cartella_portatile() {
        // Un'identità sua: si può aprire anche mentre è aperto il programma installato.
        contesto.config_mut().identifier.push_str(".portatile");
        // Anche i file di lavoro della finestra restano nella cartella portatile, non sul PC
        // (se la cartella manca c'è solo la spiegazione da mostrare: bastano i file temporanei).
        let interfaccia = if dati.is_dir() { dati.join("interfaccia") } else { std::env::temp_dir().join("gestionale-portatile") };
        contesto.config_mut().app.app_directories_override = Some(AppDirectoriesOverride::Root(interfaccia.into()));
    }
    tauri::Builder::default()
        // Un solo programma aperto alla volta: un secondo avvio riporta in primo piano la finestra esistente.
        .plugin(tauri_plugin_single_instance::init(|app, _argomenti, _cartella| {
            if let Some(finestra) = app.get_webview_window("main") {
                let _ = finestra.unminimize();
                let _ = finestra.set_focus();
            }
        }))
        // Collegamenti aperti dall'utente (WhatsApp, email, mappe) nel programma predefinito di Windows.
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let nome = cartella_prova().unwrap_or_else(|| CARTELLA_DATI.to_string());
            let portatile = cartella_portatile();
            let (cartella, dimostrativa) = match &portatile {
                Some(accanto) => (accanto.clone(), accanto.join("dimostrazione")),
                None => {
                    let locale = app.path().local_data_dir()?;
                    (locale.join(&nome), locale.join(format!("{nome}-dimostrazione")))
                }
            };
            // La cartella della versione portatile arriva con il programma: se manca, il programma lo spiega
            // (di solito è stato aperto da dentro il file .zip) invece di crearla nel posto sbagliato.
            let manca = portatile.is_some() && !cartella.is_dir();
            let cartella_log = if manca { std::env::temp_dir() } else { cartella.join("log") };
            std::fs::create_dir_all(&cartella_log)?;

            // Registro tecnico degli errori: senza dati dei pazienti, file piccolo che si rinnova da solo.
            let mut registro = tauri_plugin_log::Builder::new()
                .clear_targets()
                .target(Target::new(TargetKind::Folder { path: cartella_log, file_name: Some("gestionale".into()) }))
                .level(log::LevelFilter::Info)
                .max_file_size(512 * 1024)
                .rotation_strategy(RotationStrategy::KeepOne);
            if cfg!(debug_assertions) {
                registro = registro.target(Target::new(TargetKind::Stdout));
            }
            app.handle().plugin(registro.build())?;

            let versione = app.package_info().version.to_string();
            log::info!("avvio della versione {versione}");
            app.manage(Stato::avvia(cartella, dimostrativa, versione, portatile.is_some()));

            // L'installer dell'ultimo aggiornamento non serve più.
            services::aggiornamenti::pulisci();

            // Copia automatica e pulizia del cestino degli allegati all'avvio, poi un controllo ogni ora
            // (per chi lascia il programma aperto per giorni).
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                loop {
                    handle.state::<Stato>().copia_automatica_se_serve();
                    handle.state::<Stato>().pulisci_allegati();
                    handle.state::<Stato>().anonimizza_se_serve();
                    std::thread::sleep(Duration::from_secs(60 * 60));
                }
            });
            Ok(())
        })
        // La schermata del laboratorio si chiude insieme al programma.
        .on_window_event(|finestra, evento| {
            if finestra.label() == "main" && matches!(evento, WindowEvent::Destroyed) {
                commands::schermo::chiudi(finestra.app_handle());
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::riepiloghi::oggi,
            commands::riepiloghi::riquadri_oggi,
            commands::riepiloghi::salva_riquadri_oggi,
            commands::riepiloghi::cerca,
            commands::schermo::apri_schermo,
            commands::schermo::schermo,
            commands::schermo::schermo_intero,
            commands::schermo::chiudi_schermo,
            commands::riepiloghi::riepilogo_mensile,
            commands::riepiloghi::statistiche,
            commands::riepiloghi::esporta_riepilogo,
            commands::riepiloghi::esporta_lavorazioni,
            commands::riepiloghi::esporta_clienti,
            commands::riepiloghi::mostra_esportazione,
            commands::stato_avvio,
            commands::configura_primo_avvio,
            commands::accedi,
            commands::accedi_assistenza,
            commands::esci,
            commands::profili,
            commands::crea_profilo,
            commands::modifica_profilo,
            commands::cambia_pin,
            commands::permessi,
            commands::imposta_permesso,
            commands::salva_laboratorio,
            commands::salva_preferenze,
            commands::salva_calendario,
            commands::configurazione_elenchi,
            commands::privacy,
            commands::salva_privacy,
            commands::campi_personalizzati,
            commands::salva_campo,
            commands::elimina_campo,
            commands::riordina_campi,
            commands::salva_voce_elenco,
            commands::elimina_voce_elenco,
            commands::riordina_elenco,
            commands::copie,
            commands::crea_copia,
            commands::esamina_copia,
            commands::importa_copia,
            commands::ripristina_copia,
            commands::entra_in_dimostrazione,
            commands::esci_da_dimostrazione,
            commands::controlla_aggiornamenti,
            commands::installa_aggiornamento,
            commands::apri_cartella,
            commands::pannello_controllo,
            commands::registro_operazioni,
            commands::apri_cartella_log,
            commands::clienti::clienti,
            commands::clienti::scheda_cliente,
            commands::clienti::clienti_simili,
            commands::clienti::etichette,
            commands::clienti::salva_cliente,
            commands::clienti::salva_prezzo_cliente,
            commands::clienti::archivia_cliente,
            commands::clienti::elimina_cliente,
            commands::clienti::salva_contatto,
            commands::clienti::elimina_contatto,
            commands::clienti::salva_paziente,
            commands::clienti::pazienti_simili,
            commands::clienti::elimina_paziente,
            commands::clienti::registra_comunicazione,
            commands::clienti::elimina_comunicazione,
            commands::lavorazioni::elenchi_lavorazioni,
            commands::lavorazioni::carico_consegne,
            commands::lavorazioni::lavorazioni,
            commands::lavorazioni::conteggi_lavorazioni,
            commands::lavorazioni::scheda_lavorazione,
            commands::lavorazioni::prossimo_codice,
            commands::lavorazioni::salva_lavorazione,
            commands::lavorazioni::cambia_stato_lavorazione,
            commands::lavorazioni::sposta_consegna,
            commands::lavorazioni::segna_restituito,
            commands::lavorazioni::crea_rifacimento,
            commands::lavorazioni::elimina_lavorazione,
            commands::lavorazioni::salva_laboratorio_esterno,
            commands::allegati::aggiungi_allegato,
            commands::allegati::apri_allegato,
            commands::allegati::mostra_allegato,
            commands::allegati::togli_allegato,
            commands::agenda::elenchi_agenda,
            commands::agenda::attivita,
            commands::agenda::leggi_attivita,
            commands::agenda::salva_attivita,
            commands::agenda::completa_attivita,
            commands::agenda::elimina_attivita,
            commands::agenda::ritiri_da_registrare,
            commands::agenda::ritiro_senza_lavorazione,
            commands::agenda::promemoria,
            commands::agenda::giro,
            commands::agenda::giorni_giro,
            commands::agenda::ordina_giro,
            commands::agenda::agenda,
            commands::agenda::salva_impegno,
            commands::agenda::sposta_impegno,
            commands::agenda::completa_impegno,
            commands::agenda::elimina_impegno,
        ])
        .run(contesto)
        .expect("impossibile avviare il programma");
}
