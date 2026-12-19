/**
 * Scelta della tipologia con ricerca: il listino può avere decine di voci.
 * In cima le più usate; scrivendo si filtra per nome o categoria, in qualunque ordine.
 */
import { useMemo, useRef, useState } from 'react'
import * as P from '@radix-ui/react-popover'
import { Check, ChevronDown, Search } from 'lucide-react'
import type { ElenchiApi, PrezzoClienteApi, TipologiaApi } from '../../api/desktop'
import { cx, normalizza, prezzo } from '../../lib/format'

const QUANTE_PIU_USATE = 6
/** Con poche tipologie l'elenco si vede già tutto: il gruppo delle più usate sarebbe solo una ripetizione. */
const MINIMO_PER_LE_PIU_USATE = 12

const NESSUNA: string[] = []

export function SceltaTipologia({
  id,
  e,
  valore,
  onCambia,
  prezzi,
  escluse = NESSUNA,
  errore,
}: {
  id?: string
  e: ElenchiApi
  valore: string
  onCambia: (id: string) => void
  /** Prezzi concordati con il cliente; assente per chi non vede i prezzi. */
  prezzi?: PrezzoClienteApi[]
  escluse?: string[]
  errore?: boolean
}) {
  const [aperta, setAperta] = useState(false)
  const [q, setQ] = useState('')
  const [attiva, setAttiva] = useState(0)
  const elenco = useRef<HTMLDivElement>(null)
  const scelta = e.tipologie.find((t) => t.id === valore)

  const gruppi = useMemo(() => {
    const parole = normalizza(q).split(/\s+/).filter(Boolean)
    const proponibili = e.tipologie.filter((t) => (t.attiva || t.id === valore) && !escluse.includes(t.id))
    const perCategoria = e.categorie.map((c) => ({
      nome: c.nome,
      voci: proponibili.filter((t) => t.categoriaId === c.id && parole.every((p) => normalizza(`${t.nome} ${c.nome}`).includes(p))),
    }))
    const usate =
      parole.length || proponibili.length < MINIMO_PER_LE_PIU_USATE
        ? []
        : proponibili
            .filter((t) => t.usi > 0)
            .sort((a, b) => b.usi - a.usi)
            .slice(0, QUANTE_PIU_USATE)
    return [{ nome: 'Più usate', voci: usate }, ...perCategoria].filter((g) => g.voci.length)
  }, [e, q, valore, escluse])
  const righe = gruppi.flatMap((g) => g.voci)

  const apri = (v: boolean, testo = '') => {
    setAperta(v)
    setQ(testo)
    setAttiva(0)
  }
  const scegli = (t?: TipologiaApi) => {
    if (!t) return
    onCambia(t.id)
    setAperta(false)
  }
  const sposta = (n: number) => {
    const i = Math.max(0, Math.min(righe.length - 1, attiva + n))
    setAttiva(i)
    elenco.current?.querySelector(`[data-riga="${i}"]`)?.scrollIntoView({ block: 'nearest' })
  }
  const importo = (t: TipologiaApi) => prezzi?.find((p) => p.tipologiaId === t.id)?.prezzoCent ?? t.prezzoCent

  let n = -1
  return (
    <P.Root open={aperta} onOpenChange={(v) => apri(v)} modal>
      <P.Trigger asChild>
        <button
          id={id}
          type="button"
          role="combobox"
          aria-expanded={aperta}
          aria-invalid={errore}
          onKeyDown={(ev) => {
            // Si può scrivere subito, senza aprire l'elenco prima.
            if (ev.key.length === 1 && /[\p{L}\p{N}]/u.test(ev.key) && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
              ev.preventDefault()
              apri(true, ev.key)
            } else if (ev.key === 'ArrowDown') {
              ev.preventDefault()
              apri(true)
            }
          }}
          className={cx(
            'flex h-9 w-full items-center gap-2 rounded-lg border bg-surface pr-2.5 pl-3 text-left text-[0.93rem] transition-colors hover:border-fg-3 focus:border-accent focus:ring-2 focus:ring-[var(--ring)] focus:outline-none',
            errore ? 'border-danger' : 'border-line-strong',
          )}
        >
          <span className={cx('min-w-0 flex-1 truncate', scelta ? 'text-fg' : 'text-fg-3')}>{scelta?.nome ?? 'Scegli o scrivi per cercare…'}</span>
          <ChevronDown className="size-4 shrink-0 text-fg-3" aria-hidden="true" />
        </button>
      </P.Trigger>
      <P.Portal>
        <P.Content
          align="start"
          sideOffset={5}
          className="anim-comparsa z-[60] w-[max(var(--radix-popover-trigger-width),22rem)] overflow-hidden rounded-xl border border-line bg-surface shadow-pop"
          onKeyDown={(ev) => {
            if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
              ev.preventDefault()
              sposta(ev.key === 'ArrowDown' ? 1 : -1)
            } else if (ev.key === 'Enter') {
              ev.preventDefault()
              scegli(righe[attiva])
            }
          }}
        >
          <div className="flex items-center gap-2 border-b border-line px-3">
            <Search className="size-4 shrink-0 text-fg-3" aria-hidden="true" />
            <input
              autoFocus
              value={q}
              onChange={(ev) => {
                setQ(ev.target.value)
                setAttiva(0)
              }}
              placeholder="Cerca, es. corona zirconio"
              aria-label="Cerca una tipologia"
              className="h-10 flex-1 bg-transparent text-[0.93rem] text-fg placeholder:text-fg-3 focus:outline-none"
            />
          </div>
          <div ref={elenco} role="listbox" aria-label="Tipologie" className="max-h-[min(340px,calc(var(--radix-popover-content-available-height)-3rem))] overflow-y-auto p-1.5">
            {righe.length === 0 && <p className="px-3 py-6 text-center text-[0.9rem] text-fg-3">Nessuna tipologia con questo nome.</p>}
            {gruppi.map((g) => (
              <div key={g.nome} className="mb-1">
                <p className="px-2.5 pt-1.5 pb-1 text-[0.75rem] font-semibold tracking-wide text-fg-3 uppercase">{g.nome}</p>
                {g.voci.map((t) => {
                  n += 1
                  const i = n
                  const p = importo(t)
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="option"
                      aria-selected={t.id === valore}
                      data-riga={i}
                      onMouseMove={() => i !== attiva && setAttiva(i)}
                      onClick={() => scegli(t)}
                      className={cx('flex w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left text-[0.92rem] text-fg', i === attiva && 'bg-surface-3')}
                    >
                      <span className="min-w-0 flex-1">{t.nome}</span>
                      {prezzi && p !== null && <span className="tabular shrink-0 text-[0.84rem] text-fg-3">{prezzo(p)}</span>}
                      {t.id === valore && <Check className="size-4 shrink-0 text-accent" aria-hidden="true" />}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </P.Content>
      </P.Portal>
    </P.Root>
  )
}
