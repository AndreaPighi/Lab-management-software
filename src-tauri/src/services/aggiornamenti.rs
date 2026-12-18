//! «Controlla aggiornamenti» (docs §11).
//!
//! È l'unico punto in cui il programma si collega a Internet, e solo quando il titolare preme il pulsante:
//! chiede a GitHub qual è l'ultima versione pubblicata e, se lui conferma, scarica l'installer e lo avvia.
//! Non serve nessun account e non si invia niente: né dati del laboratorio, né informazioni sul PC.
//!
//! L'installer si avvia solo se la sua impronta SHA-256 è quella dichiarata da GitHub per quel file.

use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use ureq::Agent;
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};

use crate::errore::{Errore, Risultato};

const ULTIMA_VERSIONE: &str = "https://api.github.com/repos/AndreaPighi/Lab-management-software/releases/latest";
/// Gli installer si accettano solo da qui (poi GitHub rimanda ai suoi server, sempre in HTTPS).
const SCARICAMENTI: &str = "https://github.com/AndreaPighi/Lab-management-software/releases/download/";
const CARTELLA: &str = "gestionale-aggiornamento";
/// L'installer pesa pochi megabyte: oltre questa misura c'è qualcosa che non va.
const DIMENSIONE_MASSIMA: u64 = 200 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
struct Versione(u64, u64, u64);

impl Versione {
    /// "v0.2.0" o "0.2.0". Le versioni di prova ("0.2.0-beta") non si propongono.
    fn leggi(testo: &str) -> Option<Self> {
        let mut parti = testo.trim().trim_start_matches('v').split('.').map(|p| p.parse::<u64>().ok());
        let versione = Versione(parti.next()??, parti.next()??, parti.next()??);
        parti.next().is_none().then_some(versione)
    }
}

impl std::fmt::Display for Versione {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}.{}.{}", self.0, self.1, self.2)
    }
}

#[derive(Deserialize)]
struct RispostaGithub {
    tag_name: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    assets: Vec<FileGithub>,
}

#[derive(Deserialize)]
struct FileGithub {
    name: String,
    size: u64,
    /// "sha256:…"
    #[serde(default)]
    digest: Option<String>,
    browser_download_url: String,
}

/// L'ultima versione pubblicata, più recente di quella in uso.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Novita {
    versione: Versione,
    /// Assente finché GitHub non ha finito di preparare l'installer.
    installer: Option<Installer>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Installer {
    indirizzo: String,
    dimensione: u64,
    impronta: String,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NuovaVersione {
    pub versione: String,
    /// Byte da scaricare; assente se l'installer non è ancora pronto.
    pub dimensione: Option<u64>,
}

impl From<Novita> for NuovaVersione {
    fn from(n: Novita) -> Self {
        NuovaVersione { versione: n.versione.to_string(), dimensione: n.installer.map(|i| i.dimensione) }
    }
}

/* ------------------------------------------------------------------ Comandi */

/// C'è una versione più recente di quella in uso?
pub fn controlla(in_uso: &str) -> Risultato<Option<NuovaVersione>> {
    let (ultima, scaricamenti) = indirizzi();
    Ok(cerca(&agente(!in_prova()), &ultima, in_uso, &scaricamenti)?.map(NuovaVersione::from))
}

/// Scarica l'installer dell'ultima versione e lo verifica. Restituisce il file pronto da avviare.
/// L'indirizzo si chiede di nuovo a GitHub: dall'interfaccia non arriva niente.
pub fn scarica(in_uso: &str) -> Risultato<PathBuf> {
    let agente = agente(!in_prova());
    let (ultima, scaricamenti) = indirizzi();
    let novita = cerca(&agente, &ultima, in_uso, &scaricamenti)?
        .ok_or_else(|| Errore::dominio("GIA_AGGIORNATO", "Stai già usando l'ultima versione."))?;
    let installer = novita.installer.ok_or_else(|| {
        Errore::dominio("INSTALLER_NON_PRONTO", format!("L'installer della versione {} non è ancora pronto: riprova tra qualche minuto.", novita.versione))
    })?;
    pulisci();
    scarica_in(&agente, &installer, &cartella())
}

/// Avvia l'installer: mostra l'avanzamento senza fare domande (/P), sostituisce il programma senza toccare
/// i dati (/UPDATE) e lo riapre (/R). Chi chiama chiude subito il programma.
pub fn avvia(installer: &Path) -> Risultato<()> {
    std::process::Command::new(installer).args(["/P", "/R", "/UPDATE"]).spawn()?;
    Ok(())
}

/// Toglie l'installer dell'ultimo aggiornamento.
pub fn pulisci() {
    let cartella = cartella();
    if cartella.exists()
        && let Err(e) = fs::remove_dir_all(&cartella)
    {
        log::warn!("installer scaricato non cancellato: {e}");
    }
}

fn cartella() -> PathBuf {
    std::env::temp_dir().join(CARTELLA)
}

/// Solo in sviluppo: un server locale al posto di GitHub, per provare le sue risposte.
fn server_di_prova() -> Option<String> {
    std::env::var("GESTIONALE_PROVA_AGGIORNAMENTI").ok().filter(|s| cfg!(debug_assertions) && !s.is_empty())
}

fn in_prova() -> bool {
    server_di_prova().is_some()
}

/// Dove si chiede l'ultima versione, e da dove si accettano gli installer.
fn indirizzi() -> (String, String) {
    match server_di_prova() {
        Some(prova) => (format!("{prova}latest"), prova),
        None => (ULTIMA_VERSIONE.into(), SCARICAMENTI.into()),
    }
}

/* ------------------------------------------------------------------ Rete */

fn agente(solo_https: bool) -> Agent {
    // Certificati e cifratura sono quelli di Windows.
    let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
    Agent::config_builder()
        .https_only(solo_https)
        .tls_config(tls)
        .http_status_as_error(false)
        // GitHub chiede un nome di programma: se ne manda uno generico.
        .user_agent("aggiornamenti")
        .timeout_connect(Some(Duration::from_secs(15)))
        .timeout_global(Some(Duration::from_secs(10 * 60)))
        .build()
        .new_agent()
}

fn senza_rete(e: ureq::Error) -> Errore {
    log::warn!("aggiornamenti: {e}");
    Errore::dominio("SENZA_RETE", "Non riesco a collegarmi a GitHub. Controlla la connessione a Internet e riprova.")
}

fn risposta_inattesa(dettaglio: impl std::fmt::Display) -> Errore {
    log::warn!("aggiornamenti: {dettaglio}");
    Errore::dominio("RISPOSTA_INATTESA", "GitHub non ha risposto come previsto. Riprova più tardi.")
}

fn cerca(agente: &Agent, indirizzo: &str, in_uso: &str, scaricamenti: &str) -> Risultato<Option<Novita>> {
    let mut risposta = agente
        .get(indirizzo)
        .header("Accept", "application/vnd.github+json")
        .config()
        .timeout_global(Some(Duration::from_secs(30)))
        .build()
        .call()
        .map_err(senza_rete)?;
    match risposta.status().as_u16() {
        200 => {}
        // Nessuna versione pubblicata.
        404 => return Ok(None),
        403 | 429 => {
            return Err(Errore::dominio("TROPPI_CONTROLLI", "GitHub ha ricevuto troppe richieste da questa connessione. Riprova tra un'ora."));
        }
        altro => return Err(risposta_inattesa(format!("stato {altro}"))),
    }
    let testo = risposta.body_mut().with_config().limit(2 * 1024 * 1024).read_to_string().map_err(senza_rete)?;
    leggi_risposta(&testo, in_uso, scaricamenti)
}

fn leggi_risposta(testo: &str, in_uso: &str, scaricamenti: &str) -> Risultato<Option<Novita>> {
    let r: RispostaGithub = serde_json::from_str(testo).map_err(risposta_inattesa)?;
    let in_uso = Versione::leggi(in_uso).ok_or_else(|| Errore::Interno(format!("versione in uso non valida: {in_uso}")))?;
    let Some(versione) = Versione::leggi(&r.tag_name).filter(|v| !r.draft && !r.prerelease && *v > in_uso) else {
        return Ok(None);
    };
    let installer = r.assets.into_iter().find(|f| f.name.to_lowercase().ends_with("-setup.exe")).and_then(|f| {
        let impronta = f.digest?.strip_prefix("sha256:")?.to_lowercase();
        let valido = impronta.len() == 64
            && impronta.bytes().all(|c| c.is_ascii_hexdigit())
            && f.browser_download_url.starts_with(scaricamenti)
            && (1..=DIMENSIONE_MASSIMA).contains(&f.size);
        valido.then_some(Installer { indirizzo: f.browser_download_url, dimensione: f.size, impronta })
    });
    Ok(Some(Novita { versione, installer }))
}

/// Scarica in un file provvisorio e gli dà il nome definitivo solo se dimensione e impronta sono giuste.
fn scarica_in(agente: &Agent, installer: &Installer, cartella: &Path) -> Risultato<PathBuf> {
    let mut risposta = agente.get(&installer.indirizzo).call().map_err(senza_rete)?;
    if risposta.status().as_u16() != 200 {
        return Err(risposta_inattesa(format!("installer: stato {}", risposta.status())));
    }
    fs::create_dir_all(cartella)?;
    let parziale = cartella.join("aggiornamento.parziale");
    let mut lettore = risposta.body_mut().with_config().limit(installer.dimensione + 1).reader();
    let mut file = File::create(&parziale)?;
    let mut impronta = Sha256::new();
    let mut scritti = 0_u64;
    let mut pezzo = vec![0_u8; 64 * 1024];
    let esito = loop {
        match lettore.read(&mut pezzo) {
            Ok(0) => break Ok(()),
            Ok(n) => {
                impronta.update(&pezzo[..n]);
                file.write_all(&pezzo[..n])?;
                scritti += n as u64;
            }
            Err(e) if e.kind() == io::ErrorKind::Interrupted => {}
            Err(e) => break Err(e),
        }
    };
    file.sync_all()?;
    drop(file);

    let impronta: String = impronta.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if esito.is_err() || scritti != installer.dimensione || impronta != installer.impronta {
        log::warn!("installer non integro: {scritti} byte su {}, {esito:?}", installer.dimensione);
        let _ = fs::remove_file(&parziale);
        return Err(Errore::dominio("DOWNLOAD_NON_RIUSCITO", "Il file non si è scaricato bene e non è stato installato niente. Riprova."));
    }
    let pronto = cartella.join("aggiornamento-setup.exe");
    fs::rename(&parziale, &pronto)?;
    Ok(pronto)
}

#[cfg(test)]
mod test {
    use super::*;
    use std::io::{BufRead, BufReader};
    use std::net::TcpListener;

    const BASE: &str = "https://github.com/AndreaPighi/Lab-management-software/releases/download/";

    fn risposta(etichetta: &str, indirizzo: &str, contenuto: &[u8]) -> String {
        let impronta: String = Sha256::digest(contenuto).iter().map(|b| format!("{b:02x}")).collect();
        serde_json::json!({
            "tag_name": etichetta, "draft": false, "prerelease": false,
            "assets": [
                { "name": "gestionale-portatile.zip", "size": 1, "digest": null, "browser_download_url": format!("{indirizzo}x.zip") },
                { "name": "Gestionale_0.2.0_x64-setup.exe", "size": contenuto.len(), "digest": format!("sha256:{impronta}"),
                  "browser_download_url": format!("{indirizzo}setup.exe") },
            ],
        })
        .to_string()
    }

    /// Un piccolo server locale che dà le risposte nell'ordine indicato, una per richiesta.
    fn server(risposte: Vec<(u16, Vec<u8>)>) -> String {
        let ascolto = TcpListener::bind("127.0.0.1:0").unwrap();
        let indirizzo = format!("http://{}/", ascolto.local_addr().unwrap());
        std::thread::spawn(move || {
            for (stato, corpo) in risposte {
                let (mut s, _) = ascolto.accept().unwrap();
                let mut righe = BufReader::new(s.try_clone().unwrap()).lines();
                while righe.next().is_some_and(|r| r.is_ok_and(|r| !r.is_empty())) {}
                let _ = write!(s, "HTTP/1.1 {stato} X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", corpo.len());
                let _ = s.write_all(&corpo);
            }
        });
        indirizzo
    }

    fn codice<T: std::fmt::Debug>(r: Risultato<T>) -> &'static str {
        r.unwrap_err().codice()
    }

    #[test]
    fn confronto_delle_versioni() {
        let v = |t: &str| Versione::leggi(t);
        assert!(v("v0.10.0") > v("0.9.9") && v("1.0.0") > v("0.99.99") && v("v0.2.0") == v("0.2.0"));
        for storta in ["", "v1", "1.2", "1.2.3.4", "0.2.0-beta", "a.b.c"] {
            assert_eq!(v(storta), None, "{storta}");
        }
    }

    #[test]
    fn propone_solo_le_versioni_piu_recenti() {
        let leggi = |testo: &str, in_uso: &str| leggi_risposta(testo, in_uso, BASE).unwrap();
        let nuova = risposta("v0.2.0", BASE, b"installer");
        let n = leggi(&nuova, "0.1.0").unwrap();
        assert_eq!(n.installer.as_ref().unwrap().indirizzo, format!("{BASE}setup.exe"), "l'installer, non lo zip");
        assert_eq!(NuovaVersione::from(n), NuovaVersione { versione: "0.2.0".into(), dimensione: Some(9) });
        assert_eq!(leggi(&nuova, "0.2.0"), None);
        assert_eq!(leggi(&nuova, "0.3.0"), None);
        assert_eq!(leggi(&nuova.replace("\"prerelease\":false", "\"prerelease\":true"), "0.1.0"), None);
        assert_eq!(codice(leggi_risposta("<html>", "0.1.0", BASE)), "RISPOSTA_INATTESA");
    }

    #[test]
    fn installer_senza_impronta_o_da_un_altro_sito_rifiutato() {
        let senza = |testo: String| leggi_risposta(&testo, "0.1.0", BASE).unwrap().unwrap().installer.is_none();
        assert!(senza(risposta("v0.2.0", "https://esempio.it/", b"x")));
        assert!(senza(risposta("v0.2.0", BASE, b"x").replace("sha256:", "md5:")));
        assert!(senza(risposta("v0.2.0", BASE, b"")));
        assert!(senza(r#"{ "tag_name": "v0.2.0", "assets": [] }"#.into()));
    }

    #[test]
    fn scarica_e_verifica() {
        let cartella = std::env::temp_dir().join(format!("gestionale-prova-{}", super::super::nuovo_id()));
        let agente = agente(false);
        let buono = b"contenuto dell'installer".repeat(9000);
        let mut alterato = buono.clone();
        alterato[100] ^= 1;
        let tronco = buono[..1000].to_vec();
        let base = server(vec![(200, buono.clone()), (200, alterato), (200, tronco), (404, vec![])]);
        let testo = risposta("v0.2.0", &base, &buono);
        let installer = leggi_risposta(&testo, "0.1.0", &base).unwrap().unwrap().installer.unwrap();

        let file = scarica_in(&agente, &installer, &cartella).unwrap();
        assert_eq!(fs::read(&file).unwrap(), buono);
        fs::remove_file(&file).unwrap();
        assert_eq!(codice(scarica_in(&agente, &installer, &cartella)), "DOWNLOAD_NON_RIUSCITO", "contenuto alterato");
        assert_eq!(codice(scarica_in(&agente, &installer, &cartella)), "DOWNLOAD_NON_RIUSCITO", "contenuto incompleto");
        assert_eq!(codice(scarica_in(&agente, &installer, &cartella)), "RISPOSTA_INATTESA");
        assert_eq!(fs::read_dir(&cartella).unwrap().count(), 0, "non resta nessun file da avviare");
        fs::remove_dir_all(cartella).unwrap();
    }

    #[test]
    fn risposte_di_github() {
        let agente = agente(false);
        let base = server(vec![(404, vec![]), (403, vec![]), (500, vec![]), (200, risposta("v9.0.0", BASE, b"x").into_bytes())]);
        let prova = || cerca(&agente, &base, "0.1.0", BASE);
        assert_eq!(prova().unwrap(), None, "nessuna versione pubblicata");
        assert_eq!(codice(prova()), "TROPPI_CONTROLLI");
        assert_eq!(codice(prova()), "RISPOSTA_INATTESA");
        assert_eq!(prova().unwrap().unwrap().versione, Versione(9, 0, 0));
        // Nessuno in ascolto, come senza rete.
        let chiusa = { TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap() };
        assert_eq!(codice(cerca(&agente, &format!("http://{chiusa}/"), "0.1.0", BASE)), "SENZA_RETE");
    }

    /// Si collega davvero a GitHub: `cargo test -- --ignored github_risponde`.
    #[test]
    #[ignore = "usa Internet"]
    fn github_risponde() {
        let nuova = controlla("0.1.0").unwrap().expect("c'è almeno la versione 0.2.0");
        let file = scarica("0.1.0").unwrap();
        assert_eq!(Some(fs::metadata(&file).unwrap().len()), nuova.dimensione);
        assert_eq!(&fs::read(&file).unwrap()[..2], b"MZ", "è un programma di Windows");
        assert_eq!(controlla(&nuova.versione).unwrap(), None, "chi ha l'ultima non riceve proposte");
        pulisci();
    }
}
