import { differenceInCalendarDays, parseISO } from 'date-fns'
import type { Copia, TipoCopia } from '../api/desktop'
import { dataConGiorno, fmt, maiuscolaIniziale } from '../lib/dates'

/** "Oggi alle 09:30", "Ieri alle 08:02", "Lun 14 dic alle 08:01". */
export function quandoCopia(c: Copia, adesso = new Date()) {
  const d = parseISO(c.creataIl)
  const giorni = differenceInCalendarDays(adesso, d)
  const giorno = giorni === 0 ? 'oggi' : giorni === 1 ? 'ieri' : dataConGiorno(d)
  return maiuscolaIniziale(`${giorno} alle ${fmt(d, 'HH:mm')}`)
}

export const NOMI_TIPO_COPIA: Record<TipoCopia, string> = {
  automatica: 'Automatica',
  manuale: 'Fatta a mano',
  sicurezza: 'Prima di un aggiornamento',
}

export function dimensione(byte: number) {
  const n = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 })
  if (byte < 1024 * 1024) return `${n.format(Math.max(1, Math.round(byte / 1024)))} kB`
  return `${n.format(byte / (1024 * 1024))} MB`
}
