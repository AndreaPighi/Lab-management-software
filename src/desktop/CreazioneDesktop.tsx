import { useEffect, useState, type ReactNode } from 'react'
import { ContestoCreazione, scorciatoiaValida, type Apertura, type Precompilazione } from '../features/layout/creazione-contesto'
import { DialogoAttivita, DialogoRitiro } from './attivita/dialoghi'
import { DialogoLavorazione } from './lavorazioni/DialogoLavorazione'

type Finestra =
  | { tipo: 'lavorazione'; dati: Precompilazione }
  | { tipo: 'ritiro'; clienteId?: string }
  | { tipo: 'attivita'; clienteId?: string; lavorazioneId?: string }

/**
 * Creazioni rapide nel programma desktop, da ogni schermata:
 * N = lavorazione, R = ritiro da fare, T = attività. Gli appuntamenti arrivano con l'agenda.
 */
export function FornitoreCreazioneDesktop({ children }: { children: ReactNode }) {
  const [finestra, setFinestra] = useState<Finestra | null>(null)

  const valore: Apertura = {
    lavorazione: (dati) => setFinestra({ tipo: 'lavorazione', dati: dati ?? {} }),
    ritiro: (dati) => setFinestra({ tipo: 'ritiro', clienteId: dati?.clienteId }),
    impegno: () => {},
    attivita: (dati) => setFinestra({ tipo: 'attivita', clienteId: dati?.clienteId, lavorazioneId: dati?.lavorazioneId }),
  }

  useEffect(() => {
    const tasti: Record<string, Finestra> = {
      n: { tipo: 'lavorazione', dati: {} },
      r: { tipo: 'ritiro' },
      t: { tipo: 'attivita' },
    }
    const tasto = (e: KeyboardEvent) => {
      const f = tasti[e.key.toLowerCase()]
      if (!f || !scorciatoiaValida(e)) return
      e.preventDefault()
      setFinestra(f)
    }
    window.addEventListener('keydown', tasto)
    return () => window.removeEventListener('keydown', tasto)
  }, [])

  const chiudi = () => setFinestra(null)

  return (
    <ContestoCreazione.Provider value={valore}>
      {children}
      {finestra?.tipo === 'lavorazione' && (
        <DialogoLavorazione
          clienteIniziale={finestra.dati.clienteId}
          prescrittoreIniziale={finestra.dati.prescrittoreId}
          daRitiroId={finestra.dati.daRitiroId}
          onChiudi={chiudi}
        />
      )}
      {finestra?.tipo === 'ritiro' && <DialogoRitiro clienteIniziale={finestra.clienteId} onChiudi={chiudi} />}
      {finestra?.tipo === 'attivita' && (
        <DialogoAttivita clienteIniziale={finestra.clienteId} lavorazioneIniziale={finestra.lavorazioneId} onChiudi={chiudi} />
      )}
    </ContestoCreazione.Provider>
  )
}
