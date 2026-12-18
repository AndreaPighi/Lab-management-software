import { useEffect, useSyncExternalStore } from 'react'
import { api } from '../api/desktop'

/**
 * Numeri del menu laterale nel programma desktop (lavorazioni aperte e in ritardo).
 * Si aggiornano all'apertura, ogni minuto, quando la finestra torna in primo piano
 * e dopo ogni modifica alle lavorazioni (aggiornaConteggi).
 */
export interface Conteggi {
  aperte: number
  ritardo: number
  giro: number
  attivita: number
}

let valore: Conteggi = { aperte: 0, ritardo: 0, giro: 0, attivita: 0 }
const ascoltatori = new Set<() => void>()

export async function aggiornaConteggi() {
  try {
    const n = await api.conteggiLavorazioni()
    if (n.aperte === valore.aperte && n.inRitardo === valore.ritardo) return
    valore = { ...valore, aperte: n.aperte, ritardo: n.inRitardo }
    ascoltatori.forEach((a) => a())
  } catch {
    /* sessione chiusa o database non disponibile: restano gli ultimi numeri */
  }
}

export function useConteggiDesktop() {
  useEffect(() => {
    void aggiornaConteggi()
    const ogniMinuto = setInterval(() => void aggiornaConteggi(), 60_000)
    const fuoco = () => void aggiornaConteggi()
    window.addEventListener('focus', fuoco)
    return () => {
      clearInterval(ogniMinuto)
      window.removeEventListener('focus', fuoco)
    }
  }, [])
  return useSyncExternalStore(
    (cb) => {
      ascoltatori.add(cb)
      return () => ascoltatori.delete(cb)
    },
    () => valore,
  )
}
