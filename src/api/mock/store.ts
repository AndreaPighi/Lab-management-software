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
} from '../types'
import { oggi } from '../../lib/dates'

export type TemaScelto = 'chiaro' | 'scuro' | 'sistema'

export interface WidgetDashboard {
  id: string
  titolo: string
  visibile: boolean
}

export interface Stato {
  utenteId: Id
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

const WIDGET_PREDEFINITI: WidgetDashboard[] = [
  { id: 'indicatori', titolo: 'Indicatori del mese', visibile: true },
  { id: 'giro', titolo: 'Giro di oggi', visibile: true },
  { id: 'scadenze', titolo: 'In ritardo e in scadenza', visibile: true },
  { id: 'agenda', titolo: 'Appuntamenti di oggi', visibile: true },
  { id: 'attivita', titolo: 'Attività', visibile: true },
  { id: 'stati', titolo: 'Lavorazioni aperte per stato', visibile: true },
  { id: 'attenzione', titolo: 'Da sistemare', visibile: true },
  { id: 'andamento', titolo: 'Consegne delle ultime settimane', visibile: true },
]

let stato: Stato = {
  utenteId: 'u-titolare',
  clienti: demo.clienti,
  contatti: demo.contatti,
  pazienti: demo.pazienti,
  lavorazioni: demo.lavorazioni,
  impegni: demo.impegni,
  attivita: demo.attivita,
  comunicazioni: demo.comunicazioni,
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
  cambiaUtente(utenteId: Id) {
    aggiorna((s) => ({ ...s, utenteId }))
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
