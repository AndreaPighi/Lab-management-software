/**
 * Elenchi del modulo 3 (tipi di attività e di appuntamento) e il segnale "attività cambiate":
 * quando una finestra salva, completa o elimina un'attività, le pagine che le mostrano si ricaricano.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { addDays, format } from 'date-fns'
import { api, type AttivitaApi, type ElenchiAgendaApi, type TipoAttivitaApi, type TipoTappa } from '../../api/desktop'
import type { Id } from '../../api/types'
import { aISO, dataConGiorno, maiuscolaIniziale, oggi } from '../../lib/dates'
import { aggiornaConteggi } from '../conteggi'

let valore: ElenchiAgendaApi | null = null
let inCorso: Promise<void> | null = null
const ascoltatori = new Set<() => void>()

/** Da chiamare quando cambiano i tipi di attività o di impegno (Impostazioni). */
export function ricaricaElenchiAgenda() {
  return carica()
}

function carica() {
  inCorso = api
    .elenchiAgenda()
    .then((v) => {
      valore = v
      ascoltatori.forEach((a) => a())
    })
    .catch((e) => {
      inCorso = null
      console.error('elenchi dell’agenda non caricati', e)
    })
  return inCorso
}

/** Null finché gli elenchi non sono arrivati. */
export function useElenchiAgenda() {
  useEffect(() => {
    if (!valore && !inCorso) void carica()
  }, [])
  return useSyncExternalStore(
    (cb) => {
      ascoltatori.add(cb)
      return () => ascoltatori.delete(cb)
    },
    () => valore,
  )
}

export const tipoAttivitaDi = (e: ElenchiAgendaApi, id: Id): TipoAttivitaApi =>
  e.tipiAttivita.find((t) => t.id === id) ?? { id, nome: 'Attività', tono: 'gray', tappa: null, attivo: false }

/** Il tipo con cui si registrano i ritiri o le altre tappe del giro. */
export const tipoDellaTappa = (e: ElenchiAgendaApi, tappa: TipoTappa) => e.tipiAttivita.find((t) => t.tappa === tappa && t.attivo)

/* ------------------------------------------------------------------ Attività cambiate */

const osservatori = new Set<() => void>()

/** Da chiamare dopo ogni modifica: aggiorna i numeri del menu e le pagine aperte. */
export function attivitaCambiate() {
  void aggiornaConteggi()
  osservatori.forEach((o) => o())
}

export function useAttivitaCambiate(dopo: () => void) {
  const rif = useRef(dopo)
  useEffect(() => {
    rif.current = dopo
  })
  useEffect(() => {
    const o = () => rif.current()
    osservatori.add(o)
    return () => {
      osservatori.delete(o)
    }
  }, [])
}

/* ------------------------------------------------------------------ Date */

export type Gruppo = 'scadute' | 'oggi' | 'prossime' | 'senza'

export function gruppoDi(a: Pick<AttivitaApi, 'scadenza'>, oggiISO = aISO(oggi())): Gruppo {
  if (!a.scadenza) return 'senza'
  if (a.scadenza < oggiISO) return 'scadute'
  return a.scadenza === oggiISO ? 'oggi' : 'prossime'
}

/** "Oggi", "Domani", "Ieri", "Lun 21 dic". */
export function giornoRelativo(giorno: string) {
  const g = new Date(`${giorno}T00:00`)
  const o = oggi()
  if (aISO(g) === aISO(o)) return 'Oggi'
  if (aISO(g) === aISO(addDays(o, 1))) return 'Domani'
  if (aISO(g) === aISO(addDays(o, -1))) return 'Ieri'
  return maiuscolaIniziale(dataConGiorno(g))
}

/** "Oggi alle 15:00", "Lun 21 dic", "Senza scadenza". */
export function quandoAttivita(a: Pick<AttivitaApi, 'scadenza' | 'ora'>) {
  if (!a.scadenza) return 'Senza scadenza'
  return `${giornoRelativo(a.scadenza)}${a.ora ? ` alle ${a.ora}` : ''}`
}

/** Istante UTC → "Fatta oggi alle 10:12". */
export function quandoFatta(istante: string) {
  const d = new Date(istante)
  return `Fatta ${giornoRelativo(aISO(d)).toLowerCase()} alle ${format(d, 'HH:mm')}`
}
