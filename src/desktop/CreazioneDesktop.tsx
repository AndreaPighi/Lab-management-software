import { useEffect, useState, type ReactNode } from 'react'
import { ContestoCreazione, scorciatoiaValida, type Apertura, type Precompilazione } from '../features/layout/creazione-contesto'
import { DialogoLavorazione } from './lavorazioni/DialogoLavorazione'

/**
 * Creazioni rapide nel programma desktop. Per ora c'è la lavorazione (tasto N);
 * ritiri, appuntamenti e attività arrivano con il modulo 3.
 */
export function FornitoreCreazioneDesktop({ children }: { children: ReactNode }) {
  const [lavorazione, setLavorazione] = useState<Precompilazione | null>(null)

  const valore: Apertura = {
    lavorazione: (dati) => setLavorazione(dati ?? {}),
    ritiro: () => {},
    impegno: () => {},
    attivita: () => {},
  }

  useEffect(() => {
    const tasto = (e: KeyboardEvent) => {
      if (!scorciatoiaValida(e) || e.key.toLowerCase() !== 'n') return
      e.preventDefault()
      setLavorazione({})
    }
    window.addEventListener('keydown', tasto)
    return () => window.removeEventListener('keydown', tasto)
  }, [])

  return (
    <ContestoCreazione.Provider value={valore}>
      {children}
      {lavorazione && (
        <DialogoLavorazione
          clienteIniziale={lavorazione.clienteId}
          prescrittoreIniziale={lavorazione.prescrittoreId}
          onChiudi={() => setLavorazione(null)}
        />
      )}
    </ContestoCreazione.Provider>
  )
}
