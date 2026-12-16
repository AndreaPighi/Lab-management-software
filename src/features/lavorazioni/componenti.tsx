import { AlertTriangle, ArrowUp, ChevronsUp, Clock } from 'lucide-react'
import { Link } from 'react-router'
import type { Lavorazione } from '../../api/types'
import type { Stato } from '../../api/mock/store'
import {
  clienteDi,
  contattoDi,
  eChiusa,
  faseDi,
  nomeContatto,
  nomePaziente,
  prioritaPerId,
  riassuntoLavorazione,
  statoPerId,
} from '../../api/selettori'
import { Pillola, Puntino } from '../../components/ui'
import { descriviScadenza } from '../../lib/dates'
import { cx } from '../../lib/format'

export function PillolaStato({ statoId }: { statoId: string }) {
  const st = statoPerId(statoId)
  return (
    <Pillola tono={st.tono} className={st.fase === 'annullata' ? 'line-through' : undefined}>
      {st.nome}
    </Pillola>
  )
}

export function IconaPriorita({ prioritaId, conTesto = false }: { prioritaId: string; conTesto?: boolean }) {
  const p = prioritaPerId(prioritaId)
  if (p.livello <= 1) return null
  const urgente = p.livello >= 3
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 text-[0.82rem] font-semibold',
        urgente ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-400',
      )}
      title={`Priorità ${p.nome.toLowerCase()}`}
    >
      {urgente ? <ChevronsUp className="size-4" aria-hidden="true" /> : <ArrowUp className="size-4" aria-hidden="true" />}
      {conTesto ? p.nome : <span className="sr-only">Priorità {p.nome}</span>}
    </span>
  )
}

/** Solo il ritardo ha un riquadro colorato; "oggi" è testo ambra; il resto è testo semplice. */
const stiliScadenza = {
  ritardo: 'bg-red-50 text-red-700 ring-red-200 dark:bg-red-400/12 dark:text-red-300 dark:ring-red-400/25',
  oggi: 'bg-transparent text-amber-700 ring-transparent px-0 font-semibold dark:text-amber-400',
  vicina: 'bg-transparent text-fg ring-transparent px-0 font-semibold',
  normale: 'bg-transparent text-fg-2 ring-transparent px-0',
  chiusa: 'bg-transparent text-fg-3 ring-transparent px-0',
}

export function ChipScadenza({ l, compatto }: { l: Lavorazione; compatto?: boolean }) {
  const chiusa = eChiusa(l) || faseDi(l) === 'sospesa'
  const s = descriviScadenza(l.consegnaIl, l.consegnaOra, { chiusa })
  return (
    <span
      className={cx(
        'tabular inline-flex h-6 items-center gap-1 rounded-md px-2 text-[0.82rem] font-medium whitespace-nowrap ring-1 ring-inset',
        stiliScadenza[s.tono],
        compatto && 'h-5 text-[0.78rem]',
      )}
    >
      {s.tono === 'ritardo' ? <AlertTriangle className="size-3.5" aria-hidden="true" /> : s.tono === 'oggi' ? <Clock className="size-3.5" aria-hidden="true" /> : null}
      {s.testo}
    </span>
  )
}

/** Riga compatta usata in dashboard, scheda cliente e altri elenchi brevi. */
export function RigaLavorazione({ s, l, mostraCliente = true }: { s: Stato; l: Lavorazione; mostraCliente?: boolean }) {
  const cliente = clienteDi(s, l.clienteId)
  const dentista = contattoDi(s, l.prescrittoreId)
  return (
    <Link
      to={`/lavorazioni/${l.id}`}
      className="group flex items-center gap-3 rounded-lg px-2.5 py-2 transition-colors hover:bg-surface-2"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="tabular text-[0.8rem] font-semibold text-fg-3">{l.codice}</span>
          <span className="truncate text-[0.93rem] font-medium text-fg group-hover:text-accent-soft-fg">
            {nomePaziente(s, l.pazienteId)}
          </span>
          <IconaPriorita prioritaId={l.prioritaId} />
        </div>
        <p className="truncate text-[0.84rem] text-fg-3">
          {riassuntoLavorazione(l)}
          {mostraCliente && ` · ${dentista ? nomeContatto(dentista, true) : cliente?.nome}`}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <ChipScadenza l={l} compatto />
        <span className="inline-flex items-center gap-1.5 text-[0.78rem] text-fg-3">
          <Puntino tono={statoPerId(l.statoId).tono} className="size-1.5" />
          {statoPerId(l.statoId).nome}
        </span>
      </div>
    </Link>
  )
}
