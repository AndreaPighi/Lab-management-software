/**
 * Prezzi: come si leggono e si scrivono gli importi, e il prezzo proposto dal listino.
 * Il prezzo concordato con il cliente vince su quello di listino (stessa regola della logica applicativa).
 */
import type { Arcata, ElenchiApi, PrezzoClienteApi, TipologiaApi } from '../../api/desktop'
import type { Id } from '../../api/types'

/** "180", "180,5", "1.250,00", "180.50" → centesimi; null se non è un importo. */
export function centesimi(s: string): number | null {
  let t = s.trim().replace(/[\s€]/g, '')
  if (!t) return 0
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  return Math.round(Number(t) * 100)
}

const importo = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** 15000 → "150,00", per le caselle in cui si scrive. */
export const testoImporto = (c: number) => importo.format(c / 100)
export const testoPrezzo = (c: number | null) => (c ? testoImporto(c) : '')

/** A cosa si riferisce il prezzo di una tipologia. */
export const unita = (t: Pick<TipologiaApi, 'perElementi' | 'aPezzi'>) => (t.perElementi ? 'per elemento' : t.aPezzi ? 'a pezzo' : 'per arcata')

interface Misura {
  tipologiaId: Id
  elementi: number[]
  arcata: Arcata | null
  quantita: number | null
}

export interface Proposta {
  /** Prezzo di un elemento, di un'arcata o di un pezzo. */
  unitario: number
  volte: number
  totale: number
  /** Concordato con il cliente, al posto di quello di listino. */
  concordato: boolean
}

/** Il prezzo proposto per una voce; null se la tipologia non è a listino. */
export function proposta(e: ElenchiApi, prezzi: PrezzoClienteApi[], v: Misura): Proposta | null {
  const t = e.tipologie.find((x) => x.id === v.tipologiaId)
  if (!t) return null
  const concordato = prezzi.find((p) => p.tipologiaId === t.id)
  const unitario = concordato?.prezzoCent ?? t.prezzoCent
  if (unitario === null) return null
  const quantita = t.perElementi ? v.elementi.length || v.quantita || 1 : (v.quantita ?? 1)
  const volte = !t.perElementi && !t.aPezzi && v.arcata === 'entrambe' ? quantita * 2 : quantita
  return { unitario, volte, totale: unitario * volte, concordato: !!concordato }
}
