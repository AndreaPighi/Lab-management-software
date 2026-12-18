/**
 * Stato della sessione nel programma desktop: dati di avvio, profilo che sta lavorando, blocco.
 * I dati veri restano nella logica applicativa (Rust): qui c'è solo ciò che serve all'interfaccia.
 */
import { useSyncExternalStore } from 'react'
import { impostaCalendario } from '../lib/dates'
import { api, messaggioErrore, type Calendario, type Laboratorio, type Preferenze, type Sessione, type StatoAvvio } from './desktop'
import type { Id, Profilo } from './types'

export interface StatoDesktop {
  /** null mentre il programma si sta avviando. */
  avvio: StatoAvvio | null
  erroreCaricamento: string | null
  sessione: Sessione | null
  /** Ultimo profilo che ha lavorato: dopo un blocco si propone direttamente il suo PIN. */
  ultimoProfiloId: Id | null
  bloccato: boolean
}

let stato: StatoDesktop = { avvio: null, erroreCaricamento: null, sessione: null, ultimoProfiloId: null, bloccato: false }
const ascoltatori = new Set<() => void>()

function aggiorna(modifica: Partial<StatoDesktop>) {
  stato = { ...stato, ...modifica }
  // Giorni lavorativi e chiusure valgono per tutte le date del programma.
  if (modifica.avvio?.calendario) impostaCalendario(modifica.avvio.calendario)
  ascoltatori.forEach((a) => a())
}

export function useDesktop<T>(selettore: (s: StatoDesktop) => T): T {
  return useSyncExternalStore(
    (cb) => {
      ascoltatori.add(cb)
      return () => ascoltatori.delete(cb)
    },
    () => selettore(stato),
  )
}

export const leggiDesktop = () => stato

async function ricaricaAvvio() {
  try {
    aggiorna({ avvio: await api.statoAvvio(), erroreCaricamento: null })
  } catch (e) {
    aggiorna({ erroreCaricamento: messaggioErrore(e) })
  }
}

export const azioniDesktop = {
  carica: ricaricaAvvio,

  entra(sessione: Sessione) {
    aggiorna({ sessione, ultimoProfiloId: sessione.utente.id, bloccato: false })
  },

  /** Blocca il programma: per continuare serve di nuovo il PIN dello stesso profilo. */
  async blocca() {
    if (!stato.sessione) return
    aggiorna({ sessione: null, bloccato: true })
    await api.esci().catch(() => {})
    await ricaricaAvvio()
  },

  /** Esce dal profilo: all'accesso si sceglie di nuovo chi sta lavorando. */
  async esci() {
    aggiorna({ sessione: null, bloccato: false })
    await api.esci().catch(() => {})
    await ricaricaAvvio()
  },

  aggiornaUtente(utente: Profilo) {
    if (stato.sessione?.utente.id === utente.id) aggiorna({ sessione: { ...stato.sessione, utente } })
  },

  impostaLaboratorio(laboratorio: Laboratorio) {
    if (stato.avvio) aggiorna({ avvio: { ...stato.avvio, laboratorio } })
  },

  impostaPreferenze(preferenze: Preferenze) {
    if (stato.avvio) aggiorna({ avvio: { ...stato.avvio, preferenze } })
  },

  impostaCalendario(calendario: Calendario) {
    if (stato.avvio) aggiorna({ avvio: { ...stato.avvio, calendario } })
  },
}
