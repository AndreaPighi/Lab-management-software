//! Dati della modalità dimostrativa (docs §3.1): tutto inventato, ricreato ogni volta a partire dal
//! giorno corrente, così ci sono sempre lavori in ritardo, consegne di oggi e appuntamenti futuri.
//!
//! I dati si registrano con le stesse funzioni del programma: se una regola cambia, cambia anche qui.
//! Solo le date passate si correggono a mano, perché il programma registra sempre l'istante attuale.

use std::collections::HashMap;

use chrono::{Datelike, Duration, Local, NaiveDate, NaiveDateTime, SecondsFormat, TimeZone, Utc, Weekday};
use rusqlite::{Connection, params};

use super::accesso::{self, DatiProfilo, Ruolo, Sessione};
use super::agenda::{self, DatiImpegno};
use super::attivita::{self, DatiAttivita};
use super::campi::{self, DatiCampo, Entita, TipoCampo};
use super::clienti::{self, Canale, DatiCliente, DatiComunicazione, DatiContatto, RuoloContatto, TipoCliente};
use super::elenchi::{self, DatiLaboratorioEsterno};
use super::impostazioni::{self, Laboratorio};
use super::lavorazioni::{self, Arcata, DatiCambioStato, DatiLavorazione, DatiMateriale, DatiVoce};
use super::listino;
use super::pazienti::DatiPaziente;
use crate::errore::Risultato;

/// Uguale per tutti i profili della dimostrazione, e scritto nella schermata di accesso.
pub const PIN: &str = "1234";

/// Una lavorazione di esempio. I giorni sono contati da oggi (negativi: passati).
struct Bozza {
    cliente: &'static str,
    dentista: &'static str,
    paziente: (&'static str, &'static str, &'static str),
    eta: i64,
    ricevuta: i64,
    consegna: i64,
    ora: Option<&'static str>,
    priorita: &'static str,
    descrizione: &'static str,
    voci: Vec<DatiVoce>,
    materiale: &'static [(&'static str, bool)],
    /// Giorno, stato e nota di ogni passaggio dopo la ricezione.
    passaggi: Vec<(i64, &'static str, &'static str)>,
}

impl Default for Bozza {
    fn default() -> Self {
        Bozza {
            cliente: "aurora",
            dentista: "",
            paziente: ("", "", ""),
            eta: 50,
            ricevuta: 0,
            consegna: 0,
            ora: None,
            priorita: "pr-normale",
            descrizione: "",
            voci: Vec::new(),
            materiale: &[("Impronta", false)],
            passaggi: Vec::new(),
        }
    }
}

fn denti(tipologia: &str, elementi: &[u8], materiale: &str, colore: &str, euro: i64) -> DatiVoce {
    DatiVoce {
        tipologia_id: tipologia.into(),
        elementi: elementi.to_vec(),
        materiale: materiale.into(),
        colore: colore.into(),
        prezzo_cent: Some(euro * 100),
        ..Default::default()
    }
}

fn arcata(tipologia: &str, arcata: Arcata, materiale: &str, colore: &str, euro: i64) -> DatiVoce {
    DatiVoce { arcata: Some(arcata), ..denti(tipologia, &[], materiale, colore, euro) }
}

/// Listino inventato, in euro: per elemento o per arcata.
const LISTINO: [(&str, i64); 20] = [
    ("tp-corona", 280),
    ("tp-ponte", 260),
    ("tp-faccetta", 260),
    ("tp-intarsio", 190),
    ("tp-perno", 70),
    ("tp-provvisorio", 45),
    ("tp-corona-imp", 340),
    ("tp-ponte-imp", 350),
    ("tp-abutment", 180),
    ("tp-toronto", 3200),
    ("tp-barra", 900),
    ("tp-totale", 475),
    ("tp-parziale", 420),
    ("tp-scheletrato", 480),
    ("tp-mascherina", 110),
    ("tp-contenzione", 110),
    ("tp-bite", 150),
    ("tp-paradenti", 90),
    ("tp-riparazione", 70),
    ("tp-ribasatura", 50),
];

/// Il giorno a `n` giorni da oggi, spostato fuori dal fine settimana (indietro se passato, avanti se futuro).
fn feriale(oggi: NaiveDate, n: i64) -> NaiveDate {
    let mut d = oggi + Duration::days(n);
    while n != 0 && matches!(d.weekday(), Weekday::Sat | Weekday::Sun) {
        d += Duration::days(n.signum());
    }
    d
}

fn iso(d: NaiveDate) -> String {
    d.format("%Y-%m-%d").to_string()
}

fn alle(d: NaiveDate, ore: u32, minuti: u32) -> NaiveDateTime {
    d.and_hms_opt(ore, minuti, 0).unwrap_or_default()
}

/// L'istante UTC di un'ora locale, mai nel futuro.
fn istante(quando: NaiveDateTime) -> String {
    let adesso = Utc::now();
    let utc = Local.from_local_datetime(&quando).earliest().map_or(adesso, |d| d.with_timezone(&Utc));
    utc.min(adesso).to_rfc3339_opts(SecondsFormat::Secs, true)
}

type Ids = HashMap<&'static str, String>;

/// Quello che serve per registrare i lavori: chi lavora, i clienti, i dentisti e gli elenchi preparati prima.
struct Scena<'a> {
    conn: &'a Connection,
    oggi: NaiveDate,
    titolare: Sessione,
    segretario: Sessione,
    clienti: Ids,
    dentisti: Ids,
    laboratorio_esterno: String,
    campo_ritenzione: String,
}

/// Riempie un database vuoto e restituisce la sessione del titolare, già dentro.
pub fn prepara(conn: &Connection, oggi: NaiveDate) -> Risultato<Sessione> {
    // Dati da buttare: senza attendere il disco a ogni scrittura si riempie il database in un attimo.
    conn.pragma_update(None, "synchronous", "OFF")?;
    let titolare = profilo(conn, "Christian", "Titolare · odontotecnico", Ruolo::Titolare, "teal", true)?;
    let segretario = profilo(conn, "Segretario", "Segreteria · accettazione, agenda e consegne", Ruolo::Segreteria, "amber", false)?;
    let t = &titolare;
    let laboratorio = Laboratorio {
        nome: "Laboratorio Odontotecnico Christian".into(),
        indirizzo: "Via di Esempio 1, 24100 Bergamo".into(),
        telefono: "035 555 0100".into(),
        partita_iva: "00000000000".into(),
        ..Default::default()
    };
    impostazioni::scrivi_laboratorio(conn, &laboratorio, Some(&t.utente.id))?;
    let ritenzione = DatiCampo {
        entita: Some(Entita::Lavorazione),
        nome: "Ritenzione".into(),
        tipo: Some(TipoCampo::Scelta),
        opzioni: vec!["Avvitata".into(), "Cementata".into()],
        categorie: vec!["cat-impianti".into()],
        attivo: Some(true),
    };
    let campo_ritenzione = campi::salva_campo(conn, None, &ritenzione, t)?.id;
    let esterno = DatiLaboratorioEsterno { nome: "Laboratorio Esterno Alfa".into(), telefono: "035 555 0199".into(), ..Default::default() };
    let laboratorio_esterno = elenchi::salva_laboratorio_esterno(conn, None, &esterno, t)?.id;
    let clienti = registra_clienti(conn, t)?;
    let dentisti = registra_dentisti(conn, &clienti, t)?;
    for (tipologia, euro) in LISTINO {
        conn.execute("UPDATE job_types SET price_cents = ?2 WHERE id = ?1", params![tipologia, euro * 100])?;
    }
    // Uno studio ha un prezzo concordato per i bite.
    listino::salva_prezzo_cliente(conn, &clienti["aurora"], "tp-bite", Some(13_000), t)?;
    let scena = Scena { conn, oggi, titolare, segretario, clienti, dentisti, laboratorio_esterno, campo_ritenzione };

    let mut bozze = lavori_recenti();
    bozze.extend(lavori_dei_mesi_prima());
    bozze.sort_by_key(|b| b.ricevuta);
    let mut lavori = Ids::new();
    for b in &bozze {
        lavori.insert(b.paziente.1, scena.registra(b)?);
    }
    // La corona di Anna Russo, già consegnata, torna indietro per il colore.
    let tre_giorni_fa = feriale(oggi, -3);
    let rifatta = lavorazioni::crea_rifacimento(conn, &lavori["Russo"], "Colore", true, &iso(feriale(oggi, 2)), &scena.titolare, tre_giorni_fa)?;
    scena.cambia(&rifatta.id, "st-lavorazione", "", &scena.titolare)?;
    retrodata(conn, &rifatta.id, &[alle(tre_giorni_fa, 9, 10), alle(tre_giorni_fa, 10, 20)])?;

    scena.agenda_e_attivita(&lavori)?;
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    Ok(scena.titolare)
}

fn profilo(conn: &Connection, nome: &str, qualifica: &str, ruolo: Ruolo, tono: &str, persona: bool) -> Risultato<Sessione> {
    let dati = DatiProfilo { nome: nome.into(), qualifica: qualifica.into(), ruolo, tono: tono.into(), persona, attivo: true, senza_pin: false };
    let p = accesso::crea_profilo(conn, &dati, PIN, None)?;
    accesso::sessione(conn, &p.id)
}

/* ------------------------------------------------------------------ Clienti e dentisti */

fn registra_clienti(conn: &Connection, t: &Sessione) -> Risultato<Ids> {
    let studio = |nome: &str, via: &str, cap: &str, citta: &str, provincia: &str, telefono: &str| DatiCliente {
        tipo: Some(TipoCliente::Studio),
        nome: nome.into(),
        via: via.into(),
        cap: cap.into(),
        citta: citta.into(),
        provincia: provincia.into(),
        telefono: telefono.into(),
        ..Default::default()
    };
    let mut aurora = studio("Studio Dentistico Aurora", "Via dei Mille 12", "24122", "Bergamo", "BG", "035 555 0142");
    aurora.email = "segreteria@studio-aurora.example".into();
    aurora.da_ricordare = "Consegnare solo al mattino: il venerdì lo studio chiude alle 13:00.".into();
    aurora.condizioni = "Fattura mensile per dentista. Pagamento a 30 giorni.".into();
    let mut lumen = studio("Clinica Dentale Lumen", "Corso Italia 45", "25121", "Brescia", "BS", "030 555 0178");
    lumen.email = "info@clinica-lumen.example".into();
    lumen.etichette = vec!["Catena".into()];
    lumen.da_ricordare = "Chiedere sempre la foto del colore prima della ceramica.".into();
    lumen.condizioni = "Fattura mensile per dentista. Bonifico a fine mese.".into();
    let mut riva = studio("Studio Dentale Riva", "Via Roma 88", "26100", "Cremona", "CR", "0372 555 044");
    riva.da_ricordare = "Parcheggio sul retro, citofono «Studio».".into();
    let mut moretti = studio("Giovanni Moretti", "Via Manzoni 21", "24121", "Bergamo", "BG", "338 555 0101");
    moretti.tipo = Some(TipoCliente::Privato);

    [
        ("aurora", aurora),
        ("lumen", lumen),
        ("pontevecchio", studio("Studio Odontoiatrico Ponte Vecchio", "Piazza Garibaldi 3", "26900", "Lodi", "LO", "0371 555 019")),
        ("riva", riva),
        ("galilei", studio("Studio Medico Dentistico Galilei", "Viale Galilei 7", "20900", "Monza", "MB", "039 555 0123")),
        ("moretti", moretti),
    ]
    .into_iter()
    .map(|(chiave, dati)| Ok((chiave, clienti::salva(conn, None, &dati, t)?.id)))
    .collect()
}

fn registra_dentisti(conn: &Connection, clienti: &Ids, t: &Sessione) -> Risultato<Ids> {
    use RuoloContatto::{Dentista, Segreteria};
    [
        ("ferri", "aurora", Dentista, "Dott.", "Luca", "Ferri", "333 555 0201"),
        ("marchetti", "aurora", Dentista, "Dott.ssa", "Giulia", "Marchetti", "333 555 0202"),
        ("sara", "aurora", Segreteria, "", "Sara", "Bassi", "035 555 0142"),
        ("rinaldi", "lumen", Dentista, "Dott.", "Paolo", "Rinaldi", "340 555 0301"),
        ("colombo", "lumen", Dentista, "Dott.ssa", "Chiara", "Colombo", "340 555 0302"),
        ("galli", "lumen", Dentista, "Dott.", "Andrea", "Galli", "340 555 0303"),
        ("marta", "lumen", Segreteria, "", "Marta", "Pace", "030 555 0178"),
        ("testa", "pontevecchio", Dentista, "Dott.", "Marco", "Testa", "347 555 0401"),
        ("riva", "riva", Dentista, "Dott.ssa", "Elena", "Riva", "348 555 0501"),
        ("neri", "riva", Dentista, "Dott.", "Fabio", "Neri", "348 555 0502"),
        ("villa", "galilei", Dentista, "Dott.", "Stefano", "Villa", "349 555 0601"),
    ]
    .into_iter()
    .map(|(chiave, cliente, ruolo, titolo, nome, cognome, telefono)| {
        let dati = DatiContatto {
            ruolo,
            titolo: titolo.into(),
            nome: nome.into(),
            cognome: cognome.into(),
            telefono: telefono.into(),
            whatsapp: String::new(),
            email: String::new(),
            note: String::new(),
            attivo: true,
        };
        Ok((chiave, clienti::salva_contatto(conn, None, &clienti[cliente], &dati, t)?.id))
    })
    .collect()
}

/* ------------------------------------------------------------------ Lavorazioni */

/// Passaggi di un lavoro consegnato: iniziato il giorno dopo la ricezione, pronto il giorno prima della consegna.
fn fino_alla_consegna(ricevuta: i64, consegnata: i64) -> Vec<(i64, &'static str, &'static str)> {
    vec![(ricevuta + 1, "st-lavorazione", ""), (consegnata - 1, "st-pronta", ""), (consegnata, "st-consegnata", "")]
}

/// I lavori delle ultime settimane: ritardi, consegne di oggi, prove, sospensioni, un lavoro affidato all'esterno.
fn lavori_recenti() -> Vec<Bozza> {
    use Arcata::{Entrambe, Inferiore, Superiore};
    let iniziata = |giorno: i64| vec![(giorno, "st-lavorazione", "")];
    vec![
        Bozza {
            dentista: "ferri",
            paziente: ("Paolo", "Marini", "M"),
            eta: 63,
            ricevuta: -20,
            consegna: -13,
            voci: vec![denti("tp-corona", &[15], "Zirconia", "A3", 280)],
            passaggi: fino_alla_consegna(-20, -13),
            ..Default::default()
        },
        Bozza {
            cliente: "lumen",
            dentista: "rinaldi",
            paziente: ("Rita", "Ricci", "F"),
            eta: 41,
            ricevuta: -19,
            consegna: -11,
            voci: vec![denti("tp-faccetta", &[11, 21], "Disilicato di litio", "BL2", 520)],
            passaggi: fino_alla_consegna(-19, -11),
            ..Default::default()
        },
        Bozza {
            cliente: "lumen",
            dentista: "rinaldi",
            paziente: ("Franco", "Lombardi", "M"),
            eta: 71,
            ricevuta: -16,
            consegna: -2,
            descrizione: "Protesi totale superiore e inferiore.",
            voci: vec![arcata("tp-totale", Entrambe, "Resina", "A2", 950)],
            passaggi: vec![
                (-15, "st-lavorazione", ""),
                (-9, "st-prova", "Prova denti montati in cera"),
                (-6, "st-lavorazione", ""),
                (-3, "st-pronta", ""),
                (-2, "st-consegnata", ""),
            ],
            ..Default::default()
        },
        Bozza {
            dentista: "ferri",
            paziente: ("Anna", "Russo", "F"),
            eta: 46,
            ricevuta: -14,
            consegna: -4,
            voci: vec![denti("tp-corona-imp", &[36], "Zirconia", "A3", 320)],
            passaggi: fino_alla_consegna(-14, -5),
            ..Default::default()
        },
        Bozza {
            cliente: "riva",
            dentista: "riva",
            paziente: ("Roberto", "Greco", "M"),
            eta: 58,
            ricevuta: -13,
            consegna: -1,
            priorita: "pr-alta",
            descrizione: "Ponte di tre elementi da 14 a 16.",
            voci: vec![denti("tp-ponte", &[14, 15, 16], "Metallo-ceramica", "A3.5", 540)],
            materiale: &[("Impronta", false), ("Registrazione occlusale", false)],
            passaggi: vec![(-12, "st-lavorazione", ""), (-6, "st-prova", "Prova della struttura"), (-3, "st-lavorazione", "")],
            ..Default::default()
        },
        Bozza {
            cliente: "pontevecchio",
            dentista: "testa",
            paziente: ("Laura", "Fontana", "F"),
            eta: 39,
            ricevuta: -12,
            consegna: -3,
            voci: vec![denti("tp-faccetta", &[12, 11, 21, 22], "Disilicato di litio", "BL2", 1040)],
            passaggi: fino_alla_consegna(-12, -3),
            ..Default::default()
        },
        Bozza {
            cliente: "lumen",
            dentista: "colombo",
            paziente: ("Giuseppe", "Mancini", "M"),
            eta: 66,
            ricevuta: -11,
            consegna: 5,
            descrizione: "Scheletrato inferiore, affidato al laboratorio esterno.",
            voci: vec![arcata("tp-scheletrato", Inferiore, "Cromo-cobalto", "", 480)],
            materiale: &[("Modello", true), ("Impronta", false)],
            passaggi: vec![(-6, "st-esterno", "")],
            ..Default::default()
        },
        Bozza {
            dentista: "marchetti",
            paziente: ("Chiara", "Bruno", "F"),
            eta: 52,
            ricevuta: -10,
            ora: Some("12:00"),
            voci: vec![denti("tp-corona", &[26], "Zirconia", "A2", 280)],
            materiale: &[("Modello", true), ("Registrazione occlusale", false)],
            passaggi: vec![(-9, "st-lavorazione", ""), (-1, "st-pronta", "")],
            ..Default::default()
        },
        Bozza {
            cliente: "galilei",
            dentista: "villa",
            paziente: ("Stefano", "Barbieri", "M"),
            eta: 61,
            ricevuta: -1,
            ora: Some("17:00"),
            priorita: "pr-urgente",
            descrizione: "Riparazione e ribasatura della protesi totale superiore. Il paziente è senza protesi: urgente.",
            voci: vec![arcata("tp-riparazione", Superiore, "Resina", "", 70), arcata("tp-ribasatura", Superiore, "Resina", "", 50)],
            materiale: &[("Protesi esistente", true)],
            passaggi: iniziata(-1),
            ..Default::default()
        },
        Bozza {
            cliente: "lumen",
            dentista: "galli",
            paziente: ("Paola", "Santoro", "F"),
            eta: 44,
            ricevuta: -8,
            consegna: 3,
            descrizione: "Abutment personalizzato e corona su impianto in zona 11.",
            voci: vec![denti("tp-abutment", &[11], "Titanio", "", 180), denti("tp-corona-imp", &[11], "Zirconia", "A1", 340)],
            materiale: &[("Impronta", false), ("Componenti implantari", false), ("Fotografie", false)],
            passaggi: vec![(-7, "st-lavorazione", ""), (-1, "st-prova", "Prova estetica dal dentista")],
            ..Default::default()
        },
        Bozza {
            cliente: "riva",
            dentista: "neri",
            paziente: ("Davide", "Caruso", "M"),
            eta: 35,
            ricevuta: -7,
            consegna: 4,
            voci: vec![denti("tp-intarsio", &[46], "Disilicato di litio", "A3", 190)],
            passaggi: vec![(-6, "st-lavorazione", ""), (-3, "st-sospesa", "In attesa di conferma del colore dal dentista")],
            ..Default::default()
        },
        Bozza {
            cliente: "pontevecchio",
            dentista: "testa",
            paziente: ("Elisa", "Fabbri", "F"),
            eta: 29,
            ricevuta: -6,
            consegna: 1,
            voci: vec![arcata("tp-bite", Superiore, "Resina", "", 150)],
            materiale: &[("Modello", true)],
            passaggi: vec![(-5, "st-lavorazione", ""), (0, "st-pronta", "")],
            ..Default::default()
        },
        Bozza {
            dentista: "ferri",
            paziente: ("Matteo", "Gentile", "M"),
            eta: 48,
            ricevuta: -5,
            consegna: 2,
            descrizione: "Ponte su due impianti (34 e 36) con elemento intermedio 35.",
            voci: vec![denti("tp-ponte-imp", &[34, 35, 36], "Zirconia", "A3", 1050)],
            materiale: &[("Impronta", false), ("Componenti implantari", false)],
            passaggi: iniziata(-4),
            ..Default::default()
        },
        Bozza {
            cliente: "lumen",
            dentista: "rinaldi",
            paziente: ("Silvia", "Ferrara", "F"),
            eta: 57,
            ricevuta: -5,
            consegna: 6,
            descrizione: "Arcata completa superiore su 4 impianti.",
            voci: vec![arcata("tp-toronto", Superiore, "Titanio", "A2", 3200)],
            materiale: &[("Impronta", false), ("Registrazione occlusale", false), ("Componenti implantari", false)],
            passaggi: iniziata(-4),
            ..Default::default()
        },
        Bozza {
            cliente: "moretti",
            paziente: ("Giovanni", "Moretti", "M"),
            eta: 67,
            ricevuta: -4,
            consegna: 3,
            descrizione: "Riparazione protesi totale inferiore (cliente privato).",
            voci: vec![arcata("tp-riparazione", Inferiore, "Resina", "", 90)],
            materiale: &[("Protesi esistente", true)],
            ..Default::default()
        },
        Bozza {
            cliente: "riva",
            dentista: "riva",
            paziente: ("Alessandro", "Vitale", "M"),
            ricevuta: -3,
            consegna: 7,
            voci: vec![denti("tp-corona", &[47], "Metallo-ceramica", "A3.5", 250)],
            ..Default::default()
        },
        Bozza {
            dentista: "marchetti",
            paziente: ("Giorgia", "Pellegrini", "F"),
            eta: 33,
            ricevuta: -2,
            consegna: 8,
            voci: vec![arcata("tp-contenzione", Entrambe, "Resina", "", 220)],
            ..Default::default()
        },
        Bozza {
            cliente: "galilei",
            dentista: "villa",
            paziente: ("Lorenzo", "De Luca", "M"),
            eta: 42,
            ricevuta: -1,
            consegna: 5,
            priorita: "pr-alta",
            voci: vec![denti("tp-corona", &[21], "Disilicato di litio", "A1", 300)],
            ..Default::default()
        },
        Bozza {
            cliente: "pontevecchio",
            dentista: "testa",
            paziente: ("Federico", "Rizzi", "M"),
            eta: 55,
            consegna: 10,
            voci: vec![denti("tp-ponte", &[24, 25, 26], "Zirconia", "A2", 780)],
            materiale: &[("Impronta", false), ("Registrazione occlusale", false)],
            ..Default::default()
        },
    ]
}

/// Lavori consegnati nei mesi precedenti, per avere riepiloghi e statistiche non vuoti:
/// uno ogni quattro giorni, uno su sei consegnato in ritardo.
fn lavori_dei_mesi_prima() -> Vec<Bozza> {
    const CHI: [(&str, &str); 7] = [
        ("aurora", "ferri"),
        ("lumen", "rinaldi"),
        ("riva", "riva"),
        ("pontevecchio", "testa"),
        ("galilei", "villa"),
        ("lumen", "colombo"),
        ("aurora", "marchetti"),
    ];
    const PAZIENTI: [(&str, &str, &str); 24] = [
        ("Irene", "Gallo", "F"),
        ("Sergio", "Mariani", "M"),
        ("Valentina", "Marino", "F"),
        ("Ettore", "Sala", "M"),
        ("Nadia", "Conti", "F"),
        ("Ugo", "Monti", "M"),
        ("Carla", "Serra", "F"),
        ("Dario", "Longo", "M"),
        ("Emma", "Leone", "F"),
        ("Filippo", "Guerra", "M"),
        ("Gaia", "Parisi", "F"),
        ("Ivan", "Basile", "M"),
        ("Lidia", "Rota", "F"),
        ("Mauro", "Cattaneo", "M"),
        ("Noemi", "Villani", "F"),
        ("Oscar", "Ferro", "M"),
        ("Piera", "Donati", "F"),
        ("Renato", "Silvestri", "M"),
        ("Sofia", "Amato", "F"),
        ("Tullio", "Orlando", "M"),
        ("Vera", "Morelli", "F"),
        ("Walter", "Negri", "M"),
        ("Zoe", "Martini", "F"),
        ("Aldo", "Bianco", "M"),
    ];
    PAZIENTI
        .iter()
        .enumerate()
        .map(|(i, paziente)| {
            let consegnata = -24 - 4 * i as i64;
            let ricevuta = consegnata - 9;
            let (cliente, dentista) = CHI[i % CHI.len()];
            let voce = match i % 6 {
                0 => denti("tp-corona", &[16], "Zirconia", "A2", 280),
                1 => denti("tp-corona-imp", &[46], "Zirconia", "A3", 340),
                2 => arcata("tp-parziale", Arcata::Superiore, "Resina", "A3", 420),
                3 => denti("tp-faccetta", &[12, 11, 21, 22], "Disilicato di litio", "BL2", 1040),
                4 => arcata("tp-bite", Arcata::Superiore, "Resina", "", 150),
                _ => denti("tp-ponte", &[44, 45, 46], "Metallo-ceramica", "A3.5", 560),
            };
            Bozza {
                cliente,
                dentista,
                paziente: *paziente,
                eta: 28 + (i as i64 * 7) % 50,
                ricevuta,
                consegna: if i % 6 == 5 { consegnata - 3 } else { consegnata },
                voci: vec![voce],
                passaggi: fino_alla_consegna(ricevuta, consegnata),
                ..Default::default()
            }
        })
        .collect()
}

/// Mette le date giuste allo storico (un istante per riga, nell'ordine) e alla consegna.
fn retrodata(conn: &Connection, id: &str, quando: &[NaiveDateTime]) -> Risultato<()> {
    let mut st = conn.prepare("SELECT id FROM job_status_history WHERE job_id = ?1 ORDER BY rowid")?;
    let righe = st.query_map([id], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
    for (riga, q) in righe.iter().zip(quando) {
        conn.execute("UPDATE job_status_history SET changed_at = ?2 WHERE id = ?1", params![riga, istante(*q)])?;
    }
    if let (Some(primo), Some(ultimo)) = (quando.first(), quando.last()) {
        conn.execute(
            "UPDATE jobs SET created_at = ?2, updated_at = ?3, delivered_at = CASE WHEN delivered_at IS NULL THEN NULL ELSE ?3 END WHERE id = ?1",
            params![id, istante(*primo), istante(*ultimo)],
        )?;
    }
    Ok(())
}

impl Scena<'_> {
    fn cambia(&self, id: &str, stato: &str, nota: &str, chi: &Sessione) -> Risultato<()> {
        let sospesa = stato == "st-sospesa";
        let affidata = stato == "st-esterno";
        let dati = DatiCambioStato {
            stato_id: stato.into(),
            nota: if sospesa { String::new() } else { nota.into() },
            motivo: if sospesa { nota.into() } else { String::new() },
            sollecitare_il: sospesa.then(|| iso(self.oggi)),
            laboratorio_id: affidata.then(|| self.laboratorio_esterno.clone()),
            rientro_previsto: affidata.then(|| iso(feriale(self.oggi, 2))),
        };
        lavorazioni::cambia_stato(self.conn, id, &dati, chi, self.oggi).map(|_| ())
    }

    fn registra(&self, b: &Bozza) -> Risultato<String> {
        let (nome, cognome, sesso) = b.paziente;
        let ricevuta = feriale(self.oggi, b.ricevuta);
        let su_impianto = b.voci.iter().any(|v| v.tipologia_id.ends_with("-imp"));
        let dati = DatiLavorazione {
            cliente_id: self.clienti[b.cliente].clone(),
            prescrittore_id: self.dentisti.get(b.dentista).cloned(),
            nuovo_paziente: Some(DatiPaziente { nome: nome.into(), cognome: cognome.into(), sesso: Some(sesso.into()) }),
            eta_paziente: Some(b.eta),
            ricevuta_il: iso(ricevuta),
            consegna_il: iso(feriale(self.oggi, b.consegna).max(ricevuta)),
            consegna_ora: b.ora.map(String::from),
            priorita_id: Some(b.priorita.into()),
            descrizione: b.descrizione.into(),
            voci: b.voci.clone(),
            materiale: b
                .materiale
                .iter()
                .map(|(nome, da_restituire)| DatiMateriale { id: None, nome: (*nome).into(), da_restituire: *da_restituire })
                .collect(),
            campi: if su_impianto { HashMap::from([(self.campo_ritenzione.clone(), "Avvitata".into())]) } else { HashMap::new() },
            ..Default::default()
        };
        let id = lavorazioni::salva(self.conn, None, &dati, &self.titolare)?.id;
        let mut quando = vec![alle(ricevuta, 9, 10)];
        for (i, (giorno, stato, nota)) in b.passaggi.iter().enumerate() {
            let chi = if i % 3 == 2 { &self.segretario } else { &self.titolare };
            self.cambia(&id, stato, nota, chi)?;
            let q = alle(feriale(self.oggi, *giorno), 10 + i as u32, 20);
            quando.push(q.max(quando[i]));
        }
        retrodata(self.conn, &id, &quando)?;
        Ok(id)
    }

    /* -------------------------------------------------------------- Attività, agenda, comunicazioni */

    fn agenda_e_attivita(&self, lavori: &Ids) -> Risultato<()> {
        let t = &self.titolare;
        let giorno = |n: i64| Some(iso(feriale(self.oggi, n)));
        let cliente = |k: &str| self.clienti.get(k).cloned();
        let contatto = |k: &str| self.dentisti.get(k).cloned();
        let lavoro = |k: &str| lavori.get(k).cloned();
        let attivita = |tipo: &str, titolo: &str, scadenza: Option<String>| DatiAttivita {
            tipo_id: tipo.into(),
            titolo: titolo.into(),
            scadenza,
            ..Default::default()
        };

        // Solleciti e rientri dal laboratorio esterno li crea già il programma, insieme ai lavori.
        for d in [
            DatiAttivita {
                ora: Some("16:00".into()),
                cliente_id: cliente("riva"),
                contatto_id: contatto("neri"),
                note: "Ha chiamato stamattina: corona su impianto.".into(),
                ..attivita("ta-ritiro", "Ritiro nuovo lavoro", giorno(0))
            },
            DatiAttivita {
                ora: Some("11:00".into()),
                contatto_id: contatto("galli"),
                lavorazione_id: lavoro("Santoro"),
                ..attivita("ta-ritiro", "Ritiro rientro dalla prova", giorno(0))
            },
            DatiAttivita {
                cliente_id: cliente("pontevecchio"),
                contatto_id: contatto("testa"),
                ..attivita("ta-ritiro", "Ritiro nuovo lavoro", giorno(1))
            },
            DatiAttivita { lavorazione_id: lavoro("Mancini"), ..attivita("ta-tappa", "Ritirare lo scheletrato dal laboratorio esterno", giorno(2)) },
            DatiAttivita {
                lavorazione_id: lavoro("Gentile"),
                priorita_id: Some("pr-alta".into()),
                ..attivita("ta-ordine", "Ordinare i componenti implantari", giorno(-1))
            },
            DatiAttivita {
                cliente_id: cliente("lumen"),
                contatto_id: contatto("marta"),
                assegnata_a: Some(self.segretario.utente.id.clone()),
                ..attivita("ta-chiamata", "Chiamare la segreteria per gli orari delle feste", giorno(1))
            },
            attivita("ta-ordine", "Ordinare i dischi di zirconia", giorno(3)),
            attivita("ta-altro", "Aggiornare il listino prezzi per il nuovo anno", None),
        ] {
            attivita::salva(self.conn, None, &d, t)?;
        }
        // Un ritiro già fatto stamattina, con la lavorazione ancora da registrare.
        let fatto = DatiAttivita {
            ora: Some("09:00".into()),
            cliente_id: cliente("aurora"),
            contatto_id: contatto("marchetti"),
            ..attivita("ta-ritiro", "Ritiro nuovo lavoro", giorno(0))
        };
        let fatto = attivita::salva(self.conn, None, &fatto, t)?;
        attivita::completa(self.conn, &fatto.id, true, t)?;

        let impegno = |tipo: &str, titolo: &str, n: i64, dalle: (u32, u32), alle_: (u32, u32), cl: &str, k: &str, luogo: &str| {
            let ora = |(h, m)| alle(feriale(self.oggi, n), h, m).format("%Y-%m-%dT%H:%M").to_string();
            DatiImpegno {
                tipo_id: tipo.into(),
                titolo: titolo.into(),
                inizio: ora(dalle),
                fine: ora(alle_),
                cliente_id: cliente(cl),
                contatto_id: contatto(k),
                luogo: luogo.into(),
                ..Default::default()
            }
        };
        for d in [
            impegno("ti-dentista", "Dott. Ferri – valutazione caso implantare", 0, (15, 0), (15, 45), "aurora", "ferri", "Studio Dentistico Aurora"),
            impegno("ti-paziente", "G. Moretti – prova protesi riparata", 1, (10, 0), (10, 30), "moretti", "", "In laboratorio"),
            impegno("ti-dentista", "Dott.ssa Colombo – scelta colore", 1, (14, 0), (15, 0), "lumen", "colombo", "Clinica Dentale Lumen"),
            impegno("ti-personale", "Commercialista", 2, (17, 30), (18, 30), "", "", ""),
            impegno("ti-dentista", "Dott. Testa – nuovo caso estetico", 6, (11, 0), (12, 0), "pontevecchio", "testa", ""),
        ] {
            agenda::salva(self.conn, None, &d, t)?;
        }

        for (c, k, canale, l, n, testo) in [
            ("aurora", "marchetti", Canale::Whatsapp, "", 0, "C'è un lavoro da ritirare, passare in mattinata."),
            ("lumen", "colombo", Canale::Whatsapp, "", -1, "Inviata la foto del colore: ok per procedere dopo la prova."),
            ("aurora", "ferri", Canale::Telefono, "Gentile", -2, "Chiede se è possibile anticipare la consegna del ponte su impianti."),
            ("riva", "neri", Canale::Telefono, "Caruso", -3, "Il paziente deve riconfermare il colore: lavoro sospeso."),
            ("galilei", "villa", Canale::Telefono, "Barbieri", -1, "Urgente: il paziente è senza protesi, serve entro le 17."),
        ] {
            let dati = DatiComunicazione { contatto_id: contatto(k), canale, quando: None, testo: testo.into(), lavorazione_id: lavoro(l) };
            clienti::registra_comunicazione(self.conn, &self.clienti[c], &dati, t, alle(feriale(self.oggi, n), 8, 5))?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::db::in_memoria;

    /// Funziona in qualunque giorno si apra: fine settimana, capodanno, primo del mese, anno bisestile.
    #[test]
    fn dati_inventati_in_qualsiasi_giorno() {
        for giorno in ["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-11-01", "2026-03-01", "2024-02-29", "2026-01-01"] {
            let oggi = NaiveDate::parse_from_str(giorno, "%Y-%m-%d").unwrap();
            let conn = in_memoria();
            let s = prepara(&conn, oggi).unwrap_or_else(|e| panic!("{giorno}: {e}"));
            assert!(s.permessi.impostazioni);
            let conta = |sql: &str| conn.query_row(&sql.replace("OGGI", &format!("'{giorno}'")), [], |r| r.get::<_, i64>(0)).unwrap();
            let aperte = "SELECT count(*) FROM jobs j JOIN job_statuses s ON s.id = j.status_id WHERE s.phase NOT IN ('delivered', 'cancelled')";
            assert_eq!(conta("SELECT count(*) FROM jobs"), 44);
            assert!(conta(&format!("{aperte} AND j.due_on < OGGI")) >= 1, "{giorno}: nessun ritardo");
            assert!(conta(&format!("{aperte} AND j.due_on = OGGI")) >= 2, "{giorno}: nessuna consegna oggi");
            assert_eq!(conta("SELECT count(*) FROM jobs WHERE status_id = 'st-consegnata' AND delivered_at IS NULL"), 0);
            assert_eq!(conta("SELECT count(*) FROM jobs WHERE remake_of_id IS NOT NULL"), 1);
            assert_eq!(conta("SELECT count(*) FROM tasks WHERE origin IS NOT NULL"), 2);
            assert_eq!(conta("SELECT count(*) FROM job_status_history WHERE changed_at > strftime('%Y-%m-%dT%H:%M:%SZ', 'now')"), 0);
        }
    }
}
