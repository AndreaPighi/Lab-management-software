import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { NuovaLavorazione } from '../lavorazioni/NuovaLavorazione'
import { NuovoRitiro } from '../giro/NuovoRitiro'
import { NuovoImpegno } from '../agenda/NuovoImpegno'
import { NuovaAttivita } from '../attivita/NuovaAttivita'
import { ContestoCreazione, scorciatoiaValida, type Apertura, type Precompilazione } from './creazione-contesto'

export { useCreazione } from './creazione-contesto'

type Aperto =
  | { tipo: 'lavorazione'; dati?: Precompilazione }
  | { tipo: 'ritiro'; dati?: { clienteId?: string } }
  | { tipo: 'impegno'; dati?: { inizio?: string; fine?: string; tuttoIlGiorno?: boolean; clienteId?: string } }
  | { tipo: 'attivita'; dati?: { clienteId?: string; lavorazioneId?: string } }
  | null

/** Le finestre di creazione del prototipo (dati di esempio). */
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
      if (!scorciatoiaValida(e)) return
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
    <ContestoCreazione.Provider value={valore}>
      {children}
      <NuovaLavorazione aperto={aperto?.tipo === 'lavorazione'} dati={aperto?.tipo === 'lavorazione' ? aperto.dati : undefined} onChiudi={chiudi} />
      <NuovoRitiro aperto={aperto?.tipo === 'ritiro'} dati={aperto?.tipo === 'ritiro' ? aperto.dati : undefined} onChiudi={chiudi} />
      <NuovoImpegno aperto={aperto?.tipo === 'impegno'} dati={aperto?.tipo === 'impegno' ? aperto.dati : undefined} onChiudi={chiudi} />
      <NuovaAttivita aperto={aperto?.tipo === 'attivita'} dati={aperto?.tipo === 'attivita' ? aperto.dati : undefined} onChiudi={chiudi} />
    </ContestoCreazione.Provider>
  )
}
