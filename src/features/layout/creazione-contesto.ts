import { createContext, useContext } from 'react'

/**
 * Creazioni rapide disponibili da ogni schermata (pulsante "+ Nuovo" e scorciatoie):
 * N = lavorazione, R = ritiro, A = appuntamento, T = attività.
 * Il prototipo e il programma desktop forniscono ciascuno le proprie finestre.
 */
export interface Precompilazione {
  clienteId?: string
  prescrittoreId?: string
  daRitiroId?: string
}

export interface Apertura {
  lavorazione: (p?: Precompilazione) => void
  ritiro: (p?: { clienteId?: string }) => void
  impegno: (p?: { inizio?: string; fine?: string; tuttoIlGiorno?: boolean; clienteId?: string }) => void
  attivita: (p?: { clienteId?: string; lavorazioneId?: string }) => void
}

export const ContestoCreazione = createContext<Apertura>({
  lavorazione: () => {},
  ritiro: () => {},
  impegno: () => {},
  attivita: () => {},
})

export const useCreazione = () => useContext(ContestoCreazione)

/** Le scorciatoie a una lettera non valgono mentre si scrive o con una finestra aperta. */
export function scorciatoiaValida(e: KeyboardEvent) {
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role="dialog"]')) return false
  const t = e.target as HTMLElement | null
  return !(t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)))
}
