/**
 * Contratto con la logica applicativa (Rust) del programma desktop.
 * Ogni funzione corrisponde a un comando in src-tauri/src/commands.rs.
 * L'interfaccia non accede mai direttamente al database (docs §6.1).
 */
import { invoke, type InvokeArgs, type InvokeOptions } from '@tauri-apps/api/core'
import type { Fase, Id, Permessi, Profilo, Ruolo, Tono } from './types'

export interface Laboratorio {
  nome: string
  indirizzo: string
  telefono: string
  email: string
  partitaIva: string
  codiceFiscale: string
  cedolinoPrezzi: boolean
  cedolinoFormato: 'a5' | 'a4'
  cedolinoNota: string
}

export interface Preferenze {
  /** Minuti senza uso dopo cui il programma si blocca (0 = mai). */
  bloccoMinuti: number
  copieAutomatiche: boolean
}

export interface Sessione {
  utente: Profilo
  permessi: Permessi
}

/** Un periodo di chiusura del laboratorio; con ogniAnno vale tutti gli anni negli stessi giorni. */
export interface Chiusura {
  nome: string
  dal: string
  al: string
  ogniAnno: boolean
}

/** Giorni e orari di lavoro. giorniLavorativi va da lunedì a domenica. */
export interface Calendario {
  giorniLavorativi: boolean[]
  inizio: string
  fine: string
  preavvisoGiorni: number
  /** Consegne con cui una giornata è piena; 0 = non avvisare mai. */
  giornataPiena: number
  chiusure: Chiusura[]
}

export interface StatoAvvio {
  stato: 'pronto' | 'primo_avvio' | 'errore'
  errore: string | null
  /** Con "errore": i dati si possono rimettere a posto da una copia di sicurezza. */
  ripristinabile: boolean
  versione: string
  /** Versione portatile: i dati stanno accanto al programma. */
  portatile: boolean
  /** Sono aperti i dati inventati della modalità dimostrativa. */
  dimostrativo: boolean
  /** Solo nella modalità dimostrativa: chi è già dentro, senza PIN. */
  sessione: Sessione | null
  cartellaDati: string
  laboratorio: Laboratorio | null
  /** Profili da scegliere all'accesso: l'assistenza non c'è. */
  profili: Profilo[]
  /** Chi fa l'assistenza tecnica, se c'è: compare nelle Impostazioni. */
  assistenza: string | null
  preferenze: Preferenze | null
  calendario: Calendario | null
}

/* ------------------------------------------------------------------ Elenchi modificabili (Impostazioni) */

export type Elenco =
  | 'stati'
  | 'priorita'
  | 'categorie'
  | 'tipologie'
  | 'materiali'
  | 'colori'
  | 'materialeRicevuto'
  | 'motiviRifacimento'
  | 'tipiAttivita'
  | 'tipiImpegno'

/** Una voce di qualsiasi elenco: i campi che non riguardano quell'elenco sono null. */
export interface VoceElencoApi {
  id: Id
  nome: string
  tono: Tono | null
  attiva: boolean
  fase: Fase | null
  categoriaId: Id | null
  perElementi: boolean | null
  aPezzi: boolean | null
  /** Prezzo di listino di una tipologia. */
  prezzoCent: number | null
  daRestituire: boolean | null
  predefinita: boolean | null
  tappa: 'ritiro' | 'tappa' | null
  /** Quante volte è usata (per le categorie: quante tipologie contiene). */
  usata: number
}

export type ConfigurazioneApi = Record<Elenco, VoceElencoApi[]>

/* ------------------------------------------------------------------ Campi personalizzati e privacy */

export type EntitaCampo = 'lavorazione' | 'cliente'
export type TipoCampo = 'testo' | 'numero' | 'data' | 'siNo' | 'scelta'

export interface CampoApi {
  id: Id
  entita: EntitaCampo
  nome: string
  tipo: TipoCampo
  opzioni: string[]
  /** Solo per queste categorie di lavorazione; vuoto = tutte. */
  categorie: Id[]
  attivo: boolean
  usato: number
}

export interface DatiCampo {
  entita: EntitaCampo
  nome: string
  tipo: TipoCampo
  opzioni: string[]
  categorie: Id[]
  attivo: boolean
}

export interface Privacy {
  anonimizza: boolean
  dopoMesi: number
}

export interface DatiVoceElenco {
  nome: string
  tono?: Tono
  attiva?: boolean
  fase?: Fase
  categoriaId?: Id
  perElementi?: boolean
  aPezzi?: boolean
  /** Non indicato: resta com'è. null: si toglie dal listino. */
  prezzoCent?: number | null
  daRestituire?: boolean
  predefinita?: boolean
}

export type TipoCopia = 'automatica' | 'manuale' | 'sicurezza'

/** Pannello di controllo dell'assistenza (docs §9.3). Le date sono in ora locale, es. 2026-12-19T09:12:00. */
export interface Pannello {
  dati: { versioneSchema: number; dimensione: number; integro: boolean; problemi: string[]; riferimentiRotti: number }
  copie: { numero: number; spazio: number; ultima: Copia | null }
  allegati: { file: number; spazio: number }
  uso: {
    clienti: number
    pazienti: number
    lavorazioni: number
    lavorazioniAperte: number
    ultimiAccessi: { nome: string; quando: string }[]
    tentativiErrati: number
  }
  errori: RigaErrore[]
  erroriRecenti: number
}

export interface RigaErrore {
  quando: string | null
  livello: 'ERROR' | 'WARN'
  testo: string
}

export interface VoceRegistro {
  id: string
  quando: string
  chi: string | null
  assistenza: boolean
  azione: string
  entita: string | null
  riferimento: string | null
  dettagli: string | null
}

export interface Copia {
  nomeFile: string
  tipo: TipoCopia
  /** Ora locale, es. 2026-12-16T09:30:12 */
  creataIl: string
  dimensione: number
}

/** Quanti dati ci sono, in una copia o nel programma. */
export interface ContenutoDati {
  clienti: number
  pazienti: number
  lavorazioni: number
  ultimaLavorazione: string | null
}

export interface ConfrontoCopia {
  copia: Copia
  /** Versione del programma che l'ha creata. */
  programma: string
  contenuto: ContenutoDati
  /** I dati di adesso; null se non si aprono. */
  attuale: ContenutoDati | null
}

/** Una versione del programma più recente di quella in uso. */
export interface NuovaVersione {
  versione: string
  /** Byte da scaricare; null se l'installer non è ancora pronto. */
  dimensione: number | null
}

export interface DatiProfilo {
  nome: string
  qualifica: string
  ruolo: Ruolo
  tono: string
  persona: boolean
  attivo: boolean
  senzaPin: boolean
}

/** I permessi che si possono vedere e cambiare: titolare (fissi) e segreteria. */
export type PermessiRuoli = Record<'titolare' | 'segreteria', Permessi>

/* ------------------------------------------------------------------ Clienti */

export type TipoCliente = 'studio' | 'privato'

export interface ClienteApi {
  id: Id
  tipo: TipoCliente
  nome: string
  via: string
  cap: string
  citta: string
  provincia: string
  telefono: string
  whatsapp: string
  email: string
  daRicordare: string
  condizioni: string
  note: string
  etichette: string[]
  archiviatoIl: string | null
  creatoIl: string
  /** Campi personalizzati: id del campo → valore. */
  campi: Record<Id, string>
}

export type DatiCliente = Omit<ClienteApi, 'id' | 'archiviatoIl' | 'creatoIl' | 'campi'> & {
  /** Solo i campi da cambiare; un valore vuoto cancella. */
  campi?: Record<Id, string>
}

export interface ClienteInElenco {
  id: Id
  tipo: TipoCliente
  nome: string
  citta: string
  provincia: string
  telefono: string
  etichette: string[]
  archiviato: boolean
  dentisti: string[]
  pazienti: number
}

export interface ClienteSimile {
  id: Id
  nome: string
  citta: string
  archiviato: boolean
}

export type RuoloContatto = 'dentista' | 'segreteria' | 'amministrazione' | 'altro'

export interface ContattoApi {
  id: Id
  clienteId: Id
  ruolo: RuoloContatto
  titolo: string
  nome: string
  cognome: string
  telefono: string
  whatsapp: string
  email: string
  note: string
  attivo: boolean
}

export type DatiContatto = Omit<ContattoApi, 'id' | 'clienteId'>

export interface PazienteApi {
  id: Id
  clienteId: Id
  nome: string
  cognome: string
  sesso: 'M' | 'F' | null
}

export type DatiPaziente = Omit<PazienteApi, 'id' | 'clienteId'>

export type Canale = 'telefono' | 'whatsapp' | 'email' | 'persona'

export interface ComunicazioneApi {
  id: Id
  clienteId: Id
  contattoId: Id | null
  canale: Canale
  /** Ora locale, es. 2026-12-16T10:30 */
  quando: string
  testo: string
  autore: string | null
  lavorazioneId: Id | null
  /** Codice della lavorazione collegata, es. 2026-0001. */
  lavorazione: string | null
}

export interface DatiComunicazione {
  contattoId: Id | null
  canale: Canale
  quando: string | null
  testo: string
  lavorazioneId?: Id | null
}

export interface SchedaClienteApi {
  cliente: ClienteApi
  contatti: ContattoApi[]
  pazienti: PazienteApi[]
  comunicazioni: ComunicazioneApi[]
  /** Aperte e completate negli ultimi 14 giorni, compresi ritiri e tappe. */
  attivita: AttivitaApi[]
  /** Prezzi concordati, diversi dal listino; vuoto per chi non vede i prezzi. */
  prezzi: PrezzoClienteApi[]
}

/* ------------------------------------------------------------------ Lavorazioni */

export interface StatoLavorazioneApi {
  id: Id
  nome: string
  fase: Fase
  tono: Tono
  ordine: number
  attivo: boolean
}

export interface PrioritaApi {
  id: Id
  nome: string
  livello: number
  tono: Tono
  predefinita: boolean
}

export interface CategoriaApi {
  id: Id
  nome: string
  tono: Tono
}

export interface TipologiaApi {
  id: Id
  categoriaId: Id
  nome: string
  /** Vero: si scelgono gli elementi dentali; falso: si indica l'arcata, oppure quanti pezzi. */
  perElementi: boolean
  /** Si indica solo la quantità (attacchi, saldature…). */
  aPezzi: boolean
  attiva: boolean
  /** Prezzo di listino per elemento, arcata o pezzo; null se non c'è o se non si possono vedere i prezzi. */
  prezzoCent: number | null
  /** In quante voci è stata usata. */
  usi: number
}

/** Prezzo concordato con un cliente, al posto di quello di listino. */
export interface PrezzoClienteApi {
  tipologiaId: Id
  prezzoCent: number
}

export interface LaboratorioEsternoApi {
  id: Id
  nome: string
  telefono: string
  email: string
  indirizzo: string
  note: string
  attivo: boolean
}

export type DatiLaboratorioEsterno = Omit<LaboratorioEsternoApi, 'id'>

export interface ElenchiApi {
  stati: StatoLavorazioneApi[]
  priorita: PrioritaApi[]
  categorie: CategoriaApi[]
  tipologie: TipologiaApi[]
  materiali: string[]
  colori: string[]
  materialeRicevuto: { nome: string; daRestituire: boolean }[]
  motiviRifacimento: string[]
  laboratoriEsterni: LaboratorioEsternoApi[]
}

export type Arcata = 'superiore' | 'inferiore' | 'entrambe'

export interface VoceApi {
  id: Id
  tipologiaId: Id
  elementi: number[]
  arcata: Arcata | null
  materiale: string
  colore: string
  quantita: number
  /** Assente per chi non può vedere i prezzi. */
  prezzoCent: number | null
  note: string
}

export interface DatiVoce {
  id?: Id | null
  tipologiaId: Id
  elementi: number[]
  arcata: Arcata | null
  materiale: string
  colore: string
  quantita?: number | null
  prezzoCent?: number | null
  note: string
}

export interface MaterialeRicevutoApi {
  id: Id
  nome: string
  daRestituire: boolean
  restituitoIl: string | null
}

export interface LavorazioneApi {
  id: Id
  codice: string
  clienteId: Id
  prescrittoreId: Id | null
  pazienteId: Id | null
  etaPaziente: number | null
  ricevutaIl: string
  consegnaIl: string
  consegnaOra: string | null
  statoId: Id
  fase: Fase
  prioritaId: Id
  descrizione: string
  note: string
  voci: VoceApi[]
  materiale: MaterialeRicevutoApi[]
  totaleCent: number | null
  esterno: { laboratorioId: Id; laboratorio: string; inviataIl: string | null; rientroPrevisto: string | null; rientrataIl: string | null } | null
  rifacimentoDi: Id | null
  motivoRifacimento: string | null
  sospensione: { motivo: string; sollecitareIl: string | null } | null
  /** Istante UTC della consegna effettiva. */
  consegnataIl: string | null
  creataIl: string
  /** Campi personalizzati: id del campo → valore. */
  campi: Record<Id, string>
}

export interface DatiLavorazione {
  clienteId: Id
  prescrittoreId: Id | null
  pazienteId: Id | null
  nuovoPaziente: DatiPaziente | null
  etaPaziente: number | null
  ricevutaIl: string
  consegnaIl: string
  consegnaOra: string | null
  prioritaId: Id | null
  descrizione: string
  note: string
  voci: DatiVoce[]
  materiale: { id?: Id | null; nome: string; daRestituire: boolean }[]
  /** Ritiro appena fatto da cui nasce la lavorazione: il ritiro si collega a lei. */
  daRitiroId?: Id | null
  /** Solo i campi personalizzati da cambiare; un valore vuoto cancella. */
  campi?: Record<Id, string>
}

export interface DatiCambioStato {
  statoId: Id
  nota?: string
  motivo?: string
  sollecitareIl?: string | null
  laboratorioId?: Id | null
  rientroPrevisto?: string | null
}

export interface EventoStorico {
  id: Id
  daStatoId: Id | null
  aStatoId: Id
  /** Istante UTC. */
  quando: string
  autore: string | null
  nota: string
}

export interface VoceBreve {
  tipologiaId: Id
  elementi: number[]
  arcata: Arcata | null
}

export interface LavorazioneInElenco {
  id: Id
  codice: string
  clienteId: Id
  cliente: string
  clienteTipo: TipoCliente
  dentista: string | null
  paziente: string | null
  etaPaziente: number | null
  ricevutaIl: string
  consegnaIl: string
  consegnaOra: string | null
  statoId: Id
  fase: Fase
  prioritaId: Id
  voci: VoceBreve[]
  totaleCent: number | null
  rifacimento: boolean
  daRestituire: boolean
  consegnataIl: string | null
  sollecitareIl: string | null
}

/** Un lavoro sulla schermata del laboratorio: senza paziente e senza prezzo. */
export interface LavoroSchermoApi {
  codice: string
  cliente: string
  voci: string[]
  consegnaIl: string
  consegnaOra: string | null
  inRitardo: boolean
  livelloPriorita: number
  fase: Fase
  stato: string
  tono: Tono
}

export interface SchermoApi {
  laboratorio: string
  calendario: Calendario
  dimostrativo: boolean
  lavori: LavoroSchermoApi[]
  sospese: number
}

export interface Collegata {
  id: Id
  codice: string
  motivo: string | null
  statoId: Id | null
}

export interface SchedaLavorazioneApi {
  lavorazione: LavorazioneApi
  storico: EventoStorico[]
  cliente: ClienteApi
  contatti: ContattoApi[]
  dentista: ContattoApi | null
  paziente: PazienteApi | null
  originale: Collegata | null
  rifacimenti: Collegata[]
  comunicazioni: ComunicazioneApi[]
  allegati: AllegatoApi[]
  attivita: AttivitaApi[]
}

/* ------------------------------------------------------------------ Attività, giro e agenda */

export type TipoTappa = 'ritiro' | 'consegna' | 'tappa'

export interface TipoAttivitaApi {
  id: Id
  nome: string
  tono: Tono
  /** Ritiri e altre tappe finiscono nel giro del giorno. */
  tappa: TipoTappa | null
  attivo: boolean
}

export interface TipoImpegnoApi {
  id: Id
  nome: string
  tono: Tono
  attivo: boolean
}

export interface ElenchiAgendaApi {
  tipiAttivita: TipoAttivitaApi[]
  tipiImpegno: TipoImpegnoApi[]
}

export interface AttivitaApi {
  id: Id
  tipoId: Id
  tappa: TipoTappa | null
  titolo: string
  /** Giorno, es. 2026-12-18. */
  scadenza: string | null
  /** Ora, es. 12:00. */
  ora: string | null
  clienteId: Id | null
  cliente: string | null
  contattoId: Id | null
  contatto: string | null
  lavorazioneId: Id | null
  /** Codice della lavorazione collegata. */
  lavorazione: string | null
  assegnataA: Id | null
  assegnataANome: string | null
  prioritaId: Id
  promemoria: boolean
  note: string
  /** Creata da una lavorazione sospesa o affidata all'esterno. */
  automatica: boolean
  /** Ritiro per cui si è scelto di non registrare una lavorazione. */
  senzaLavorazione: boolean
  /** Istante UTC. */
  fattaIl: string | null
  fattaDa: string | null
  creataIl: string
}

export interface DatiAttivita {
  tipoId: Id
  titolo: string
  scadenza: string | null
  ora: string | null
  clienteId: Id | null
  contattoId: Id | null
  lavorazioneId: Id | null
  assegnataA: Id | null
  prioritaId: Id | null
  promemoria: boolean
  note: string
}

export interface TappaApi {
  /** "task:<id>" per ritiri e tappe, "job:<id>" per le consegne. */
  chiave: string
  tipo: TipoTappa
  attivitaId: Id | null
  lavorazioneId: Id | null
  codice: string | null
  clienteId: Id | null
  cliente: string | null
  indirizzo: string
  telefono: string
  /** Chi ha chiamato per il ritiro, o il dentista della lavorazione da consegnare. */
  contattoId: Id | null
  contatto: string | null
  /** "Entro le". */
  ora: string | null
  titolo: string
  note: string
  daRicordare: string
  /** Giorno previsto: per ciò che è rimasto indietro è precedente a quello del giro. */
  giorno: string
  inRitardo: boolean
  fatta: boolean
  fattaIl: string | null
  statoId: Id | null
  fase: Fase | null
  voci: VoceBreve[]
  paziente: string | null
  /** Materiale dello studio ancora da riportare (es. il modello). */
  daRestituire: { id: Id; nome: string }[]
  /** Ritiri: la lavorazione è già registrata (o non serve). */
  registrata: boolean
}

export interface GiornoGiroApi {
  giorno: string
  daFare: number
  totale: number
}

export interface ImpegnoApi {
  id: Id
  tipoId: Id
  titolo: string
  /** Ora locale, es. 2026-12-18T09:30; tutto il giorno: dalla mezzanotte alla mezzanotte dopo l'ultimo giorno. */
  inizio: string
  fine: string
  tuttoIlGiorno: boolean
  clienteId: Id | null
  cliente: string | null
  contattoId: Id | null
  contatto: string | null
  lavorazioneId: Id | null
  lavorazione: string | null
  luogo: string
  descrizione: string
  fatto: boolean
  creatoDa: string | null
}

export type DatiImpegno = Omit<ImpegnoApi, 'id' | 'cliente' | 'contatto' | 'lavorazione' | 'fatto' | 'creatoDa'>

export interface ConsegnaApi {
  lavorazioneId: Id
  codice: string
  cliente: string
  paziente: string | null
  consegnaIl: string
  consegnaOra: string | null
  statoId: Id
  fase: Fase
  voci: VoceBreve[]
}

export interface PeriodoApi {
  impegni: ImpegnoApi[]
  consegne: ConsegnaApi[]
  attivita: AttivitaApi[]
}

/* ------------------------------------------------------------------ Oggi, ricerca, riepiloghi */

export interface IndicatoriApi {
  aperte: number
  inRitardo: number
  /** Aperte (non sospese) con la consegna da oggi a domenica. */
  daConsegnareSettimana: number
  consegnateMese: number
  /** Consegnate nel mese entro il giorno previsto. */
  puntualiMese: number
  /** Solo per chi vede i prezzi. */
  valoreMeseCent: number | null
}

export interface SettimanaApi {
  /** Lunedì della settimana. */
  inizio: string
  ricevute: number
  consegnate: number
}

/** Lavorazione ferma: sospesa (motivo, da sollecitare il) o presso un laboratorio esterno (nome, rientro previsto). */
export interface FermaApi {
  id: Id
  codice: string
  cliente: string
  paziente: string | null
  fase: Fase
  motivo: string
  giorno: string | null
}

export interface CruscottoApi {
  indicatori: IndicatoriApi
  /** Aperte, non sospese, in ritardo o con la consegna entro due settimane. */
  scadenze: LavorazioneInElenco[]
  perStato: { statoId: Id; quante: number }[]
  andamento: SettimanaApi[]
  ferme: FermaApi[]
}

export interface RiquadroApi {
  id: string
  visibile: boolean
}

export type TipoTrovato = 'lavorazione' | 'cliente' | 'contatto' | 'paziente' | 'impegno' | 'attivita'

export interface TrovatoApi {
  tipo: TipoTrovato
  id: Id
  titolo: string
  dettaglio: string
  clienteId: Id | null
  /** Per un paziente: la lavorazione più recente. */
  lavorazioneId: Id | null
  statoId: Id | null
  /** Lavorazioni: consegna; appuntamenti e attività: il giorno. */
  giorno: string | null
  /** Consegnata o annullata, archiviato, fatto, disattivato. */
  chiuso: boolean
  tappa: 'ritiro' | 'tappa' | null
}

export interface VoceRiepilogoApi {
  descrizione: string
  quantita: number
  prezzoCent: number | null
}

export interface LavoroRiepilogoApi {
  id: Id
  codice: string
  ricevutaIl: string
  consegnataIl: string
  paziente: string | null
  voci: VoceRiepilogoApi[]
  rifacimento: boolean
  totaleCent: number | null
}

export interface GruppoRiepilogoApi {
  chiave: string
  /** Assente per i clienti privati (o le lavorazioni senza dentista). */
  dentista: string | null
  clienteId: Id
  cliente: string
  privato: boolean
  lavori: LavoroRiepilogoApi[]
  totaleCent: number | null
}

export interface RiepilogoMensileApi {
  anno: number
  mese: number
  gruppi: GruppoRiepilogoApi[]
  quante: number
  totaleCent: number | null
}

export interface ConteggioApi {
  nome: string
  quante: number
}

export interface ConsegnateApi {
  id: Id
  nome: string
  /** Per i dentisti: lo studio; per i clienti: la città. */
  dettaglio: string
  quante: number
  valoreCent: number | null
}

export interface MeseApi {
  /** "2026-12" */
  mese: string
  ricevute: number
  consegnate: number
  valoreCent: number | null
}

export interface StatisticheApi {
  da: string
  a: string
  ricevute: number
  consegnate: number
  puntuali: number
  giorniMedi: number | null
  valoreCent: number | null
  rifacimenti: number
  motiviRifacimento: ConteggioApi[]
  perTipologia: ConteggioApi[]
  perCliente: ConsegnateApi[]
  perDentista: ConsegnateApi[]
  perMese: MeseApi[]
}

/** File Excel appena salvato (nella cartella Download) e se si è aperto. */
export interface EsportatoApi {
  nome: string
  cartella: string
  aperto: boolean
}

/* ------------------------------------------------------------------ Allegati */

export type TipoAllegato = 'immagine' | 'pdf' | 'scansione' | 'altro'

export interface AllegatoApi {
  id: Id
  nome: string
  tipo: TipoAllegato
  /** In byte. */
  dimensione: number
  aggiuntoIl: string
  autore: string | null
}

/** Oltre questa dimensione il file non si allega (stesso limite del programma). */
export const ALLEGATO_MASSIMO = 50 * 1024 * 1024

/** Errore restituito dalla logica applicativa: il messaggio è già in italiano, pronto da mostrare. */
export class ErroreApi extends Error {
  constructor(
    readonly codice: string,
    messaggio: string,
    readonly attesaSecondi: number | null = null,
  ) {
    super(messaggio)
  }
}

async function chiama<T>(comando: string, argomenti?: InvokeArgs, opzioni?: InvokeOptions): Promise<T> {
  try {
    return await invoke<T>(comando, argomenti, opzioni)
  } catch (e) {
    if (e && typeof e === 'object' && 'messaggio' in e) {
      const x = e as { codice: string; messaggio: string; attesaSecondi?: number | null }
      throw new ErroreApi(x.codice, x.messaggio, x.attesaSecondi ?? null)
    }
    console.error(comando, e)
    throw new ErroreApi('ERRORE_INTERNO', 'Si è verificato un problema imprevisto. Riprova.')
  }
}

/** Messaggio da mostrare per qualsiasi errore. */
export const messaggioErrore = (e: unknown) => (e instanceof Error ? e.message : 'Si è verificato un problema imprevisto.')

export const api = {
  statoAvvio: () => chiama<StatoAvvio>('stato_avvio'),
  configuraPrimoAvvio: (dati: { laboratorio: string; titolare: { nome: string; pin: string }; segretario: { nome: string; pin: string } | null }) =>
    chiama<Sessione>('configura_primo_avvio', { dati }),

  accedi: (profiloId: Id, pin: string) => chiama<Sessione>('accedi', { profiloId, pin }),
  accediAssistenza: (password: string) => chiama<Sessione>('accedi_assistenza', { password }),
  esci: () => chiama<void>('esci'),
  /** null: si sta già usando l'ultima versione. */
  controllaAggiornamenti: () => chiama<NuovaVersione | null>('controlla_aggiornamenti'),
  /** Se riesce il programma si chiude, si aggiorna e si riapre da solo. */
  installaAggiornamento: () => chiama<void>('installa_aggiornamento'),
  entraInDimostrazione: () => chiama<void>('entra_in_dimostrazione'),
  esciDaDimostrazione: () => chiama<void>('esci_da_dimostrazione'),

  profili: () => chiama<Profilo[]>('profili'),
  creaProfilo: (dati: DatiProfilo, pin: string) => chiama<Profilo>('crea_profilo', { dati, pin }),
  modificaProfilo: (id: Id, dati: DatiProfilo) => chiama<Profilo>('modifica_profilo', { id, dati }),
  cambiaPin: (id: Id, attuale: string | null, nuovo: string) => chiama<void>('cambia_pin', { id, attuale, nuovo }),
  permessi: () => chiama<PermessiRuoli>('permessi'),
  impostaPermesso: (ruolo: Ruolo, permesso: keyof Permessi, valore: boolean) =>
    chiama<PermessiRuoli>('imposta_permesso', { ruolo, permesso, valore }),

  salvaLaboratorio: (dati: Laboratorio) => chiama<Laboratorio>('salva_laboratorio', { dati }),
  salvaPreferenze: (dati: Preferenze) => chiama<Preferenze>('salva_preferenze', { dati }),
  salvaCalendario: (dati: Calendario) => chiama<Calendario>('salva_calendario', { dati }),

  configurazioneElenchi: () => chiama<ConfigurazioneApi>('configurazione_elenchi'),
  salvaVoceElenco: (elenco: Elenco, id: Id | null, dati: DatiVoceElenco) => chiama<VoceElencoApi>('salva_voce_elenco', { elenco, id, dati }),
  eliminaVoceElenco: (elenco: Elenco, id: Id) => chiama<void>('elimina_voce_elenco', { elenco, id }),
  riordinaElenco: (elenco: Elenco, ids: Id[]) => chiama<void>('riordina_elenco', { elenco, ids }),

  campiPersonalizzati: () => chiama<CampoApi[]>('campi_personalizzati'),
  salvaCampo: (id: Id | null, dati: DatiCampo) => chiama<CampoApi>('salva_campo', { id, dati }),
  eliminaCampo: (id: Id) => chiama<void>('elimina_campo', { id }),
  riordinaCampi: (ids: Id[]) => chiama<void>('riordina_campi', { ids }),

  privacy: (mesi?: number) => chiama<{ impostazioni: Privacy; daAnonimizzare: number }>('privacy', { mesi: mesi ?? null }),
  /** Restituisce quanti pazienti sono stati anonimizzati subito. */
  salvaPrivacy: (dati: Privacy) => chiama<number>('salva_privacy', { dati }),

  copie: () => chiama<{ cartella: string; copie: Copia[] }>('copie'),
  creaCopia: () => chiama<Copia>('crea_copia'),
  esaminaCopia: (nomeFile: string) => chiama<ConfrontoCopia>('esamina_copia', { nomeFile }),
  importaCopia: async (file: File) => chiama<Copia>('importa_copia', new Uint8Array(await file.arrayBuffer())),
  ripristinaCopia: (nomeFile: string) => chiama<void>('ripristina_copia', { nomeFile }),
  apriCartella: (quale: 'dati' | 'copie') => chiama<void>('apri_cartella', { quale }),
  pannelloControllo: () => chiama<Pannello>('pannello_controllo'),
  registroOperazioni: (quante: number, salta: number, profilo: Id | null) =>
    chiama<VoceRegistro[]>('registro_operazioni', { quante, salta, profilo }),
  apriCartellaLog: () => chiama<void>('apri_cartella_log'),

  clienti: () => chiama<ClienteInElenco[]>('clienti'),
  schedaCliente: (id: Id) => chiama<SchedaClienteApi>('scheda_cliente', { id }),
  clientiSimili: (nome: string, escluso?: Id) => chiama<ClienteSimile[]>('clienti_simili', { nome, escluso: escluso ?? null }),
  etichette: () => chiama<string[]>('etichette'),
  salvaCliente: (id: Id | null, dati: DatiCliente) => chiama<ClienteApi>('salva_cliente', { id, dati }),
  salvaPrezzoCliente: (clienteId: Id, tipologiaId: Id, prezzoCent: number | null) =>
    chiama<PrezzoClienteApi[]>('salva_prezzo_cliente', { clienteId, tipologiaId, prezzoCent }),
  archiviaCliente: (id: Id, archiviato: boolean) => chiama<ClienteApi>('archivia_cliente', { id, archiviato }),
  eliminaCliente: (id: Id, conferma: string) => chiama<void>('elimina_cliente', { id, conferma }),
  salvaContatto: (id: Id | null, clienteId: Id, dati: DatiContatto) => chiama<ContattoApi>('salva_contatto', { id, clienteId, dati }),
  eliminaContatto: (id: Id) => chiama<void>('elimina_contatto', { id }),
  salvaPaziente: (id: Id | null, clienteId: Id, dati: DatiPaziente) => chiama<PazienteApi>('salva_paziente', { id, clienteId, dati }),
  pazientiSimili: (clienteId: Id, nome: string, cognome: string, escluso?: Id) =>
    chiama<PazienteApi[]>('pazienti_simili', { clienteId, nome, cognome, escluso: escluso ?? null }),
  eliminaPaziente: (id: Id) => chiama<void>('elimina_paziente', { id }),
  registraComunicazione: (clienteId: Id, dati: DatiComunicazione) => chiama<ComunicazioneApi>('registra_comunicazione', { clienteId, dati }),
  eliminaComunicazione: (id: Id) => chiama<void>('elimina_comunicazione', { id }),

  elenchiLavorazioni: () => chiama<ElenchiApi>('elenchi_lavorazioni'),
  lavorazioni: (filtro?: { clienteId?: Id; pazienteId?: Id }) => chiama<LavorazioneInElenco[]>('lavorazioni', { filtro: filtro ?? null }),
  /** Numeri del menu laterale: lavorazioni aperte e in ritardo, tappe di oggi, attività scadute o di oggi. */
  conteggiLavorazioni: () => chiama<{ aperte: number; inRitardo: number; giro: number; attivita: number }>('conteggi_lavorazioni'),
  schedaLavorazione: (id: Id) => chiama<SchedaLavorazioneApi>('scheda_lavorazione', { id }),
  /** Consegne già previste in ogni giorno, da oggi in poi. */
  caricoConsegne: (escludi: Id | null) => chiama<Record<string, number>>('carico_consegne', { escludi }),
  prossimoCodice: (ricevutaIl: string | null) => chiama<string>('prossimo_codice', { ricevutaIl }),
  salvaLavorazione: (id: Id | null, dati: DatiLavorazione) => chiama<LavorazioneApi>('salva_lavorazione', { id, dati }),
  cambiaStato: (id: Id, dati: DatiCambioStato) => chiama<LavorazioneApi>('cambia_stato_lavorazione', { id, dati }),
  spostaConsegna: (id: Id, consegnaIl: string, consegnaOra: string | null, motivo: string) =>
    chiama<LavorazioneApi>('sposta_consegna', { id, consegnaIl, consegnaOra, motivo }),
  segnaRestituito: (materialeId: Id, restituito: boolean) => chiama<LavorazioneApi>('segna_restituito', { materialeId, restituito }),
  creaRifacimento: (id: Id, motivo: string, gratuito: boolean, consegnaIl: string) =>
    chiama<LavorazioneApi>('crea_rifacimento', { id, motivo, gratuito, consegnaIl }),
  eliminaLavorazione: (id: Id, conferma: string) => chiama<void>('elimina_lavorazione', { id, conferma }),
  salvaLaboratorioEsterno: (id: Id | null, dati: DatiLaboratorioEsterno) =>
    chiama<LaboratorioEsternoApi>('salva_laboratorio_esterno', { id, dati }),

  /** Il file viaggia così com'è; lavorazione e nome nelle intestazioni (solo ASCII, quindi codificati). */
  aggiungiAllegato: async (lavorazioneId: Id, file: File) =>
    chiama<AllegatoApi>('aggiungi_allegato', new Uint8Array(await file.arrayBuffer()), {
      headers: { 'x-lavorazione': encodeURIComponent(lavorazioneId), 'x-nome': encodeURIComponent(file.name) },
    }),
  apriAllegato: (id: Id) => chiama<void>('apri_allegato', { id }),
  mostraAllegato: (id: Id) => chiama<void>('mostra_allegato', { id }),
  togliAllegato: (id: Id) => chiama<void>('togli_allegato', { id }),

  elenchiAgenda: () => chiama<ElenchiAgendaApi>('elenchi_agenda'),
  attivita: (filtro?: { clienteId?: Id; lavorazioneId?: Id; tappe?: boolean }) =>
    chiama<AttivitaApi[]>('attivita', { filtro: filtro ?? null }),
  leggiAttivita: (id: Id) => chiama<AttivitaApi>('leggi_attivita', { id }),
  salvaAttivita: (id: Id | null, dati: DatiAttivita) => chiama<AttivitaApi>('salva_attivita', { id, dati }),
  completaAttivita: (id: Id, fatta: boolean) => chiama<AttivitaApi>('completa_attivita', { id, fatta }),
  eliminaAttivita: (id: Id) => chiama<void>('elimina_attivita', { id }),
  ritiriDaRegistrare: () => chiama<AttivitaApi[]>('ritiri_da_registrare'),
  ritiroSenzaLavorazione: (id: Id) => chiama<AttivitaApi>('ritiro_senza_lavorazione', { id }),
  /** Attività con promemoria arrivate all'ora: ognuna viene restituita una volta sola. */
  promemoria: () => chiama<AttivitaApi[]>('promemoria'),

  giro: (giorno: string) => chiama<TappaApi[]>('giro', { giorno }),
  giorniGiro: (da: string, quanti: number) => chiama<GiornoGiroApi[]>('giorni_giro', { da, quanti }),
  ordinaGiro: (giorno: string, chiavi: string[]) => chiama<void>('ordina_giro', { giorno, chiavi }),

  agenda: (da: string, a: string) => chiama<PeriodoApi>('agenda', { da, a }),
  salvaImpegno: (id: Id | null, dati: DatiImpegno) => chiama<ImpegnoApi>('salva_impegno', { id, dati }),
  spostaImpegno: (id: Id, inizio: string, fine: string, tuttoIlGiorno: boolean) =>
    chiama<ImpegnoApi>('sposta_impegno', { id, inizio, fine, tuttoIlGiorno }),
  completaImpegno: (id: Id, fatto: boolean) => chiama<ImpegnoApi>('completa_impegno', { id, fatto }),
  eliminaImpegno: (id: Id) => chiama<void>('elimina_impegno', { id }),

  oggi: () => chiama<CruscottoApi>('oggi'),
  /** Vuoto se il profilo non ha mai scelto i riquadri: valgono quelli predefiniti. */
  riquadriOggi: () => chiama<RiquadroApi[]>('riquadri_oggi'),
  salvaRiquadriOggi: (riquadri: RiquadroApi[]) => chiama<RiquadroApi[]>('salva_riquadri_oggi', { riquadri }),
  /** Apre la schermata del laboratorio, sul secondo schermo se c'è. */
  apriSchermo: () => chiama<void>('apri_schermo'),
  schermo: () => chiama<SchermoApi>('schermo'),
  schermoIntero: () => chiama<void>('schermo_intero'),
  chiudiSchermo: () => chiama<void>('chiudi_schermo'),
  cerca: (testo: string) => chiama<TrovatoApi[]>('cerca', { testo }),
  riepilogoMensile: (anno: number, mese: number) => chiama<RiepilogoMensileApi>('riepilogo_mensile', { anno, mese }),
  statistiche: (da: string, a: string, filtro?: { clienteId?: Id; dentistaId?: Id }) =>
    chiama<StatisticheApi>('statistiche', { da, a, filtro: filtro ?? null }),
  esportaRiepilogo: (anno: number, mese: number) => chiama<EsportatoApi>('esporta_riepilogo', { anno, mese }),
  esportaLavorazioni: (ids: Id[]) => chiama<EsportatoApi>('esporta_lavorazioni', { ids }),
  esportaClienti: (ids: Id[]) => chiama<EsportatoApi>('esporta_clienti', { ids }),
  mostraEsportazione: (nome: string) => chiama<void>('mostra_esportazione', { nome }),
}
