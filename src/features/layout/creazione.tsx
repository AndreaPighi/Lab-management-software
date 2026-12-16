import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { NuovaLavorazione, type Precompilazione } from '../lavorazioni/NuovaLavorazione'
import { NuovoRitiro } from '../giro/NuovoRitiro'
import { NuovoImpegno } from '../agenda/NuovoImpegno'
import { NuovaAttivita } from '../attivita/NuovaAttivita'

/**
 * Creazioni rapide disponibili da ogni schermata (pulsante "+ Nuovo" e scorciatoie):
 * N = lavorazione, R = ritiro, A = appuntamento, T = attività.
 */
interface Apertura {
  lavorazione: (p?: Precompilazione) => void
  ritiro: (p?: { clienteId?: string }) => void
  impegno: (p?: { inizio?: string; fine?: string; tuttoIlGiorno?: boolean; clienteId?: string }) => void
  attivita: (p?: { clienteId?: string; lavorazioneId?: string }) => void
}

const Contesto = createContext<Apertura>({
  lavorazione: () => {},
  ritiro: () => {},
  impegno: () => {},
  attivita: () => {},
})

export const useCreazione = () => useContext(Contesto)

type Aperto =
  | { tipo: 'lavorazione'; dati?: Precompilazione }
  | { tipo: 'ritiro'; dati?: { clienteId?: string } }
  | { tipo: 'impegno'; dati?: { inizio?: string; fine?: string; tuttoIlGiorno?: boolean; clienteId?: string } }
  | { tipo: 'attivita'; dati?: { clienteId?: string; lavorazioneId?: string } }
  | null

const inCampoDiTesto = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null
  return !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))
}

export function FornitoreCreazione({ children }: { children: ReactNode }) {
  const [aperto, setAperto] = useState<Aperto>(null)
  const chiudi = useCallback(() => setAperto(null), [])

  const valore: Apertura = {
    lavorazione: (dati) => setAperto({ tipo: 'lavorazione', dati }),
    ritiro: (dati) => setAperto({ tipo: 'ritiro', dati }),
    impegno: (dati) => setAperto({ tipo: 'impegno', dati }),
    attivita: (dati) => setAperto({ tipo: 'attivita', dati }),
  }

  useEffect(() => {
    const tasto = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || inCampoDiTesto(e) || document.querySelector('[role="dialog"]')) return
      const k = e.key.toLowerCase()
      if (k === 'n') setAperto({ tipo: 'lavorazione' })
      else if (k === 'r') setAperto({ tipo: 'ritiro' })
      else if (k === 'a') setAperto({ tipo: 'impegno' })
      else if (k === 't') setAperto({ tipo: 'attivita' })
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', tasto)
    return () => window.removeEventListener('keydown', tasto)
  }, [])

  return (
    <Contesto.Provider value={valore}>
      {children}
      <NuovaLavorazione aperto={aperto?.tipo === 'lavorazione'} dati={aperto?.tipo === 'lavorazione' ? aperto.dati : undefined} onChiudi={chiudi} />
      <NuovoRitiro aperto={aperto?.tipo === 'ritiro'} dati={aperto?.tipo === 'ritiro' ? aperto.dati : undefined} onChiudi={chiudi} />
      <NuovoImpegno aperto={aperto?.tipo === 'impegno'} dati={aperto?.tipo === 'impegno' ? aperto.dati : undefined} onChiudi={chiudi} />
      <NuovaAttivita aperto={aperto?.tipo === 'attivita'} dati={aperto?.tipo === 'attivita' ? aperto.dati : undefined} onChiudi={chiudi} />
    </Contesto.Provider>
  )
}
