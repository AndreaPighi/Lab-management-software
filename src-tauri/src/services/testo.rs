//! Pulizia dei testi inseriti e confronto dei nomi (ricerca, avviso dei doppioni).

use crate::errore::{Errore, Risultato};

/// Spazi in eccesso tolti, una sola riga, lunghezza massima controllata.
pub fn riga(valore: &str, massimo: usize, codice: &'static str, nome: &str) -> Risultato<String> {
    let v = valore.split_whitespace().collect::<Vec<_>>().join(" ");
    if v.chars().count() > massimo {
        return Err(Errore::dominio(codice, format!("{nome}: al massimo {massimo} caratteri.")));
    }
    Ok(v)
}

/// Testo su più righe (note): si tengono gli a capo, si tolgono gli spazi in eccesso a inizio e fine.
pub fn paragrafo(valore: &str, massimo: usize, codice: &'static str, nome: &str) -> Risultato<String> {
    let righe: Vec<String> = valore.lines().map(|r| r.split_whitespace().collect::<Vec<_>>().join(" ")).collect();
    let v = righe.join("\n").trim().to_string();
    if v.chars().count() > massimo {
        return Err(Errore::dominio(codice, format!("{nome}: al massimo {massimo} caratteri.")));
    }
    Ok(v)
}

pub fn telefono(valore: &str, codice: &'static str, nome: &str) -> Risultato<String> {
    let v = riga(valore, 25, codice, nome)?;
    if !v.chars().all(|c| c.is_ascii_digit() || " +/.-()".contains(c)) {
        return Err(Errore::dominio(codice, format!("{nome}: usa solo numeri, spazi e il segno +.")));
    }
    Ok(v)
}

pub fn email(valore: &str, codice: &'static str) -> Risultato<String> {
    let v = riga(valore, 100, codice, "Email")?.replace(' ', "");
    if !v.is_empty() && !(v.contains('@') && v.contains('.')) {
        return Err(Errore::dominio(codice, "L'indirizzo email non sembra corretto."));
    }
    Ok(v)
}

fn senza_accento(c: char) -> char {
    match c {
        'à' | 'á' | 'â' | 'ä' | 'ã' | 'å' => 'a',
        'è' | 'é' | 'ê' | 'ë' => 'e',
        'ì' | 'í' | 'î' | 'ï' => 'i',
        'ò' | 'ó' | 'ô' | 'ö' | 'õ' => 'o',
        'ù' | 'ú' | 'û' | 'ü' => 'u',
        'ç' => 'c',
        'ñ' => 'n',
        altro => altro,
    }
}

/// "Studio Dentistico D'Angelo" → "studio dentistico d angelo"
pub fn normalizza(valore: &str) -> String {
    let v: String = valore
        .to_lowercase()
        .chars()
        .map(senza_accento)
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect();
    v.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Parole che non distinguono un cliente da un altro.
const PAROLE_COMUNI: &[&str] = &[
    "studio", "studi", "dentistico", "dentistica", "dentistici", "odontoiatrico", "odontoiatrica", "odontoiatria",
    "odontoiatri", "dentista", "dentisti", "dott", "dottssa", "dottor", "dottore", "dottoressa", "dr", "dssa", "del",
    "della", "dello", "dei", "degli", "delle", "di", "da", "e", "ed", "il", "lo", "la", "i", "gli", "le", "srl", "srls",
    "sas", "snc", "spa", "stp", "centro", "clinica", "ambulatorio", "poliambulatorio", "medico", "medica", "associato",
    "associati", "sig", "sigra",
];

fn parole_chiave(valore: &str) -> Vec<String> {
    let mut p: Vec<String> = normalizza(valore)
        .split(' ')
        .filter(|w| w.len() > 1 && !PAROLE_COMUNI.contains(w))
        .map(String::from)
        .collect();
    p.sort();
    p.dedup();
    p
}

/// Distanza di modifica (Levenshtein): quante lettere cambiare per passare da una parola all'altra.
pub fn distanza(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut riga: Vec<usize> = (0..=b.len()).collect();
    for (i, ca) in a.chars().enumerate() {
        let mut precedente = riga[0];
        riga[0] = i + 1;
        for (j, cb) in b.iter().enumerate() {
            let sopra = riga[j + 1];
            riga[j + 1] = (precedente + usize::from(ca != *cb)).min(riga[j] + 1).min(sopra + 1);
            precedente = sopra;
        }
    }
    riga[b.len()]
}

fn simili_parole(a: &[String], b: &[String]) -> bool {
    if a.is_empty() || b.is_empty() {
        return false;
    }
    // Stesse parole, oppure tutte le parole di uno compaiono nell'altro ("Rossi" e "Rossi e Bianchi").
    if a.iter().all(|w| b.contains(w)) || b.iter().all(|w| a.contains(w)) {
        return true;
    }
    // Errori di battitura ("Bianchi" / "Bianci").
    let (ja, jb) = (a.join(" "), b.join(" "));
    let soglia = if ja.len().max(jb.len()) >= 8 { 2 } else { 1 };
    distanza(&ja, &jb) <= soglia
}

/// Due nomi di cliente probabilmente uguali ("Studio Dentistico Rossi" e "Studio Rossi").
pub fn nomi_cliente_simili(a: &str, b: &str) -> bool {
    let (pa, pb) = (parole_chiave(a), parole_chiave(b));
    if pa.is_empty() || pb.is_empty() {
        return normalizza(a) == normalizza(b);
    }
    simili_parole(&pa, &pb)
}

/// Due pazienti probabilmente uguali (anche con nome e cognome invertiti).
pub fn nomi_persona_simili(a: &str, b: &str) -> bool {
    let parole = |s: &str| {
        let mut p: Vec<String> = normalizza(s).split(' ').filter(|w| !w.is_empty()).map(String::from).collect();
        p.sort();
        p
    };
    let (pa, pb) = (parole(a), parole(b));
    if pa.len() < 2 || pb.len() < 2 {
        return pa == pb && !pa.is_empty();
    }
    pa == pb || distanza(&pa.join(" "), &pb.join(" ")) <= 1
}

#[cfg(test)]
mod test {
    use super::*;

    #[test]
    fn normalizzazione() {
        assert_eq!(normalizza("  Studio  Dentistico D'Angelo "), "studio dentistico d angelo");
        assert_eq!(normalizza("Società Odontoiatrica Città"), "societa odontoiatrica citta");
    }

    #[test]
    fn clienti_simili() {
        assert!(nomi_cliente_simili("Studio Dentistico Rossi", "Studio Rossi"));
        assert!(nomi_cliente_simili("Studio Rossi", "Dott. Rossi & Bianchi"));
        assert!(nomi_cliente_simili("Studio Bianchi", "Studio Bianci"));
        assert!(nomi_cliente_simili("Clinica Sorriso srl", "Sorriso"));
        assert!(!nomi_cliente_simili("Studio Rossi", "Studio Verdi"));
        assert!(!nomi_cliente_simili("Studio Dentistico Rossi", "Studio Dentistico Russo Ferri"));
    }

    #[test]
    fn persone_simili() {
        assert!(nomi_persona_simili("Mario Rossi", "Rossi Mario"));
        assert!(nomi_persona_simili("Mario Rossi", "Maria Rossi"));
        assert!(!nomi_persona_simili("Mario Rossi", "Mario Bianchi"));
        assert!(!nomi_persona_simili("Rossi", "Mario Rossi"));
    }

    #[test]
    fn controlli_dei_campi() {
        assert_eq!(telefono(" 051  123 4567 ", "T", "Telefono").unwrap(), "051 123 4567");
        assert!(telefono("051-abc", "T", "Telefono").is_err());
        assert!(email("studio.rossi", "E").is_err());
        assert_eq!(paragrafo("  prima riga  \n   seconda   ", 100, "N", "Note").unwrap(), "prima riga\nseconda");
    }
}
