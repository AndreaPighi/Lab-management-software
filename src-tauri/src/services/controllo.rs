//! Pannello di controllo dell'assistenza (docs §9.3): lo stato del programma in una pagina.
//! Dati integri, copie di sicurezza, allegati, uso del programma, registro delle operazioni ed errori.
//! Il registro non contiene mai dati dei pazienti; di un cliente privato si dice solo «Privato».

use std::fs;
use std::path::Path;

use chrono::{DateTime, Duration, Local, NaiveDateTime, TimeZone, Utc};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

use super::copie;
use crate::errore::Risultato;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatoDati {
    pub versione_schema: i64,
    /// Database più il suo giornale (WAL).
    pub dimensione: u64,
    pub integro: bool,
    /// Le prime righe del controllo, se qualcosa non va.
    pub problemi: Vec<String>,
    pub riferimenti_rotti: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatoCopie {
    pub numero: usize,
    pub spazio: u64,
    pub ultima: Option<copie::Copia>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatoAllegati {
    pub file: u64,
    pub spazio: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UltimoAccesso {
    pub nome: String,
    /// Ora locale, es. 2026-12-19T09:12:00.
    pub quando: NaiveDateTime,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Uso {
    pub clienti: i64,
    pub pazienti: i64,
    pub lavorazioni: i64,
    pub lavorazioni_aperte: i64,
    pub ultimi_accessi: Vec<UltimoAccesso>,
    /// PIN o password sbagliati negli ultimi 30 giorni.
    pub tentativi_errati: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoceRegistro {
    pub id: String,
    pub quando: NaiveDateTime,
    pub chi: Option<String>,
    pub assistenza: bool,
    pub azione: String,
    pub entita: Option<String>,
    /// Codice della lavorazione, nome del profilo o dello studio.
    pub riferimento: Option<String>,
    pub dettagli: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RigaErrore {
    pub quando: Option<NaiveDateTime>,
    /// "ERROR" o "WARN".
    pub livello: String,
    pub testo: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pannello {
    pub dati: StatoDati,
    pub copie: StatoCopie,
    pub allegati: StatoAllegati,
    pub uso: Uso,
    pub errori: Vec<RigaErrore>,
    /// Errori e avvisi degli ultimi 30 giorni, anche quelli che non sono in elenco.
    pub errori_recenti: usize,
}

pub struct Cartelle<'a> {
    pub dati: &'a Path,
    pub copie: &'a Path,
    pub allegati: &'a Path,
    pub log: &'a Path,
}

const ERRORI_IN_ELENCO: usize = 40;

pub fn pannello(conn: &Connection, cartelle: &Cartelle, database: &str, adesso: DateTime<Utc>) -> Risultato<Pannello> {
    let elenco = copie::elenco(cartelle.copie).unwrap_or_default();
    let tutti = errori(cartelle.log);
    let limite = (adesso - Duration::days(30)).with_timezone(&Local).naive_local();
    let errori_recenti = tutti.iter().filter(|r| r.quando.is_none_or(|q| q >= limite)).count();
    Ok(Pannello {
        dati: stato_dati(conn, &cartelle.dati.join(database))?,
        copie: StatoCopie {
            numero: elenco.len(),
            spazio: elenco.iter().map(|c| c.dimensione).sum(),
            ultima: elenco.into_iter().max_by_key(|c| c.creata_il),
        },
        allegati: allegati(cartelle.allegati),
        uso: uso(conn, adesso)?,
        errori: tutti.into_iter().rev().take(ERRORI_IN_ELENCO).collect(),
        errori_recenti,
    })
}

fn stato_dati(conn: &Connection, file: &Path) -> Risultato<StatoDati> {
    let mut st = conn.prepare("PRAGMA quick_check")?;
    let righe: Vec<String> = st.query_map([], |r| r.get(0))?.collect::<Result<_, _>>()?;
    let integro = righe.len() == 1 && righe[0] == "ok";
    let riferimenti_rotti: i64 = conn.query_row("SELECT count(*) FROM pragma_foreign_key_check", [], |r| r.get(0))?;
    let peso = |p: &Path| fs::metadata(p).map(|m| m.len()).unwrap_or(0);
    let mut wal = file.as_os_str().to_owned();
    wal.push("-wal");
    Ok(StatoDati {
        versione_schema: conn.pragma_query_value(None, "user_version", |r| r.get(0))?,
        dimensione: peso(file) + peso(Path::new(&wal)),
        integro,
        problemi: if integro { Vec::new() } else { righe.into_iter().take(5).collect() },
        riferimenti_rotti,
    })
}

fn allegati(cartella: &Path) -> StatoAllegati {
    fn somma(p: &Path, s: &mut StatoAllegati) {
        let Ok(voci) = fs::read_dir(p) else { return };
        for v in voci.flatten() {
            match v.metadata() {
                Ok(m) if m.is_dir() => somma(&v.path(), s),
                Ok(m) => {
                    s.file += 1;
                    s.spazio += m.len();
                }
                Err(_) => {}
            }
        }
    }
    let mut s = StatoAllegati { file: 0, spazio: 0 };
    somma(cartella, &mut s);
    s
}

/// Gli istanti del registro sono in UTC (RFC 3339): nel pannello si leggono in ora locale.
fn locale(istante: &str) -> NaiveDateTime {
    DateTime::parse_from_rfc3339(istante)
        .map(|d| d.with_timezone(&Local).naive_local())
        .unwrap_or_default()
}

fn uso(conn: &Connection, adesso: DateTime<Utc>) -> Risultato<Uso> {
    let conta = |sql: &str| -> Risultato<i64> { Ok(conn.query_row(sql, [], |r| r.get(0))?) };
    let mut st = conn.prepare(
        "SELECT u.display_name, max(a.at) FROM audit_log a JOIN users u ON u.id = a.user_id
         WHERE a.action = 'accesso' GROUP BY u.id ORDER BY max(a.at) DESC",
    )?;
    let ultimi_accessi = st
        .query_map([], |r| Ok(UltimoAccesso { nome: r.get(0)?, quando: locale(&r.get::<_, String>(1)?) }))?
        .collect::<Result<_, _>>()?;
    let da = (adesso - Duration::days(30)).to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    Ok(Uso {
        clienti: conta("SELECT count(*) FROM clients")?,
        pazienti: conta("SELECT count(*) FROM patients")?,
        lavorazioni: conta("SELECT count(*) FROM jobs")?,
        lavorazioni_aperte: conta(
            "SELECT count(*) FROM jobs j JOIN job_statuses s ON s.id = j.status_id WHERE s.phase NOT IN ('delivered', 'cancelled')",
        )?,
        ultimi_accessi,
        tentativi_errati: conn.query_row(
            "SELECT count(*) FROM audit_log WHERE action = 'pin_errato' AND at >= ?1",
            [da],
            |r| r.get(0),
        )?,
    })
}

/// Le ultime operazioni, dalla più recente; `salta` per leggere quelle prima.
pub fn registro(conn: &Connection, quante: u32, salta: u32, profilo: Option<&str>) -> Risultato<Vec<VoceRegistro>> {
    let mut st = conn.prepare(
        "SELECT a.id, a.at, u.display_name, u.role = 'support', a.action, a.entity,
                CASE a.action WHEN 'attivita_creata' THEN coalesce((SELECT name FROM activity_types WHERE id = a.details), a.details)
                  ELSE a.details END,
                CASE a.entity
                  WHEN 'jobs' THEN (SELECT code FROM jobs WHERE id = a.entity_id)
                  WHEN 'users' THEN (SELECT display_name FROM users WHERE id = a.entity_id)
                  WHEN 'clients' THEN (SELECT CASE kind WHEN 'studio' THEN name ELSE 'Privato' END FROM clients WHERE id = a.entity_id)
                END
         FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
         WHERE ?3 IS NULL OR a.user_id = ?3
         ORDER BY a.at DESC, a.id DESC LIMIT ?1 OFFSET ?2",
    )?;
    let voci = st
        .query_map(params![quante, salta, profilo], |r| {
            Ok(VoceRegistro {
                id: r.get(0)?,
                quando: locale(&r.get::<_, String>(1)?),
                chi: r.get(2)?,
                assistenza: r.get::<_, Option<bool>>(3)?.unwrap_or(false),
                azione: r.get(4)?,
                entita: r.get(5)?,
                dettagli: r.get(6)?,
                riferimento: r.get(7)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(voci)
}

/// Il profilo esiste? Serve solo a non filtrare su un id inventato.
pub fn profilo_esiste(conn: &Connection, id: &str) -> Risultato<bool> {
    Ok(conn.query_row("SELECT 1 FROM users WHERE id = ?1", [id], |_| Ok(())).optional()?.is_some())
}

/* ------------------------------------------------------------------ Errori dal registro tecnico */

/// Avvisi ed errori dei file di log (il più vecchio prima), dal file archiviato a quello in uso.
fn errori(cartella: &Path) -> Vec<RigaErrore> {
    let Ok(voci) = fs::read_dir(cartella) else { return Vec::new() };
    let mut file: Vec<_> = voci
        .flatten()
        .filter(|v| v.path().extension().is_some_and(|e| e == "log"))
        .filter_map(|v| Some((v.metadata().ok()?.modified().ok()?, v.path())))
        .collect();
    file.sort();
    file.iter()
        .filter_map(|(_, p)| fs::read(p).ok())
        .flat_map(|b| leggi_errori(&String::from_utf8_lossy(&b)))
        .collect()
}

/// Legge le righe del registro tecnico: `[2026-12-19][09:12:00][gestionale_christian_lib][ERROR] testo`
/// (ora in UTC). Le righe che non iniziano con una data continuano il messaggio di prima.
pub fn leggi_errori(testo: &str) -> Vec<RigaErrore> {
    let mut righe: Vec<(bool, RigaErrore)> = Vec::new();
    for riga in testo.lines() {
        match intestazione(riga) {
            Some((quando, livello, resto)) => {
                let tenere = livello == "ERROR" || livello == "WARN";
                righe.push((tenere, RigaErrore { quando, livello: livello.to_string(), testo: resto.trim().to_string() }));
            }
            None => {
                if let Some((_, ultima)) = righe.last_mut() {
                    if !riga.trim().is_empty() {
                        ultima.testo.push('\n');
                        ultima.testo.push_str(riga.trim_end());
                    }
                }
            }
        }
    }
    righe.into_iter().filter(|(t, _)| *t).map(|(_, r)| r).collect()
}

const LIVELLI: [&str; 5] = ["ERROR", "WARN", "INFO", "DEBUG", "TRACE"];

/// Data, livello e messaggio di una riga che inizia con `[aaaa-mm-gg][hh:mm:ss]…[LIVELLO]`.
fn intestazione(riga: &str) -> Option<(Option<NaiveDateTime>, &str, &str)> {
    let mut resto = riga.strip_prefix('[')?;
    let mut campi = Vec::new();
    // Data, ora, modulo e livello, in qualsiasi ordine dopo data e ora.
    while campi.len() < 4 {
        let fine = resto.find(']')?;
        campi.push(&resto[..fine]);
        resto = &resto[fine + 1..];
        match resto.strip_prefix('[') {
            Some(r) => resto = r,
            None => break,
        }
    }
    let data = campi.first()?;
    if data.len() != 10 || !data.as_bytes()[4].eq(&b'-') {
        return None;
    }
    let livello = campi.iter().find(|c| LIVELLI.contains(c))?;
    let quando = campi.get(1).and_then(|ora| NaiveDateTime::parse_from_str(&format!("{data} {ora}"), "%Y-%m-%d %H:%M:%S").ok()).map(|utc| Utc.from_utc_datetime(&utc).with_timezone(&Local).naive_local());
    Some((quando, livello, resto))
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::db;

    #[test]
    fn legge_solo_avvisi_ed_errori_anche_su_piu_righe() {
        let log = "[2026-12-19][08:00:00][gestionale_christian_lib][INFO] avvio della versione 0.4.0\n\
                   [2026-12-19][08:00:05][gestionale_christian_lib::stato][WARN] copia non valida: file corto\n\
                   [2026-12-19][08:01:00][gestionale_christian_lib][ERROR] qualcosa non va:\n  dettaglio sulla seconda riga\n\
                   [2026-12-19][08:02:00][gestionale_christian_lib][INFO] tutto bene\n";
        let r = leggi_errori(log);
        assert_eq!(r.len(), 2);
        assert_eq!(r[0].livello, "WARN");
        assert_eq!(r[0].testo, "copia non valida: file corto");
        assert_eq!(r[1].testo, "qualcosa non va:\n  dettaglio sulla seconda riga");
        let atteso = Utc.with_ymd_and_hms(2026, 12, 19, 8, 1, 0).unwrap().with_timezone(&Local).naive_local();
        assert_eq!(r[1].quando, Some(atteso));
        // Anche con il livello prima del modulo.
        assert_eq!(leggi_errori("[2026-12-19][08:00:00][ERROR][modulo] rotto")[0].testo, "rotto");
        assert!(leggi_errori("riga senza data\n[INFO] niente").is_empty());
    }

    #[test]
    fn registro_senza_nomi_dei_privati_e_pannello() {
        let conn = db::in_memoria();
        conn.execute_batch(
            "INSERT INTO users (id, display_name, role, color, pin_hash, active, created_at, updated_at)
               VALUES ('u1', 'Christian', 'owner', 'teal', 'x', 1, '2026-12-01T08:00:00Z', '2026-12-01T08:00:00Z');
             INSERT INTO clients (id, kind, name, search_name, created_at, updated_at)
               VALUES ('c1', 'private', 'Mario Rossi', 'mario rossi', '2026-12-01T08:00:00Z', '2026-12-01T08:00:00Z'),
                      ('c2', 'studio', 'Studio Bianchi', 'studio bianchi', '2026-12-01T08:00:00Z', '2026-12-01T08:00:00Z');
             INSERT INTO audit_log (id, at, user_id, action, entity, entity_id) VALUES
               ('a1', '2026-12-18T08:00:00Z', 'u1', 'accesso', NULL, NULL),
               ('a2', '2026-12-18T08:05:00Z', 'u1', 'cliente_creato', 'clients', 'c1'),
               ('a3', '2026-12-18T08:06:00Z', 'u1', 'cliente_creato', 'clients', 'c2'),
               ('a4', '2026-12-19T07:00:00Z', 'u1', 'pin_errato', NULL, NULL),
               ('a5', '2026-12-19T07:01:00Z', 'u1', 'accesso', NULL, NULL);
             INSERT INTO activity_types (id, name, tone, sort_order, active, created_at, updated_at)
               VALUES ('ta-prova', 'Telefonata di prova', 'gray', 99, 1, '2026-12-01T08:00:00Z', '2026-12-01T08:00:00Z');
             INSERT INTO audit_log (id, at, user_id, action, entity, entity_id, details)
               VALUES ('a0', '2026-12-17T08:00:00Z', 'u1', 'attivita_creata', 'tasks', NULL, 'ta-prova');",
        )
        .unwrap();
        let r = registro(&conn, 10, 0, None).unwrap();
        assert_eq!(r.len(), 6);
        assert_eq!(r.iter().find(|v| v.id == "a0").unwrap().dettagli.as_deref(), Some("Telefonata di prova"));
        assert_eq!(r[0].id, "a5");
        assert_eq!(r.iter().find(|v| v.id == "a2").unwrap().riferimento.as_deref(), Some("Privato"));
        assert_eq!(r.iter().find(|v| v.id == "a3").unwrap().riferimento.as_deref(), Some("Studio Bianchi"));
        assert!(r.iter().all(|v| v.chi.as_deref() == Some("Christian") && !v.assistenza));
        assert_eq!(registro(&conn, 2, 2, None).unwrap().iter().map(|v| v.id.as_str()).collect::<Vec<_>>(), ["a3", "a2"]);
        assert!(registro(&conn, 10, 0, Some("nessuno")).unwrap().is_empty());

        let adesso = Utc.with_ymd_and_hms(2026, 12, 19, 12, 0, 0).unwrap();
        let u = uso(&conn, adesso).unwrap();
        assert_eq!((u.clienti, u.tentativi_errati, u.ultimi_accessi.len()), (2, 1, 1));
        assert_eq!(u.ultimi_accessi[0].quando, locale("2026-12-19T07:01:00Z"));

        let vuota = std::env::temp_dir().join("gestionale-pannello-che-non-esiste");
        let c = Cartelle { dati: &vuota, copie: &vuota, allegati: &vuota, log: &vuota };
        let p = pannello(&conn, &c, "gestionale.db", adesso).unwrap();
        assert!(p.dati.integro && p.dati.riferimenti_rotti == 0 && p.dati.versione_schema > 0);
        assert_eq!((p.copie.numero, p.allegati.file, p.errori.len()), (0, 0, 0));
    }
}
