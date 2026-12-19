/**
 * Elenchi del modulo Lavorazioni (stati, priorità, tipologie, materiali, laboratori esterni…)
 * e le funzioni per descrivere un lavoro a parole. Gli elenchi si caricano una volta sola
 * e si ricaricano solo quando cambiano (es. dopo aver aggiunto un laboratorio esterno).
 */
import { useEffect, useSyncExternalStore } from 'react'
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import { useDesktop } from '../../api/sessione-desktop'
import { api, type Arcata, type ElenchiApi, type PrioritaApi, type StatoLavorazioneApi, type VoceBreve } from '../../api/desktop'
import { FASI_APERTE, type Fase, type Id } from '../../api/types'
import { aISO, daISO, eLavorativo, oggi } from '../../lib/dates'

let valore: ElenchiApi | null = null
let inCorso: Promise<void> | null = null
/** L'accesso per cui sono stati caricati: i prezzi di listino arrivano solo a chi può vederli. */
let accesso: unknown = null
const ascoltatori = new Set<() => void>()

export function ricaricaElenchi() {
  inCorso = api
    .elenchiLavorazioni()
    .then((v) => {
      valore = v
      ascoltatori.forEach((a) => a())
    })
    .catch((e) => {
      inCorso = null
      console.error('elenchi non caricati', e)
    })
  return inCorso
}

/** Null finché gli elenchi non sono arrivati (pochi millisecondi alla prima apertura). */
export function useElenchi() {
  const sessione = useDesktop((s) => s.sessione)
  useEffect(() => {
    if (!sessione || (inCorso && accesso === sessione)) return
    accesso = sessione
    void ricaricaElenchi()
  }, [sessione])
  return useSyncExternalStore(
    (cb) => {
      ascoltatori.add(cb)
      return () => ascoltatori.delete(cb)
    },
    () => valore,
  )
}

/* ------------------------------------------------------------------ Ricerche negli elenchi */

export const statoDi = (e: ElenchiApi, id: Id): StatoLavorazioneApi =>
  e.stati.find((s) => s.id === id) ?? { id, nome: 'Stato sconosciuto', fase: 'da_iniziare', tono: 'gray', ordine: 99, attivo: false }

export const prioritaDi = (e: ElenchiApi, id: Id): PrioritaApi =>
  e.priorita.find((p) => p.id === id) ?? { id, nome: '—', livello: 1, tono: 'gray', predefinita: false }

/** Il primo stato (in ordine) di una fase: quello in cui si sposta il lavoro con i pulsanti rapidi. */
export const statoDellaFase = (e: ElenchiApi, fase: Fase) =>
  e.stati.filter((s) => s.fase === fase && s.attivo).sort((a, b) => a.ordine - b.ordine)[0] as StatoLavorazioneApi | undefined

export const nomeTipologia = (e: ElenchiApi, id: Id) => e.tipologie.find((t) => t.id === id)?.nome ?? 'Voce'

/* ------------------------------------------------------------------ Descrizioni */

/** "14–16", "11, 12, 21, 22", "34–36": per quadrante, in ordine numerico. */
export function formattaElementi(elementi: number[]) {
  if (elementi.length === 0) return ''
  const ordinati = [...elementi].sort((a, b) => a - b)
  const gruppi: number[][] = []
  for (const n of ordinati) {
    const g = gruppi[gruppi.length - 1]
    const ultimo = g?.[g.length - 1]
    if (ultimo !== undefined && Math.floor(ultimo / 10) === Math.floor(n / 10) && n - ultimo === 1) g.push(n)
    else gruppi.push([n])
  }
  return gruppi.map((g) => (g.length > 2 ? `${g[0]}–${g[g.length - 1]}` : g.join(', '))).join(', ')
}

const NOMI_ARCATA: Record<Arcata, string> = { superiore: 'arcata superiore', inferiore: 'arcata inferiore', entrambe: 'entrambe le arcate' }

/** Dove: "11, 21" oppure "arcata superiore". */
export const doveVoce = (v: { elementi: number[]; arcata: Arcata | null }) =>
  v.elementi.length ? formattaElementi(v.elementi) : v.arcata ? NOMI_ARCATA[v.arcata] : ''

/** "Corona · 11, 21", "Protesi totale · arcata superiore". */
export function descriviVoce(e: ElenchiApi, v: VoceBreve) {
  const dove = doveVoce(v)
  return dove ? `${nomeTipologia(e, v.tipologiaId)} · ${dove}` : nomeTipologia(e, v.tipologiaId)
}

/** La prima voce e, se ce ne sono altre, quante. */
export function riassunto(e: ElenchiApi, voci: VoceBreve[]) {
  if (voci.length === 0) return 'Lavorazione'
  if (voci.length === 1) return descriviVoce(e, voci[0])
  return `${descriviVoce(e, voci[0])} + ${voci.length - 1} ${voci.length === 2 ? 'altra voce' : 'altre voci'}`
}

/* ------------------------------------------------------------------ Scadenze */

export const eAperta = (fase: Fase) => FASI_APERTE.includes(fase)
export const eChiusa = (fase: Fase) => fase === 'consegnata' || fase === 'annullata'

/** In ritardo: aperta (non sospesa) e con la consegna passata; oggi conta l'orario, se indicato. */
export function eInRitardo(l: { fase: Fase; consegnaIl: string; consegnaOra: string | null }, adesso = new Date()) {
  if (!eAperta(l.fase)) return false
  const giorni = differenceInCalendarDays(parseISO(l.consegnaIl), oggi())
  if (giorni < 0) return true
  return giorni === 0 && !!l.consegnaOra && format(adesso, 'HH:mm') > l.consegnaOra
}

/** Chi riguarda il lavoro: il paziente; per un privato senza paziente indicato, il privato stesso. */
export const persona = (l: { paziente: string | null; cliente: string; clienteTipo: 'studio' | 'privato' }) =>
  l.paziente ?? (l.clienteTipo === 'privato' ? l.cliente : 'Paziente non indicato')

/** "Mario Rossi" (per gli elenchi), dal nome e cognome di un contatto o di un paziente. */
export const nomeCompleto = (k: { titolo?: string; nome: string; cognome: string }) => [k.titolo, k.nome, k.cognome].filter(Boolean).join(' ')

/** La data che cade n giorni lavorativi dopo quella indicata (sabati, domeniche e festivi esclusi). */
export function piuGiorniLavorativi(da: string, n: number) {
  let d = daISO(da)
  let k = 0
  while (k < n) {
    d = addDays(d, 1)
    if (eLavorativo(d)) k++
  }
  return aISO(d)
}
