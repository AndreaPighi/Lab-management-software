//! Impostazioni: dati del laboratorio e preferenze generali.
//! Si salvano nella tabella `settings` come JSON; i valori mancanti prendono quelli predefiniti.

use rusqlite::{Connection, OptionalExtension, params};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use super::accesso::{Permesso, Sessione, richiedi};
use super::adesso_utc;
use super::registro::registra;
use super::testo;
use crate::errore::{Errore, Risultato};

const CHIAVE_LABORATORIO: &str = "laboratorio";
const CHIAVE_PREFERENZE: &str = "preferenze";
const CHIAVE_CALENDARIO: &str = "calendario";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Laboratorio {
    pub nome: String,
    pub indirizzo: String,
    pub telefono: String,
    pub email: String,
    pub partita_iva: String,
    pub codice_fiscale: String,
    pub cedolino_prezzi: bool,
    /// "a5" (mezzo foglio) oppure "a4".
    pub cedolino_formato: String,
    pub cedolino_nota: String,
}

impl Default for Laboratorio {
    fn default() -> Self {
        Laboratorio {
            nome: "Laboratorio odontotecnico".into(),
            indirizzo: String::new(),
            telefono: String::new(),
            email: String::new(),
            partita_iva: String::new(),
            codice_fiscale: String::new(),
            cedolino_prezzi: true,
            cedolino_formato: "a5".into(),
            cedolino_nota: "Grazie per la fiducia.".into(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Preferenze {
    /// Minuti senza uso dopo cui il programma si blocca (0 = mai).
    pub blocco_minuti: u32,
    pub copie_automatiche: bool,
}

impl Default for Preferenze {
    fn default() -> Self {
        Preferenze { blocco_minuti: 15, copie_automatiche: true }
    }
}

/// Un periodo di chiusura del laboratorio (ferie, santo patrono…). Con `ogni_anno` vale tutti gli anni
/// negli stessi giorni; il periodo può anche scavalcare il capodanno (es. dal 24/12 al 6/1).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Chiusura {
    pub nome: String,
    /// "AAAA-MM-GG"
    pub dal: String,
    pub al: String,
    pub ogni_anno: bool,
}

/// Giorni e orari di lavoro (docs §3.1 "Impostazioni"). Le festività nazionali si calcolano da sole.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Calendario {
    /// Da lunedì a domenica.
    pub giorni_lavorativi: [bool; 7],
    /// Orario di lavoro, evidenziato nell'agenda ("HH:MM").
    pub inizio: String,
    pub fine: String,
    /// Consegne evidenziate come vicine entro questi giorni lavorativi.
    pub preavviso_giorni: u32,
    /// Con queste consegne una giornata è piena, e scegliendo la data si propone un giorno più libero (0 = mai).
    pub giornata_piena: u32,
    pub chiusure: Vec<Chiusura>,
}

impl Default for Calendario {
    fn default() -> Self {
        Calendario {
            giorni_lavorativi: [true, true, true, true, true, false, false],
            inizio: "08:00".into(),
            fine: "19:30".into(),
            preavviso_giorni: 2,
            giornata_piena: 5,
            chiusure: Vec::new(),
        }
    }
}

pub(crate) fn leggi<T: DeserializeOwned + Default>(conn: &Connection, chiave: &str) -> Risultato<T> {
    let testo: Option<String> =
        conn.query_row("SELECT value FROM settings WHERE key = ?1", [chiave], |r| r.get(0)).optional()?;
    Ok(match testo {
        Some(t) => serde_json::from_str(&t).unwrap_or_else(|e| {
            log::warn!("impostazione «{chiave}» non leggibile, uso i valori predefiniti: {e}");
            T::default()
        }),
        None => T::default(),
    })
}

pub(crate) fn scrivi<T: Serialize>(conn: &Connection, chiave: &str, valore: &T, autore: Option<&str>) -> Risultato<()> {
    conn.execute(
        "INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by",
        params![chiave, serde_json::to_string(valore)?, adesso_utc(), autore],
    )?;
    registra(conn, autore, "impostazioni_salvate", Some("settings"), Some(chiave), None)?;
    Ok(())
}

/* ------------------------------------------------------------------ Laboratorio */

pub fn laboratorio(conn: &Connection) -> Risultato<Laboratorio> {
    leggi(conn, CHIAVE_LABORATORIO)
}

fn testo(valore: &str, massimo: usize, campo: &'static str, nome: &str) -> Risultato<String> {
    let v = valore.split_whitespace().collect::<Vec<_>>().join(" ");
    if v.chars().count() > massimo {
        return Err(Errore::dominio(campo, format!("{nome}: al massimo {massimo} caratteri.")));
    }
    Ok(v)
}

pub fn normalizza_laboratorio(d: &Laboratorio) -> Risultato<Laboratorio> {
    let nome = testo(&d.nome, 80, "NOME_LABORATORIO", "Nome del laboratorio")?;
    if nome.is_empty() {
        return Err(Errore::dominio("NOME_LABORATORIO", "Scrivi il nome del laboratorio."));
    }
    let email = testo(&d.email, 100, "EMAIL", "Email")?.replace(' ', "");
    if !email.is_empty() && !(email.contains('@') && email.contains('.')) {
        return Err(Errore::dominio("EMAIL", "L'indirizzo email non sembra corretto."));
    }
    let partita_iva: String = d.partita_iva.chars().filter(|c| !c.is_whitespace()).collect();
    if !partita_iva.is_empty() && !(partita_iva.len() == 11 && partita_iva.bytes().all(|c| c.is_ascii_digit())) {
        return Err(Errore::dominio("PARTITA_IVA", "La partita IVA deve avere 11 cifre."));
    }
    let codice_fiscale: String = d.codice_fiscale.chars().filter(|c| !c.is_whitespace()).collect::<String>().to_uppercase();
    if !codice_fiscale.is_empty()
        && !((codice_fiscale.len() == 16 || codice_fiscale.len() == 11) && codice_fiscale.chars().all(|c| c.is_ascii_alphanumeric()))
    {
        return Err(Errore::dominio("CODICE_FISCALE", "Il codice fiscale deve avere 16 caratteri (o 11 cifre)."));
    }
    Ok(Laboratorio {
        nome,
        indirizzo: testo(&d.indirizzo, 160, "INDIRIZZO", "Indirizzo")?,
        telefono: testo(&d.telefono, 30, "TELEFONO", "Telefono")?,
        email,
        partita_iva,
        codice_fiscale,
        cedolino_prezzi: d.cedolino_prezzi,
        cedolino_formato: if d.cedolino_formato == "a4" { "a4".into() } else { "a5".into() },
        cedolino_nota: testo(&d.cedolino_nota, 200, "NOTA_CEDOLINO", "Testo del cedolino")?,
    })
}

/// Usato anche dal primo avvio, quando nessuno ha ancora fatto l'accesso.
pub fn scrivi_laboratorio(conn: &Connection, dati: &Laboratorio, autore: Option<&str>) -> Risultato<Laboratorio> {
    let d = normalizza_laboratorio(dati)?;
    scrivi(conn, CHIAVE_LABORATORIO, &d, autore)?;
    Ok(d)
}

pub fn salva_laboratorio(conn: &Connection, dati: &Laboratorio, autore: &Sessione) -> Risultato<Laboratorio> {
    richiedi(autore, Permesso::Impostazioni)?;
    scrivi_laboratorio(conn, dati, Some(&autore.utente.id))
}

/* ------------------------------------------------------------------ Preferenze */

pub fn preferenze(conn: &Connection) -> Risultato<Preferenze> {
    leggi(conn, CHIAVE_PREFERENZE)
}

pub fn salva_preferenze(conn: &Connection, dati: &Preferenze, autore: &Sessione) -> Risultato<Preferenze> {
    richiedi(autore, Permesso::Impostazioni)?;
    if ![0, 5, 15, 30, 60].contains(&dati.blocco_minuti) {
        return Err(Errore::dominio("BLOCCO", "Scegli uno dei tempi di blocco proposti."));
    }
    scrivi(conn, CHIAVE_PREFERENZE, dati, Some(&autore.utente.id))?;
    Ok(dati.clone())
}

/* ------------------------------------------------------------------ Calendario */

pub fn calendario(conn: &Connection) -> Risultato<Calendario> {
    leggi(conn, CHIAVE_CALENDARIO)
}

fn orario(v: &str) -> Option<chrono::NaiveTime> {
    chrono::NaiveTime::parse_from_str(v, "%H:%M").ok()
}

pub fn normalizza_calendario(d: &Calendario) -> Risultato<Calendario> {
    if !d.giorni_lavorativi.iter().any(|g| *g) {
        return Err(Errore::dominio("GIORNI", "Scegli almeno un giorno lavorativo."));
    }
    let (Some(inizio), Some(fine)) = (orario(&d.inizio), orario(&d.fine)) else {
        return Err(Errore::dominio("ORARIO", "Scrivi gli orari come 08:00."));
    };
    if inizio >= fine {
        return Err(Errore::dominio("ORARIO", "L'orario di fine deve venire dopo quello di inizio."));
    }
    if !(1..=5).contains(&d.preavviso_giorni) {
        return Err(Errore::dominio("PREAVVISO", "Scegli da 1 a 5 giorni di preavviso."));
    }
    if d.giornata_piena > 50 {
        return Err(Errore::dominio("GIORNATA_PIENA", "Una giornata è piena al massimo con 50 consegne."));
    }
    if d.chiusure.len() > 60 {
        return Err(Errore::dominio("CHIUSURE", "Al massimo 60 chiusure."));
    }
    let mut chiusure = Vec::with_capacity(d.chiusure.len());
    for c in &d.chiusure {
        let nome = testo::riga(&c.nome, 40, "CHIUSURE", "Nome della chiusura")?;
        if nome.is_empty() {
            return Err(Errore::dominio("CHIUSURE", "Dai un nome a ogni chiusura, es. «Ferie estive»."));
        }
        let data = |v: &str| chrono::NaiveDate::parse_from_str(v, "%Y-%m-%d").ok();
        let (Some(dal), Some(al)) = (data(&c.dal), data(&c.al)) else {
            return Err(Errore::dominio("CHIUSURE", format!("«{nome}»: indica le date di inizio e di fine.")));
        };
        if dal > al {
            return Err(Errore::dominio("CHIUSURE", format!("«{nome}»: la fine viene prima dell'inizio.")));
        }
        if (al - dal).num_days() > 92 {
            return Err(Errore::dominio("CHIUSURE", format!("«{nome}»: una chiusura dura al massimo tre mesi.")));
        }
        chiusure.push(Chiusura { nome, dal: c.dal.clone(), al: c.al.clone(), ogni_anno: c.ogni_anno });
    }
    chiusure.sort_by(|a, b| a.dal.cmp(&b.dal));
    Ok(Calendario {
        giorni_lavorativi: d.giorni_lavorativi,
        inizio: inizio.format("%H:%M").to_string(),
        fine: fine.format("%H:%M").to_string(),
        preavviso_giorni: d.preavviso_giorni,
        giornata_piena: d.giornata_piena,
        chiusure,
    })
}

pub fn salva_calendario(conn: &Connection, dati: &Calendario, autore: &Sessione) -> Risultato<Calendario> {
    richiedi(autore, Permesso::Impostazioni)?;
    let c = normalizza_calendario(dati)?;
    scrivi(conn, CHIAVE_CALENDARIO, &c, Some(&autore.utente.id))?;
    Ok(c)
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;

    #[test]
    fn valori_predefiniti_e_salvataggio() {
        let conn = in_memoria();
        assert_eq!(laboratorio(&conn).unwrap(), Laboratorio::default());
        assert_eq!(preferenze(&conn).unwrap().blocco_minuti, 15);

        let d = Laboratorio {
            nome: "  Laboratorio   Odontotecnico Christian ".into(),
            partita_iva: "012 345 678 90".into(),
            codice_fiscale: "rssmra80a01h501u".into(),
            ..Default::default()
        };
        let salvato = scrivi_laboratorio(&conn, &d, None).unwrap();
        assert_eq!(salvato.nome, "Laboratorio Odontotecnico Christian");
        assert_eq!(salvato.partita_iva, "01234567890");
        assert_eq!(salvato.codice_fiscale, "RSSMRA80A01H501U");
        assert_eq!(laboratorio(&conn).unwrap(), salvato);
    }

    #[test]
    fn calendario_controllato() {
        let conn = in_memoria();
        let c = calendario(&conn).unwrap();
        assert_eq!(c.giorni_lavorativi, [true, true, true, true, true, false, false]);
        assert_eq!(c.preavviso_giorni, 2);
        let ferie = Chiusura { nome: " Ferie  estive ".into(), dal: "2027-08-09".into(), al: "2027-08-22".into(), ogni_anno: false };
        let natale = Chiusura { nome: "Natale".into(), dal: "2026-12-24".into(), al: "2027-01-06".into(), ogni_anno: true };
        let nuovo = Calendario { inizio: "8:30".into(), chiusure: vec![ferie.clone(), natale], ..c.clone() };
        let n = normalizza_calendario(&nuovo).unwrap();
        assert_eq!(n.inizio, "08:30");
        assert_eq!(n.chiusure[0].nome, "Natale");
        assert_eq!(n.chiusure[1].nome, "Ferie estive");

        let prova = |c: Calendario| normalizza_calendario(&c).unwrap_err().codice();
        assert_eq!(prova(Calendario { giorni_lavorativi: [false; 7], ..c.clone() }), "GIORNI");
        assert_eq!(prova(Calendario { inizio: "19:00".into(), fine: "08:00".into(), ..c.clone() }), "ORARIO");
        assert_eq!(prova(Calendario { preavviso_giorni: 0, ..c.clone() }), "PREAVVISO");
        assert_eq!(prova(Calendario { giornata_piena: 99, ..c.clone() }), "GIORNATA_PIENA");
        // Un calendario salvato da una versione precedente prende il valore predefinito.
        let vecchio: Calendario = serde_json::from_str(r#"{"inizio":"09:00","preavvisoGiorni":3}"#).unwrap();
        assert_eq!((vecchio.giornata_piena, vecchio.preavviso_giorni), (5, 3));
        let rovescia = Chiusura { dal: "2027-08-22".into(), al: "2027-08-09".into(), ..ferie.clone() };
        assert_eq!(prova(Calendario { chiusure: vec![rovescia], ..c.clone() }), "CHIUSURE");
        assert_eq!(prova(Calendario { chiusure: vec![Chiusura { nome: "".into(), ..ferie }], ..c }), "CHIUSURE");
    }

    #[test]
    fn dati_non_validi_rifiutati() {
        let conn = in_memoria();
        let base = Laboratorio::default();
        let prova = |d: Laboratorio| scrivi_laboratorio(&conn, &d, None).unwrap_err().codice();
        assert_eq!(prova(Laboratorio { nome: " ".into(), ..base.clone() }), "NOME_LABORATORIO");
        assert_eq!(prova(Laboratorio { partita_iva: "123".into(), ..base.clone() }), "PARTITA_IVA");
        assert_eq!(prova(Laboratorio { email: "laboratorio".into(), ..base.clone() }), "EMAIL");
    }
}
