import { useState } from 'react'
import { cx } from '../../lib/format'

/**
 * Schema delle arcate con numerazione FDI (ISO 3950).
 * Clic su un elemento per selezionarlo; Maiusc+clic per selezionare un intervallo
 * sulla stessa arcata (utile per i ponti).
 * Vista frontale con la sagoma di ogni dente: a sinistra la destra del paziente.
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

  const scala = compatto ? 0.78 : 1
  const riga = (elementi: number[], sopra: boolean) => (
    <div className={cx('flex justify-center gap-[2px]', sopra ? 'items-end' : 'items-start')}>
      {elementi.map((n, i) => {
        const attivo = scelti.has(n)
        const dy = scostamento(n) * scala
        const disegno = <DenteFrontale numero={n} sopra={sopra} attivo={attivo} scala={scala} />
        const numero = (
          <span className={cx('tabular leading-none font-semibold', compatto ? 'text-[0.62rem]' : 'text-[0.72rem]', attivo ? 'text-accent-soft-fg' : 'text-fg-3')}>{n}</span>
        )
        return (
          <div
            key={n}
            className={cx('flex flex-col items-center', compatto ? 'gap-0.5' : 'gap-1', i === 8 && (compatto ? 'ml-1.5' : 'ml-3'))}
            style={{ transform: `translateY(${sopra ? -dy : dy}px)` }}
          >
            {!sopra && numero}
            {solaLettura ? (
              <span className="block">{disegno}</span>
            ) : (
              <button
                type="button"
                aria-pressed={attivo}
                aria-label={`Elemento ${n}`}
                title={`Elemento ${n}`}
                onClick={(e) => clic(n, e.shiftKey)}
                className="group block rounded-md transition-transform hover:scale-[1.06] focus-visible:outline-offset-1"
              >
                {disegno}
              </button>
            )}
            {sopra && numero}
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
      <div className={cx('flex flex-col', compatto ? 'gap-1.5' : 'mt-4 gap-2.5')}>
        {riga(SUPERIORE, true)}
        <div className="mx-auto h-px w-3/4 bg-line-strong/70" aria-hidden="true" />
        {riga(INFERIORE, false)}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------
   Disegno di un dente in vista frontale: corona e radici.
   Nell'arcata superiore la corona è in basso (verso il piano occlusale),
   in quella inferiore il disegno è capovolto.
   ------------------------------------------------------------------ */
const ALTEZZA = 66

function sagoma(n: number, w: number) {
  const d = n % 10
  const x = (f: number) => (f * w).toFixed(1)
  if (d <= 2) {
    // Incisivo: una radice, margine incisale quasi piatto
    return `M${x(0.2)} 36C${x(0.24)} 18 ${x(0.38)} 3 ${x(0.5)} 3C${x(0.62)} 3 ${x(0.76)} 18 ${x(0.8)} 36C${x(0.96)} 42 ${x(0.97)} 54 ${x(0.94)} 62Q${x(0.5)} 65 ${x(0.06)} 62C${x(0.03)} 54 ${x(0.04)} 42 ${x(0.2)} 36Z`
  }
  if (d === 3) {
    // Canino: radice lunga, cuspide appuntita
    return `M${x(0.2)} 35C${x(0.24)} 14 ${x(0.38)} 1 ${x(0.5)} 1C${x(0.62)} 1 ${x(0.76)} 14 ${x(0.8)} 35C${x(0.97)} 41 ${x(0.97)} 53 ${x(0.9)} 59C${x(0.78)} 62 ${x(0.62)} 64 ${x(0.5)} 65.5C${x(0.38)} 64 ${x(0.22)} 62 ${x(0.1)} 59C${x(0.03)} 53 ${x(0.03)} 41 ${x(0.2)} 35Z`
  }
  if (d <= 5) {
    // Premolare: una radice, corona con cuspide arrotondata
    return `M${x(0.2)} 36C${x(0.22)} 20 ${x(0.36)} 5 ${x(0.5)} 5C${x(0.64)} 5 ${x(0.78)} 20 ${x(0.8)} 36C${x(0.97)} 41 ${x(0.99)} 53 ${x(0.93)} 60C${x(0.8)} 63 ${x(0.62)} 64 ${x(0.5)} 64.5C${x(0.38)} 64 ${x(0.2)} 63 ${x(0.07)} 60C${x(0.01)} 53 ${x(0.03)} 41 ${x(0.2)} 36Z`
  }
  // Molare: due radici divergenti, corona larga con due cuspidi
  return `M${x(0.14)} 35C${x(0.08)} 22 ${x(0.1)} 8 ${x(0.22)} 6C${x(0.32)} 5 ${x(0.38)} 16 ${x(0.42)} 28Q${x(0.5)} 32 ${x(0.58)} 28C${x(0.62)} 16 ${x(0.68)} 5 ${x(0.78)} 6C${x(0.9)} 8 ${x(0.92)} 22 ${x(0.86)} 35C${x(0.98)} 40 ${x(0.99)} 54 ${x(0.95)} 60C${x(0.86)} 64.5 ${x(0.66)} 64.5 ${x(0.5)} 61.5C${x(0.34)} 64.5 ${x(0.14)} 64.5 ${x(0.05)} 60C${x(0.01)} 54 ${x(0.02)} 40 ${x(0.14)} 35Z`
}

function DenteFrontale({ numero, sopra, attivo, scala }: { numero: number; sopra: boolean; attivo: boolean; scala: number }) {
  const w = larghezza(numero)
  return (
    <svg
      width={w * scala}
      height={ALTEZZA * scala}
      viewBox={`-1 -1 ${w + 2} ${ALTEZZA + 2}`}
      aria-hidden="true"
      className="block overflow-visible"
      style={sopra ? undefined : { transform: 'scaleY(-1)' }}
    >
      <path
        d={sagoma(numero, w)}
        className={cx(
          'transition-colors',
          attivo
            ? 'fill-accent stroke-accent-hover'
            : 'fill-surface stroke-line-strong group-hover:fill-accent-soft group-hover:stroke-accent',
        )}
        strokeWidth={1.3}
        strokeLinejoin="round"
      />
      {/* Linea del colletto: separa la corona dalla radice */}
      <path
        d={`M${(w * 0.16).toFixed(1)} 36.5Q${(w * 0.5).toFixed(1)} 40 ${(w * 0.84).toFixed(1)} 36.5`}
        fill="none"
        className={attivo ? 'stroke-white/45' : 'stroke-line-strong/80'}
        strokeWidth={1}
        strokeLinecap="round"
      />
    </svg>
  )
}
