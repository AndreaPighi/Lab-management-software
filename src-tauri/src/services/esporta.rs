//! Esportazioni in Excel (docs §3.1 "Riepiloghi e statistiche", §7.3): il riepilogo mensile per dentista,
//! l'elenco delle lavorazioni e quello dei clienti, così come li si vede nel programma.
//!
//! I file si salvano nella cartella scelta da chi chiama (di solito Download), con un nome leggibile;
//! un file con lo stesso nome non viene mai sovrascritto: si aggiunge "(2)", "(3)"…
//! Le date sono vere date di Excel e i prezzi numeri in euro, così si possono ordinare e sommare.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use chrono::{DateTime, Local};
use rusqlite::Connection;
use rust_xlsxwriter::{Color, ExcelDateTime, Format, FormatBorder, Workbook, Worksheet, XlsxError};

use super::campi::{self, Campo, Entita, TipoCampo, Valori};
use super::elenchi;
use super::lavorazioni::{self, FiltroLavorazioni};
use super::riepiloghi::{RiepilogoMensile, descrivi_voce, nome_mese};
use crate::errore::{Errore, Risultato};

const GRIGIO: u32 = 0x6B7280;

fn errore(e: XlsxError) -> Errore {
    log::warn!("file Excel non creato: {e}");
    Errore::dominio("ESPORTAZIONE", "Il file Excel non si è potuto creare. Riprova; se succede ancora, chiedi assistenza.")
}

struct Stili {
    titolo: Format,
    nota: Format,
    intestazione: Format,
    gruppo: Format,
    data: Format,
    euro: Format,
    totale: Format,
    totale_euro: Format,
}

impl Stili {
    fn new() -> Self {
        let euro = "#,##0.00 \"€\"";
        Stili {
            titolo: Format::new().set_bold().set_font_size(14),
            nota: Format::new().set_italic().set_font_color(Color::RGB(GRIGIO)),
            intestazione: Format::new().set_bold().set_border_bottom(FormatBorder::Thin).set_background_color(Color::RGB(0xF3F4F6)),
            gruppo: Format::new().set_bold().set_font_size(12),
            data: Format::new().set_num_format("dd/mm/yyyy"),
            euro: Format::new().set_num_format(euro),
            totale: Format::new().set_bold().set_border_top(FormatBorder::Thin),
            totale_euro: Format::new().set_bold().set_border_top(FormatBorder::Thin).set_num_format(euro),
        }
    }
}

fn data(ws: &mut Worksheet, r: u32, c: u16, giorno: &str, stile: &Format) -> Result<(), XlsxError> {
    match ExcelDateTime::parse_from_str(giorno) {
        Ok(d) => ws.write_datetime_with_format(r, c, &d, stile).map(|_| ()),
        Err(_) => ws.write_string(r, c, giorno).map(|_| ()),
    }
}

fn euro(cent: i64) -> f64 {
    cent as f64 / 100.0
}

/// Una colonna per campo personalizzato, dopo le colonne fisse; numeri e date restano numeri e date di Excel.
fn intestazioni_campi(ws: &mut Worksheet, prima: u16, campi: &[Campo], stile: &Format) -> Result<(), XlsxError> {
    for (i, c) in campi.iter().enumerate() {
        ws.write_string_with_format(0, prima + i as u16, &c.nome, stile)?;
        ws.set_column_width(prima + i as u16, (c.nome.chars().count() as f64 + 2.0).clamp(10.0, 30.0))?;
    }
    Ok(())
}

fn valori_campi(ws: &mut Worksheet, r: u32, prima: u16, campi: &[Campo], valori: &Valori, s: &Stili) -> Result<(), XlsxError> {
    for (i, c) in campi.iter().enumerate() {
        let col = prima + i as u16;
        let Some(v) = valori.get(&c.id).filter(|v| !v.is_empty()) else { continue };
        match c.tipo {
            TipoCampo::Numero => match v.parse::<f64>() {
                Ok(n) => ws.write_number(r, col, n).map(|_| ())?,
                Err(_) => ws.write_string(r, col, v).map(|_| ())?,
            },
            TipoCampo::Data => data(ws, r, col, v, &s.data)?,
            TipoCampo::SiNo => ws.write_string(r, col, if v == "1" { "Sì" } else { "No" }).map(|_| ())?,
            TipoCampo::Testo | TipoCampo::Scelta => ws.write_string(r, col, v).map(|_| ())?,
        }
    }
    Ok(())
}

fn intestazioni(ws: &mut Worksheet, r: u32, nomi: &[(&str, f64)], stile: &Format) -> Result<(), XlsxError> {
    for (c, (nome, larghezza)) in nomi.iter().enumerate() {
        ws.write_string_with_format(r, c as u16, *nome, stile)?;
        ws.set_column_width(c as u16, *larghezza)?;
    }
    Ok(())
}

/// Il giorno locale di un istante UTC salvato nel database (2026-12-18T09:30:00Z → 2026-12-18).
fn giorno_locale(istante: &str) -> String {
    DateTime::parse_from_rfc3339(istante).map(|d| d.with_timezone(&Local).format("%Y-%m-%d").to_string()).unwrap_or_default()
}

/// Salva il file con un nome che non esiste ancora nella cartella.
pub fn salva(libro: &mut Workbook, cartella: &Path, nome: &str) -> Risultato<PathBuf> {
    let base: String = nome.chars().map(|c| if r#"\/:*?"<>|"#.contains(c) || c.is_control() { '-' } else { c }).collect();
    std::fs::create_dir_all(cartella)?;
    let mut percorso = cartella.join(format!("{base}.xlsx"));
    let mut n = 2;
    while percorso.exists() {
        percorso = cartella.join(format!("{base} ({n}).xlsx"));
        n += 1;
    }
    libro.save(&percorso).map_err(errore)?;
    Ok(percorso)
}

/* ------------------------------------------------------------------ Riepilogo mensile */

/// Un blocco per dentista: una riga per voce (codice, paziente e data solo sulla prima), poi il totale.
pub fn riepilogo(r: &RiepilogoMensile, laboratorio: &str) -> Risultato<Workbook> {
    scrivi_riepilogo(r, laboratorio).map_err(errore)
}

fn scrivi_riepilogo(r: &RiepilogoMensile, laboratorio: &str) -> Result<Workbook, XlsxError> {
    let s = Stili::new();
    let prezzi = r.totale_cent.is_some();
    let mut libro = Workbook::new();
    let ws = libro.add_worksheet();
    ws.set_name("Riepilogo")?;
    ws.set_print_fit_to_pages(1, 0);
    // Nell'intestazione di stampa "&" è un comando di Excel: nel nome del laboratorio va raddoppiata.
    ws.set_header(format!("&L{}&RRiepilogo di {}", laboratorio.replace('&', "&&"), nome_mese(r.anno, r.mese)));

    ws.write_string_with_format(0, 0, format!("Riepilogo di {}", nome_mese(r.anno, r.mese)), &s.titolo)?;
    let nota = if r.quante == 0 {
        "Nessuna lavorazione consegnata in questo mese.".to_string()
    } else {
        format!("{laboratorio} · lavorazioni consegnate nel mese, per dentista: {}", r.quante)
    };
    ws.write_string_with_format(1, 0, nota, &s.nota)?;

    let mut colonne = vec![("Consegnata", 12.0), ("Codice", 11.0), ("Paziente", 24.0), ("Lavoro", 42.0), ("Q.tà", 6.0)];
    if prezzi {
        colonne.push(("Prezzo", 13.0));
    }
    let mut riga = 3;
    for g in &r.gruppi {
        let titolo = match &g.dentista {
            Some(d) => format!("{d} · {}", g.cliente),
            None if g.privato => format!("{} (privato)", g.cliente),
            None => format!("{} (senza dentista indicato)", g.cliente),
        };
        ws.write_string_with_format(riga, 0, titolo, &s.gruppo)?;
        riga += 1;
        intestazioni(ws, riga, &colonne, &s.intestazione)?;
        riga += 1;
        for l in &g.lavori {
            data(ws, riga, 0, &l.consegnata_il, &s.data)?;
            ws.write_string(riga, 1, &l.codice)?;
            ws.write_string(riga, 2, l.paziente.as_deref().unwrap_or(""))?;
            if l.voci.is_empty() {
                ws.write_string(riga, 3, if l.rifacimento { "Rifacimento" } else { "Lavorazione" })?;
                riga += 1;
            }
            for (i, v) in l.voci.iter().enumerate() {
                let testo = if i == 0 && l.rifacimento { format!("{} (rifacimento)", v.descrizione) } else { v.descrizione.clone() };
                ws.write_string(riga, 3, testo)?;
                ws.write_number(riga, 4, v.quantita as f64)?;
                if let Some(p) = v.prezzo_cent {
                    ws.write_number_with_format(riga, 5, euro(p), &s.euro)?;
                }
                riga += 1;
            }
        }
        if let Some(t) = g.totale_cent {
            let chi = g.dentista.clone().unwrap_or_else(|| g.cliente.clone());
            for c in 0..5 {
                ws.write_string_with_format(riga, c, if c == 0 { format!("Totale {chi}") } else { String::new() }, &s.totale)?;
            }
            ws.write_number_with_format(riga, 5, euro(t), &s.totale_euro)?;
            riga += 1;
        }
        riga += 1;
    }
    if let Some(t) = r.totale_cent.filter(|_| r.quante > 0) {
        ws.write_string_with_format(riga, 0, "Totale del mese", &s.gruppo)?;
        ws.write_number_with_format(riga, 5, euro(t), &s.totale_euro)?;
    }
    Ok(libro)
}

/* ------------------------------------------------------------------ Elenco delle lavorazioni */

/// Le lavorazioni indicate, nell'ordine in cui le si vede nell'elenco.
pub fn lavorazioni(conn: &Connection, ids: &[String], vede_prezzi: bool) -> Risultato<Workbook> {
    let e = elenchi::elenchi(conn)?;
    let stati: HashMap<&str, &str> = e.stati.iter().map(|s| (s.id.as_str(), s.nome.as_str())).collect();
    let tipologie: HashMap<&str, &str> = e.tipologie.iter().map(|t| (t.id.as_str(), t.nome.as_str())).collect();
    let mut tutte: HashMap<String, lavorazioni::LavorazioneInElenco> =
        lavorazioni::elenco(conn, &FiltroLavorazioni::default(), vede_prezzi)?.into_iter().map(|l| (l.id.clone(), l)).collect();
    let righe: Vec<_> = ids.iter().filter_map(|id| tutte.remove(id)).collect();
    let campi = campi::da_esportare(conn, Entita::Lavorazione)?;
    let valori = if campi.is_empty() { Vec::new() } else { righe.iter().map(|l| campi::valori(conn, &l.id)).collect::<Risultato<Vec<_>>>()? };

    (|| -> Result<Workbook, XlsxError> {
        let s = Stili::new();
        let mut libro = Workbook::new();
        let ws = libro.add_worksheet();
        ws.set_name("Lavorazioni")?;
        let mut colonne = vec![
            ("Codice", 11.0),
            ("Ricevuta", 11.0),
            ("Consegna", 11.0),
            ("Ora", 6.0),
            ("Stato", 16.0),
            ("Cliente", 24.0),
            ("Dentista", 22.0),
            ("Paziente", 22.0),
            ("Lavoro", 44.0),
            ("Consegnata il", 13.0),
        ];
        if vede_prezzi {
            colonne.push(("Totale", 12.0));
        }
        intestazioni(ws, 0, &colonne, &s.intestazione)?;
        intestazioni_campi(ws, colonne.len() as u16, &campi, &s.intestazione)?;
        for (i, l) in righe.iter().enumerate() {
            let r = i as u32 + 1;
            ws.write_string(r, 0, &l.codice)?;
            data(ws, r, 1, &l.ricevuta_il, &s.data)?;
            data(ws, r, 2, &l.consegna_il, &s.data)?;
            ws.write_string(r, 3, l.consegna_ora.as_deref().unwrap_or(""))?;
            ws.write_string(r, 4, *stati.get(l.stato_id.as_str()).unwrap_or(&""))?;
            ws.write_string(r, 5, &l.cliente)?;
            ws.write_string(r, 6, l.dentista.as_deref().unwrap_or(""))?;
            ws.write_string(r, 7, l.paziente.as_deref().unwrap_or(""))?;
            let lavoro = l
                .voci
                .iter()
                .map(|v| {
                    let elementi = v.elementi.iter().map(u8::to_string).collect::<Vec<_>>().join(",");
                    let arcata = v.arcata.map(|a| match a {
                        lavorazioni::Arcata::Superiore => "upper",
                        lavorazioni::Arcata::Inferiore => "lower",
                        lavorazioni::Arcata::Entrambe => "both",
                    });
                    descrivi_voce(tipologie.get(v.tipologia_id.as_str()).copied().unwrap_or("Voce"), &elementi, arcata)
                })
                .collect::<Vec<_>>()
                .join("; ");
            ws.write_string(r, 8, if l.rifacimento { format!("{lavoro} (rifacimento)") } else { lavoro })?;
            if let Some(c) = &l.consegnata_il {
                data(ws, r, 9, &giorno_locale(c), &s.data)?;
            }
            if let Some(t) = l.totale_cent {
                ws.write_number_with_format(r, 10, euro(t), &s.euro)?;
            }
            if let Some(v) = valori.get(i) {
                valori_campi(ws, r, colonne.len() as u16, &campi, v, &s)?;
            }
        }
        ws.set_freeze_panes(1, 0)?;
        ws.autofilter(0, 0, righe.len() as u32, (colonne.len() + campi.len()) as u16 - 1)?;
        Ok(libro)
    })()
    .map_err(errore)
}

/* ------------------------------------------------------------------ Elenco dei clienti */

struct RigaCliente {
    id: String,
    nome: String,
    privato: bool,
    via: String,
    cap: String,
    citta: String,
    provincia: String,
    telefono: String,
    whatsapp: String,
    email: String,
    archiviato: bool,
    dentisti: String,
    etichette: String,
}

/// I clienti indicati, nell'ordine in cui li si vede nell'elenco (niente pazienti: restano nel programma).
pub fn clienti(conn: &Connection, ids: &[String]) -> Risultato<Workbook> {
    let mut righe = Vec::new();
    for id in ids {
        let riga = conn.query_row(
            "SELECT id, name, kind = 'private', street, zip, city, province, phone, whatsapp, email, archived_at IS NOT NULL,
                    (SELECT group_concat(trim(title || ' ' || first_name || ' ' || last_name), ', ') FROM
                       (SELECT title, first_name, last_name FROM client_contacts
                        WHERE client_id = c.id AND role = 'dentist' AND active = 1 ORDER BY last_name, first_name)),
                    (SELECT group_concat(name, ', ') FROM
                       (SELECT t.name FROM client_tags ct JOIN tags t ON t.id = ct.tag_id WHERE ct.client_id = c.id ORDER BY t.name))
             FROM clients c WHERE id = ?1",
            [id],
            |r| {
                Ok(RigaCliente {
                    id: r.get(0)?,
                    nome: r.get(1)?,
                    privato: r.get(2)?,
                    via: r.get(3)?,
                    cap: r.get(4)?,
                    citta: r.get(5)?,
                    provincia: r.get(6)?,
                    telefono: r.get(7)?,
                    whatsapp: r.get(8)?,
                    email: r.get(9)?,
                    archiviato: r.get(10)?,
                    dentisti: r.get::<_, Option<String>>(11)?.unwrap_or_default(),
                    etichette: r.get::<_, Option<String>>(12)?.unwrap_or_default(),
                })
            },
        );
        match riga {
            Ok(x) => righe.push(x),
            Err(rusqlite::Error::QueryReturnedNoRows) => {}
            Err(e) => return Err(e.into()),
        }
    }
    let campi = campi::da_esportare(conn, Entita::Cliente)?;
    let valori = if campi.is_empty() { Vec::new() } else { righe.iter().map(|c| campi::valori(conn, &c.id)).collect::<Risultato<Vec<_>>>()? };
    (|| -> Result<Workbook, XlsxError> {
        let s = Stili::new();
        let mut libro = Workbook::new();
        let ws = libro.add_worksheet();
        ws.set_name("Clienti")?;
        let colonne = [
            ("Nome", 30.0),
            ("Tipo", 9.0),
            ("Via", 26.0),
            ("CAP", 7.0),
            ("Città", 18.0),
            ("Prov.", 6.0),
            ("Telefono", 15.0),
            ("WhatsApp", 15.0),
            ("Email", 26.0),
            ("Dentisti", 34.0),
            ("Etichette", 20.0),
            ("Archiviato", 10.0),
        ];
        intestazioni(ws, 0, &colonne, &s.intestazione)?;
        intestazioni_campi(ws, colonne.len() as u16, &campi, &s.intestazione)?;
        for (i, c) in righe.iter().enumerate() {
            let r = i as u32 + 1;
            let fissi = [
                c.nome.as_str(),
                if c.privato { "Privato" } else { "Studio" },
                &c.via,
                &c.cap,
                &c.citta,
                &c.provincia,
                &c.telefono,
                &c.whatsapp,
                &c.email,
                &c.dentisti,
                &c.etichette,
                if c.archiviato { "Sì" } else { "" },
            ];
            for (col, v) in fissi.iter().enumerate() {
                ws.write_string(r, col as u16, *v)?;
            }
            if let Some(v) = valori.get(i) {
                valori_campi(ws, r, colonne.len() as u16, &campi, v, &s)?;
            }
        }
        ws.set_freeze_panes(1, 0)?;
        ws.autofilter(0, 0, righe.len() as u32, (colonne.len() + campi.len()) as u16 - 1)?;
        Ok(libro)
    })()
    .map_err(errore)
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;
    use crate::services::clienti::test::sessioni;
    use crate::services::lavorazioni::test::{lavoro, studio};
    use crate::services::riepiloghi::{mensile, test::consegna};

    #[test]
    fn file_excel_con_nome_mai_sovrascritto() {
        let conn = in_memoria();
        let (titolare, _) = sessioni(&conn);
        let (c, k) = studio(&conn, &titolare, "Studio Rossi");
        let l = lavorazioni::salva(&conn, None, &lavoro(&c, Some(&k)), &titolare).unwrap();
        consegna(&conn, &titolare, &l, "2026-11-20T10:00:00Z");

        let cartella = std::env::temp_dir().join(format!("gestionale-prova-esporta-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&cartella);
        let r = mensile(&conn, 2026, 11, true).unwrap();
        let primo = salva(&mut riepilogo(&r, "Laboratorio Prova").unwrap(), &cartella, "Riepilogo novembre 2026").unwrap();
        let secondo = salva(&mut riepilogo(&r, "Laboratorio Prova").unwrap(), &cartella, "Riepilogo novembre 2026").unwrap();
        assert_eq!(primo.file_name().unwrap(), "Riepilogo novembre 2026.xlsx");
        assert_eq!(secondo.file_name().unwrap(), "Riepilogo novembre 2026 (2).xlsx");
        // Un file .xlsx è un archivio zip.
        assert_eq!(&std::fs::read(&primo).unwrap()[..2], b"PK");

        // Con un campo personalizzato compilato si aggiunge una colonna.
        let dati = campi::DatiCampo { entita: Some(Entita::Lavorazione), nome: "Numero d'ordine".into(), tipo: Some(TipoCampo::Numero), ..Default::default() };
        let numero = campi::salva_campo(&conn, None, &dati, &titolare).unwrap();
        campi::salva_valori(&conn, Entita::Lavorazione, &l.id, &HashMap::from([(numero.id.clone(), "12,5".to_string())])).unwrap();
        assert_eq!(campi::da_esportare(&conn, Entita::Lavorazione).unwrap().len(), 1);
        assert!(campi::da_esportare(&conn, Entita::Cliente).unwrap().is_empty());

        let ids = vec![l.id.clone(), "inesistente".to_string()];
        let p = salva(&mut lavorazioni(&conn, &ids, false).unwrap(), &cartella, "Lavorazioni 18/12/2026").unwrap();
        assert_eq!(p.file_name().unwrap(), "Lavorazioni 18-12-2026.xlsx", "niente barre nel nome del file");
        let p = salva(&mut clienti(&conn, &[c.clone()]).unwrap(), &cartella, "Clienti").unwrap();
        assert!(p.exists());
        std::fs::remove_dir_all(&cartella).unwrap();
    }
}
