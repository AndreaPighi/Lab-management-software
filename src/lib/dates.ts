import {
  addDays,
  differenceInCalendarDays,
  format,
  isSameDay,
  parseISO,
  startOfToday,
} from 'date-fns'
import { it } from 'date-fns/locale'

/**
 * Convenzioni sulle date (vedi docs/01-analisi-e-progettazione.md §8.1):
 * - date di calendario come stringhe 'yyyy-MM-dd' (nessun fuso orario);
 * - orari degli impegni come ora locale italiana 'yyyy-MM-ddTHH:mm'.
 */
export type DataISO = string

export const oggi = () => startOfToday()
export const daISO = (d: DataISO) => parseISO(d)
export const aISO = (d: Date): DataISO => format(d, 'yyyy-MM-dd')
export const aISOOra = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm")
export const traGiorni = (n: number): DataISO => aISO(addDays(oggi(), n))

export const fmt = (d: Date | DataISO, schema: string) =>
  format(typeof d === 'string' ? parseISO(d) : d, schema, { locale: it })

/** 16/12/2026 */
export const dataBreve = (d: Date | DataISO) => fmt(d, 'dd/MM/yyyy')
/** 16 dic */
export const dataCompatta = (d: Date | DataISO) => fmt(d, 'd MMM')
/** mercoledì 16 dicembre 2026 */
export const dataEstesa = (d: Date | DataISO) => fmt(d, 'EEEE d MMMM yyyy')
/** mer 16 dic */
export const dataConGiorno = (d: Date | DataISO) => fmt(d, 'EEE d MMM')
export const ora = (d: Date | string) => fmt(d, 'HH:mm')

export const maiuscolaIniziale = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/* ------------------------------------------------------------------
   Festività italiane (nazionali). La Pasqua si calcola con l'algoritmo
   di Meeus/Jones/Butcher; il Lunedì dell'Angelo è il giorno successivo.
   ------------------------------------------------------------------ */
export function pasqua(anno: number): Date {
  const a = anno % 19
  const b = Math.floor(anno / 100)
  const c = anno % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mese = Math.floor((h + l - 7 * m + 114) / 31)
  const giorno = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(anno, mese - 1, giorno)
}

export function festivitaItaliane(anno: number): { data: DataISO; nome: string }[] {
  const fisse: [string, string][] = [
    ['01-01', 'Capodanno'],
    ['01-06', 'Epifania'],
    ['04-25', 'Festa della Liberazione'],
    ['05-01', 'Festa del Lavoro'],
    ['06-02', 'Festa della Repubblica'],
    ['08-15', 'Ferragosto'],
    ['11-01', 'Ognissanti'],
    ['12-08', 'Immacolata Concezione'],
    ['12-25', 'Natale'],
    ['12-26', 'Santo Stefano'],
  ]
  const p = pasqua(anno)
  return [
    ...fisse.map(([md, nome]) => ({ data: `${anno}-${md}`, nome })),
    { data: aISO(p), nome: 'Pasqua' },
    { data: aISO(addDays(p, 1)), nome: "Lunedì dell'Angelo" },
  ].sort((x, y) => x.data.localeCompare(y.data))
}

export function eFestivo(d: Date): string | undefined {
  return festivitaItaliane(d.getFullYear()).find((f) => f.data === aISO(d))?.nome
}

/* ------------------------------------------------------------------
   Calendario del laboratorio (Impostazioni → Agenda e orari): giorni
   lavorativi, chiusure, orari e preavviso. Il programma desktop lo imposta
   all'avvio; senza impostazioni valgono i giorni da lunedì a venerdì.
   ------------------------------------------------------------------ */
export interface CalendarioLaboratorio {
  /** Da lunedì a domenica. */
  giorniLavorativi: boolean[]
  inizio: string
  fine: string
  preavvisoGiorni: number
  /** Consegne con cui una giornata è piena; 0 = non avvisare mai. */
  giornataPiena: number
  chiusure: { nome: string; dal: DataISO; al: DataISO; ogniAnno: boolean }[]
}

let calendario: CalendarioLaboratorio = {
  giorniLavorativi: [true, true, true, true, true, false, false],
  inizio: '08:00',
  fine: '19:30',
  preavvisoGiorni: 2,
  giornataPiena: 5,
  chiusure: [],
}

export function impostaCalendario(c: CalendarioLaboratorio) {
  calendario = c
}

export const leggiCalendario = () => calendario

/** 0 = lunedì … 6 = domenica. */
export const indiceGiorno = (d: Date) => (d.getDay() + 6) % 7

/** Il nome della chiusura che comprende il giorno, se c'è (es. "Ferie estive"). */
export function chiusuraDel(d: Date): string | undefined {
  const iso = aISO(d)
  const md = iso.slice(5)
  for (const c of calendario.chiusure) {
    if (c.ogniAnno) {
      const da = c.dal.slice(5)
      const a = c.al.slice(5)
      if (da <= a ? md >= da && md <= a : md >= da || md <= a) return c.nome
    } else if (iso >= c.dal && iso <= c.al) return c.nome
  }
  return undefined
}

/** Perché il laboratorio è chiuso quel giorno: festività, chiusura o giorno di riposo. */
export function motivoChiusura(d: Date): string | undefined {
  return eFestivo(d) ?? chiusuraDel(d) ?? (calendario.giorniLavorativi[indiceGiorno(d)] ? undefined : 'Chiuso')
}

export function eLavorativo(d: Date) {
  return !motivoChiusura(d)
}

/** Giorni lavorativi tra oggi e la data (esclusa oggi). */
export function giorniLavorativiA(data: DataISO) {
  let n = 0
  let d = oggi()
  const fine = daISO(data)
  while (d < fine) {
    d = addDays(d, 1)
    if (eLavorativo(d)) n++
  }
  return n
}

/* ------------------------------------------------------------------
   Scadenze: testo e tono da mostrare accanto a una data di consegna
   ------------------------------------------------------------------ */
export type ToneScadenza = 'ritardo' | 'oggi' | 'vicina' | 'normale' | 'chiusa'

export function descriviScadenza(
  data: DataISO,
  orario?: string,
  opzioni: { chiusa?: boolean; preavvisoGiorni?: number } = {},
): { testo: string; tono: ToneScadenza; giorni: number } {
  const giorni = differenceInCalendarDays(daISO(data), oggi())
  const conOra = orario ? ` · ${orario}` : ''
  if (opzioni.chiusa) return { testo: dataCompatta(data), tono: 'chiusa', giorni }
  if (giorni < 0) {
    const n = Math.abs(giorni)
    return { testo: `In ritardo di ${n} ${n === 1 ? 'giorno' : 'giorni'}`, tono: 'ritardo', giorni }
  }
  if (giorni === 0) {
    const adesso = new Date()
    if (orario && format(adesso, 'HH:mm') > orario) return { testo: `Scaduta oggi alle ${orario}`, tono: 'ritardo', giorni }
    return { testo: `Oggi${conOra}`, tono: 'oggi', giorni }
  }
  if (giorni === 1) return { testo: `Domani${conOra}`, tono: 'vicina', giorni }
  const preavviso = opzioni.preavvisoGiorni ?? calendario.preavvisoGiorni
  const tono: ToneScadenza = giorniLavorativiA(data) <= preavviso ? 'vicina' : 'normale'
  if (giorni < 7) return { testo: `${maiuscolaIniziale(fmt(data, 'EEEE d'))}${conOra}`, tono, giorni }
  return { testo: `${dataCompatta(data)}${conOra}`, tono, giorni }
}

export const stessoGiorno = (a: DataISO, b: Date) => isSameDay(daISO(a), b)

export function saluto(d = new Date()) {
  const h = d.getHours()
  if (h < 13) return 'Buongiorno'
  if (h < 18) return 'Buon pomeriggio'
  return 'Buonasera'
}
