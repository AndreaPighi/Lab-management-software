/**
 * Funzioni di calcolo sui dati (regole del §4 del documento di progettazione).
 * Sono funzioni pure: nel programma vero le stesse regole vivranno nella logica Rust
 * e saranno coperte da test automatici.
 */
import { differenceInCalendarDays, parseISO } from 'date-fns'
import {
  categorie,
  priorita as elencoPriorita,
  stati,
  tipiAttivita,
  tipiImpegno,
  tipologie,
  utenti,
} from './mock/dati-demo'
import type { Stato } from './mock/store'
import { FASI_APERTE, type Attivita, type Contatto, type Fase, type Id, type Lavorazione, type Tappa } from './types'
import { aISO, oggi } from '../lib/dates'

export const statoPerId = (id: Id) => stati.find((s) => s.id === id)!
export const prioritaPerId = (id: Id) => elencoPriorita.find((p) => p.id === id)!
export const tipologiaPerId = (id: Id) => tipologie.find((t) => t.id === id)!
export const categoriaPerId = (id: Id) => categorie.find((c) => c.id === id)!
export const tipoAttivitaPerId = (id: Id) => tipiAttivita.find((t) => t.id === id)!
export const tipoImpegnoPerId = (id: Id) => tipiImpegno.find((t) => t.id === id)!
export const utentePerId = (id: Id) => utenti.find((u) => u.id === id)!

export const faseDi = (l: Lavorazione): Fase => statoPerId(l.statoId).fase
export const eAperta = (l: Lavorazione) => FASI_APERTE.includes(faseDi(l))
export const eChiusa = (l: Lavorazione) => ['consegnata', 'annullata'].includes(faseDi(l))

/** In ritardo: non consegnata, non annullata, non sospesa e con consegna passata (§4.2). */
export function eInRitardo(l: Lavorazione, adesso = new Date()) {
  if (!eAperta(l)) return false
  const giorni = differenceInCalendarDays(parseISO(l.consegnaIl), oggi())
  if (giorni < 0) return true
  if (giorni === 0 && l.consegnaOra) {
    const [h, m] = l.consegnaOra.split(':').map(Number)
    return adesso.getHours() * 60 + adesso.getMinutes() > h * 60 + m
  }
  return false
}

export const totaleLavorazione = (l: Lavorazione) => l.voci.reduce((t, v) => t + v.prezzoCent, 0)

export function nomeContatto(c?: Contatto, breve = false) {
  if (!c) return ''
  if (breve) return [c.titolo, c.cognome].filter(Boolean).join(' ')
  return [c.titolo, c.nome, c.cognome].filter(Boolean).join(' ')
}

/** Ordine FDI da destra a sinistra del paziente: 18→11, 21→28, 48→41, 31→38. */
const posizioneFdi = (n: number) => {
  const q = Math.floor(n / 10)
  const d = n % 10
  return q === 1 || q === 4 ? q * 100 + (9 - d) : q * 100 + d
}

/** "14–16", "11, 21", "34–36" */
export function formattaElementi(elementi: number[]) {
  if (elementi.length === 0) return ''
  const ordinati = [...elementi].sort((a, b) => {
    const qa = Math.floor(a / 10)
    const qb = Math.floor(b / 10)
    const arcA = qa <= 2 ? 0 : 1
    const arcB = qb <= 2 ? 0 : 1
    if (arcA !== arcB) return arcA - arcB
    return posizioneFdi(a) - posizioneFdi(b)
  })
  const gruppi: number[][] = []
  for (const n of ordinati) {
    const g = gruppi[gruppi.length - 1]
    const ultimo = g?.[g.length - 1]
    if (ultimo !== undefined && Math.floor(ultimo / 10) === Math.floor(n / 10) && Math.abs(ultimo - n) === 1) g.push(n)
    else gruppi.push([n])
  }
  return gruppi.map((g) => (g.length > 2 ? `${g[0]}–${g[g.length - 1]}` : g.join(', '))).join(', ')
}

/** Descrizione breve di una voce: "Corona su impianto · 36", "Protesi totale · arcata superiore". */
export function descriviVoce(v: Lavorazione['voci'][number]) {
  const tipo = tipologiaPerId(v.tipologiaId).nome
  if (v.elementi.length) return `${tipo} · ${formattaElementi(v.elementi)}`
  if (v.arcata === 'entrambe') return `${tipo} · entrambe le arcate`
  if (v.arcata) return `${tipo} · arcata ${v.arcata}`
  return tipo
}

export function riassuntoLavorazione(l: Lavorazione) {
  if (l.voci.length === 0) return 'Lavorazione'
  if (l.voci.length === 1) return descriviVoce(l.voci[0])
  return `${descriviVoce(l.voci[0])} + ${l.voci.length - 1} ${l.voci.length === 2 ? 'altra voce' : 'altre voci'}`
}

export function nomePaziente(s: Stato, id?: Id, breve = false) {
  const p = s.pazienti.find((x) => x.id === id)
  if (!p) return '—'
  return breve ? `${p.nome[0]}. ${p.cognome}` : `${p.nome} ${p.cognome}`
}

export const clienteDi = (s: Stato, id?: Id) => s.clienti.find((c) => c.id === id)
export const contattoDi = (s: Stato, id?: Id) => s.contatti.find((c) => c.id === id)
export const lavorazioneDi = (s: Stato, id?: Id) => s.lavorazioni.find((l) => l.id === id)

/** Codice breve mostrato nei titoli: "0148". */
export const codiceBreve = (codice: string) => codice.split('-')[1] ?? codice

/* ------------------------------------------------------------------
   Giro del giorno (§4.4)
   ------------------------------------------------------------------ */
export function tappeDelGiorno(s: Stato, giorno: string): Tappa[] {
  const ritiriEAltre = s.attivita
    .filter((a) => a.scadenza === giorno && tipoAttivitaPerId(a.tipoId).tappa)
    .map<Tappa>((a) => {
      const tipo = tipoAttivitaPerId(a.tipoId).tappa!
      const contatto = contattoDi(s, a.contattoId)
      const lav = lavorazioneDi(s, a.lavorazioneId)
      return {
        id: `t-${a.id}`,
        tipo,
        attivitaId: a.id,
        lavorazioneId: a.lavorazioneId,
        clienteId: a.clienteId ?? '',
        contattoId: a.contattoId,
        ora: a.ora,
        titolo: a.titolo,
        dettaglio: lav
          ? `${lav.codice} · ${riassuntoLavorazione(lav)}`
          : contatto
            ? `Su richiesta di ${nomeContatto(contatto)}`
            : a.note,
        completata: a.stato === 'completata',
        ordine: a.ordineGiro ?? 99,
      }
    })

  const consegnePrevisteAltrove = new Set(
    s.attivita.filter((a) => tipoAttivitaPerId(a.tipoId).tappa === 'consegna' && a.lavorazioneId).map((a) => a.lavorazioneId),
  )

  const consegne = s.lavorazioni
    .filter(
      (l) =>
        !consegnePrevisteAltrove.has(l.id) &&
        ((l.consegnaIl === giorno && eAperta(l)) ||
          (faseDi(l) === 'consegnata' && l.consegnataIl?.startsWith(giorno) && l.consegnaIl === giorno)),
    )
    .map<Tappa>((l) => ({
      id: `t-${l.id}`,
      tipo: 'consegna',
      lavorazioneId: l.id,
      clienteId: l.clienteId,
      contattoId: l.prescrittoreId,
      ora: l.consegnaOra,
      titolo: `Consegna ${codiceBreve(l.codice)}`,
      dettaglio: `${riassuntoLavorazione(l)} · ${nomePaziente(s, l.pazienteId)}`,
      completata: faseDi(l) === 'consegnata',
      ordine: 50 + (l.consegnaOra ? parseInt(l.consegnaOra) : 20),
    }))

  const tutte = [...ritiriEAltre, ...consegne]
  const personalizzato = s.ordineGiro[giorno]
  if (personalizzato) {
    return tutte.sort((a, b) => indice(personalizzato, a.id) - indice(personalizzato, b.id))
  }
  return tutte.sort((a, b) => (a.ora ?? '99').localeCompare(b.ora ?? '99') || a.ordine - b.ordine)
}

const indice = (elenco: string[], id: string) => {
  const i = elenco.indexOf(id)
  return i === -1 ? 999 : i
}

/** Ritiri già fatti per cui la lavorazione non è ancora stata registrata. */
export const ritiriDaRegistrare = (s: Stato) =>
  s.attivita.filter((a) => tipoAttivitaPerId(a.tipoId).tappa === 'ritiro' && a.stato === 'completata' && a.registrata === false)

export const attivitaAperte = (s: Stato) => s.attivita.filter((a) => a.stato === 'da_fare' && !tipoAttivitaPerId(a.tipoId).tappa)

export function gruppoAttivita(a: Attivita): 'scadute' | 'oggi' | 'prossime' | 'senza' {
  if (!a.scadenza) return 'senza'
  const g = differenceInCalendarDays(parseISO(a.scadenza), oggi())
  if (g < 0) return 'scadute'
  if (g === 0) return 'oggi'
  return 'prossime'
}

export const oggiISO = () => aISO(oggi())
