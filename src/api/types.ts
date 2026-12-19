/**
 * Tipi del dominio condivisi dall'interfaccia.
 * Rispecchiano lo schema del database descritto in docs/01-analisi-e-progettazione.md §8.
 */
import type { DataISO } from '../lib/dates'

export type Id = string

/** Toni di colore disponibili per stati, tipi e etichette. */
export type Tono =
  | 'slate'
  | 'blue'
  | 'sky'
  | 'violet'
  | 'amber'
  | 'orange'
  | 'teal'
  | 'green'
  | 'red'
  | 'pink'
  | 'gray'

/** Gruppi fissi a cui appartiene ogni stato personalizzabile (§4.2). */
export type Fase =
  | 'da_iniziare'
  | 'in_corso'
  | 'in_prova'
  | 'esterna'
  | 'pronta'
  | 'consegnata'
  | 'sospesa'
  | 'annullata'

export const FASI_APERTE: Fase[] = ['da_iniziare', 'in_corso', 'in_prova', 'esterna', 'pronta']

export interface StatoLavorazione {
  id: Id
  nome: string
  fase: Fase
  tono: Tono
  ordine: number
}

export interface Priorita {
  id: Id
  nome: string
  livello: number
  tono: Tono
}

/** Ruoli dei profili: ognuno ha i suoi permessi (modificabili dal titolare). */
export type Ruolo = 'titolare' | 'segreteria' | 'assistenza'

export interface Permessi {
  /** Vedere prezzi, totali e valori in euro. */
  prezzi: boolean
  /** Aprire Riepiloghi e statistiche. */
  riepiloghi: boolean
  /** Modificare le impostazioni del laboratorio (stati, tipologie, profili...). */
  impostazioni: boolean
  /** Eliminare definitivamente lavorazioni, clienti e documenti. */
  eliminazioni: boolean
  /** Profili, stati, campi, privacy, ripristino e aggiornamenti: dell'assistenza, o del titolare se non c'è. */
  sistema: boolean
}

/** Profilo che usa il programma, come lo vede l'interfaccia (mai il PIN). */
export interface Profilo {
  id: Id
  nome: string
  /** Descrizione breve mostrata sotto il nome, es. "Titolare · odontotecnico". */
  qualifica: string
  ruolo: Ruolo
  tono: Tono
  /** Vero se il nome è quello di una persona (si usa nei saluti), falso se è un ruolo generico. */
  persona: boolean
  /** Falso per i profili disattivati dal titolare (non compaiono all'accesso). */
  attivo?: boolean
  /** Si entra senza PIN (mai per l'assistenza). */
  senzaPin?: boolean
}

/** Profilo del prototipo: il PIN è in chiaro solo qui, per la prova. Nel programma vero è salvato cifrato. */
export interface Utente extends Profilo {
  pin: string
}

export interface Cliente {
  id: Id
  tipo: 'studio' | 'privato'
  nome: string
  via: string
  cap: string
  citta: string
  provincia: string
  telefono?: string
  whatsapp?: string
  email?: string
  etichette: string[]
  stato: 'attivo' | 'inattivo'
  daRicordare?: string
  condizioni?: string
  note?: string
}

export interface Contatto {
  id: Id
  clienteId: Id
  ruolo: 'dentista' | 'segreteria' | 'altro'
  titolo?: 'Dott.' | 'Dott.ssa'
  nome: string
  cognome: string
  telefono?: string
  email?: string
}

export interface Paziente {
  id: Id
  clienteId: Id
  nome: string
  cognome: string
  sesso?: 'M' | 'F'
}

export interface CategoriaLavorazione {
  id: Id
  nome: string
  tono: Tono
}

export interface TipologiaLavorazione {
  id: Id
  categoriaId: Id
  nome: string
}

export interface VoceLavorazione {
  id: Id
  tipologiaId: Id
  elementi: number[]
  arcata?: 'superiore' | 'inferiore' | 'entrambe'
  materiale?: string
  colore?: string
  quantita: number
  prezzoCent: number
}

export interface MaterialeRicevuto {
  voce: string
  daRestituire: boolean
  restituito?: boolean
}

export interface CambioStato {
  quando: string
  daStatoId?: Id
  aStatoId: Id
  utenteId: Id
  nota?: string
}

export interface Allegato {
  id: Id
  nome: string
  tipo: 'immagine' | 'pdf' | 'scansione' | 'altro'
  dimensione: number
}

export interface Lavorazione {
  id: Id
  codice: string
  clienteId: Id
  prescrittoreId?: Id
  pazienteId?: Id
  etaPaziente?: number
  ricevutaIl: DataISO
  consegnaIl: DataISO
  consegnaOra?: string
  statoId: Id
  prioritaId: Id
  descrizione?: string
  note?: string
  voci: VoceLavorazione[]
  materiale: MaterialeRicevuto[]
  storico: CambioStato[]
  allegati: Allegato[]
  esterno?: { laboratorio: string; inviataIl: DataISO; rientroPrevisto: DataISO }
  rifacimentoDi?: Id
  motivoRifacimento?: string
  sospensione?: { motivo: string; sollecitareIl: DataISO }
  consegnataIl?: string
}

export interface TipoImpegno {
  id: Id
  nome: string
  tono: Tono
}

export interface Impegno {
  id: Id
  tipoId: Id
  titolo: string
  inizio: string
  fine: string
  tuttoIlGiorno?: boolean
  clienteId?: Id
  contattoId?: Id
  lavorazioneId?: Id
  luogo?: string
  descrizione?: string
  stato: 'da_fare' | 'in_corso' | 'completato' | 'annullato'
}

export type TipoTappa = 'ritiro' | 'consegna' | 'tappa'

export interface TipoAttivita {
  id: Id
  nome: string
  tono: Tono
  tappa?: TipoTappa
}

export interface Attivita {
  id: Id
  tipoId: Id
  titolo: string
  scadenza?: DataISO
  ora?: string
  clienteId?: Id
  contattoId?: Id
  lavorazioneId?: Id
  prioritaId: Id
  assegnataA?: Id
  stato: 'da_fare' | 'completata'
  completataIl?: string
  ordineGiro?: number
  note?: string
  /** Per i ritiri: indica che la lavorazione è già stata registrata. */
  registrata?: boolean
}

export interface Comunicazione {
  id: Id
  clienteId: Id
  contattoId?: Id
  lavorazioneId?: Id
  canale: 'telefono' | 'whatsapp' | 'email' | 'persona'
  quando: string
  testo: string
  utenteId: Id
}

/** Tappa del giro: ritiri e altre tappe (attività) + consegne derivate dalle lavorazioni. */
export interface Tappa {
  id: Id
  tipo: TipoTappa
  attivitaId?: Id
  lavorazioneId?: Id
  clienteId: Id
  contattoId?: Id
  ora?: string
  titolo: string
  dettaglio?: string
  completata: boolean
  ordine: number
}
