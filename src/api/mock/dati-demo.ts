/**
 * DATI DI ESEMPIO INVENTATI – usati solo dal prototipo e dalla modalità dimostrativa.
 * Nomi di studi, dentisti e pazienti sono di fantasia. Le date sono calcolate
 * a partire dal giorno corrente, così il prototipo è sempre "attuale".
 * Non vengono mai scritti nel database reale.
 */
import { addDays, format, setHours, setMinutes } from 'date-fns'
import { aISO, eLavorativo, oggi, traGiorni } from '../../lib/dates'
import type {
  Attivita,
  CategoriaLavorazione,
  Cliente,
  Comunicazione,
  Contatto,
  Impegno,
  Lavorazione,
  Paziente,
  Permessi,
  Priorita,
  Ruolo,
  StatoLavorazione,
  TipoAttivita,
  TipoImpegno,
  TipologiaLavorazione,
  Utente,
  VoceLavorazione,
} from '../types'

export const stati: StatoLavorazione[] = [
  { id: 's-ricevuta', nome: 'Ricevuta', fase: 'da_iniziare', tono: 'slate', ordine: 1 },
  { id: 's-lavorazione', nome: 'In lavorazione', fase: 'in_corso', tono: 'blue', ordine: 2 },
  { id: 's-prova', nome: 'In prova', fase: 'in_prova', tono: 'violet', ordine: 3 },
  { id: 's-esterno', nome: 'Presso lab. esterno', fase: 'esterna', tono: 'amber', ordine: 4 },
  { id: 's-pronta', nome: 'Pronta', fase: 'pronta', tono: 'teal', ordine: 5 },
  { id: 's-consegnata', nome: 'Consegnata', fase: 'consegnata', tono: 'green', ordine: 6 },
  { id: 's-sospesa', nome: 'Sospesa', fase: 'sospesa', tono: 'pink', ordine: 7 },
  { id: 's-annullata', nome: 'Annullata', fase: 'annullata', tono: 'gray', ordine: 8 },
]

export const priorita: Priorita[] = [
  { id: 'p-normale', nome: 'Normale', livello: 1, tono: 'gray' },
  { id: 'p-alta', nome: 'Alta', livello: 2, tono: 'amber' },
  { id: 'p-urgente', nome: 'Urgente', livello: 3, tono: 'red' },
]

/**
 * Profili di esempio. Nel prototipo il PIN di tutti è 1234.
 * I nomi dei collaboratori sono generici: il titolare li sostituirà con quelli veri.
 */
export const utenti: Utente[] = [
  { id: 'u-titolare', nome: 'Christian', qualifica: 'Titolare · odontotecnico', ruolo: 'titolare', tono: 'teal', persona: true, pin: '1234' },
  { id: 'u-collab', nome: 'Odontotecnico', qualifica: 'Collaboratore in laboratorio', ruolo: 'odontotecnico', tono: 'violet', persona: false, pin: '1234' },
  { id: 'u-segreteria', nome: 'Segreteria', qualifica: 'Accettazione, agenda e consegne', ruolo: 'segreteria', tono: 'amber', persona: false, pin: '1234' },
]

export const NOMI_RUOLO: Record<Ruolo, string> = {
  titolare: 'Titolare',
  odontotecnico: 'Odontotecnico',
  segreteria: 'Segreteria',
}

/** Permessi predefiniti di ogni ruolo. Il titolare può cambiarli in Impostazioni → Profili. */
export const PERMESSI_RUOLO: Record<Ruolo, Permessi> = {
  titolare: { prezzi: true, riepiloghi: true, impostazioni: true, eliminazioni: true },
  odontotecnico: { prezzi: false, riepiloghi: false, impostazioni: false, eliminazioni: false },
  segreteria: { prezzi: true, riepiloghi: true, impostazioni: false, eliminazioni: false },
}

/** Dati del laboratorio: compaiono nell'accesso, nel menu e sui cedolini. */
export const laboratorio = {
  nome: 'Laboratorio Odontotecnico Christian',
  nomeBreve: 'Christian',
  sottotitolo: 'Laboratorio odontotecnico',
  indirizzo: '',
  telefono: '',
  email: '',
  partitaIva: '',
}

export const categorie: CategoriaLavorazione[] = [
  { id: 'cat-fissa', nome: 'Protesi fissa', tono: 'blue' },
  { id: 'cat-impianti', nome: 'Implantologia', tono: 'teal' },
  { id: 'cat-mobile', nome: 'Protesi mobile', tono: 'violet' },
  { id: 'cat-orto', nome: 'Ortodonzia', tono: 'sky' },
  { id: 'cat-bite', nome: 'Bite e dispositivi', tono: 'amber' },
  { id: 'cat-riparazioni', nome: 'Riparazioni', tono: 'orange' },
]

export const tipologie: TipologiaLavorazione[] = [
  { id: 'tp-corona', categoriaId: 'cat-fissa', nome: 'Corona' },
  { id: 'tp-ponte', categoriaId: 'cat-fissa', nome: 'Ponte' },
  { id: 'tp-faccetta', categoriaId: 'cat-fissa', nome: 'Faccetta' },
  { id: 'tp-intarsio', categoriaId: 'cat-fissa', nome: 'Intarsio' },
  { id: 'tp-perno', categoriaId: 'cat-fissa', nome: 'Perno-moncone' },
  { id: 'tp-provvisorio', categoriaId: 'cat-fissa', nome: 'Provvisorio' },
  { id: 'tp-corona-imp', categoriaId: 'cat-impianti', nome: 'Corona su impianto' },
  { id: 'tp-ponte-imp', categoriaId: 'cat-impianti', nome: 'Ponte su impianti' },
  { id: 'tp-abutment', categoriaId: 'cat-impianti', nome: 'Abutment personalizzato' },
  { id: 'tp-toronto', categoriaId: 'cat-impianti', nome: 'Arcata completa su impianti (Toronto)' },
  { id: 'tp-barra', categoriaId: 'cat-impianti', nome: 'Barra / overdenture' },
  { id: 'tp-totale', categoriaId: 'cat-mobile', nome: 'Protesi totale' },
  { id: 'tp-parziale', categoriaId: 'cat-mobile', nome: 'Protesi parziale' },
  { id: 'tp-scheletrato', categoriaId: 'cat-mobile', nome: 'Scheletrato' },
  { id: 'tp-apparecchio', categoriaId: 'cat-orto', nome: 'Apparecchio mobile' },
  { id: 'tp-mascherina', categoriaId: 'cat-orto', nome: 'Mascherina' },
  { id: 'tp-contenzione', categoriaId: 'cat-orto', nome: 'Contenzione' },
  { id: 'tp-bite', categoriaId: 'cat-bite', nome: 'Bite' },
  { id: 'tp-paradenti', categoriaId: 'cat-bite', nome: 'Paradenti' },
  { id: 'tp-riparazione', categoriaId: 'cat-riparazioni', nome: 'Riparazione' },
  { id: 'tp-ribasatura', categoriaId: 'cat-riparazioni', nome: 'Ribasatura' },
  { id: 'tp-aggiunta', categoriaId: 'cat-riparazioni', nome: 'Aggiunta di un elemento' },
]

export const materiali = [
  'Zirconia',
  'Disilicato di litio',
  'Metallo-ceramica',
  'Ceramica integrale',
  'Cromo-cobalto',
  'Titanio',
  'Resina',
  'PMMA',
  'Composito',
]

export const coloriVita = [
  'A1', 'A2', 'A3', 'A3.5', 'A4', 'B1', 'B2', 'B3', 'B4', 'C1', 'C2', 'C3', 'C4', 'D2', 'D3', 'D4', 'BL1', 'BL2',
]

export const vociMaterialeRicevuto = [
  'Impronta',
  'Modello',
  'Scansione digitale',
  'Registrazione occlusale',
  'Arco facciale',
  'Componenti implantari',
  'Protesi esistente',
  'Fotografie',
]

export const motiviRifacimento = ['Non calza', 'Colore', 'Forma o estetica', 'Errore impronta', 'Frattura', 'Altro']

export const laboratoriEsterni = ['Laboratorio Esterno Alfa', 'Centro Fresaggio Beta']

export const tipiImpegno: TipoImpegno[] = [
  { id: 'ti-dentista', nome: 'Appuntamento con dentista', tono: 'blue' },
  { id: 'ti-paziente', nome: 'Paziente privato', tono: 'violet' },
  { id: 'ti-personale', nome: 'Personale / altro', tono: 'slate' },
  { id: 'ti-promemoria', nome: 'Promemoria', tono: 'amber' },
]

export const tipiAttivita: TipoAttivita[] = [
  { id: 'ta-ritiro', nome: 'Ritiro', tono: 'orange', tappa: 'ritiro' },
  { id: 'ta-consegna', nome: 'Consegna', tono: 'teal', tappa: 'consegna' },
  { id: 'ta-tappa', nome: 'Altra tappa', tono: 'slate', tappa: 'tappa' },
  { id: 'ta-chiamata', nome: 'Chiamare', tono: 'blue' },
  { id: 'ta-ordine', nome: 'Ordinare', tono: 'violet' },
  { id: 'ta-controllo', nome: 'Controllare', tono: 'sky' },
  { id: 'ta-sollecito', nome: 'Sollecitare', tono: 'pink' },
  { id: 'ta-info', nome: 'Chiedere informazioni', tono: 'gray' },
  { id: 'ta-altro', nome: 'Altro', tono: 'gray' },
]

export const clienti: Cliente[] = [
  {
    id: 'c-aurora',
    tipo: 'studio',
    nome: 'Studio Dentistico Aurora',
    via: 'Via dei Mille 12',
    cap: '24122',
    citta: 'Bergamo',
    provincia: 'BG',
    telefono: '035 555 0142',
    whatsapp: '333 555 0142',
    email: 'segreteria@studio-aurora.example',
    etichette: [],
    stato: 'attivo',
    daRicordare: 'Consegnare solo al mattino: il venerdì lo studio chiude alle 13:00.',
    condizioni: 'Fattura mensile per dentista. Pagamento a 30 giorni.',
  },
  {
    id: 'c-lumen',
    tipo: 'studio',
    nome: 'Clinica Dentale Lumen',
    via: 'Corso Italia 45',
    cap: '25121',
    citta: 'Brescia',
    provincia: 'BS',
    telefono: '030 555 0178',
    whatsapp: '340 555 0178',
    email: 'info@clinica-lumen.example',
    etichette: ['Catena'],
    stato: 'attivo',
    daRicordare: 'Chiedere sempre la foto del colore prima della ceramica.',
    condizioni: 'Fattura mensile per dentista. Bonifico a fine mese.',
  },
  {
    id: 'c-pontevecchio',
    tipo: 'studio',
    nome: 'Studio Odontoiatrico Ponte Vecchio',
    via: 'Piazza Garibaldi 3',
    cap: '26900',
    citta: 'Lodi',
    provincia: 'LO',
    telefono: '0371 555 019',
    whatsapp: '347 555 0190',
    etichette: [],
    stato: 'attivo',
  },
  {
    id: 'c-riva',
    tipo: 'studio',
    nome: 'Studio Dentale Riva',
    via: 'Via Roma 88',
    cap: '26100',
    citta: 'Cremona',
    provincia: 'CR',
    telefono: '0372 555 044',
    whatsapp: '348 555 0440',
    etichette: [],
    stato: 'attivo',
    daRicordare: 'Parcheggio sul retro, citofono "Studio".',
  },
  {
    id: 'c-galilei',
    tipo: 'studio',
    nome: 'Studio Medico Dentistico Galilei',
    via: 'Viale Galilei 7',
    cap: '20900',
    citta: 'Monza',
    provincia: 'MB',
    telefono: '039 555 0123',
    whatsapp: '349 555 0123',
    etichette: [],
    stato: 'attivo',
  },
  {
    id: 'c-moretti',
    tipo: 'privato',
    nome: 'Giovanni Moretti',
    via: 'Via Manzoni 21',
    cap: '24121',
    citta: 'Bergamo',
    provincia: 'BG',
    telefono: '338 555 0101',
    whatsapp: '338 555 0101',
    etichette: ['Privato'],
    stato: 'attivo',
  },
  {
    id: 'c-faro',
    tipo: 'studio',
    nome: 'Studio Dentistico Il Faro',
    via: 'Via Mazzini 5',
    cap: '24047',
    citta: 'Treviglio',
    provincia: 'BG',
    telefono: '0363 555 077',
    etichette: [],
    stato: 'inattivo',
    note: 'Non invia lavori da marzo.',
  },
]

export const contatti: Contatto[] = [
  { id: 'k-ferri', clienteId: 'c-aurora', ruolo: 'dentista', titolo: 'Dott.', nome: 'Luca', cognome: 'Ferri', telefono: '333 555 0201' },
  { id: 'k-marchetti', clienteId: 'c-aurora', ruolo: 'dentista', titolo: 'Dott.ssa', nome: 'Giulia', cognome: 'Marchetti', telefono: '333 555 0202' },
  { id: 'k-sara', clienteId: 'c-aurora', ruolo: 'segreteria', nome: 'Sara', cognome: 'Bassi', telefono: '035 555 0142' },
  { id: 'k-rinaldi', clienteId: 'c-lumen', ruolo: 'dentista', titolo: 'Dott.', nome: 'Paolo', cognome: 'Rinaldi', telefono: '340 555 0301' },
  { id: 'k-colombo', clienteId: 'c-lumen', ruolo: 'dentista', titolo: 'Dott.ssa', nome: 'Chiara', cognome: 'Colombo', telefono: '340 555 0302' },
  { id: 'k-galli', clienteId: 'c-lumen', ruolo: 'dentista', titolo: 'Dott.', nome: 'Andrea', cognome: 'Galli', telefono: '340 555 0303' },
  { id: 'k-marta', clienteId: 'c-lumen', ruolo: 'segreteria', nome: 'Marta', cognome: 'Pace', telefono: '030 555 0178' },
  { id: 'k-testa', clienteId: 'c-pontevecchio', ruolo: 'dentista', titolo: 'Dott.', nome: 'Marco', cognome: 'Testa', telefono: '347 555 0401' },
  { id: 'k-riva', clienteId: 'c-riva', ruolo: 'dentista', titolo: 'Dott.ssa', nome: 'Elena', cognome: 'Riva', telefono: '348 555 0501' },
  { id: 'k-neri', clienteId: 'c-riva', ruolo: 'dentista', titolo: 'Dott.', nome: 'Fabio', cognome: 'Neri', telefono: '348 555 0502' },
  { id: 'k-villa', clienteId: 'c-galilei', ruolo: 'dentista', titolo: 'Dott.', nome: 'Stefano', cognome: 'Villa', telefono: '349 555 0601' },
  { id: 'k-faro', clienteId: 'c-faro', ruolo: 'dentista', titolo: 'Dott.', nome: 'Carlo', cognome: 'Bellini' },
]

const p = (id: string, clienteId: string, nome: string, cognome: string, sesso: 'M' | 'F'): Paziente => ({
  id,
  clienteId,
  nome,
  cognome,
  sesso,
})

export const pazienti: Paziente[] = [
  p('pz-01', 'c-lumen', 'Franco', 'Lombardi', 'M'),
  p('pz-02', 'c-aurora', 'Anna', 'Russo', 'F'),
  p('pz-03', 'c-riva', 'Roberto', 'Greco', 'M'),
  p('pz-04', 'c-pontevecchio', 'Laura', 'Fontana', 'F'),
  p('pz-05', 'c-lumen', 'Giuseppe', 'Mancini', 'M'),
  p('pz-06', 'c-aurora', 'Chiara', 'Bruno', 'F'),
  p('pz-07', 'c-galilei', 'Stefano', 'Barbieri', 'M'),
  p('pz-08', 'c-lumen', 'Paola', 'Santoro', 'F'),
  p('pz-09', 'c-riva', 'Davide', 'Caruso', 'M'),
  p('pz-10', 'c-pontevecchio', 'Elisa', 'Fabbri', 'F'),
  p('pz-11', 'c-aurora', 'Matteo', 'Gentile', 'M'),
  p('pz-12', 'c-lumen', 'Silvia', 'Ferrara', 'F'),
  p('pz-13', 'c-moretti', 'Giovanni', 'Moretti', 'M'),
  p('pz-14', 'c-riva', 'Alessandro', 'Vitale', 'M'),
  p('pz-15', 'c-aurora', 'Giorgia', 'Pellegrini', 'F'),
  p('pz-16', 'c-galilei', 'Lorenzo', 'De Luca', 'M'),
  p('pz-17', 'c-lumen', 'Valentina', 'Marino', 'F'),
  p('pz-18', 'c-pontevecchio', 'Federico', 'Rizzi', 'M'),
  p('pz-19', 'c-aurora', 'Paolo', 'Marini', 'M'),
  p('pz-20', 'c-lumen', 'Rita', 'Ricci', 'F'),
  p('pz-21', 'c-riva', 'Bruno', 'Costa', 'M'),
  p('pz-22', 'c-lumen', 'Irene', 'Gallo', 'F'),
  p('pz-23', 'c-pontevecchio', 'Sergio', 'Mariani', 'M'),
]

/* ------------------------------------------------------------------ */

/** n giorni da oggi, spostato al primo giorno lavorativo (le consegne non cadono nel fine settimana). */
const lavorativo = (n: number) => {
  let d = addDays(oggi(), n)
  while (!eLavorativo(d)) d = addDays(d, n < 0 ? -1 : 1)
  return aISO(d)
}

let contatoreVoci = 0
const voce = (
  tipologiaId: string,
  elementi: number[],
  materiale: string | undefined,
  colore: string | undefined,
  prezzoEuro: number,
  extra: Partial<VoceLavorazione> = {},
): VoceLavorazione => ({
  id: `v-${++contatoreVoci}`,
  tipologiaId,
  elementi,
  materiale,
  colore,
  quantita: Math.max(1, elementi.length),
  prezzoCent: prezzoEuro * 100,
  ...extra,
})

/** Istante (ora locale) n giorni da oggi, all'ora indicata. */
const istante = (giorni: number, ore: number, minuti = 0) =>
  format(setMinutes(setHours(addDays(oggi(), giorni), ore), minuti), "yyyy-MM-dd'T'HH:mm")

interface Bozza {
  n: number
  cliente: string
  dentista: string
  paziente: string
  eta: number
  ricevuta: number
  consegna: number
  ora?: string
  stato: string
  priorita?: string
  voci: VoceLavorazione[]
  descrizione?: string
  note?: string
  materiale?: [string, boolean][]
  /** Giorni (da oggi) e stati dei passaggi successivi alla ricezione. */
  passaggi?: [number, string, string?][]
  consegnata?: number
  extra?: Partial<Lavorazione>
}

const bozze: Bozza[] = [
  { n: 136, cliente: 'c-aurora', dentista: 'k-ferri', paziente: 'pz-19', eta: 63, ricevuta: -20, consegna: -13, stato: 's-consegnata', voci: [voce('tp-corona', [15], 'Zirconia', 'A3', 280)], passaggi: [[-19, 's-lavorazione'], [-14, 's-pronta']], consegnata: -13 },
  { n: 137, cliente: 'c-lumen', dentista: 'k-rinaldi', paziente: 'pz-20', eta: 41, ricevuta: -19, consegna: -11, stato: 's-consegnata', voci: [voce('tp-faccetta', [11, 21], 'Disilicato di litio', 'BL2', 520)], passaggi: [[-18, 's-lavorazione'], [-12, 's-pronta']], consegnata: -11 },
  { n: 138, cliente: 'c-riva', dentista: 'k-riva', paziente: 'pz-21', eta: 74, ricevuta: -18, consegna: -9, stato: 's-consegnata', voci: [voce('tp-parziale', [], 'Resina', 'A3', 410, { arcata: 'inferiore', quantita: 1 })], passaggi: [[-17, 's-lavorazione'], [-13, 's-prova'], [-11, 's-lavorazione'], [-10, 's-pronta']], consegnata: -9 },
  { n: 139, cliente: 'c-lumen', dentista: 'k-galli', paziente: 'pz-22', eta: 52, ricevuta: -17, consegna: -8, stato: 's-consegnata', voci: [voce('tp-corona-imp', [46], 'Zirconia', 'A2', 340)], passaggi: [[-16, 's-lavorazione'], [-9, 's-pronta']], consegnata: -8 },
  { n: 141, cliente: 'c-pontevecchio', dentista: 'k-testa', paziente: 'pz-23', eta: 45, ricevuta: -15, consegna: -7, stato: 's-consegnata', voci: [voce('tp-bite', [], 'Resina', undefined, 150, { arcata: 'superiore', quantita: 1 })], passaggi: [[-14, 's-lavorazione'], [-8, 's-pronta']], consegnata: -7 },
  { n: 140, cliente: 'c-lumen', dentista: 'k-rinaldi', paziente: 'pz-01', eta: 71, ricevuta: -16, consegna: -2, stato: 's-consegnata', voci: [voce('tp-totale', [], 'Resina', 'A2', 950, { arcata: 'entrambe', quantita: 1 })], descrizione: 'Protesi totale superiore e inferiore.', passaggi: [[-15, 's-lavorazione'], [-9, 's-prova', 'Prova denti montati in cera'], [-6, 's-lavorazione'], [-3, 's-pronta']], consegnata: -2 },
  { n: 142, cliente: 'c-aurora', dentista: 'k-ferri', paziente: 'pz-02', eta: 46, ricevuta: -14, consegna: -4, stato: 's-consegnata', voci: [voce('tp-corona-imp', [36], 'Zirconia', 'A3', 320)], passaggi: [[-13, 's-lavorazione'], [-6, 's-pronta']], consegnata: -5 },
  { n: 143, cliente: 'c-riva', dentista: 'k-riva', paziente: 'pz-03', eta: 58, ricevuta: -13, consegna: -1, stato: 's-lavorazione', priorita: 'p-alta', voci: [voce('tp-ponte', [14, 15, 16], 'Metallo-ceramica', 'A3.5', 540)], descrizione: 'Ponte di tre elementi da 14 a 16.', materiale: [['Impronta', false], ['Registrazione occlusale', false]], passaggi: [[-12, 's-lavorazione'], [-6, 's-prova', 'Prova della struttura'], [-3, 's-lavorazione']] },
  { n: 144, cliente: 'c-pontevecchio', dentista: 'k-testa', paziente: 'pz-04', eta: 39, ricevuta: -12, consegna: -3, stato: 's-consegnata', voci: [voce('tp-faccetta', [12, 11, 21, 22], 'Disilicato di litio', 'BL2', 1040)], passaggi: [[-11, 's-lavorazione'], [-4, 's-pronta']], consegnata: -3 },
  {
    n: 145, cliente: 'c-lumen', dentista: 'k-colombo', paziente: 'pz-05', eta: 66, ricevuta: -11, consegna: 5, stato: 's-esterno',
    voci: [voce('tp-scheletrato', [], 'Cromo-cobalto', undefined, 480, { arcata: 'inferiore', quantita: 1 })],
    descrizione: 'Scheletrato inferiore, affidato al laboratorio esterno.',
    materiale: [['Modello', true], ['Impronta', false]],
    passaggi: [[-6, 's-esterno', 'Inviato al Laboratorio Esterno Alfa']],
    extra: { esterno: { laboratorio: 'Laboratorio Esterno Alfa', inviataIl: traGiorni(-6), rientroPrevisto: lavorativo(2) } },
  },
  { n: 146, cliente: 'c-aurora', dentista: 'k-marchetti', paziente: 'pz-06', eta: 52, ricevuta: -10, consegna: 0, ora: '12:00', stato: 's-pronta', voci: [voce('tp-corona', [26], 'Zirconia', 'A2', 280)], materiale: [['Modello', true], ['Registrazione occlusale', false]], passaggi: [[-9, 's-lavorazione'], [-1, 's-pronta']] },
  { n: 158, cliente: 'c-galilei', dentista: 'k-villa', paziente: 'pz-07', eta: 61, ricevuta: -1, consegna: 0, ora: '17:00', stato: 's-lavorazione', priorita: 'p-urgente', voci: [voce('tp-riparazione', [], 'Resina', undefined, 70, { arcata: 'superiore', quantita: 1 }), voce('tp-ribasatura', [], 'Resina', undefined, 50, { arcata: 'superiore', quantita: 1 })], descrizione: 'Riparazione e ribasatura della protesi totale superiore. Il paziente è senza protesi: urgente.', materiale: [['Protesi esistente', true]], passaggi: [[-1, 's-lavorazione']] },
  {
    n: 148, cliente: 'c-lumen', dentista: 'k-galli', paziente: 'pz-08', eta: 44, ricevuta: -8, consegna: 3, stato: 's-prova',
    voci: [voce('tp-abutment', [11], 'Titanio', undefined, 180), voce('tp-corona-imp', [11], 'Zirconia', 'A1', 340)],
    descrizione: 'Abutment personalizzato e corona su impianto in zona 11.',
    materiale: [['Impronta', false], ['Componenti implantari', false], ['Fotografie', false]],
    passaggi: [[-7, 's-lavorazione'], [-1, 's-prova', 'Prova estetica dal dentista']],
  },
  { n: 149, cliente: 'c-riva', dentista: 'k-neri', paziente: 'pz-09', eta: 35, ricevuta: -7, consegna: 4, stato: 's-sospesa', voci: [voce('tp-intarsio', [46], 'Disilicato di litio', 'A3', 190)], passaggi: [[-6, 's-lavorazione'], [-3, 's-sospesa', 'In attesa di conferma del colore']], extra: { sospensione: { motivo: 'In attesa di conferma del colore dal dentista', sollecitareIl: traGiorni(0) } } },
  { n: 150, cliente: 'c-pontevecchio', dentista: 'k-testa', paziente: 'pz-10', eta: 29, ricevuta: -6, consegna: 1, stato: 's-pronta', voci: [voce('tp-bite', [], 'Resina', undefined, 150, { arcata: 'superiore', quantita: 1 })], materiale: [['Modello', true]], passaggi: [[-5, 's-lavorazione'], [0, 's-pronta']] },
  { n: 151, cliente: 'c-aurora', dentista: 'k-ferri', paziente: 'pz-11', eta: 48, ricevuta: -5, consegna: 2, stato: 's-lavorazione', voci: [voce('tp-ponte-imp', [34, 35, 36], 'Zirconia', 'A3', 1050)], descrizione: 'Ponte su due impianti (34 e 36) con elemento intermedio 35.', materiale: [['Impronta', false], ['Componenti implantari', false]], passaggi: [[-4, 's-lavorazione']] },
  { n: 152, cliente: 'c-lumen', dentista: 'k-rinaldi', paziente: 'pz-12', eta: 57, ricevuta: -5, consegna: 6, stato: 's-lavorazione', voci: [voce('tp-toronto', [], 'Titanio', 'A2', 3200, { arcata: 'superiore', quantita: 1 })], descrizione: 'Arcata completa superiore su 4 impianti.', materiale: [['Impronta', false], ['Registrazione occlusale', false], ['Componenti implantari', false]], passaggi: [[-4, 's-lavorazione']] },
  { n: 153, cliente: 'c-moretti', dentista: '', paziente: 'pz-13', eta: 67, ricevuta: -4, consegna: 3, stato: 's-ricevuta', voci: [voce('tp-riparazione', [], 'Resina', undefined, 90, { arcata: 'inferiore', quantita: 1 })], descrizione: 'Riparazione protesi totale inferiore (cliente privato).', materiale: [['Protesi esistente', true]] },
  { n: 154, cliente: 'c-riva', dentista: 'k-riva', paziente: 'pz-14', eta: 50, ricevuta: -3, consegna: 7, stato: 's-ricevuta', voci: [voce('tp-corona', [47], 'Metallo-ceramica', 'A3.5', 250)] },
  {
    n: 155, cliente: 'c-aurora', dentista: 'k-ferri', paziente: 'pz-02', eta: 46, ricevuta: -3, consegna: 2, stato: 's-lavorazione',
    voci: [voce('tp-corona-imp', [36], 'Zirconia', 'A2', 0)],
    descrizione: 'Rifacimento della corona su impianto 36: colore da schiarire.',
    passaggi: [[-3, 's-lavorazione']],
    extra: { rifacimentoDi: 'j-142', motivoRifacimento: 'Colore' },
  },
  { n: 156, cliente: 'c-aurora', dentista: 'k-marchetti', paziente: 'pz-15', eta: 33, ricevuta: -2, consegna: 8, stato: 's-ricevuta', voci: [voce('tp-contenzione', [], 'Resina', undefined, 220, { arcata: 'entrambe', quantita: 1 })] },
  { n: 157, cliente: 'c-galilei', dentista: 'k-villa', paziente: 'pz-16', eta: 42, ricevuta: -1, consegna: 5, stato: 's-ricevuta', priorita: 'p-alta', voci: [voce('tp-corona', [21], 'Disilicato di litio', 'A1', 300)] },
  { n: 147, cliente: 'c-lumen', dentista: 'k-colombo', paziente: 'pz-17', eta: 61, ricevuta: -9, consegna: 9, stato: 's-ricevuta', voci: [voce('tp-parziale', [], 'Resina', 'A3', 420, { arcata: 'superiore', quantita: 1 })] },
  { n: 159, cliente: 'c-pontevecchio', dentista: 'k-testa', paziente: 'pz-18', eta: 55, ricevuta: 0, consegna: 10, stato: 's-ricevuta', voci: [voce('tp-ponte', [24, 25, 26], 'Zirconia', 'A2', 780)], materiale: [['Impronta', false], ['Registrazione occlusale', false]] },
]

function daBozza(b: Bozza): Lavorazione {
  const id = `j-${b.n}`
  const storico = [
    { quando: istante(b.ricevuta, 9, 10), aStatoId: 's-ricevuta', utenteId: 'u-titolare' },
    ...(b.passaggi ?? []).map(([g, statoId, nota], i, arr) => ({
      quando: istante(g, 10 + i, 20),
      daStatoId: i === 0 ? 's-ricevuta' : arr[i - 1][1],
      aStatoId: statoId,
      utenteId: i % 3 === 2 ? 'u-collab' : 'u-titolare',
      nota,
    })),
  ]
  if (b.consegnata !== undefined) {
    storico.push({
      quando: istante(b.consegnata, 11, 30),
      daStatoId: storico[storico.length - 1].aStatoId,
      aStatoId: 's-consegnata',
      utenteId: 'u-titolare',
      nota: undefined,
    })
  }
  return {
    id,
    codice: `${oggi().getFullYear()}-${String(b.n).padStart(4, '0')}`,
    clienteId: b.cliente,
    prescrittoreId: b.dentista || undefined,
    pazienteId: b.paziente,
    etaPaziente: b.eta,
    ricevutaIl: b.ricevuta === 0 ? traGiorni(0) : lavorativo(b.ricevuta),
    consegnaIl: b.consegna === 0 ? traGiorni(0) : lavorativo(b.consegna),
    consegnaOra: b.ora,
    statoId: b.stato,
    prioritaId: b.priorita ?? 'p-normale',
    descrizione: b.descrizione,
    note: b.note,
    voci: b.voci,
    materiale: (b.materiale ?? [['Impronta', false]]).map(([voce, daRestituire]) => ({
      voce,
      daRestituire,
      restituito: b.consegnata !== undefined ? daRestituire : false,
    })),
    storico,
    allegati:
      b.n === 148
        ? [
            { id: 'al-1', nome: 'foto-colore-11.jpg', tipo: 'immagine', dimensione: 1_840_000 },
            { id: 'al-2', nome: 'prescrizione.pdf', tipo: 'pdf', dimensione: 220_000 },
          ]
        : b.n === 152
          ? [{ id: 'al-3', nome: 'scansione-arcata-superiore.stl', tipo: 'scansione', dimensione: 14_500_000 }]
          : [],
    consegnataIl: b.consegnata !== undefined ? istante(b.consegnata, 11, 30) : undefined,
    ...b.extra,
  }
}

export const lavorazioni: Lavorazione[] = bozze.map(daBozza)

export const impegni: Impegno[] = [
  { id: 'e-1', tipoId: 'ti-dentista', titolo: 'Dott. Ferri – valutazione caso implantare', inizio: istante(0, 15), fine: istante(0, 15, 45), clienteId: 'c-aurora', contattoId: 'k-ferri', lavorazioneId: 'j-151', luogo: 'Studio Dentistico Aurora', stato: 'da_fare' },
  { id: 'e-2', tipoId: 'ti-paziente', titolo: 'G. Moretti – prova protesi riparata', inizio: istante(1, 10), fine: istante(1, 10, 30), clienteId: 'c-moretti', lavorazioneId: 'j-153', luogo: 'In laboratorio', stato: 'da_fare' },
  { id: 'e-3', tipoId: 'ti-dentista', titolo: 'Dott.ssa Colombo – scelta colore', inizio: istante(1, 14), fine: istante(1, 15), clienteId: 'c-lumen', contattoId: 'k-colombo', luogo: 'Clinica Dentale Lumen', stato: 'da_fare' },
  { id: 'e-4', tipoId: 'ti-personale', titolo: 'Commercialista', inizio: istante(2, 17, 30), fine: istante(2, 18, 30), stato: 'da_fare' },
  { id: 'e-5', tipoId: 'ti-promemoria', titolo: 'Scadenza assicurazione auto', inizio: istante(3, 0), fine: istante(3, 23, 59), tuttoIlGiorno: true, stato: 'da_fare' },
  { id: 'e-6', tipoId: 'ti-personale', titolo: 'Corso di aggiornamento CAD', inizio: istante(-2, 9), fine: istante(-2, 13), stato: 'completato' },
  { id: 'e-7', tipoId: 'ti-dentista', titolo: 'Dott. Testa – nuovo caso estetico', inizio: istante(6, 11), fine: istante(6, 12), clienteId: 'c-pontevecchio', contattoId: 'k-testa', stato: 'da_fare' },
  { id: 'e-8', tipoId: 'ti-paziente', titolo: 'Paziente privato – primo colloquio', inizio: istante(-1, 16), fine: istante(-1, 16, 30), luogo: 'In laboratorio', stato: 'completato' },
]

export const attivita: Attivita[] = [
  { id: 'a-1', tipoId: 'ta-ritiro', titolo: 'Ritiro rientro prova 0148', scadenza: traGiorni(0), ora: '11:00', clienteId: 'c-lumen', contattoId: 'k-galli', lavorazioneId: 'j-148', prioritaId: 'p-normale', stato: 'da_fare', ordineGiro: 1 },
  { id: 'a-2', tipoId: 'ta-ritiro', titolo: 'Ritiro nuovo lavoro', scadenza: traGiorni(0), ora: '16:00', clienteId: 'c-riva', contattoId: 'k-neri', prioritaId: 'p-normale', stato: 'da_fare', ordineGiro: 3, note: 'Ha chiamato stamattina: corona su impianto.' },
  { id: 'a-3', tipoId: 'ta-ritiro', titolo: 'Ritiro nuovo lavoro', scadenza: lavorativo(1), clienteId: 'c-pontevecchio', contattoId: 'k-testa', prioritaId: 'p-normale', stato: 'da_fare', ordineGiro: 2 },
  { id: 'a-4', tipoId: 'ta-ritiro', titolo: 'Ritiro nuovo lavoro', scadenza: traGiorni(0), ora: '09:00', clienteId: 'c-aurora', contattoId: 'k-marchetti', prioritaId: 'p-normale', stato: 'completata', completataIl: istante(0, 8, 40), registrata: false, ordineGiro: 0 },
  { id: 'a-5', tipoId: 'ta-tappa', titolo: 'Ritirare lo scheletrato dal laboratorio esterno', scadenza: lavorativo(2), clienteId: 'c-lumen', lavorazioneId: 'j-145', prioritaId: 'p-normale', stato: 'da_fare', ordineGiro: 1 },
  { id: 'a-6', tipoId: 'ta-sollecito', titolo: 'Sollecitare conferma del colore', scadenza: traGiorni(0), clienteId: 'c-riva', contattoId: 'k-neri', lavorazioneId: 'j-149', prioritaId: 'p-alta', stato: 'da_fare' },
  { id: 'a-7', tipoId: 'ta-ordine', titolo: 'Ordinare componenti implantari per 0151', scadenza: traGiorni(-1), clienteId: 'c-aurora', lavorazioneId: 'j-151', prioritaId: 'p-alta', stato: 'da_fare' },
  { id: 'a-8', tipoId: 'ta-chiamata', titolo: 'Chiamare la segreteria per gli orari di Natale', scadenza: lavorativo(1), clienteId: 'c-lumen', contattoId: 'k-marta', prioritaId: 'p-normale', stato: 'da_fare' },
  { id: 'a-9', tipoId: 'ta-ordine', titolo: 'Ordinare dischi di zirconia', scadenza: lavorativo(3), prioritaId: 'p-normale', stato: 'da_fare' },
  { id: 'a-10', tipoId: 'ta-controllo', titolo: 'Verificare rientro scheletrato dal laboratorio esterno', scadenza: lavorativo(2), clienteId: 'c-lumen', lavorazioneId: 'j-145', prioritaId: 'p-normale', stato: 'da_fare' },
  { id: 'a-11', tipoId: 'ta-chiamata', titolo: 'Chiamare il Dott. Testa per conferma colore', scadenza: traGiorni(-1), clienteId: 'c-pontevecchio', contattoId: 'k-testa', prioritaId: 'p-normale', stato: 'completata', completataIl: istante(-1, 11) },
  { id: 'a-12', tipoId: 'ta-altro', titolo: 'Aggiornare il listino prezzi per il nuovo anno', prioritaId: 'p-normale', stato: 'da_fare' },
]

export const comunicazioni: Comunicazione[] = [
  { id: 'm-1', clienteId: 'c-aurora', contattoId: 'k-marchetti', canale: 'whatsapp', quando: istante(0, 8, 5), testo: 'C\'è un lavoro da ritirare, passare in mattinata.', utenteId: 'u-titolare' },
  { id: 'm-2', clienteId: 'c-lumen', contattoId: 'k-colombo', lavorazioneId: 'j-148', canale: 'whatsapp', quando: istante(-1, 18, 20), testo: 'Inviata la foto del colore per la 0148: ok per procedere dopo la prova.', utenteId: 'u-collab' },
  { id: 'm-3', clienteId: 'c-aurora', contattoId: 'k-ferri', lavorazioneId: 'j-151', canale: 'telefono', quando: istante(-2, 10, 15), testo: 'Chiede se è possibile anticipare la consegna del ponte su impianti.', utenteId: 'u-titolare' },
  { id: 'm-4', clienteId: 'c-riva', contattoId: 'k-neri', lavorazioneId: 'j-149', canale: 'telefono', quando: istante(-3, 9, 40), testo: 'Il paziente deve riconfermare il colore: lavoro sospeso.', utenteId: 'u-titolare' },
  { id: 'm-5', clienteId: 'c-galilei', contattoId: 'k-villa', lavorazioneId: 'j-158', canale: 'telefono', quando: istante(-1, 8, 50), testo: 'Urgente: il paziente è senza protesi, serve entro domani alle 17.', utenteId: 'u-titolare' },
]
