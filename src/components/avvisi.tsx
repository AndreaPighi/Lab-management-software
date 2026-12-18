import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { cx } from '../lib/format'

/**
 * Messaggi temporanei in basso a destra ("Lavorazione spostata in Pronta · Annulla").
 * Le operazioni non distruttive si possono annullare da qui, senza conferme preventive.
 */
interface Avviso {
  id: number
  testo: string
  tipo: 'successo' | 'info' | 'errore'
  annulla?: () => void
  /** Un'azione diversa da "Annulla", es. "Mostra nella cartella". */
  azione?: { etichetta: string; fai: () => void }
  /** Millisecondi prima che sparisca, se diversi dal solito. */
  durata?: number
}

const Contesto = createContext<(a: Omit<Avviso, 'id'>) => void>(() => {})

export const useAvviso = () => useContext(Contesto)

let progressivo = 0

export function FornitoreAvvisi({ children }: { children: ReactNode }) {
  const [avvisi, setAvvisi] = useState<Avviso[]>([])

  const chiudi = useCallback((id: number) => setAvvisi((a) => a.filter((x) => x.id !== id)), [])

  const mostra = useCallback(
    (a: Omit<Avviso, 'id'>) => {
      const id = ++progressivo
      setAvvisi((prec) => [...prec.slice(-2), { ...a, id }])
      setTimeout(() => chiudi(id), a.durata ?? (a.annulla || a.azione || a.tipo === 'errore' ? 7000 : 4000))
    },
    [chiudi],
  )

  return (
    <Contesto.Provider value={mostra}>
      {children}
      <div className="pointer-events-none fixed right-5 bottom-5 z-[60] flex w-[360px] max-w-[calc(100vw-2.5rem)] flex-col gap-2" aria-live="polite">
        {avvisi.map((a) => (
          <div
            key={a.id}
            className="anim-da-destra pointer-events-auto flex items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-3 shadow-pop"
          >
            {a.tipo === 'successo' ? (
              <CheckCircle2 className="size-[18px] shrink-0 text-green-600 dark:text-green-400" aria-hidden="true" />
            ) : a.tipo === 'errore' ? (
              <AlertCircle className="size-[18px] shrink-0 text-danger" aria-hidden="true" />
            ) : (
              <Info className="size-[18px] shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            )}
            <p className="min-w-0 flex-1 text-[0.9rem] text-fg">{a.testo}</p>
            {a.azione && (
              <button
                type="button"
                onClick={() => {
                  a.azione?.fai()
                  chiudi(a.id)
                }}
                className="shrink-0 rounded-md px-2 py-1 text-[0.86rem] font-semibold whitespace-nowrap text-accent-soft-fg hover:bg-accent-soft"
              >
                {a.azione.etichetta}
              </button>
            )}
            {a.annulla && (
              <button
                type="button"
                onClick={() => {
                  a.annulla?.()
                  chiudi(a.id)
                }}
                className={cx('rounded-md px-2 py-1 text-[0.86rem] font-semibold text-accent-soft-fg hover:bg-accent-soft')}
              >
                Annulla
              </button>
            )}
            <button type="button" aria-label="Chiudi messaggio" onClick={() => chiudi(a.id)} className="rounded p-0.5 text-fg-3 hover:text-fg">
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </Contesto.Provider>
  )
}
