import { AlertTriangle, ArrowUp, ChevronsUp, Clock } from 'lucide-react'
import { Link } from 'react-router'
import type { ElenchiApi, LavorazioneInElenco, PrioritaApi, StatoLavorazioneApi } from '../../api/desktop'
import type { Fase } from '../../api/types'
import { Pillola, Puntino } from '../../components/ui'
import { descriviScadenza } from '../../lib/dates'
import { cx } from '../../lib/format'
import { eChiusa, persona, prioritaDi, riassunto, statoDi } from './elenchi'

export function PillolaStato({ stato }: { stato: StatoLavorazioneApi }) {
  return (
    <Pillola tono={stato.tono} className={stato.fase === 'annullata' ? 'line-through' : undefined}>
      {stato.nome}
    </Pillola>
  )
}

/** Solo per le priorità sopra la normale: una freccia (alta) o due (urgente). */
export function IconaPriorita({ priorita, conTesto = false }: { priorita: PrioritaApi; conTesto?: boolean }) {
  if (priorita.livello <= 1) return null
  const urgente = priorita.livello >= 3
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 text-[0.82rem] font-semibold',
        urgente ? 'text-red-600 dark:text-red-400' : 'text-amber-700 dark:text-amber-400',
      )}
      title={`Priorità ${priorita.nome.toLowerCase()}`}
    >
      {urgente ? <ChevronsUp className="size-4" aria-hidden="true" /> : <ArrowUp className="size-4" aria-hidden="true" />}
      {conTesto ? priorita.nome : <span className="sr-only">Priorità {priorita.nome}</span>}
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

export function ChipScadenza({
  l,
  compatto,
}: {
  l: { consegnaIl: string; consegnaOra: string | null; fase: Fase }
  compatto?: boolean
}) {
  const s = descriviScadenza(l.consegnaIl, l.consegnaOra ?? undefined, { chiusa: eChiusa(l.fase) || l.fase === 'sospesa' })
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

/** Riga compatta per gli elenchi brevi (scheda cliente). */
export function RigaLavorazione({ e, l, mostraCliente = true }: { e: ElenchiApi; l: LavorazioneInElenco; mostraCliente?: boolean }) {
  const stato = statoDi(e, l.statoId)
  return (
    <Link
      to={`/lavorazioni/${l.id}`}
      className={cx('group flex items-center gap-3 rounded-lg px-2.5 py-2 transition-colors hover:bg-surface-2', l.fase === 'annullata' && 'opacity-60')}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="tabular text-[0.8rem] font-semibold text-fg-3">{l.codice}</span>
          <span className="truncate text-[0.93rem] font-medium text-fg group-hover:text-accent-soft-fg">{persona(l)}</span>
          <IconaPriorita priorita={prioritaDi(e, l.prioritaId)} />
        </div>
        <p className="truncate text-[0.84rem] text-fg-3">
          {riassunto(e, l.voci)}
          {mostraCliente ? ` · ${l.dentista ?? l.cliente}` : l.dentista ? ` · ${l.dentista}` : ''}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <ChipScadenza l={l} compatto />
        <span className="inline-flex items-center gap-1.5 text-[0.78rem] text-fg-3">
          <Puntino tono={stato.tono} className="size-1.5" />
          {stato.nome}
        </span>
      </div>
    </Link>
  )
}
