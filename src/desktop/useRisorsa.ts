import { useCallback, useEffect, useRef, useState } from 'react'
import { messaggioErrore } from '../api/desktop'

/**
 * Carica dati dalla logica applicativa e li ricarica su richiesta (dopo un salvataggio).
 * Durante una ricarica i dati precedenti restano visibili: niente sfarfallii.
 */
export function useRisorsa<T>(carica: () => Promise<T>, chiavi: unknown[]) {
  const [dati, setDati] = useState<T | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const funzione = useRef(carica)
  funzione.current = carica
  const giro = useRef(0)

  const ricarica = useCallback(async () => {
    const mio = ++giro.current
    try {
      const v = await funzione.current()
      if (mio === giro.current) {
        setDati(v)
        setErrore(null)
      }
    } catch (e) {
      if (mio === giro.current) setErrore(messaggioErrore(e))
    }
  }, [])

  useEffect(() => {
    void ricarica()
  }, chiavi)

  return { dati, errore, ricarica, setDati }
}
