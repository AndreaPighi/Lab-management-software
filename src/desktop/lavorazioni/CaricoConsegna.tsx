/**
 * Sotto la data di consegna: quanto lavoro c'è già quel giorno. Se la giornata è piena, o il laboratorio
 * è chiuso, propone i giorni più liberi lì vicino: uno prima e uno dopo. È un consiglio, non un blocco.
 */
import { useEffect, useState } from 'react'
import { addDays } from 'date-fns'
import { CalendarClock } from 'lucide-react'
import { api } from '../../api/desktop'
import { Suggerimento } from '../../components/ui'
import { aISO, dataConGiorno, daISO, eLavorativo, fmt, leggiCalendario, maiuscolaIniziale, motivoChiusura, oggi } from '../../lib/dates'

/** Quanto lontano si cerca un giorno più libero. */
const GIORNI = 21

export function CaricoConsegna({
  data,
  onCambia,
  minimo,
  escludi,
  originale,
}: {
  data: string
  onCambia: (data: string) => void
  /** La consegna non può essere prima di questo giorno (la ricezione). */
  minimo?: string
  /** La lavorazione che si sta modificando: non conta contro se stessa. */
  escludi?: string
  /** La data già salvata: finché non cambia, niente avvisi. */
  originale?: string
}) {
  const [carico, setCarico] = useState<Record<string, number> | null>(null)
  useEffect(() => {
    let attivo = true
    api.caricoConsegne(escludi ?? null).then((c) => attivo && setCarico(c), () => {})
    return () => {
      attivo = false
    }
  }, [escludi])

  if (!carico || !/^\d{4}-\d{2}-\d{2}$/.test(data) || data < aISO(oggi()) || data === originale) return null

  const piena = leggiCalendario().giornataPiena
  const quante = (g: string) => carico[g] ?? 0
  const giorno = daISO(data)
  const chiuso = motivoChiusura(giorno)
  const troppe = piena > 0 && quante(data) >= piena

  if (!chiuso && !troppe) {
    const n = quante(data)
    return (
      <p className="text-[0.82rem] text-fg-3">
        {maiuscolaIniziale(dataConGiorno(data))}: {n === 0 ? 'nessun’altra consegna' : n === 1 ? 'un’altra consegna' : `altre ${n} consegne`}.
      </p>
    )
  }

  // Il più vicino prima e il più vicino dopo, tra i giorni di lavoro non ancora pieni.
  const limite = [aISO(addDays(oggi(), 1)), minimo ?? ''].sort()[1]
  const libero = (verso: 1 | -1) => {
    for (let i = 1; i <= GIORNI; i++) {
      const d = addDays(giorno, i * verso)
      const iso = aISO(d)
      if (iso < limite) return null
      if (eLavorativo(d) && (piena === 0 || quante(iso) < piena)) return iso
    }
    return null
  }
  const proposte = [libero(-1), libero(1)].filter((x) => x !== null)

  return (
    <Suggerimento icona={<CalendarClock />}>
      {chiuso ? (
        <>
          {maiuscolaIniziale(fmt(data, 'EEEE d MMMM'))} il laboratorio è chiuso{chiuso === 'Chiuso' ? '' : ` (${chiuso})`}.
        </>
      ) : (
        <>
          {maiuscolaIniziale(fmt(data, 'EEEE d MMMM'))} ci sono già <strong>{quante(data)} consegne</strong>.
        </>
      )}
      {proposte.length > 0 && (
        <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <span>{chiuso ? 'Giorni vicini:' : 'Più liberi:'}</span>
          {proposte.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => onCambia(g)}
              className="rounded-md bg-surface px-2 py-1 text-[0.82rem] font-medium text-fg shadow-sm ring-1 ring-line-strong ring-inset hover:ring-accent"
            >
              {maiuscolaIniziale(dataConGiorno(g))} <span className="font-normal text-fg-3">· {quante(g) === 0 ? 'libero' : quante(g)}</span>
            </button>
          ))}
        </span>
      )}
    </Suggerimento>
  )
}
