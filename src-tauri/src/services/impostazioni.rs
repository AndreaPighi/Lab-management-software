//! Impostazioni: dati del laboratorio e preferenze generali.
//! Si salvano nella tabella `settings` come JSON; i valori mancanti prendono quelli predefiniti.

use rusqlite::{Connection, OptionalExtension, params};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use super::accesso::{Permesso, Sessione, richiedi};
use super::adesso_utc;
use super::registro::registra;
use crate::errore::{Errore, Risultato};

const CHIAVE_LABORATORIO: &str = "laboratorio";
const CHIAVE_PREFERENZE: &str = "preferenze";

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
    fn dati_non_validi_rifiutati() {
        let conn = in_memoria();
        let base = Laboratorio::default();
        let prova = |d: Laboratorio| scrivi_laboratorio(&conn, &d, None).unwrap_err().codice();
        assert_eq!(prova(Laboratorio { nome: " ".into(), ..base.clone() }), "NOME_LABORATORIO");
        assert_eq!(prova(Laboratorio { partita_iva: "123".into(), ..base.clone() }), "PARTITA_IVA");
        assert_eq!(prova(Laboratorio { email: "laboratorio".into(), ..base.clone() }), "EMAIL");
    }
}
