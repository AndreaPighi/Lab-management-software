/**
 * Contratto con la logica applicativa (Rust) del programma desktop.
 * Ogni funzione corrisponde a un comando in src-tauri/src/commands.rs.
 * L'interfaccia non accede mai direttamente al database (docs §6.1).
 */
import { invoke } from '@tauri-apps/api/core'
import type { Id, Permessi, Profilo, Ruolo } from './types'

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

export interface StatoAvvio {
  stato: 'pronto' | 'primo_avvio' | 'errore'
  errore: string | null
  versione: string
  cartellaDati: string
  laboratorio: Laboratorio | null
  profili: Profilo[]
  preferenze: Preferenze | null
}

export type TipoCopia = 'automatica' | 'manuale' | 'sicurezza'

export interface Copia {
  nomeFile: string
  tipo: TipoCopia
  /** Ora locale, es. 2026-12-16T09:30:12 */
  creataIl: string
  dimensione: number
}

export interface DatiProfilo {
  nome: string
  qualifica: string
  ruolo: Ruolo
  tono: string
  persona: boolean
  attivo: boolean
}

export type PermessiRuoli = Record<Ruolo, Permessi>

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
}

export type DatiCliente = Omit<ClienteApi, 'id' | 'archiviatoIl' | 'creatoIl'>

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
}

export interface SchedaClienteApi {
  cliente: ClienteApi
  contatti: ContattoApi[]
  pazienti: PazienteApi[]
  comunicazioni: ComunicazioneApi[]
}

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

async function chiama<T>(comando: string, argomenti?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(comando, argomenti)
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
  esci: () => chiama<void>('esci'),

  profili: () => chiama<Profilo[]>('profili'),
  creaProfilo: (dati: DatiProfilo, pin: string) => chiama<Profilo>('crea_profilo', { dati, pin }),
  modificaProfilo: (id: Id, dati: DatiProfilo) => chiama<Profilo>('modifica_profilo', { id, dati }),
  cambiaPin: (id: Id, attuale: string | null, nuovo: string) => chiama<void>('cambia_pin', { id, attuale, nuovo }),
  permessi: () => chiama<PermessiRuoli>('permessi'),
  impostaPermesso: (ruolo: Ruolo, permesso: keyof Permessi, valore: boolean) =>
    chiama<PermessiRuoli>('imposta_permesso', { ruolo, permesso, valore }),

  salvaLaboratorio: (dati: Laboratorio) => chiama<Laboratorio>('salva_laboratorio', { dati }),
  salvaPreferenze: (dati: Preferenze) => chiama<Preferenze>('salva_preferenze', { dati }),

  copie: () => chiama<{ cartella: string; copie: Copia[] }>('copie'),
  creaCopia: () => chiama<Copia>('crea_copia'),
  apriCartella: (quale: 'dati' | 'copie') => chiama<void>('apri_cartella', { quale }),

  clienti: () => chiama<ClienteInElenco[]>('clienti'),
  schedaCliente: (id: Id) => chiama<SchedaClienteApi>('scheda_cliente', { id }),
  clientiSimili: (nome: string, escluso?: Id) => chiama<ClienteSimile[]>('clienti_simili', { nome, escluso: escluso ?? null }),
  etichette: () => chiama<string[]>('etichette'),
  salvaCliente: (id: Id | null, dati: DatiCliente) => chiama<ClienteApi>('salva_cliente', { id, dati }),
  archiviaCliente: (id: Id, archiviato: boolean) => chiama<ClienteApi>('archivia_cliente', { id, archiviato }),
  eliminaCliente: (id: Id, conferma: string) => chiama<void>('elimina_cliente', { id, conferma }),
  salvaContatto: (id: Id | null, clienteId: Id, dati: DatiContatto) => chiama<ContattoApi>('salva_contatto', { id, clienteId, dati }),
  eliminaContatto: (id: Id) => chiama<void>('elimina_contatto', { id }),
  salvaPaziente: (id: Id | null, clienteId: Id, dati: DatiPaziente) => chiama<PazienteApi>('salva_paziente', { id, clienteId, dati }),
  pazientiSimili: (clienteId: Id, nome: string, cognome: string, escluso?: Id) =>
    chiama<PazienteApi[]>('pazienti_simili', { clienteId, nome, cognome, escluso: escluso ?? null }),
  eliminaPaziente: (id: Id) => chiama<void>('elimina_paziente', { id }),
  registraComunicazione: (clienteId: Id, dati: { contattoId: Id | null; canale: Canale; quando: string | null; testo: string }) =>
    chiama<ComunicazioneApi>('registra_comunicazione', { clienteId, dati }),
  eliminaComunicazione: (id: Id) => chiama<void>('elimina_comunicazione', { id }),
}
