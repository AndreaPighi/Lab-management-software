//! Profili, PIN e permessi (docs §9.3).
//!
//! - Il PIN si salva solo come impronta Argon2id: non è leggibile nemmeno aprendo il database.
//! - Dopo 5 PIN errati di fila si deve attendere prima di riprovare (30 s, poi il doppio, fino a 15 minuti).
//! - Il titolare ha sempre tutti i permessi; quelli della segreteria li decide chi gestisce il sistema.
//! - Deve restare sempre almeno un titolare attivo.
//! - Assistenza: il profilo di chi fa manutenzione e aggiornamenti. Entra con una password (non un PIN),
//!   non compare nella scelta dei profili e ha il permesso «Sistema» (profili, stati, campi, privacy,
//!   ripristino, aggiornamenti). Lo crea il titolare; finché non c'è, il titolare ha anche «Sistema».
//!   Le sue modifiche finiscono nel registro con il suo nome, come quelle di tutti.
//! - Un profilo può entrare senza PIN (chi usa il programma da solo). L'assistenza no, mai.

use argon2::password_hash::rand_core::OsRng;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use chrono::{DateTime, Duration, Utc};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use super::registro::registra;
use super::{adesso_utc, nuovo_id};
use crate::errore::{Errore, Risultato};

pub const LUNGHEZZA_PIN: usize = 4;
/// Lunghezza della password dell'assistenza: più lunga di un PIN, perché dà accesso a tutto.
const PASSWORD_MINIMA: usize = 8;
const PASSWORD_MASSIMA: usize = 64;
const TENTATIVI_LIBERI: i64 = 5;
const ATTESA_INIZIALE: i64 = 30;
const ATTESA_MASSIMA: i64 = 15 * 60;
const TONI: &[&str] = &["slate", "blue", "sky", "violet", "amber", "orange", "teal", "green", "red", "pink", "gray"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Ruolo {
    Titolare,
    Segreteria,
    Assistenza,
}

impl Ruolo {
    fn in_db(self) -> &'static str {
        match self {
            Ruolo::Titolare => "owner",
            Ruolo::Segreteria => "secretary",
            Ruolo::Assistenza => "support",
        }
    }

    fn da_db(valore: &str) -> rusqlite::Result<Self> {
        match valore {
            "owner" => Ok(Ruolo::Titolare),
            "secretary" => Ok(Ruolo::Segreteria),
            "support" => Ok(Ruolo::Assistenza),
            altro => Err(rusqlite::Error::InvalidColumnType(0, altro.into(), rusqlite::types::Type::Text)),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Permessi {
    pub prezzi: bool,
    pub riepiloghi: bool,
    pub impostazioni: bool,
    pub eliminazioni: bool,
    /// Profili e permessi, stati, campi personalizzati, privacy, ripristino delle copie, aggiornamenti.
    pub sistema: bool,
}

impl Permessi {
    pub const TUTTI: Permessi = Permessi { prezzi: true, riepiloghi: true, impostazioni: true, eliminazioni: true, sistema: true };
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Permesso {
    Prezzi,
    Riepiloghi,
    Impostazioni,
    Eliminazioni,
    Sistema,
}

impl Permesso {
    fn in_db(self) -> &'static str {
        match self {
            Permesso::Prezzi => "prices",
            Permesso::Riepiloghi => "reports",
            Permesso::Impostazioni => "settings",
            Permesso::Eliminazioni => "deletions",
            Permesso::Sistema => "system",
        }
    }

    pub fn concesso(self, p: &Permessi) -> bool {
        match self {
            Permesso::Prezzi => p.prezzi,
            Permesso::Riepiloghi => p.riepiloghi,
            Permesso::Impostazioni => p.impostazioni,
            Permesso::Eliminazioni => p.eliminazioni,
            Permesso::Sistema => p.sistema,
        }
    }
}

/// Profilo come lo vede l'interfaccia: mai il PIN né la sua impronta.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Profilo {
    pub id: String,
    pub nome: String,
    pub qualifica: String,
    pub ruolo: Ruolo,
    pub tono: String,
    /// Falso per nomi generici ("Segretario"): niente saluto personale.
    pub persona: bool,
    pub attivo: bool,
    /// Si entra senza PIN.
    pub senza_pin: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Sessione {
    pub utente: Profilo,
    pub permessi: Permessi,
}

#[derive(Debug, Serialize)]
pub struct PermessiRuoli {
    pub titolare: Permessi,
    pub segreteria: Permessi,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatiProfilo {
    pub nome: String,
    pub qualifica: String,
    pub ruolo: Ruolo,
    pub tono: String,
    pub persona: bool,
    pub attivo: bool,
    #[serde(default)]
    pub senza_pin: bool,
}

/* ------------------------------------------------------------------ PIN e password */

pub fn valida_pin(pin: &str) -> Risultato<()> {
    if pin.len() == LUNGHEZZA_PIN && pin.bytes().all(|c| c.is_ascii_digit()) {
        Ok(())
    } else {
        Err(Errore::dominio("PIN_NON_VALIDO", format!("Il PIN deve avere {LUNGHEZZA_PIN} cifre.")))
    }
}

/// L'assistenza usa una password; gli altri profili un PIN di 4 cifre.
fn valida_segreto(ruolo: Ruolo, segreto: &str) -> Risultato<()> {
    if ruolo != Ruolo::Assistenza {
        return valida_pin(segreto);
    }
    let lunghezza = segreto.chars().count();
    if (PASSWORD_MINIMA..=PASSWORD_MASSIMA).contains(&lunghezza) && !segreto.trim().is_empty() {
        Ok(())
    } else {
        Err(Errore::dominio(
            "PASSWORD_NON_VALIDA",
            format!("La password deve avere da {PASSWORD_MINIMA} a {PASSWORD_MASSIMA} caratteri."),
        ))
    }
}

fn impronta_pin(ruolo: Ruolo, pin: &str) -> Risultato<String> {
    valida_segreto(ruolo, pin)?;
    let sale = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(pin.as_bytes(), &sale)
        .map(|h| h.to_string())
        .map_err(|e| Errore::Interno(format!("impronta del PIN: {e}")))
}

fn pin_corretto(impronta: &str, pin: &str) -> bool {
    PasswordHash::new(impronta)
        .map(|h| Argon2::default().verify_password(pin.as_bytes(), &h).is_ok())
        .unwrap_or(false)
}

/* ------------------------------------------------------------------ Profili */

const COLONNE: &str = "id, display_name, title, role, color, is_person, active, pin_required";

fn da_riga(r: &Row) -> rusqlite::Result<Profilo> {
    Ok(Profilo {
        id: r.get(0)?,
        nome: r.get(1)?,
        qualifica: r.get(2)?,
        ruolo: Ruolo::da_db(&r.get::<_, String>(3)?)?,
        tono: r.get(4)?,
        persona: r.get(5)?,
        attivo: r.get(6)?,
        senza_pin: !r.get::<_, bool>(7)?,
    })
}

/// Titolari prima, poi in ordine di creazione; l'assistenza in fondo.
pub fn profili(conn: &Connection, solo_attivi: bool) -> Risultato<Vec<Profilo>> {
    let sql = format!(
        "SELECT {COLONNE} FROM users {} ORDER BY role = 'support', role = 'secretary', created_at, id",
        if solo_attivi { "WHERE active = 1" } else { "" }
    );
    let mut st = conn.prepare(&sql)?;
    let elenco = st.query_map([], da_riga)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(elenco)
}

/// I profili da scegliere all'accesso: attivi, senza l'assistenza (che entra con la sua combinazione di tasti).
pub fn profili_accesso(conn: &Connection) -> Risultato<Vec<Profilo>> {
    Ok(profili(conn, true)?.into_iter().filter(|p| p.ruolo != Ruolo::Assistenza).collect())
}

/// Il profilo di assistenza attivo, se c'è (ce n'è al massimo uno).
pub fn assistenza(conn: &Connection) -> Risultato<Option<Profilo>> {
    Ok(conn.query_row(&format!("SELECT {COLONNE} FROM users WHERE role = 'support' AND active = 1"), [], da_riga).optional()?)
}

/// Al massimo un'assistenza attiva: così si sa sempre chi è.
fn un_altra_assistenza(conn: &Connection, escluso: Option<&str>) -> Risultato<bool> {
    Ok(conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM users WHERE role = 'support' AND active = 1 AND id IS NOT ?1)",
        [escluso],
        |r| r.get(0),
    )?)
}

pub fn profilo(conn: &Connection, id: &str) -> Risultato<Profilo> {
    conn.query_row(&format!("SELECT {COLONNE} FROM users WHERE id = ?1"), [id], da_riga)
        .optional()?
        .ok_or_else(|| Errore::dominio("PROFILO_NON_TROVATO", "Questo profilo non esiste più."))
}

pub fn ci_sono_profili(conn: &Connection) -> Risultato<bool> {
    Ok(conn.query_row("SELECT EXISTS (SELECT 1 FROM users)", [], |r| r.get(0))?)
}

fn normalizza(d: &DatiProfilo) -> Risultato<DatiProfilo> {
    let nome = d.nome.split_whitespace().collect::<Vec<_>>().join(" ");
    if nome.is_empty() {
        return Err(Errore::dominio("NOME_MANCANTE", "Scrivi il nome del profilo."));
    }
    if nome.chars().count() > 40 {
        return Err(Errore::dominio("NOME_TROPPO_LUNGO", "Il nome può avere al massimo 40 caratteri."));
    }
    let qualifica = d.qualifica.trim().to_string();
    if qualifica.chars().count() > 80 {
        return Err(Errore::dominio("QUALIFICA_TROPPO_LUNGA", "La descrizione può avere al massimo 80 caratteri."));
    }
    if d.ruolo == Ruolo::Assistenza && d.senza_pin {
        return Err(Errore::dominio("ASSISTENZA_SENZA_PASSWORD", "L'assistenza entra sempre con la sua password."));
    }
    let tono = if TONI.contains(&d.tono.as_str()) { d.tono.clone() } else { "teal".into() };
    Ok(DatiProfilo { nome, qualifica, tono, ..d.clone() })
}

fn nome_gia_usato(conn: &Connection, nome: &str, escluso: Option<&str>) -> Risultato<bool> {
    Ok(conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM users WHERE lower(display_name) = lower(?1) AND id IS NOT ?2)",
        params![nome, escluso],
        |r| r.get(0),
    )?)
}

pub fn crea_profilo(conn: &Connection, dati: &DatiProfilo, pin: &str, autore: Option<&str>) -> Risultato<Profilo> {
    let d = normalizza(dati)?;
    if nome_gia_usato(conn, &d.nome, None)? {
        return Err(Errore::dominio("NOME_GIA_USATO", format!("Esiste già un profilo chiamato «{}».", d.nome)));
    }
    if d.ruolo == Ruolo::Assistenza && d.attivo && un_altra_assistenza(conn, None)? {
        return Err(Errore::dominio("ASSISTENZA_GIA_PRESENTE", "C'è già un profilo di assistenza attivo."));
    }
    let impronta = impronta_pin(d.ruolo, pin)?;
    let id = nuovo_id();
    let ora = adesso_utc();
    conn.execute(
        "INSERT INTO users (id, display_name, title, role, is_person, color, pin_hash, pin_required, active, created_at, updated_at,
                            created_by, updated_by)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10, ?11, ?11)",
        params![id, d.nome, d.qualifica, d.ruolo.in_db(), d.persona, d.tono, impronta, !d.senza_pin, d.attivo, ora, autore],
    )?;
    registra(conn, autore.or(Some(&id)), "profilo_creato", Some("users"), Some(&id), None)?;
    profilo(conn, &id)
}

pub fn modifica_profilo(conn: &Connection, id: &str, dati: &DatiProfilo, autore: &Sessione) -> Risultato<Profilo> {
    richiedi(autore, Permesso::Sistema)?;
    let d = normalizza(dati)?;
    let prima = profilo(conn, id)?;
    if (prima.ruolo == Ruolo::Assistenza) != (d.ruolo == Ruolo::Assistenza) {
        return Err(Errore::dominio("RUOLO_ASSISTENZA", "Il ruolo Assistenza si sceglie solo quando si crea il profilo."));
    }
    if d.ruolo == Ruolo::Assistenza && d.attivo && un_altra_assistenza(conn, Some(id))? {
        return Err(Errore::dominio("ASSISTENZA_GIA_PRESENTE", "C'è già un profilo di assistenza attivo."));
    }
    if id == autore.utente.id && (!d.attivo || d.ruolo != prima.ruolo) {
        return Err(Errore::dominio(
            "PROPRIO_PROFILO",
            "Non puoi disattivare il tuo profilo né cambiarne il ruolo mentre lo stai usando.",
        ));
    }
    if nome_gia_usato(conn, &d.nome, Some(id))? {
        return Err(Errore::dominio("NOME_GIA_USATO", format!("Esiste già un profilo chiamato «{}».", d.nome)));
    }
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "UPDATE users SET display_name = ?2, title = ?3, role = ?4, is_person = ?5, color = ?6, active = ?7,
                pin_required = ?10, updated_at = ?8, updated_by = ?9 WHERE id = ?1",
        params![id, d.nome, d.qualifica, d.ruolo.in_db(), d.persona, d.tono, d.attivo, adesso_utc(), autore.utente.id, !d.senza_pin],
    )?;
    let titolari: i64 = tx.query_row("SELECT count(*) FROM users WHERE role = 'owner' AND active = 1", [], |r| r.get(0))?;
    if titolari == 0 {
        return Err(Errore::dominio("ULTIMO_TITOLARE", "Deve restare almeno un profilo titolare attivo."));
    }
    registra(&tx, Some(&autore.utente.id), "profilo_modificato", Some("users"), Some(id), None)?;
    tx.commit()?;
    profilo(conn, id)
}

/// Ognuno può cambiare il proprio PIN (o password) conoscendo quello attuale;
/// chi gestisce il sistema può reimpostare quello degli altri profili.
pub fn cambia_pin(conn: &Connection, id: &str, attuale: Option<&str>, nuovo: &str, autore: &Sessione) -> Risultato<()> {
    let ruolo = profilo(conn, id)?.ruolo;
    valida_segreto(ruolo, nuovo)?;
    if id == autore.utente.id {
        let impronta: String = conn.query_row("SELECT pin_hash FROM users WHERE id = ?1", [id], |r| r.get(0))?;
        if !attuale.is_some_and(|p| pin_corretto(&impronta, p)) {
            return Err(Errore::dominio("PIN_ERRATO", "Il PIN attuale non è corretto."));
        }
    } else {
        richiedi(autore, Permesso::Sistema)?;
    }
    conn.execute(
        "UPDATE users SET pin_hash = ?2, failed_attempts = 0, locked_until = NULL, updated_at = ?3, updated_by = ?4 WHERE id = ?1",
        params![id, impronta_pin(ruolo, nuovo)?, adesso_utc(), autore.utente.id],
    )?;
    registra(conn, Some(&autore.utente.id), "pin_cambiato", Some("users"), Some(id), None)?;
    Ok(())
}

/* ------------------------------------------------------------------ Accesso */

pub fn accedi(conn: &Connection, id: &str, pin: &str, adesso: DateTime<Utc>) -> Risultato<Sessione> {
    let riga = conn
        .query_row(
            "SELECT pin_hash, active, failed_attempts, locked_until, pin_required = 1 OR role = 'support' FROM users WHERE id = ?1",
            [id],
            |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, bool>(1)?, r.get::<_, i64>(2)?, r.get::<_, Option<String>>(3)?, r.get::<_, bool>(4)?))
            },
        )
        .optional()?;
    let Some((impronta, attivo, errati, bloccato_fino, con_pin)) = riga else {
        return Err(Errore::dominio("PROFILO_NON_TROVATO", "Questo profilo non esiste più."));
    };
    if !attivo {
        return Err(Errore::dominio("PROFILO_DISATTIVATO", "Questo profilo è stato disattivato dal titolare."));
    }
    if let Some(fino) = bloccato_fino.as_deref().and_then(|t| DateTime::parse_from_rfc3339(t).ok()) {
        let mancano = (fino.with_timezone(&Utc) - adesso).num_seconds();
        if mancano > 0 {
            return Err(attendi(mancano));
        }
    }

    if !con_pin || pin_corretto(&impronta, pin) {
        conn.execute("UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?1", [id])?;
        registra(conn, Some(id), "accesso", None, None, None)?;
        return sessione(conn, id);
    }

    let errati = errati + 1;
    let attesa = (errati >= TENTATIVI_LIBERI)
        .then(|| (ATTESA_INIZIALE << (errati - TENTATIVI_LIBERI).min(10)).min(ATTESA_MASSIMA));
    let fino = attesa.map(|s| (adesso + Duration::seconds(s)).to_rfc3339());
    conn.execute(
        "UPDATE users SET failed_attempts = ?2, locked_until = ?3 WHERE id = ?1",
        params![id, errati, fino],
    )?;
    registra(conn, Some(id), "pin_errato", None, None, None)?;
    match attesa {
        Some(s) => Err(attendi(s)),
        None => Err(Errore::dominio("PIN_ERRATO", "PIN non corretto, riprova")),
    }
}

fn attendi(secondi: i64) -> Errore {
    let quanto = if secondi >= 60 { format!("{} minuti", (secondi + 59) / 60) } else { format!("{secondi} secondi") };
    Errore::Dominio {
        codice: "ATTENDI",
        messaggio: format!("Troppi tentativi. Riprova tra {quanto}."),
        attesa: Some(secondi as u64),
    }
}

/// Accesso di assistenza: la password del profilo di assistenza attivo, con le stesse attese dopo troppi errori.
pub fn accedi_assistenza(conn: &Connection, password: &str, adesso: DateTime<Utc>) -> Risultato<Sessione> {
    let Some(p) = assistenza(conn)? else {
        return Err(Errore::dominio("ASSISTENZA_ASSENTE", "Accesso non disponibile."));
    };
    accedi(conn, &p.id, password, adesso).map_err(|e| match e {
        Errore::Dominio { codice: "PIN_ERRATO", .. } => Errore::dominio("PASSWORD_ERRATA", "Password non corretta."),
        altro => altro,
    })
}

pub fn sessione(conn: &Connection, id: &str) -> Risultato<Sessione> {
    let utente = profilo(conn, id)?;
    let permessi = permessi_ruolo(conn, utente.ruolo)?;
    Ok(Sessione { utente, permessi })
}

pub fn richiedi(sessione: &Sessione, permesso: Permesso) -> Risultato<()> {
    if permesso.concesso(&sessione.permessi) {
        Ok(())
    } else {
        Err(Errore::dominio("NON_PERMESSO", "Il tuo profilo non può fare questa operazione."))
    }
}

/* ------------------------------------------------------------------ Permessi */

pub fn permessi_ruolo(conn: &Connection, ruolo: Ruolo) -> Risultato<Permessi> {
    match ruolo {
        Ruolo::Assistenza => return Ok(Permessi::TUTTI),
        // Il sistema passa all'assistenza appena esiste: finché non c'è, resta al titolare.
        Ruolo::Titolare => return Ok(Permessi { sistema: assistenza(conn)?.is_none(), ..Permessi::TUTTI }),
        Ruolo::Segreteria => {}
    }
    let mut st = conn.prepare("SELECT permission, allowed FROM role_permissions WHERE role = ?1")?;
    let mut p = Permessi { prezzi: false, riepiloghi: false, impostazioni: false, eliminazioni: false, sistema: false };
    for riga in st.query_map([ruolo.in_db()], |r| Ok((r.get::<_, String>(0)?, r.get::<_, bool>(1)?)))? {
        let (chiave, valore) = riga?;
        match chiave.as_str() {
            "prices" => p.prezzi = valore,
            "reports" => p.riepiloghi = valore,
            "settings" => p.impostazioni = valore,
            "deletions" => p.eliminazioni = valore,
            _ => {}
        }
    }
    Ok(p)
}

pub fn permessi_ruoli(conn: &Connection) -> Risultato<PermessiRuoli> {
    Ok(PermessiRuoli {
        titolare: permessi_ruolo(conn, Ruolo::Titolare)?,
        segreteria: permessi_ruolo(conn, Ruolo::Segreteria)?,
    })
}

pub fn imposta_permesso(conn: &Connection, ruolo: Ruolo, permesso: Permesso, valore: bool, autore: &Sessione) -> Risultato<()> {
    richiedi(autore, Permesso::Sistema)?;
    if ruolo != Ruolo::Segreteria || permesso == Permesso::Sistema {
        return Err(Errore::dominio("PERMESSO_FISSO", "Questo permesso non si cambia."));
    }
    conn.execute(
        "UPDATE role_permissions SET allowed = ?3, updated_at = ?4, updated_by = ?5 WHERE role = ?1 AND permission = ?2",
        params![ruolo.in_db(), permesso.in_db(), valore, adesso_utc(), autore.utente.id],
    )?;
    let dettaglio = format!("{}.{} = {}", ruolo.in_db(), permesso.in_db(), valore);
    registra(conn, Some(&autore.utente.id), "permesso_cambiato", Some("role_permissions"), None, Some(&dettaglio))?;
    Ok(())
}

/* ------------------------------------------------------------------ Test */

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;

    fn dati(nome: &str, ruolo: Ruolo) -> DatiProfilo {
        DatiProfilo { nome: nome.into(), qualifica: String::new(), ruolo, tono: "teal".into(), persona: true, attivo: true, senza_pin: false }
    }

    #[test]
    fn assistenza_e_accesso_senza_pin() {
        let conn = in_memoria();
        let t = crea_profilo(&conn, &dati("Christian", Ruolo::Titolare), "1234", None).unwrap();
        let st = accedi(&conn, &t.id, "1234", Utc::now()).unwrap();
        assert!(st.permessi.sistema, "senza assistenza il sistema è del titolare");
        assert_eq!(accedi_assistenza(&conn, "qualcosa1", Utc::now()).unwrap_err().codice(), "ASSISTENZA_ASSENTE");

        // La crea il titolare, con una password vera: un PIN non basta.
        let corta = crea_profilo(&conn, &dati("Andrea", Ruolo::Assistenza), "1234", Some(&t.id)).unwrap_err();
        assert_eq!(corta.codice(), "PASSWORD_NON_VALIDA");
        let a = crea_profilo(&conn, &dati("Andrea", Ruolo::Assistenza), "manutenzione-2026", Some(&t.id)).unwrap();
        assert_eq!(crea_profilo(&conn, &dati("Altro", Ruolo::Assistenza), "un'altra-password", Some(&t.id)).unwrap_err().codice(), "ASSISTENZA_GIA_PRESENTE");

        // Non compare nella scelta dei profili; entra solo con la sua password.
        assert_eq!(profili_accesso(&conn).unwrap().iter().map(|p| p.nome.as_str()).collect::<Vec<_>>(), vec!["Christian"]);
        assert_eq!(accedi_assistenza(&conn, "sbagliata!", Utc::now()).unwrap_err().codice(), "PASSWORD_ERRATA");
        let sa = accedi_assistenza(&conn, "manutenzione-2026", Utc::now()).unwrap();
        assert_eq!((sa.utente.id.as_str(), sa.permessi), (a.id.as_str(), Permessi::TUTTI));

        // Ora il sistema è dell'assistenza: il titolare tiene tutto il resto.
        let st = accedi(&conn, &t.id, "1234", Utc::now()).unwrap();
        assert_eq!(st.permessi, Permessi { sistema: false, ..Permessi::TUTTI });
        assert_eq!(modifica_profilo(&conn, &a.id, &dati("Andrea", Ruolo::Assistenza), &st).unwrap_err().codice(), "NON_PERMESSO");
        assert_eq!(cambia_pin(&conn, &a.id, None, "una-nuova-password", &st).unwrap_err().codice(), "NON_PERMESSO");

        // L'assistenza toglie il PIN al titolare: entra senza. Lei invece la password non la toglie mai.
        let mut senza = dati("Christian", Ruolo::Titolare);
        senza.senza_pin = true;
        assert!(modifica_profilo(&conn, &t.id, &senza, &sa).unwrap().senza_pin);
        assert_eq!(accedi(&conn, &t.id, "", Utc::now()).unwrap().utente.id, t.id);
        let mut aperta = dati("Andrea", Ruolo::Assistenza);
        aperta.senza_pin = true;
        assert_eq!(modifica_profilo(&conn, &a.id, &aperta, &sa).unwrap_err().codice(), "ASSISTENZA_SENZA_PASSWORD");
        assert!(conn.execute("UPDATE users SET pin_required = 0 WHERE id = ?1", [&a.id]).is_err(), "lo vieta anche il database");
        assert_eq!(modifica_profilo(&conn, &t.id, &dati("Christian", Ruolo::Assistenza), &sa).unwrap_err().codice(), "RUOLO_ASSISTENZA");

        // La password dell'assistenza si cambia solo con una password.
        assert_eq!(cambia_pin(&conn, &a.id, Some("manutenzione-2026"), "4321", &sa).unwrap_err().codice(), "PASSWORD_NON_VALIDA");
        cambia_pin(&conn, &a.id, Some("manutenzione-2026"), "nuova-password-1", &sa).unwrap();
        accedi_assistenza(&conn, "nuova-password-1", Utc::now()).unwrap();

        // Disattivata l'assistenza, il sistema torna al titolare.
        let mut spenta = dati("Andrea", Ruolo::Assistenza);
        spenta.attivo = false;
        let s2 = Sessione { utente: profilo(&conn, &t.id).unwrap(), permessi: Permessi::TUTTI };
        modifica_profilo(&conn, &a.id, &spenta, &s2).unwrap();
        assert!(accedi(&conn, &t.id, "", Utc::now()).unwrap().permessi.sistema);
        assert_eq!(accedi_assistenza(&conn, "nuova-password-1", Utc::now()).unwrap_err().codice(), "ASSISTENZA_ASSENTE");

        // La segreteria non riceve mai il permesso di sistema.
        assert_eq!(imposta_permesso(&conn, Ruolo::Segreteria, Permesso::Sistema, true, &s2).unwrap_err().codice(), "PERMESSO_FISSO");
    }

    #[test]
    fn il_pin_non_si_salva_in_chiaro() {
        let conn = in_memoria();
        let p = crea_profilo(&conn, &dati("Christian", Ruolo::Titolare), "2468", None).unwrap();
        let impronta: String = conn.query_row("SELECT pin_hash FROM users WHERE id = ?1", [&p.id], |r| r.get(0)).unwrap();
        assert!(impronta.starts_with("$argon2id$"));
        assert!(!impronta.contains("2468"));
    }

    #[test]
    fn accesso_e_attesa_dopo_troppi_errori() {
        let conn = in_memoria();
        let p = crea_profilo(&conn, &dati("Christian", Ruolo::Titolare), "2468", None).unwrap();
        let t0 = Utc::now();
        let s = accedi(&conn, &p.id, "2468", t0).unwrap();
        assert_eq!(s.permessi, Permessi::TUTTI);

        for _ in 0..4 {
            assert_eq!(accedi(&conn, &p.id, "0000", t0).unwrap_err().codice(), "PIN_ERRATO");
        }
        assert_eq!(accedi(&conn, &p.id, "0000", t0).unwrap_err().codice(), "ATTENDI");
        // Anche il PIN giusto deve attendere…
        assert_eq!(accedi(&conn, &p.id, "2468", t0 + Duration::seconds(10)).unwrap_err().codice(), "ATTENDI");
        // …poi funziona e azzera il conteggio.
        accedi(&conn, &p.id, "2468", t0 + Duration::seconds(31)).unwrap();
        assert_eq!(accedi(&conn, &p.id, "0000", t0 + Duration::seconds(32)).unwrap_err().codice(), "PIN_ERRATO");
    }

    #[test]
    fn pin_e_nomi_validati() {
        let conn = in_memoria();
        assert_eq!(crea_profilo(&conn, &dati("A", Ruolo::Titolare), "12a4", None).unwrap_err().codice(), "PIN_NON_VALIDO");
        assert_eq!(crea_profilo(&conn, &dati("   ", Ruolo::Titolare), "1234", None).unwrap_err().codice(), "NOME_MANCANTE");
        crea_profilo(&conn, &dati("Christian", Ruolo::Titolare), "1234", None).unwrap();
        assert_eq!(crea_profilo(&conn, &dati(" christian ", Ruolo::Segreteria), "1234", None).unwrap_err().codice(), "NOME_GIA_USATO");
    }

    #[test]
    fn resta_sempre_un_titolare_e_permessi_della_segreteria() {
        let conn = in_memoria();
        let t = crea_profilo(&conn, &dati("Christian", Ruolo::Titolare), "1234", None).unwrap();
        let s = crea_profilo(&conn, &dati("Segretario", Ruolo::Segreteria), "5678", None).unwrap();
        let st = accedi(&conn, &t.id, "1234", Utc::now()).unwrap();

        // Non si può togliere il ruolo a sé stessi.
        let e = modifica_profilo(&conn, &t.id, &dati("Christian", Ruolo::Segreteria), &st).unwrap_err();
        assert_eq!(e.codice(), "PROPRIO_PROFILO");

        // La segreteria non entra nelle impostazioni, finché il titolare non lo permette.
        let ss = accedi(&conn, &s.id, "5678", Utc::now()).unwrap();
        assert!(!ss.permessi.impostazioni);
        assert_eq!(imposta_permesso(&conn, Ruolo::Segreteria, Permesso::Prezzi, false, &ss).unwrap_err().codice(), "NON_PERMESSO");
        imposta_permesso(&conn, Ruolo::Segreteria, Permesso::Prezzi, false, &st).unwrap();
        assert!(!permessi_ruolo(&conn, Ruolo::Segreteria).unwrap().prezzi);
        assert_eq!(imposta_permesso(&conn, Ruolo::Titolare, Permesso::Prezzi, false, &st).unwrap_err().codice(), "PERMESSO_FISSO");

        // Il titolare reimposta il PIN della segreteria; la segreteria cambia il suo solo col PIN attuale.
        cambia_pin(&conn, &s.id, None, "1111", &st).unwrap();
        accedi(&conn, &s.id, "1111", Utc::now()).unwrap();
        assert_eq!(cambia_pin(&conn, &s.id, Some("0000"), "2222", &ss).unwrap_err().codice(), "PIN_ERRATO");
        cambia_pin(&conn, &s.id, Some("1111"), "2222", &ss).unwrap();
        assert_eq!(cambia_pin(&conn, &t.id, None, "3333", &ss).unwrap_err().codice(), "NON_PERMESSO");

        // Un profilo disattivato non entra.
        let mut d = dati("Segretario", Ruolo::Segreteria);
        d.attivo = false;
        modifica_profilo(&conn, &s.id, &d, &st).unwrap();
        assert_eq!(accedi(&conn, &s.id, "2222", Utc::now()).unwrap_err().codice(), "PROFILO_DISATTIVATO");
    }
}
