/**
 * Archivio in memoria usato dal PROTOTIPO.
 * Nel programma vero queste operazioni saranno comandi della logica applicativa (Rust),
 * che salvano nel database SQLite. Qui servono solo a rendere il prototipo navigabile:
 * le modifiche si perdono ricaricando la pagina.
 */
import { useSyncExternalStore } from 'react'
import { format } from 'date-fns'
import * as demo from './dati-demo'
import type {
  Attivita,
  Cliente,
  Comunicazione,
  Contatto,
  Id,
  Impegno,
  Lavorazione,
  Paziente,
  Permessi,
  Ruolo,
} from '../types'
import { oggi } from '../../lib/dates'
import { DESKTOP } from '../piattaforma'

export type TemaScelto = 'chiaro' | 'scuro' | 'sistema'

export interface WidgetDashboard {
  id: string
  titolo: string
  visibile: boolean
}

export interface Stato {
  utenteId: Id
  /** Vero dopo l'accesso con PIN; falso con il programma bloccato. */
  connesso: boolean
  /** Vero se il programma è stato bloccato da un profilo (all'accesso si propone quel profilo). */
  bloccato: boolean
  permessi: Record<Ruolo, Permessi>
  clienti: Cliente[]
  contatti: Contatto[]
  pazienti: Paziente[]
  lavorazioni: Lavorazione[]
  impegni: Impegno[]
  attivita: Attivita[]
  comunicazioni: Comunicazione[]
  /** Ordine personalizzato delle tappe del giro, per giorno. */
  ordineGiro: Record<string, Id[]>
  widget: WidgetDashboard[]
  ultimoNumero: number
}

/** Riquadri della pagina Oggi: visibili in partenza solo quelli di uso quotidiano. Gli altri si attivano da "Personalizza". */
const WIDGET_PREDEFINITI: WidgetDashboard[] = [
  { id: 'giro', titolo: 'Giro di oggi', visibile: true },
  { id: 'scadenze', titolo: 'In ritardo e in scadenza', visibile: true },
  { id: 'agenda', titolo: 'Appuntamenti di oggi', visibile: true },
  { id: 'attivita', titolo: 'Attività', visibile: true },
  { id: 'attenzione', titolo: 'Da sistemare', visibile: true },
  { id: 'carico', titolo: 'Consegne dei prossimi giorni', visibile: false },
  { id: 'stati', titolo: 'Lavorazioni aperte per stato', visibile: false },
  { id: 'andamento', titolo: 'Ricevute e consegnate', visibile: false },
]

/**
 * La sessione sopravvive al ricaricamento della pagina (non ai dati, che ripartono da capo):
 * così chi prova il prototipo non deve rifare l'accesso a ogni aggiornamento.
 */
const CHIAVE_SESSIONE = 'gl-sessione'
const sessioneSalvata = (() => {
  try {
    return sessionStorage.getItem(CHIAVE_SESSIONE)
  } catch {
    return null
  }
})()
const salvaSessione = (utenteId: Id | null) => {
  try {
    if (utenteId) sessionStorage.setItem(CHIAVE_SESSIONE, utenteId)
    else sessionStorage.removeItem(CHIAVE_SESSIONE)
  } catch {
    /* archiviazione non disponibile: si rifà l'accesso */
  }
}

/** Nel programma desktop i dati di esempio non devono mai comparire: l'archivio in memoria parte vuoto. */
const esempio = !DESKTOP

let stato: Stato = {
  utenteId: sessioneSalvata && demo.utenti.some((u) => u.id === sessioneSalvata) ? sessioneSalvata : 'u-titolare',
  connesso: !!sessioneSalvata,
  bloccato: false,
  permessi: structuredClone(demo.PERMESSI_RUOLO),
  clienti: esempio ? demo.clienti : [],
  contatti: esempio ? demo.contatti : [],
  pazienti: esempio ? demo.pazienti : [],
  lavorazioni: esempio ? demo.lavorazioni : [],
  impegni: esempio ? demo.impegni : [],
  attivita: esempio ? demo.attivita : [],
  comunicazioni: esempio ? demo.comunicazioni : [],
  ordineGiro: {},
  widget: WIDGET_PREDEFINITI,
  ultimoNumero: 159,
}

const ascoltatori = new Set<() => void>()

function aggiorna(fn: (s: Stato) => Stato) {
  stato = fn(stato)
  ascoltatori.forEach((a) => a())
}

export function useArchivio<T>(selettore: (s: Stato) => T): T {
  return useSyncExternalStore(
    (cb) => {
      ascoltatori.add(cb)
      return () => ascoltatori.delete(cb)
    },
    () => selettore(stato),
  )
}

/** Tutto lo stato (riferimento stabile finché non cambia): i dati derivati si calcolano nei componenti. */
export const useStato = () => useArchivio((s) => s)

export const leggi = () => stato

const adesso = () => format(new Date(), "yyyy-MM-dd'T'HH:mm")
let progressivo = 1000
const nuovoId = (prefisso: string) => `${prefisso}-${++progressivo}`

/* ------------------------------------------------------------------
   Operazioni
   ------------------------------------------------------------------ */

export const azioni = {
  /** Accesso riuscito (PIN verificato dalla schermata di accesso). */
  accedi(utenteId: Id) {
    salvaSessione(utenteId)
    aggiorna((s) => ({ ...s, utenteId, connesso: true, bloccato: false }))
  },

  /** Blocca il programma: serve di nuovo il PIN. Il profilo resta proposto per primo. */
  blocca() {
    salvaSessione(null)
    aggiorna((s) => ({ ...s, connesso: false, bloccato: true }))
  },

  /** Esce dal profilo: all'accesso si sceglie di nuovo chi sta lavorando. */
  esci() {
    salvaSessione(null)
    aggiorna((s) => ({ ...s, connesso: false, bloccato: false }))
  },

  impostaPermesso(ruolo: Ruolo, chiave: keyof Permessi, valore: boolean) {
    aggiorna((s) => ({ ...s, permessi: { ...s.permessi, [ruolo]: { ...s.permessi[ruolo], [chiave]: valore } } }))
  },

  cambiaStato(lavorazioneId: Id, aStatoId: Id, nota?: string) {
    aggiorna((s) => ({
      ...s,
      lavorazioni: s.lavorazioni.map((l) =>
        l.id !== lavorazioneId || l.statoId === aStatoId
          ? l
          : {
              ...l,
              statoId: aStatoId,
              consegnataIl: aStatoId === 's-consegnata' ? adesso() : l.statoId === 's-consegnata' ? undefined : l.consegnataIl,
              storico: [
                ...l.storico,
                { quando: adesso(), daStatoId: l.statoId, aStatoId, utenteId: s.utenteId, nota },
              ],
            },
      ),
    }))
  },

  spostaConsegna(lavorazioneId: Id, consegnaIl: string, consegnaOra?: string) {
    aggiorna((s) => ({
      ...s,
      lavorazioni: s.lavorazioni.map((l) =>
        l.id === lavorazioneId ? { ...l, consegnaIl, consegnaOra: consegnaOra ?? l.consegnaOra } : l,
      ),
    }))
  },

  aggiungiLavorazione(dati: Omit<Lavorazione, 'id' | 'codice' | 'storico'>): Lavorazione {
    const numero = stato.ultimoNumero + 1
    const nuova: Lavorazione = {
      ...dati,
      id: nuovoId('j'),
      codice: `${oggi().getFullYear()}-${String(numero).padStart(4, '0')}`,
      storico: [{ quando: adesso(), aStatoId: dati.statoId, utenteId: stato.utenteId }],
    }
    aggiorna((s) => ({ ...s, lavorazioni: [...s.lavorazioni, nuova], ultimoNumero: numero }))
    return nuova
  },

  aggiungiPaziente(dati: Omit<Paziente, 'id'>): Paziente {
    const nuovo = { ...dati, id: nuovoId('pz') }
    aggiorna((s) => ({ ...s, pazienti: [...s.pazienti, nuovo] }))
    return nuovo
  },

  completaAttivita(id: Id, completata: boolean) {
    aggiorna((s) => ({
      ...s,
      attivita: s.attivita.map((a) =>
        a.id === id
          ? { ...a, stato: completata ? 'completata' : 'da_fare', completataIl: completata ? adesso() : undefined }
          : a,
      ),
    }))
  },

  segnaRitiroRegistrato(id: Id) {
    aggiorna((s) => ({
      ...s,
      attivita: s.attivita.map((a) => (a.id === id ? { ...a, registrata: true } : a)),
    }))
  },

  aggiungiAttivita(dati: Omit<Attivita, 'id'>): Attivita {
    const nuova = { ...dati, id: nuovoId('a') }
    aggiorna((s) => ({ ...s, attivita: [...s.attivita, nuova] }))
    return nuova
  },

  aggiungiImpegno(dati: Omit<Impegno, 'id'>): Impegno {
    const nuovo = { ...dati, id: nuovoId('e') }
    aggiorna((s) => ({ ...s, impegni: [...s.impegni, nuovo] }))
    return nuovo
  },

  spostaImpegno(id: Id, inizio: string, fine: string, tuttoIlGiorno?: boolean) {
    aggiorna((s) => ({
      ...s,
      impegni: s.impegni.map((e) => (e.id === id ? { ...e, inizio, fine, tuttoIlGiorno } : e)),
    }))
  },

  spostaAttivita(id: Id, scadenza: string, ora?: string) {
    aggiorna((s) => ({
      ...s,
      attivita: s.attivita.map((a) => (a.id === id ? { ...a, scadenza, ora } : a)),
    }))
  },

  riordinaGiro(giorno: string, ids: Id[]) {
    aggiorna((s) => ({ ...s, ordineGiro: { ...s.ordineGiro, [giorno]: ids } }))
  },

  registraComunicazione(dati: Omit<Comunicazione, 'id' | 'utenteId' | 'quando'>) {
    const nuova: Comunicazione = { ...dati, id: nuovoId('m'), utenteId: stato.utenteId, quando: adesso() }
    aggiorna((s) => ({ ...s, comunicazioni: [nuova, ...s.comunicazioni] }))
  },

  impostaWidget(widget: WidgetDashboard[]) {
    aggiorna((s) => ({ ...s, widget }))
  },

  ripristinaWidget() {
    aggiorna((s) => ({ ...s, widget: WIDGET_PREDEFINITI }))
  },

  /** Usato dal pulsante "Annulla" dei messaggi: ripristina uno stato precedente. */
  ripristina(precedente: Stato) {
    aggiorna(() => precedente)
  },
}
