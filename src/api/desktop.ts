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
}
