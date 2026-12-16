import { useId } from 'react'
import { cx } from '../lib/format'

/**
 * Marchio del Laboratorio Odontotecnico Christian.
 * Un dente (corona e due radici) con la "C" di Christian incisa nella corona.
 * Disegnato in SVG: nitido a qualsiasi dimensione, nessun file esterno.
 */
const DENTE =
  'M14 6C9 6 6 10 6 15c0 5 2 8 3.5 12 1.5 4 2 9 3 13 .7 3 2 4 3.5 4 2.5 0 3-3 3.8-6.5.7-3 1.7-5.5 4.2-5.5s3.5 2.5 4.2 5.5c.8 3.5 1.3 6.5 3.8 6.5 1.5 0 2.8-1 3.5-4 1-4 1.5-9 3-13 1.5-4 3.5-7 3.5-12 0-5-3-9-8-9-3.5 0-6 2-10 2s-6.5-2-10-2Z'
const LETTERA_C = 'M28.6 13.1A6 6 0 1 0 28.6 20.9'

/** Colori del marchio: dal verde acqua al petrolio. */
export const COLORI_MARCHIO = { chiaro: '#2dd4bf', medio: '#0f8f86', scuro: '#0b4f55' }

/** Logo quadrato con sfondo sfumato: menu, schermata di accesso, cedolini. */
export function Logo({ className, titolo }: { className?: string; titolo?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg viewBox="0 0 48 48" className={className} role={titolo ? 'img' : undefined} aria-label={titolo} aria-hidden={titolo ? undefined : true}>
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={COLORI_MARCHIO.chiaro} />
          <stop offset="0.55" stopColor={COLORI_MARCHIO.medio} />
          <stop offset="1" stopColor={COLORI_MARCHIO.scuro} />
        </linearGradient>
        <linearGradient id={`${id}l`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill={`url(#${id}f)`} />
      <rect width="48" height="48" rx="13" fill={`url(#${id}l)`} />
      <g transform="translate(7.5 6.8) scale(0.69)">
        <path d={DENTE} fill="#fff" />
        <path d={LETTERA_C} fill="none" stroke={COLORI_MARCHIO.medio} strokeWidth="3.6" strokeLinecap="round" />
      </g>
    </svg>
  )
}

/** Solo il dente, senza sfondo: per illustrazioni e filigrane. */
export function Dente({ className, colore = 'currentColor', lettera = 'transparent' }: { className?: string; colore?: string; lettera?: string }) {
  return (
    <svg viewBox="4 4 40 42" className={className} aria-hidden="true">
      <path d={DENTE} fill={colore} />
      <path d={LETTERA_C} fill="none" stroke={lettera} strokeWidth="3.4" strokeLinecap="round" />
    </svg>
  )
}

/** Nome del laboratorio composto accanto al logo. */
export function Marchio({ compatto, chiaro, className }: { compatto?: boolean; chiaro?: boolean; className?: string }) {
  return (
    <div className={cx('flex min-w-0 items-center gap-2.5', className)}>
      <Logo className="size-9 shrink-0 drop-shadow-sm" titolo="Laboratorio Odontotecnico Christian" />
      {!compatto && (
        <div className="min-w-0 leading-none">
          <p className={cx('truncate text-[1.02rem] font-bold tracking-[-0.01em]', chiaro ? 'text-white' : 'text-fg')}>Christian</p>
          <p className={cx('mt-1 truncate text-[0.7rem] font-medium', chiaro ? 'text-white/60' : 'text-fg-3')}>Laboratorio odontotecnico</p>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------
   Arcata dentale vista dall'alto: 14 denti lungo una curva a ferro di cavallo.
   ------------------------------------------------------------------ */

/** Dalla linea mediana verso il fondo: incisivi, canino, premolari, molari (mm, in proporzione). */
const DENTI_MEZZA_ARCATA = [
  { l: 8.6, p: 7.2 },
  { l: 6.8, p: 6.6 },
  { l: 7.6, p: 8.2 },
  { l: 7.0, p: 9.0 },
  { l: 6.8, p: 9.0 },
  { l: 10.4, p: 11.0 },
  { l: 9.6, p: 10.6 },
]

interface DenteArcata {
  x: number
  y: number
  angolo: number
  l: number
  p: number
  i: number
}

function calcolaArcata(): DenteArcata[] {
  // Curva: ellisse con apertura verso il basso, campionata finemente per misurarne la lunghezza.
  const a = 30
  const b = 40
  const punti: { x: number; y: number; s: number; ang: number }[] = []
  let s = 0
  let prec = { x: 0, y: -b }
  for (let k = 0; k <= 2000; k++) {
    const t = (k / 2000) * 2.1
    const x = a * Math.sin(t)
    const y = -b * Math.cos(t)
    s += Math.hypot(x - prec.x, y - prec.y)
    const ang = (Math.atan2(b * Math.sin(t), a * Math.cos(t)) * 180) / Math.PI
    punti.push({ x, y, s, ang })
    prec = { x, y }
  }
  const trova = (lung: number) => punti.find((q) => q.s >= lung) ?? punti[punti.length - 1]
  const denti: DenteArcata[] = []
  let percorso = 0.5
  DENTI_MEZZA_ARCATA.forEach((d, i) => {
    const centro = trova(percorso + d.l / 2)
    percorso += d.l + 0.9
    for (const lato of [1, -1]) {
      denti.push({ x: centro.x * lato, y: centro.y, angolo: centro.ang * lato, l: d.l, p: d.p, i })
    }
  })
  return denti
}

const ARCATA = calcolaArcata()

/**
 * Arcata superiore stilizzata. `evidenzia` colora alcuni denti (indice da 0 = incisivo centrale).
 */
export function Arcata({ className, colore = 'currentColor', opacita = 1 }: { className?: string; colore?: string; opacita?: number }) {
  return (
    <svg viewBox="-44 -48 88 92" className={className} aria-hidden="true">
      <g fill={colore} opacity={opacita}>
        {ARCATA.map((d, k) => (
          <rect
            key={k}
            x={-d.l / 2}
            y={-d.p / 2}
            width={d.l}
            height={d.p}
            rx={Math.min(d.l, d.p) * (d.i < 3 ? 0.42 : 0.34)}
            transform={`translate(${d.x.toFixed(2)} ${d.y.toFixed(2)}) rotate(${d.angolo.toFixed(1)})`}
            opacity={1 - d.i * 0.035}
          />
        ))}
      </g>
    </svg>
  )
}
