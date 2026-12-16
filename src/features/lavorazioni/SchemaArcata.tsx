import { useState } from 'react'
import { cx } from '../../lib/format'

/**
 * Schema delle arcate con numerazione FDI (ISO 3950).
 * Clic su un elemento per selezionarlo; Maiusc+clic per selezionare un intervallo
 * sulla stessa arcata (utile per i ponti).
 * Vista frontale: a sinistra la destra del paziente.
 */
const SUPERIORE = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28]
const INFERIORE = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38]

const larghezza = (n: number) => {
  const d = n % 10
  if (d <= 2) return 24
  if (d === 3) return 26
  if (d <= 5) return 28
  return 33
}

/** Leggera curva per suggerire la forma dell'arcata. */
const scostamento = (n: number) => {
  const d = n % 10
  return Math.round(Math.pow(d - 1, 1.5) * 1.1)
}

export function SchemaArcata({
  selezionati,
  onCambia,
  solaLettura,
  compatto,
}: {
  selezionati: number[]
  onCambia?: (v: number[]) => void
  solaLettura?: boolean
  compatto?: boolean
}) {
  const [ultimo, setUltimo] = useState<number | null>(null)
  const scelti = new Set(selezionati)

  const clic = (n: number, intervallo: boolean) => {
    if (solaLettura || !onCambia) return
    const arcata = SUPERIORE.includes(n) ? SUPERIORE : INFERIORE
    if (intervallo && ultimo !== null && arcata.includes(ultimo)) {
      const [a, b] = [arcata.indexOf(ultimo), arcata.indexOf(n)].sort((x, y) => x - y)
      const nuovi = new Set(selezionati)
      arcata.slice(a, b + 1).forEach((x) => nuovi.add(x))
      onCambia([...nuovi])
    } else {
      onCambia(scelti.has(n) ? selezionati.filter((x) => x !== n) : [...selezionati, n])
    }
    setUltimo(n)
  }

  const riga = (elementi: number[], sopra: boolean) => (
    <div className="flex items-center justify-center gap-[3px]">
      {elementi.map((n, i) => {
        const attivo = scelti.has(n)
        const dy = scostamento(n) * (compatto ? 0.6 : 1)
        return (
          <div key={n} className={cx('flex items-center', i === 8 && 'ml-2.5')}>
            {solaLettura ? (
              <span
                className={cx(
                  'flex items-center justify-center rounded-[7px] text-[0.68rem] font-semibold tabular',
                  attivo ? 'bg-accent text-accent-fg' : 'bg-surface-3 text-fg-3',
                )}
                style={{ width: larghezza(n) * (compatto ? 0.8 : 1), height: compatto ? 22 : 30, transform: `translateY(${sopra ? -dy : dy}px)` }}
              >
                {n}
              </span>
            ) : (
              <button
                type="button"
                aria-pressed={attivo}
                aria-label={`Elemento ${n}`}
                onClick={(e) => clic(n, e.shiftKey)}
                className={cx(
                  'flex items-center justify-center rounded-[8px] text-[0.74rem] font-semibold tabular transition-all',
                  attivo
                    ? 'bg-accent text-accent-fg shadow-sm'
                    : 'bg-surface text-fg-2 ring-1 ring-line-strong ring-inset hover:bg-accent-soft hover:text-accent-soft-fg hover:ring-accent',
                )}
                style={{ width: larghezza(n), height: 36, transform: `translateY(${sopra ? -dy : dy}px)` }}
              >
                {n}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )

  return (
    <div className={cx('relative select-none', compatto ? 'py-2' : 'rounded-xl border border-line bg-surface-2 px-3 py-5')}>
      {!compatto && (
        <>
          <span className="absolute top-2 left-3 text-[0.72rem] font-medium text-fg-3">Destra paziente</span>
          <span className="absolute top-2 right-3 text-[0.72rem] font-medium text-fg-3">Sinistra paziente</span>
        </>
      )}
      <div className={cx('flex flex-col', compatto ? 'gap-3' : 'mt-3 gap-5')}>
        {riga(SUPERIORE, true)}
        <div className="mx-auto h-px w-2/3 bg-line" aria-hidden="true" />
        {riga(INFERIORE, false)}
      </div>
    </div>
  )
}
