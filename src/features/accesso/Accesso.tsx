import { useEffect, useState } from 'react'
import { ArrowLeft, ChevronRight, Delete, LockKeyhole, ShieldCheck } from 'lucide-react'
import { azioni, useArchivio } from '../../api/mock/store'
import { utenti } from '../../api/mock/dati-demo'
import type { Utente } from '../../api/types'
import { Avatar } from '../../components/ui'
import { Arcata, Logo } from '../../components/marchio'
import { dataEstesa, fmt, maiuscolaIniziale } from '../../lib/dates'
import { cx } from '../../lib/format'

const LUNGHEZZA_PIN = 4

/**
 * Schermata di accesso: si sceglie il profilo e si inserisce il PIN.
 * Ogni profilo vede e può fare solo ciò che il titolare gli ha permesso.
 */
export function Accesso() {
  const bloccato = useArchivio((s) => s.bloccato)
  const ultimo = useArchivio((s) => s.utenteId)
  const [scelto, setScelto] = useState<Utente | null>(() => (bloccato ? utenti.find((u) => u.id === ultimo) ?? null : null))

  return (
    <div className="grid h-screen grid-cols-1 overflow-hidden bg-surface lg:grid-cols-[1.08fr_1fr]">
      <PannelloMarchio />
      <div className="relative flex min-h-0 flex-col overflow-y-auto">
        <Orologio />
        <div className="flex flex-1 items-center justify-center px-6 py-10">
          <div className="w-full max-w-[400px]">
            {/* Su schermi stretti il pannello del marchio è nascosto: il logo va qui. */}
            <Logo className="mb-6 size-12 lg:hidden" titolo="Laboratorio Odontotecnico Christian" />
            {scelto ? (
              <InserisciPin key={scelto.id} utente={scelto} onIndietro={() => setScelto(null)} />
            ) : (
              <SceltaProfilo onScegli={setScelto} />
            )}
          </div>
        </div>
        <p className="flex items-center justify-center gap-2 px-6 pb-6 text-center text-[0.8rem] text-fg-3">
          <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
          I dati restano su questo computer e non vengono inviati a nessuno.
        </p>
      </div>
    </div>
  )
}

function PannelloMarchio() {
  return (
    <div className="marchio-sfondo relative hidden flex-col overflow-hidden px-12 py-10 text-white lg:flex">
      <div className="relative z-10 flex items-center gap-3">
        <Logo className="size-11 drop-shadow-lg" />
        <div className="leading-tight">
          <p className="text-[1.05rem] font-semibold">Gestionale del laboratorio</p>
          <p className="text-[0.82rem] text-white/65">Lavorazioni, consegne, agenda e clienti</p>
        </div>
      </div>

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center">
        <div className="relative w-full max-w-[560px]">
          <Arcata className="anim-arcata mx-auto w-[88%] drop-shadow-[0_18px_40px_rgb(0_0_0/0.25)]" colore="#ffffff" opacita={0.92} />
          <div className="absolute inset-x-0 top-[40%] text-center">
            <p className="text-[0.95rem] font-medium tracking-[0.02em] text-white/70">Laboratorio Odontotecnico</p>
            <p className="mt-1 text-[clamp(2.6rem,4.6vw,4.2rem)] leading-[1.02] font-bold tracking-[-0.03em]">Christian</p>
          </div>
        </div>
      </div>

      <p className="relative z-10 max-w-md text-[0.88rem] leading-relaxed text-white/65">
        Ogni profilo ha il suo accesso con PIN: il titolare decide chi vede prezzi, riepiloghi e impostazioni.
      </p>
    </div>
  )
}

function Orologio() {
  const [adesso, setAdesso] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setAdesso(new Date()), 15_000)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="flex items-baseline justify-end gap-3 px-8 pt-7 text-fg-3">
      <span className="text-[0.9rem]">{maiuscolaIniziale(dataEstesa(adesso))}</span>
      <span className="tabular text-[1.35rem] font-semibold text-fg">{fmt(adesso, 'HH:mm')}</span>
    </div>
  )
}

function SceltaProfilo({ onScegli }: { onScegli: (u: Utente) => void }) {
  return (
    <div className="anim-comparsa">
      <h1 className="text-[1.9rem] leading-tight font-bold tracking-[-0.02em] text-fg">Chi sta lavorando?</h1>
      <p className="mt-1.5 text-fg-2">Scegli il tuo profilo per entrare.</p>
      <ul className="mt-7 flex flex-col gap-2.5">
        {utenti.map((u) => (
          <li key={u.id}>
            <button
              type="button"
              onClick={() => onScegli(u)}
              className="group flex w-full items-center gap-4 rounded-2xl border border-line bg-surface p-3.5 text-left shadow-card transition-all hover:-translate-y-px hover:border-accent/50 hover:shadow-pop"
            >
              <Avatar nome={u.nome} tono={u.tono} taglia="lg" />
              <span className="min-w-0 flex-1">
                <span className="block text-[1.05rem] font-semibold text-fg">{u.nome}</span>
                <span className="block truncate text-[0.86rem] text-fg-3">{u.qualifica}</span>
              </span>
              <ChevronRight className="size-5 text-fg-3 transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function InserisciPin({ utente, onIndietro }: { utente: Utente; onIndietro: () => void }) {
  const [pin, setPin] = useState('')
  const [errore, setErrore] = useState(false)
  const [entrata, setEntrata] = useState(false)

  const premi = (cifra: string) => {
    if (entrata) return
    setErrore(false)
    setPin((p) => (p.length < LUNGHEZZA_PIN ? p + cifra : p))
  }
  const cancella = () => setPin((p) => p.slice(0, -1))

  useEffect(() => {
    if (pin.length !== LUNGHEZZA_PIN) return
    if (pin === utente.pin) {
      setEntrata(true)
      const t = setTimeout(() => azioni.accedi(utente.id), 380)
      return () => clearTimeout(t)
    }
    const t = setTimeout(() => {
      setErrore(true)
      setPin('')
    }, 160)
    return () => clearTimeout(t)
  }, [pin, utente])

  useEffect(() => {
    const tasto = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) premi(e.key)
      else if (e.key === 'Backspace') cancella()
      else if (e.key === 'Escape') onIndietro()
    }
    window.addEventListener('keydown', tasto)
    return () => window.removeEventListener('keydown', tasto)
  })

  return (
    <div className="anim-comparsa flex flex-col items-center text-center">
      <button type="button" onClick={onIndietro} className="mb-6 inline-flex items-center gap-1.5 self-start rounded-lg px-2 py-1 text-[0.9rem] font-medium text-fg-2 hover:bg-surface-3 hover:text-fg">
        <ArrowLeft className="size-4" /> Cambia profilo
      </button>
      <Avatar nome={utente.nome} tono={utente.tono} taglia="xl" />
      <h1 className="mt-4 text-[1.6rem] leading-tight font-bold tracking-[-0.02em] text-fg">{utente.persona ? `Ciao ${utente.nome}` : utente.nome}</h1>
      <p className="mt-1 text-fg-2">{utente.qualifica}</p>

      <div className={cx('mt-7 flex gap-4', errore && 'anim-scuoti')} role="status" aria-label={`${pin.length} cifre inserite su ${LUNGHEZZA_PIN}`}>
        {Array.from({ length: LUNGHEZZA_PIN }, (_, i) => (
          <span
            key={i}
            className={cx(
              'size-4 rounded-full border-2 transition-all duration-150',
              entrata
                ? 'scale-110 border-green-500 bg-green-500'
                : i < pin.length
                  ? 'scale-110 border-accent bg-accent'
                  : errore
                    ? 'border-red-400'
                    : 'border-line-strong',
            )}
          />
        ))}
      </div>
      <p className={cx('mt-3 h-5 text-[0.88rem]', errore ? 'font-medium text-danger' : 'text-fg-3')} aria-live="polite">
        {errore ? 'PIN non corretto, riprova' : entrata ? 'Accesso in corso…' : 'Inserisci il PIN'}
      </p>

      <div className="mt-5 grid grid-cols-3 gap-2.5">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((c) => (
          <TastoPin key={c} onClick={() => premi(c)}>{c}</TastoPin>
        ))}
        <span />
        <TastoPin onClick={() => premi('0')}>0</TastoPin>
        <TastoPin onClick={cancella} etichetta="Cancella l'ultima cifra" secondario>
          <Delete className="size-5" />
        </TastoPin>
      </div>

      <p className="mt-7 inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-[0.82rem] text-amber-900 ring-1 ring-amber-200 ring-inset dark:bg-amber-400/10 dark:text-amber-200 dark:ring-amber-400/20">
        <LockKeyhole className="size-3.5" /> Prototipo: il PIN di prova è <strong className="tabular">1234</strong>
      </p>
    </div>
  )
}

function TastoPin({ children, onClick, etichetta, secondario }: { children: React.ReactNode; onClick: () => void; etichetta?: string; secondario?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={etichetta}
      className={cx(
        'tabular flex size-[68px] items-center justify-center rounded-2xl text-[1.45rem] font-semibold transition-all active:scale-95',
        secondario ? 'text-fg-2 hover:bg-surface-3' : 'bg-surface-2 text-fg ring-1 ring-line ring-inset hover:bg-surface-3 hover:ring-line-strong',
      )}
    >
      {children}
    </button>
  )
}
