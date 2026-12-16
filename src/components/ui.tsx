import { cloneElement, forwardRef, Fragment, isValidElement, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { cx } from '../lib/format'
import type { Tono } from '../api/types'
import { pillola, punto } from './toni'

/* ------------------------------------------------------------------ Pulsanti */

type Variante = 'primario' | 'secondario' | 'fantasma' | 'pericolo'
type Taglia = 'sm' | 'md'

const varianti: Record<Variante, string> = {
  primario: 'bg-accent text-accent-fg hover:bg-accent-hover shadow-sm',
  secondario: 'bg-surface text-fg ring-1 ring-inset ring-line-strong hover:bg-surface-2',
  fantasma: 'text-fg-2 hover:bg-surface-3 hover:text-fg',
  pericolo: 'bg-danger text-white hover:opacity-90',
}

const taglie: Record<Taglia, string> = {
  sm: 'h-8 px-2.5 text-[0.86rem] gap-1.5 rounded-lg',
  md: 'h-9 px-3.5 text-[0.93rem] gap-2 rounded-lg',
}

export interface PropsPulsante extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: Variante
  taglia?: Taglia
  icona?: ReactNode
}

export const Pulsante = forwardRef<HTMLButtonElement, PropsPulsante>(function Pulsante(
  { variante = 'secondario', taglia = 'md', icona, className, children, type = 'button', ...resto },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        'inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
        varianti[variante],
        taglie[taglia],
        className,
      )}
      {...resto}
    >
      {icona}
      {children}
    </button>
  )
})

export const PulsanteIcona = forwardRef<HTMLButtonElement, PropsPulsante & { etichetta: string }>(function PulsanteIcona(
  { etichetta, className, variante = 'fantasma', children, type = 'button', ...resto },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={etichetta}
      title={etichetta}
      className={cx(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors [&_svg]:size-[18px]',
        varianti[variante],
        className,
      )}
      {...resto}
    >
      {children}
    </button>
  )
})

/* ------------------------------------------------------------------ Etichette */

/**
 * Etichetta: sempre neutra (grigia). Il colore resta solo nel pallino, così stati e tipi
 * si riconoscono senza riempire lo schermo di colori. Il colore pieno è riservato agli avvisi.
 */
export function Pillola({ tono, children, className, puntino = true }: { tono: Tono; children: ReactNode; className?: string; puntino?: boolean }) {
  return (
    <span
      className={cx(
        'inline-flex h-6 items-center gap-1.5 rounded-full bg-surface-2 px-2.5 text-[0.8rem] font-medium whitespace-nowrap text-fg-2 ring-1 ring-line ring-inset',
        className,
      )}
    >
      {puntino && <span className={cx('size-1.5 rounded-full', punto[tono])} aria-hidden="true" />}
      {children}
    </span>
  )
}

export function Puntino({ tono, className }: { tono: Tono; className?: string }) {
  return <span className={cx('inline-block size-2 shrink-0 rounded-full', punto[tono], className)} aria-hidden="true" />
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-line bg-surface-2 px-1 font-sans text-[0.72rem] font-medium text-fg-3">
      {children}
    </kbd>
  )
}

/* ------------------------------------------------------------------ Contenitori */

export function Scheda({
  titolo,
  azioni,
  children,
  className,
  corpo = 'p-4',
  icona,
  sottotitolo,
}: {
  titolo?: ReactNode
  azioni?: ReactNode
  children: ReactNode
  className?: string
  corpo?: string
  icona?: ReactNode
  sottotitolo?: ReactNode
}) {
  return (
    <section className={cx('rounded-xl border border-line bg-surface shadow-card', className)}>
      {(titolo || azioni) && (
        <header className="flex min-h-12 items-center gap-2 border-b border-line px-4 py-2.5">
          {icona && <span className="text-fg-3 [&_svg]:size-4">{icona}</span>}
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[0.95rem] font-semibold text-fg">{titolo}</h2>
            {sottotitolo && <p className="truncate text-[0.8rem] text-fg-3">{sottotitolo}</p>}
          </div>
          {azioni && <div className="flex items-center gap-1">{azioni}</div>}
        </header>
      )}
      <div className={corpo}>{children}</div>
    </section>
  )
}

export function Vuoto({ icona, titolo, testo, azione }: { icona?: ReactNode; titolo: string; testo?: string; azione?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-8 text-center">
      {icona && <div className="mb-1 rounded-full bg-surface-3 p-3 text-fg-3 [&_svg]:size-5">{icona}</div>}
      <p className="font-medium text-fg">{titolo}</p>
      {testo && <p className="max-w-sm text-[0.88rem] text-fg-3">{testo}</p>}
      {azione && <div className="mt-2">{azione}</div>}
    </div>
  )
}

export function IntestazionePagina({
  titolo,
  sottotitolo,
  azioni,
  sopra,
}: {
  titolo: ReactNode
  sottotitolo?: ReactNode
  azioni?: ReactNode
  sopra?: ReactNode
}) {
  return (
    <div className="mb-5">
      {sopra}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[1.55rem] leading-tight font-semibold tracking-[-0.01em] text-fg">{titolo}</h1>
          {sottotitolo && <p className="mt-1 text-fg-2">{sottotitolo}</p>}
        </div>
        {azioni && <div className="flex flex-wrap items-center gap-2">{azioni}</div>}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ Moduli */

/** Larghezza piena, a meno che non venga indicata una larghezza esplicita (w-…). */
const larghezza = (className?: string) => (/(^|\s)w-/.test(className ?? '') ? '' : 'w-full')

const baseCampo =
  'rounded-lg border border-line-strong bg-surface px-3 text-[0.93rem] text-fg placeholder:text-fg-3 transition-colors hover:border-fg-3 focus:border-accent focus:ring-2 focus:ring-[var(--ring)] focus:outline-none disabled:opacity-60'

export const CampoTesto = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function CampoTesto(
  { className, ...resto },
  ref,
) {
  return <input ref={ref} className={cx(baseCampo, larghezza(className), 'h-9', className)} {...resto} />
})

export const AreaTesto = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function AreaTesto(
  { className, ...resto },
  ref,
) {
  return <textarea ref={ref} className={cx(baseCampo, larghezza(className), 'min-h-20 py-2 leading-relaxed', className)} {...resto} />
})

export const Selezione = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Selezione(
  { className, children, ...resto },
  ref,
) {
  // La freccia è un'icona sovrapposta: il menu resta un <select> nativo, accessibile da tastiera.
  const larghezzaEsterna = className?.split(/\s+/).filter((c) => /^(w-|max-w-|min-w-)/.test(c)).join(' ')
  const interne = className?.split(/\s+/).filter((c) => !/^(w-|max-w-|min-w-)/.test(c)).join(' ')
  return (
    <span className={cx('relative inline-flex', larghezzaEsterna || 'w-full')}>
      <select ref={ref} className={cx(baseCampo, 'h-9 w-full appearance-none pr-9', interne)} {...resto}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-fg-3" aria-hidden="true" />
    </span>
  )
})

export function Campo({
  etichetta,
  children,
  aiuto,
  errore,
  obbligatorio,
  className,
  htmlFor,
}: {
  etichetta: string
  children: ReactNode
  aiuto?: ReactNode
  errore?: string
  obbligatorio?: boolean
  className?: string
  htmlFor?: string
}) {
  // Collega l'etichetta al campo: un clic sull'etichetta porta il cursore nella casella
  // e i lettori di schermo la annunciano.
  const generato = useId()
  const figlio = isValidElement<{ id?: string }>(children) && children.type !== Fragment ? children : null
  const id = htmlFor ?? figlio?.props.id ?? (figlio ? generato : undefined)
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[0.84rem] font-medium text-fg-2">
        {etichetta}
        {obbligatorio && <span className="ml-0.5 text-danger" aria-hidden="true">*</span>}
      </label>
      {figlio && !htmlFor && !figlio.props.id ? cloneElement(figlio, { id }) : children}
      {errore ? (
        <p className="text-[0.8rem] text-danger" role="alert">{errore}</p>
      ) : (
        aiuto && <p className="text-[0.8rem] text-fg-3">{aiuto}</p>
      )}
    </div>
  )
}

/** Gruppo di scelte esclusive (radio) con aspetto a pulsanti affiancati. */
export function Segmenti<T extends string>({
  valore,
  onCambia,
  opzioni,
  nome,
  taglia = 'md',
}: {
  valore: T
  onCambia: (v: T) => void
  opzioni: { valore: T; etichetta: ReactNode; titolo?: string }[]
  nome: string
  taglia?: 'sm' | 'md'
}) {
  return (
    <div role="radiogroup" aria-label={nome} className="inline-flex rounded-lg bg-surface-3 p-0.5">
      {opzioni.map((o) => {
        const attivo = o.valore === valore
        return (
          <button
            key={o.valore}
            type="button"
            role="radio"
            aria-checked={attivo}
            title={o.titolo}
            onClick={() => onCambia(o.valore)}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-md font-medium transition-all [&_svg]:size-4',
              taglia === 'sm' ? 'h-7 px-2.5 text-[0.84rem]' : 'h-8 px-3 text-[0.9rem]',
              attivo ? 'bg-surface text-fg shadow-sm ring-1 ring-line' : 'text-fg-2 hover:text-fg',
            )}
          >
            {o.etichetta}
          </button>
        )
      })}
    </div>
  )
}

/** Casella di spunta rotonda (attività, tappe). */
export function Spunta({
  fatto,
  onCambia,
  etichetta,
  tono = 'teal',
}: {
  fatto: boolean
  onCambia: (v: boolean) => void
  etichetta: string
  tono?: 'teal' | 'green'
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={fatto}
      aria-label={etichetta}
      onClick={(e) => {
        e.stopPropagation()
        onCambia(!fatto)
      }}
      className={cx(
        'inline-flex size-[22px] shrink-0 items-center justify-center rounded-full border-2 transition-all',
        fatto
          ? tono === 'green'
            ? 'border-green-600 bg-green-600 text-white'
            : 'border-accent bg-accent text-accent-fg'
          : 'border-line-strong text-transparent hover:border-accent hover:text-accent/40',
      )}
    >
      <Check className="size-3.5" strokeWidth={3} />
    </button>
  )
}

export function Interruttore({ attivo, onCambia, etichetta }: { attivo: boolean; onCambia: (v: boolean) => void; etichetta: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={attivo}
      aria-label={etichetta}
      onClick={() => onCambia(!attivo)}
      className={cx(
        'relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors',
        attivo ? 'bg-accent' : 'bg-line-strong',
      )}
    >
      <span
        className={cx(
          'inline-block size-5 rounded-full bg-white shadow transition-transform',
          attivo ? 'translate-x-[18px]' : 'translate-x-0.5',
        )}
      />
    </button>
  )
}

const TAGLIE_AVATAR = {
  sm: 'size-7 text-[0.72rem]',
  md: 'size-9 text-[0.82rem]',
  lg: 'size-12 text-[1rem]',
  xl: 'size-20 text-[1.6rem] ring-2',
}

export function Avatar({ nome, tono = 'teal', taglia = 'md' }: { nome: string; tono?: Tono; taglia?: keyof typeof TAGLIE_AVATAR }) {
  const lettere = nome
    .split(/\s+/)
    .filter((p) => p && !/^dott/i.test(p))
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold ring-1 ring-inset',
        pillola[tono],
        TAGLIE_AVATAR[taglia],
      )}
    >
      {lettere}
    </span>
  )
}

const PAROLE_GENERICHE = /^(studio|clinica|centro|dentale|dentistico|dentistica|medico|odontoiatrico|odontoiatrica|associato|dott\.?|dott\.ssa|di|del|della|e)$/i

/** Riquadro con le iniziali "parlanti" di uno studio (Clinica Dentale Lumen → L). */
export function Monogramma({ nome, taglia = 'md' }: { nome: string; taglia?: 'md' | 'lg' }) {
  const parole = nome.split(/\s+/).filter((p) => p && !PAROLE_GENERICHE.test(p))
  const lettere = (parole.length ? parole : nome.split(/\s+/)).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-xl bg-surface-3 font-bold tracking-tight text-fg-2',
        taglia === 'lg' ? 'size-14 text-[1.3rem]' : 'size-11 text-[1.05rem]',
      )}
    >
      {lettere}
    </span>
  )
}

export function Separatore({ className }: { className?: string }) {
  return <hr className={cx('border-0 border-t border-line', className)} />
}

export function Suggerimento({ children, tono = 'amber', icona }: { children: ReactNode; tono?: 'amber' | 'blue' | 'red'; icona?: ReactNode }) {
  const stili = {
    amber: 'bg-amber-50 text-amber-900 ring-amber-200 dark:bg-amber-400/10 dark:text-amber-200 dark:ring-amber-400/20',
    blue: 'bg-blue-50 text-blue-900 ring-blue-200 dark:bg-blue-400/10 dark:text-blue-200 dark:ring-blue-400/20',
    red: 'bg-red-50 text-red-900 ring-red-200 dark:bg-red-400/10 dark:text-red-200 dark:ring-red-400/20',
  }
  return (
    <div className={cx('flex gap-2.5 rounded-lg px-3 py-2.5 text-[0.88rem] leading-relaxed ring-1 ring-inset', stili[tono])}>
      {icona && <span className="mt-0.5 shrink-0 [&_svg]:size-4">{icona}</span>}
      <div className="min-w-0">{children}</div>
    </div>
  )
}
