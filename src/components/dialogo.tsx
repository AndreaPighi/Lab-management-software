import * as D from '@radix-ui/react-dialog'
import * as M from '@radix-ui/react-dropdown-menu'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from '../lib/format'

/* ------------------------------------------------------------------ Finestra di dialogo */

export function Dialogo({
  aperto,
  onChiudi,
  titolo,
  descrizione,
  children,
  piede,
  larghezza = 'max-w-lg',
}: {
  aperto: boolean
  onChiudi: () => void
  titolo: ReactNode
  descrizione?: ReactNode
  children: ReactNode
  piede?: ReactNode
  larghezza?: string
}) {
  return (
    <D.Root open={aperto} onOpenChange={(v) => !v && onChiudi()}>
      <D.Portal>
        <D.Overlay className="anim-dissolvenza fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px] dark:bg-black/60" />
        <D.Content
          onOpenAutoFocus={(e) => {
            // Il cursore va nel primo campo da compilare, non sul pulsante di chiusura.
            const campo = (e.currentTarget as HTMLElement).querySelector<HTMLElement>(
              '[data-corpo] :is(input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled]))',
            )
            if (campo) {
              e.preventDefault()
              campo.focus()
            }
          }}
          className={cx(
            'anim-comparsa fixed top-1/2 left-1/2 z-50 flex max-h-[min(92vh,900px)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-line bg-surface shadow-pop focus:outline-none',
            larghezza,
          )}
        >
          <header className="flex items-start gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0 flex-1">
              <D.Title className="text-[1.1rem] font-semibold text-fg">{titolo}</D.Title>
              {descrizione ? (
                <D.Description className="mt-0.5 text-[0.88rem] text-fg-3">{descrizione}</D.Description>
              ) : (
                <D.Description className="sr-only">Finestra di dialogo</D.Description>
              )}
            </div>
            <D.Close
              aria-label="Chiudi"
              className="-mr-1.5 inline-flex size-8 items-center justify-center rounded-lg text-fg-3 hover:bg-surface-3 hover:text-fg"
            >
              <X className="size-[18px]" />
            </D.Close>
          </header>
          <div data-corpo className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {piede && <footer className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">{piede}</footer>}
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

/* ------------------------------------------------------------------ Menu a tendina */

export function Menu({
  innesco,
  children,
  allinea = 'end',
}: {
  innesco: ReactNode
  children: ReactNode
  allinea?: 'start' | 'end'
}) {
  return (
    <M.Root>
      <M.Trigger asChild>{innesco}</M.Trigger>
      <M.Portal>
        <M.Content
          align={allinea}
          sideOffset={6}
          className="anim-comparsa z-50 min-w-56 rounded-xl border border-line bg-surface p-1.5 shadow-pop"
        >
          {children}
        </M.Content>
      </M.Portal>
    </M.Root>
  )
}

export function VoceMenu({
  icona,
  children,
  onSeleziona,
  scorciatoia,
  pericolo,
  disabilitata,
}: {
  icona?: ReactNode
  children: ReactNode
  onSeleziona?: () => void
  scorciatoia?: string
  pericolo?: boolean
  disabilitata?: boolean
}) {
  return (
    <M.Item
      disabled={disabilitata}
      onSelect={onSeleziona}
      className={cx(
        'flex h-9 cursor-default items-center gap-2.5 rounded-lg px-2.5 text-[0.92rem] outline-none select-none data-[disabled]:opacity-45 data-[highlighted]:bg-surface-3 [&_svg]:size-4',
        pericolo ? 'text-danger' : 'text-fg',
      )}
    >
      {icona && <span className={pericolo ? 'text-danger' : 'text-fg-3'}>{icona}</span>}
      <span className="flex-1">{children}</span>
      {scorciatoia && <span className="text-[0.78rem] text-fg-3">{scorciatoia}</span>}
    </M.Item>
  )
}

export const SeparatoreMenu = () => <M.Separator className="my-1 h-px bg-line" />
export const TitoloMenu = ({ children }: { children: ReactNode }) => (
  <M.Label className="px-2.5 pt-1.5 pb-1 text-[0.75rem] font-semibold tracking-wide text-fg-3 uppercase">{children}</M.Label>
)
