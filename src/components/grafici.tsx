import { useState, type ReactNode } from 'react'
import { cx } from '../lib/format'

/**
 * Grafici leggeri in SVG/HTML, senza librerie esterne.
 * Regole: barre sottili con estremità arrotondate di 4px, griglia discreta,
 * etichette nei colori del testo, legenda per 2+ serie, valore esatto al passaggio del mouse.
 * Colori delle serie (validati per daltonismo, tema chiaro/scuro): blu e arancio.
 */
const SERIE = [
  { chiaro: '#257de0', scuro: '#338ced' },
  { chiaro: '#f47230', scuro: '#e76624' },
]

/* ------------------------------------------------------------------ Barre orizzontali (una serie) */

export interface VoceBarra {
  etichetta: ReactNode
  valore: number
  testoValore?: string
  dettaglio?: string
}

export function BarreOrizzontali({ voci, unita = '' }: { voci: VoceBarra[]; unita?: string }) {
  const max = Math.max(1, ...voci.map((v) => v.valore))
  return (
    <ul className="flex flex-col gap-2.5">
      {voci.map((v, i) => (
        <li key={i} className="group grid grid-cols-[minmax(0,10.5rem)_1fr_auto] items-center gap-3" title={v.dettaglio}>
          <span className="truncate text-[0.88rem] text-fg-2">{v.etichetta}</span>
          <span className="h-2.5 rounded-full bg-surface-3">
            <span
              className="block h-full rounded-full bg-accent transition-[width] duration-300 group-hover:bg-accent-hover"
              style={{ width: `${(v.valore / max) * 100}%`, minWidth: v.valore > 0 ? 6 : 0 }}
            />
          </span>
          <span className="tabular min-w-10 text-right text-[0.88rem] font-semibold text-fg">
            {v.testoValore ?? v.valore}
            {unita}
          </span>
        </li>
      ))}
    </ul>
  )
}

/* ------------------------------------------------------------------ Colonne raggruppate (due serie) */

export function ColonneRaggruppate({
  gruppi,
  serie,
  altezza = 168,
}: {
  gruppi: { etichetta: string; valori: number[] }[]
  serie: string[]
  altezza?: number
}) {
  const [sopra, setSopra] = useState<number | null>(null)
  const max = Math.max(1, ...gruppi.flatMap((g) => g.valori))
  const passo = max <= 5 ? 1 : max <= 10 ? 2 : Math.ceil(max / 5)
  const tacche = Array.from({ length: Math.floor(max / passo) + 1 }, (_, i) => i * passo)
  const totale = (i: number) => gruppi.reduce((t, g) => t + g.valori[i], 0)

  return (
    <div className="grafico-serie">
      <style>{`
        .grafico-serie { --serie-0: ${SERIE[0].chiaro}; --serie-1: ${SERIE[1].chiaro}; }
        .dark .grafico-serie { --serie-0: ${SERIE[0].scuro}; --serie-1: ${SERIE[1].scuro}; }
      `}</style>
      <div className={cx('mb-3 flex flex-wrap gap-4', serie.length < 2 && 'hidden')} aria-hidden="true">
        {serie.map((nome, i) => (
          <span key={nome} className="inline-flex items-center gap-2 text-[0.84rem] text-fg-2">
            <span className="size-2.5 rounded-sm" style={{ background: `var(--serie-${i})` }} />
            {nome}
            <span className="tabular font-semibold text-fg">{totale(i)}</span>
          </span>
        ))}
      </div>
      <div className={cx('relative flex gap-2', serie.length < 2 && 'mt-7')} style={{ height: altezza }}>
        <div className="relative w-6 shrink-0" aria-hidden="true">
          {tacche.map((t) => (
            <span key={t} className="tabular absolute right-0 -translate-y-1/2 text-[0.72rem] text-fg-3" style={{ bottom: `${(t / max) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>
        <div className="relative flex flex-1 items-end justify-around border-b border-line-strong">
          {tacche.map((t) => (
            <span key={t} className="absolute inset-x-0 border-t border-dashed border-line" style={{ bottom: `${(t / max) * 100}%` }} aria-hidden="true" />
          ))}
          {gruppi.map((g, gi) => (
            <div
              key={g.etichetta}
              className="relative z-10 flex h-full flex-1 items-end justify-center gap-[2px] px-2"
              onMouseEnter={() => setSopra(gi)}
              onMouseLeave={() => setSopra(null)}
            >
              {g.valori.map((v, si) => (
                <div key={si} className="relative flex h-full w-full max-w-7 flex-col items-center justify-end">
                  <span className="tabular mb-1 text-[0.74rem] font-medium text-fg-2">{v}</span>
                  <span
                    className={cx('block w-full rounded-t transition-opacity', sopra !== null && sopra !== gi && 'opacity-45')}
                    style={{ height: `${(v / max) * 100}%`, minHeight: v > 0 ? 3 : 0, background: `var(--serie-${si})` }}
                  />
                </div>
              ))}
              {sopra === gi && (
                <div className="anim-dissolvenza pointer-events-none absolute -top-2 left-1/2 z-20 -translate-x-1/2 -translate-y-full rounded-lg border border-line bg-surface px-3 py-2 whitespace-nowrap shadow-pop">
                  <p className="mb-1 text-[0.78rem] font-semibold text-fg">{g.etichetta}</p>
                  {serie.map((nome, si) => (
                    <p key={nome} className="flex items-center gap-2 text-[0.8rem] text-fg-2">
                      <span className="size-2 rounded-sm" style={{ background: `var(--serie-${si})` }} />
                      {nome}: <span className="tabular font-semibold text-fg">{g.valori[si]}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="ml-8 flex justify-around pt-1.5" aria-hidden="true">
        {gruppi.map((g) => (
          <span key={g.etichetta} className="flex-1 text-center text-[0.76rem] text-fg-3">
            {g.etichetta}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Valori del grafico</caption>
        <thead>
          <tr>
            <th>Periodo</th>
            {serie.map((s) => (
              <th key={s}>{s}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {gruppi.map((g) => (
            <tr key={g.etichetta}>
              <td>{g.etichetta}</td>
              {g.valori.map((v, i) => (
                <td key={i}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/* ------------------------------------------------------------------ Indicatore (numero in evidenza) */

export function Indicatore({
  etichetta,
  valore,
  nota,
  icona,
  allarme,
  onClick,
}: {
  etichetta: string
  valore: ReactNode
  nota?: ReactNode
  icona?: ReactNode
  allarme?: boolean
  onClick?: () => void
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cx(
        'group flex min-w-0 flex-col gap-1 rounded-2xl border bg-surface px-4 py-3.5 text-left shadow-card transition-all',
        allarme ? 'border-red-200 bg-gradient-to-br from-red-50/80 to-surface dark:border-red-400/30 dark:from-red-400/[0.07]' : 'border-line',
        onClick && 'hover:-translate-y-px hover:border-line-strong hover:shadow-pop',
      )}
    >
      <span className="flex items-center gap-2.5 text-[0.84rem] font-medium text-fg-2 [&_svg]:size-4">
        {icona && (
          <span className={cx('inline-flex size-7 items-center justify-center rounded-lg', allarme ? 'bg-red-100 text-red-600 dark:bg-red-400/15 dark:text-red-400' : 'bg-accent-soft text-accent-soft-fg')}>
            {icona}
          </span>
        )}
        <span className="truncate">{etichetta}</span>
      </span>
      <span className={cx('tabular mt-1 text-[1.85rem] leading-tight font-bold tracking-tight', allarme ? 'text-red-600 dark:text-red-400' : 'text-fg')}>
        {valore}
      </span>
      {nota && <span className="truncate text-[0.8rem] text-fg-3">{nota}</span>}
    </Tag>
  )
}
