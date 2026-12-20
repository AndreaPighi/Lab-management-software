import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, ChevronRight, Delete, Loader2, LockKeyhole, ShieldCheck } from 'lucide-react'
import { azioni, useArchivio } from '../../api/mock/store'
import { utenti } from '../../api/mock/dati-demo'
import type { Id, Profilo } from '../../api/types'
import { Avatar } from '../../components/ui'
import { Arcata, Logo } from '../../components/marchio'
import { dataEstesa, fmt, maiuscolaIniziale } from '../../lib/dates'
import { cx } from '../../lib/format'

export const LUNGHEZZA_PIN = 4

/** Esito della verifica del PIN. Se è giusto, `completa` fa entrare (dopo la breve animazione di conferma). */
export type EsitoPin = { ok: true; completa: () => void } | { ok: false; messaggio: string; attesaSecondi?: number | null }

/* ------------------------------------------------------------------ Prototipo */

/** Accesso del prototipo: profili di esempio, PIN di prova 1234. */
export function Accesso() {
  const bloccato = useArchivio((s) => s.bloccato)
  const ultimo = useArchivio((s) => s.utenteId)
  return (
    <SchermataAccesso
      profili={utenti}
      propostoId={bloccato ? ultimo : null}
      nomeLaboratorio="Laboratorio Odontotecnico Christian"
      avvisoProva="Prototipo: il PIN di prova è"
      verifica={async (p, pin) =>
        utenti.find((u) => u.id === p.id)?.pin === pin
          ? { ok: true, completa: () => azioni.accedi(p.id) }
          : { ok: false, messaggio: 'PIN non corretto, riprova' }
      }
    />
  )
}

/* ------------------------------------------------------------------ Schermata comune */

/**
 * Schermata di accesso: si sceglie il profilo e si inserisce il PIN.
 * Ogni profilo vede e può fare solo ciò che il titolare gli ha permesso.
 */
export function SchermataAccesso({
  profili,
  propostoId,
  verifica,
  nomeLaboratorio,
  avvisoProva,
  altro,
}: {
  profili: Profilo[]
  propostoId?: Id | null
  verifica: (p: Profilo, pin: string) => Promise<EsitoPin>
  nomeLaboratorio: string
  /** Dati inventati: si scrive il PIN di prova, 1234. Il testo lo precede. */
  avvisoProva?: string
  /** Sotto il tastierino o l'elenco dei profili. */
  altro?: ReactNode
}) {
  // Con un solo profilo non c'è niente da scegliere: si va dritti al PIN.
  const iniziale = profili.find((p) => p.id === propostoId) ?? (profili.length === 1 ? profili[0] : null)
  const [scelto, setScelto] = useState<Profilo | null>(iniziale)

  return (
    <CorniceAccesso nomeLaboratorio={nomeLaboratorio}>
      {scelto ? (
        <InserisciPin
          key={scelto.id}
          utente={scelto}
          verifica={verifica}
          avvisoProva={avvisoProva}
          onIndietro={profili.length > 1 ? () => setScelto(null) : undefined}
        />
      ) : (
        <SceltaProfilo profili={profili} onScegli={setScelto} />
      )}
      {altro}
    </CorniceAccesso>
  )
}

/** "Buongiorno" fino alle 13, "Buon pomeriggio" fino alle 18, poi "Buonasera". */
function saluto(adesso = new Date()) {
  const h = adesso.getHours()
  return h >= 5 && h < 13 ? 'Buongiorno' : h >= 13 && h < 18 ? 'Buon pomeriggio' : 'Buonasera'
}

/**
 * Schermata di apertura quando il programma lo usa una persona sola, senza PIN: un pulsante e si è dentro.
 * Non dice chi: non c'è niente da scegliere. `entra` restituisce il motivo se non ci riesce.
 */
export function SchermataBenvenuto({
  nomeLaboratorio,
  entra,
  altro,
}: {
  nomeLaboratorio: string
  entra: () => Promise<string | null>
  altro?: ReactNode
}) {
  const [inCorso, setInCorso] = useState(false)
  const [errore, setErrore] = useState('')

  const premi = async () => {
    setInCorso(true)
    setErrore('')
    const motivo = await entra()
    if (motivo === null) return
    setErrore(motivo)
    setInCorso(false)
  }

  return (
    <CorniceAccesso nomeLaboratorio={nomeLaboratorio} nota={null}>
      <div className="anim-comparsa">
        <h1 className="text-[1.9rem] leading-tight font-bold tracking-[-0.02em] text-fg">{saluto()}</h1>
        <p className="mt-1.5 text-fg-2">Il laboratorio è pronto: premi Entra per iniziare.</p>
        <button
          type="button"
          autoFocus
          onClick={premi}
          disabled={inCorso}
          className="group mt-7 flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-accent text-[1.1rem] font-semibold text-accent-fg shadow-card transition-all hover:-translate-y-px hover:bg-accent-hover hover:shadow-pop disabled:translate-y-0 disabled:opacity-70"
        >
          Entra
          {inCorso ? <Loader2 className="size-5 animate-spin" /> : <ArrowRight className="size-5 transition-transform group-hover:translate-x-0.5" />}
        </button>
        <p className="mt-3 min-h-5 text-[0.88rem] font-medium text-danger" role="alert">
          {errore}
        </p>
      </div>
      {altro}
    </CorniceAccesso>
  )
}

/** Divide "Laboratorio Odontotecnico Christian" in una riga piccola e il nome in grande. */
export function dividiNome(nome: string) {
  const m = nome.match(/^(laboratorio odontotecnico)\s+(.+)$/i)
  return m ? { sopra: m[1], nome: m[2] } : { sopra: '', nome }
}

/** Impaginazione condivisa da accesso e primo avvio: marchio a sinistra, contenuto a destra. */
export function CorniceAccesso({
  nomeLaboratorio,
  nota = 'Ogni profilo ha il suo accesso con PIN: il titolare decide chi vede prezzi, riepiloghi e impostazioni.',
  children,
}: {
  nomeLaboratorio: string
  /** In fondo al pannello del marchio; null per non scrivere niente. */
  nota?: string | null
  children: ReactNode
}) {
  return (
    <div className="grid h-screen grid-cols-1 overflow-hidden bg-surface lg:grid-cols-[1.08fr_1fr]">
      <PannelloMarchio nomeLaboratorio={nomeLaboratorio} nota={nota} />
      <div className="relative flex min-h-0 flex-col overflow-y-auto">
        <Orologio />
        <div className="flex flex-1 items-center justify-center px-6 py-10">
          <div className="w-full max-w-[400px]">
            {/* Su schermi stretti il pannello del marchio è nascosto: il logo va qui. */}
            <Logo className="mb-6 size-12 lg:hidden" titolo={nomeLaboratorio} />
            {children}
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

function PannelloMarchio({ nomeLaboratorio, nota }: { nomeLaboratorio: string; nota: string | null }) {
  const { sopra, nome } = dividiNome(nomeLaboratorio)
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
          <div className="absolute inset-x-0 top-[40%] px-10 text-center">
            {sopra && <p className="text-[0.95rem] font-medium tracking-[0.02em] text-white/70">{maiuscolaIniziale(sopra)}</p>}
            <p className={cx('mt-1 leading-[1.02] font-bold tracking-[-0.03em]', nome.length > 16 ? 'text-[clamp(1.8rem,3vw,2.6rem)]' : 'text-[clamp(2.6rem,4.6vw,4.2rem)]')}>
              {nome}
            </p>
          </div>
        </div>
      </div>

      {nota && <p className="relative z-10 max-w-md text-[0.88rem] leading-relaxed text-white/65">{nota}</p>}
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

function SceltaProfilo({ profili, onScegli }: { profili: Profilo[]; onScegli: (u: Profilo) => void }) {
  return (
    <div className="anim-comparsa">
      <h1 className="text-[1.9rem] leading-tight font-bold tracking-[-0.02em] text-fg">Chi sta lavorando?</h1>
      <p className="mt-1.5 text-fg-2">Scegli il tuo profilo per entrare.</p>
      <ul className="mt-7 flex flex-col gap-2.5">
        {profili.map((u) => (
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

type StatoPin = 'attesa' | 'verifica' | 'errore' | 'ok'

function InserisciPin({
  utente,
  onIndietro,
  verifica,
  avvisoProva,
}: {
  utente: Profilo
  onIndietro?: () => void
  verifica: (p: Profilo, pin: string) => Promise<EsitoPin>
  avvisoProva?: string
}) {
  const [stato, setStato] = useState<StatoPin>('attesa')
  const [messaggio, setMessaggio] = useState('')
  const [azzera, setAzzera] = useState(0)
  const [attesaFino, setAttesaFino] = useState<number | null>(null)
  const [, setBattito] = useState(0)

  // Dopo troppi PIN errati: conto alla rovescia, tastierino fermo.
  useEffect(() => {
    if (!attesaFino) return
    const t = setInterval(() => {
      if (Date.now() >= attesaFino) {
        setAttesaFino(null)
        setStato('attesa')
      } else setBattito((n) => n + 1)
    }, 500)
    return () => clearInterval(t)
  }, [attesaFino])

  const completo = async (pin: string) => {
    setStato('verifica')
    const esito = await verifica(utente, pin)
    if (esito.ok) {
      setStato('ok')
      setTimeout(esito.completa, 380)
      return
    }
    setStato('errore')
    setMessaggio(esito.messaggio)
    setAzzera((n) => n + 1)
    if (esito.attesaSecondi) setAttesaFino(Date.now() + esito.attesaSecondi * 1000)
  }

  // Un profilo senza PIN entra appena scelto.
  const senzaPin = !!utente.senzaPin
  useEffect(() => {
    if (senzaPin) void completo('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [senzaPin])

  const secondi = attesaFino ? Math.max(1, Math.ceil((attesaFino - Date.now()) / 1000)) : 0
  const testo = attesaFino
    ? `Troppi tentativi. Riprova tra ${secondi >= 60 ? `${Math.ceil(secondi / 60)} min` : `${secondi} s`}`
    : stato === 'errore'
      ? messaggio
      : stato === 'ok'
        ? 'Accesso in corso…'
        : 'Inserisci il PIN'

  return (
    <div className="anim-comparsa flex flex-col items-center text-center">
      {onIndietro ? (
        <button type="button" onClick={onIndietro} className="mb-6 inline-flex items-center gap-1.5 self-start rounded-lg px-2 py-1 text-[0.9rem] font-medium text-fg-2 hover:bg-surface-3 hover:text-fg">
          <ArrowLeft className="size-4" /> Cambia profilo
        </button>
      ) : (
        <div className="h-4" />
      )}
      <Avatar nome={utente.nome} tono={utente.tono} taglia="xl" />
      <h1 className="mt-4 text-[1.6rem] leading-tight font-bold tracking-[-0.02em] text-fg">{utente.persona ? `Ciao ${utente.nome}` : utente.nome}</h1>
      <p className="mt-1 text-fg-2">{utente.qualifica}</p>

      <Tastierino
        className="mt-7"
        stato={stato}
        messaggio={testo}
        azzera={azzera}
        fermo={!!attesaFino || stato === 'verifica' || stato === 'ok'}
        onCompleto={completo}
        onDigita={() => stato === 'errore' && setStato('attesa')}
        onEsc={onIndietro}
      />

      {avvisoProva && (
        <p className="mt-7 inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-[0.82rem] text-amber-900 ring-1 ring-amber-200 ring-inset dark:bg-amber-400/10 dark:text-amber-200 dark:ring-amber-400/20">
          <LockKeyhole className="size-3.5" /> {avvisoProva} <strong className="tabular">1234</strong>
        </p>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ Tastierino */

/**
 * Pallini del PIN, messaggio e tastierino numerico (anche da tastiera: cifre, Backspace, Esc).
 * Quando le cifre sono complete chiama `onCompleto`; cambiando `azzera` il PIN si svuota.
 */
export function Tastierino({
  stato,
  messaggio,
  azzera,
  fermo,
  onCompleto,
  onDigita,
  onEsc,
  className,
}: {
  stato: StatoPin
  messaggio: ReactNode
  azzera: number
  fermo?: boolean
  onCompleto: (pin: string) => void
  onDigita?: () => void
  onEsc?: () => void
  className?: string
}) {
  const [pin, setPin] = useState('')
  const richiamo = useRef(onCompleto)
  useEffect(() => {
    richiamo.current = onCompleto
  })

  useEffect(() => setPin(''), [azzera])

  // Una breve pausa, così si vede l'ultimo pallino pieno prima della verifica.
  useEffect(() => {
    if (pin.length !== LUNGHEZZA_PIN) return
    const t = setTimeout(() => richiamo.current(pin), 120)
    return () => clearTimeout(t)
  }, [pin])

  const premi = (cifra: string) => {
    if (fermo) return
    onDigita?.()
    setPin((p) => (p.length < LUNGHEZZA_PIN ? p + cifra : p))
  }
  const cancella = () => {
    if (fermo) return
    setPin((p) => p.slice(0, -1))
  }

  useEffect(() => {
    const tasto = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      if (/^\d$/.test(e.key)) premi(e.key)
      else if (e.key === 'Backspace') cancella()
      else if (e.key === 'Escape') onEsc?.()
    }
    window.addEventListener('keydown', tasto)
    return () => window.removeEventListener('keydown', tasto)
  })

  const errore = stato === 'errore'
  return (
    <div className={cx('flex flex-col items-center', className)}>
      <div key={azzera} className={cx('flex gap-4', errore && 'anim-scuoti')} role="status" aria-label={`${pin.length} cifre inserite su ${LUNGHEZZA_PIN}`}>
        {Array.from({ length: LUNGHEZZA_PIN }, (_, i) => (
          <span
            key={i}
            className={cx(
              'size-4 rounded-full border-2 transition-all duration-150',
              stato === 'ok'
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
      <p className={cx('mt-3 min-h-5 text-[0.88rem]', errore ? 'font-medium text-danger' : 'text-fg-3')} aria-live="polite">
        {messaggio}
      </p>

      <div className={cx('mt-5 grid grid-cols-3 gap-2.5 transition-opacity', fermo && stato !== 'ok' && 'opacity-50')}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((c) => (
          <TastoPin key={c} onClick={() => premi(c)}>{c}</TastoPin>
        ))}
        <span />
        <TastoPin onClick={() => premi('0')}>0</TastoPin>
        <TastoPin onClick={cancella} etichetta="Cancella l'ultima cifra" secondario>
          <Delete className="size-5" />
        </TastoPin>
      </div>
    </div>
  )
}

function TastoPin({ children, onClick, etichetta, secondario }: { children: ReactNode; onClick: () => void; etichetta?: string; secondario?: boolean }) {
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
