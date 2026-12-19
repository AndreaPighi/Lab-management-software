/**
 * Schermata del laboratorio (docs §3.1 "Oggi"): una finestra a parte, a schermo intero, da tenere accesa
 * al banco o su un secondo monitor. Si legge da lontano e non si tocca: si aggiorna da sola, e se in un
 * giorno i lavori non ci stanno tutti li mostra a turno. Non contiene pazienti né prezzi.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { addDays } from 'date-fns'
import { AlertTriangle, ChevronsUp, Maximize, X } from 'lucide-react'
import { api, messaggioErrore, type LavoroSchermoApi, type SchermoApi } from '../../api/desktop'
import { Logo } from '../../components/marchio'
import { Puntino } from '../../components/ui'
import { aISO, dataCompatta, fmt, impostaCalendario, maiuscolaIniziale, motivoChiusura, oggi } from '../../lib/dates'
import { cx, plurale } from '../../lib/format'
import { useTema, type Tema } from '../../lib/tema'

const COLONNE = 5
/** Altezza di un lavoro e spazio tra uno e l'altro, in rem: servono a sapere quanti ce ne stanno. */
const ALTEZZA = 7
const SPAZIO = 0.6
const AGGIORNA_OGNI = 20_000
const CAMBIA_PAGINA_OGNI = 12_000

interface Colonna {
  chiave: string
  titolo: string
  sotto: string
  tono: 'ritardo' | 'oggi' | 'normale'
  lavori: LavoroSchermoApi[]
}

/** Prima i ritardi, se ci sono, poi i prossimi giorni di lavoro (e quelli chiusi solo se hanno consegne). */
function componi(lavori: LavoroSchermoApi[]): { colonne: Colonna[]; dopo: number } {
  // Le pronte in fondo: restano da consegnare, ma non c'è più niente da fare al banco.
  const inOrdine = [...lavori].sort((a, b) => Number(a.fase === 'pronta') - Number(b.fase === 'pronta'))
  const colonne: Colonna[] = []
  const ritardi = inOrdine.filter((l) => l.inRitardo)
  if (ritardi.length) colonne.push({ chiave: 'ritardo', titolo: 'In ritardo', sotto: 'da consegnare subito', tono: 'ritardo', lavori: ritardi })

  const inTempo = inOrdine.filter((l) => !l.inRitardo)
  let ultimo = ''
  for (let n = 0; n < 90 && colonne.length < COLONNE; n++) {
    const d = addDays(oggi(), n)
    const giorno = aISO(d)
    const suoi = inTempo.filter((l) => l.consegnaIl === giorno)
    const chiuso = motivoChiusura(d)
    ultimo = giorno
    if (chiuso && !suoi.length) continue
    colonne.push({
      chiave: giorno,
      titolo: n === 0 ? 'Oggi' : n === 1 ? 'Domani' : maiuscolaIniziale(fmt(d, 'EEEE')),
      sotto: [fmt(d, n < 2 ? 'EEEE d MMMM' : 'd MMMM'), chiuso].filter(Boolean).join(' · '),
      tono: n === 0 ? 'oggi' : 'normale',
      lavori: suoi,
    })
  }
  return { colonne, dopo: inTempo.filter((l) => l.consegnaIl > ultimo).length }
}

export function SchermoLaboratorio() {
  const [dati, setDati] = useState<SchermoApi | null>(null)
  const [errore, setErrore] = useState<string | null>(null)
  const [aggiornata, setAggiornata] = useState('')
  const [orologio, setOrologio] = useState(() => fmt(new Date(), 'HH:mm'))
  const [turno, setTurno] = useState(0)
  const [posti, setPosti] = useState(COLONNE)
  const elenco = useRef<HTMLUListElement>(null)
  const comandi = useComandi()
  useAspetto()
  useSchermoAcceso()

  useEffect(() => {
    let attivo = true
    const carica = () =>
      api.schermo().then(
        (v) => {
          if (!attivo) return
          impostaCalendario(v.calendario)
          setDati(v)
          setErrore(null)
          setAggiornata(fmt(new Date(), 'HH:mm'))
        },
        (e) => attivo && setErrore(messaggioErrore(e)),
      )
    void carica()
    const timer = [
      setInterval(() => void carica(), AGGIORNA_OGNI),
      setInterval(() => setOrologio(fmt(new Date(), 'HH:mm')), 1000),
      setInterval(() => setTurno((t) => t + 1), CAMBIA_PAGINA_OGNI),
    ]
    return () => {
      attivo = false
      timer.forEach(clearInterval)
    }
  }, [])

  // Quanti lavori ci stanno in una colonna, su questo schermo.
  const pronto = !!dati
  useLayoutEffect(() => {
    if (!elenco.current) return
    const misura = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
      const altezza = (elenco.current?.clientHeight ?? 0) / rem
      setPosti(Math.max(1, Math.floor((altezza + SPAZIO) / (ALTEZZA + SPAZIO))))
    }
    misura()
    const o = new ResizeObserver(misura)
    o.observe(elenco.current)
    return () => o.disconnect()
  }, [pronto])

  if (!dati) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-bg text-center">
        {errore ? <p className="max-w-xl text-[1.2rem] text-fg-2">{errore}</p> : <Logo className="size-16 animate-pulse" titolo="Avvio in corso" />}
      </div>
    )
  }

  const { colonne, dopo } = componi(dati.lavori)
  return (
    <div className={cx('flex h-screen flex-col overflow-hidden bg-bg px-6 pt-4 pb-3 select-none', !comandi.visibili && 'cursor-none')}>
      <header className="mb-4 flex items-center gap-4">
        <Logo className="size-12 shrink-0" />
        <div className="min-w-0 flex-1">
          <h1 className="text-[1.9rem] leading-tight font-bold tracking-[-0.02em] text-fg">{maiuscolaIniziale(fmt(new Date(), 'EEEE d MMMM'))}</h1>
          <p className="truncate text-[0.95rem] text-fg-3">
            {dati.laboratorio}
            {dati.dimostrativo && ' · dati inventati'}
          </p>
        </div>
        <p className="tabular text-[3rem] leading-none font-bold tracking-[-0.02em] text-fg" aria-label="Ora">
          {orologio}
        </p>
      </header>

      <main className="grid min-h-0 flex-1 gap-4" style={{ gridTemplateColumns: `repeat(${COLONNE}, minmax(0, 1fr))` }}>
        {colonne.map((c, i) => (
          <ColonnaGiorno key={c.chiave} c={c} posti={posti} turno={turno} elenco={i === 0 ? elenco : undefined} />
        ))}
      </main>

      <footer className="mt-3 flex h-9 items-center gap-4 text-[0.95rem] text-fg-3">
        <p className="flex-1">
          {[dopo && `Più avanti ${dopo === 1 ? 'un’altra lavorazione' : `altre ${dopo} lavorazioni`}`, dati.sospese && plurale(dati.sospese, 'sospesa', 'sospese')]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {errore && (
          <p className="flex items-center gap-2 font-medium text-amber-700 dark:text-amber-400">
            <AlertTriangle className="size-5" aria-hidden="true" /> Ferma alle {aggiornata}: {errore}
          </p>
        )}
        {comandi.visibili && (
          <div className="flex gap-2">
            <Comando icona={<Maximize />} testo="Schermo intero o finestra (F11)" onClick={comandi.intero} />
            <Comando icona={<X />} testo="Chiudi (Esc)" onClick={comandi.chiudi} />
          </div>
        )}
      </footer>
    </div>
  )
}

function ColonnaGiorno({ c, posti, turno, elenco }: { c: Colonna; posti: number; turno: number; elenco?: React.Ref<HTMLUListElement> }) {
  const pagine = Math.max(1, Math.ceil(c.lavori.length / posti))
  const inizio = (turno % pagine) * posti
  const visibili = c.lavori.slice(inizio, inizio + posti)
  return (
    <section aria-label={c.titolo} className="flex min-h-0 flex-col">
      <div
        className={cx(
          'mb-3 border-t-4 pt-2',
          c.tono === 'ritardo' ? 'border-red-500' : c.tono === 'oggi' ? 'border-amber-500' : 'border-line-strong',
        )}
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 className={cx('truncate text-[1.45rem] leading-tight font-bold', c.tono === 'ritardo' ? 'text-red-600 dark:text-red-400' : c.tono === 'oggi' ? 'text-amber-700 dark:text-amber-400' : 'text-fg')}>
            {c.titolo}
          </h2>
          <span className="tabular shrink-0 text-[1.2rem] font-semibold text-fg-2">
            {pagine > 1 && <span className="mr-2 text-[0.9rem] font-medium text-fg-3">{inizio + 1}–{inizio + visibili.length} di</span>}
            {c.lavori.length || ''}
          </span>
        </div>
        <p className="truncate text-[0.95rem] text-fg-3">{c.sotto}</p>
      </div>
      <ul ref={elenco} className="flex min-h-0 flex-1 flex-col overflow-hidden" style={{ gap: `${SPAZIO}rem` }}>
        {visibili.map((l) => (
          <Lavoro key={l.codice} l={l} />
        ))}
        {!c.lavori.length && <li className="pt-2 text-[1.05rem] text-fg-3">Nessuna consegna</li>}
      </ul>
    </section>
  )
}

function Lavoro({ l }: { l: LavoroSchermoApi }) {
  const urgente = l.livelloPriorita >= 3
  // "Bite · superiore": qui lo spazio conta, e si capisce lo stesso.
  const righe = l.voci.map((v) => v.replace(' · arcata ', ' · '))
  const voci = righe.length > 2 ? [righe[0], `+ altre ${righe.length - 1} voci`] : righe
  const diOggi = l.consegnaIl === aISO(oggi())
  const quando = !l.inRitardo ? l.consegnaOra : diOggi ? `oggi ${l.consegnaOra}` : dataCompatta(l.consegnaIl)
  return (
    <li
      className={cx('anim-dissolvenza flex shrink-0 flex-col justify-between rounded-xl border border-line bg-surface px-3.5 py-2.5 shadow-card', l.fase === 'pronta' && 'opacity-60')}
      style={{ height: `${ALTEZZA}rem` }}
    >
      <div>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1 text-[1.15rem] leading-[1.22] font-semibold text-fg">
            {voci.length === 1 ? <p className="line-clamp-2">{voci[0]}</p> : voci.map((v, i) => <p key={i} className="truncate">{v}</p>)}
          </div>
          {urgente && (
            <span className="shrink-0 text-red-600 dark:text-red-400" title="Urgente">
              <ChevronsUp className="size-6" aria-hidden="true" />
              <span className="sr-only">Urgente</span>
            </span>
          )}
        </div>
        <p className="mt-0.5 truncate text-[0.98rem] text-fg-2">{l.cliente}</p>
      </div>
      <div className="flex items-center gap-2 text-[0.88rem] text-fg-3">
        <Puntino tono={l.tono} className="size-2.5" />
        <span className="min-w-0 flex-1 truncate">{l.stato}</span>
        {quando && <span className={cx('tabular shrink-0 font-semibold', l.inRitardo ? 'text-red-600 dark:text-red-400' : 'text-fg')}>{quando}</span>}
        <span className="tabular shrink-0">{l.codice}</span>
      </div>
    </li>
  )
}

function Comando({ icona, testo, onClick }: { icona: React.ReactNode; testo: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1 font-medium text-fg-2 hover:bg-surface-2 hover:text-fg [&_svg]:size-5"
    >
      {icona}
      {testo}
    </button>
  )
}

/* ------------------------------------------------------------------ Finestra */

/** Esc chiude, F11 passa a finestra. I pulsanti e il puntatore compaiono solo quando si muove il mouse. */
function useComandi() {
  const [visibili, setVisibili] = useState(true)
  const chiudi = () => void api.chiudiSchermo().catch(() => {})
  const intero = () => void api.schermoIntero().catch(() => {})
  useEffect(() => {
    let timer = window.setTimeout(() => setVisibili(false), 6000)
    const mosso = () => {
      setVisibili(true)
      clearTimeout(timer)
      timer = window.setTimeout(() => setVisibili(false), 3000)
    }
    const tasto = (e: KeyboardEvent) => {
      if (e.key === 'Escape') chiudi()
      if (e.key === 'F11') {
        e.preventDefault()
        intero()
      }
    }
    window.addEventListener('pointermove', mosso)
    window.addEventListener('keydown', tasto)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pointermove', mosso)
      window.removeEventListener('keydown', tasto)
    }
  }, [])
  return { visibili, chiudi, intero }
}

/** Il testo cresce con lo schermo; il tema è quello scelto nel programma, anche se cambia dopo. */
function useAspetto() {
  const [, setTema] = useTema()
  useEffect(() => {
    document.title = 'Schermata del laboratorio'
    document.documentElement.style.fontSize = 'clamp(12px, min(1.04vw, 1.85vh), 60px)'
    const cambiato = (e: StorageEvent) => e.key === 'gl-tema' && e.newValue && setTema(e.newValue as Tema)
    window.addEventListener('storage', cambiato)
    return () => window.removeEventListener('storage', cambiato)
  }, [setTema])
}

/** Finché la schermata è aperta, Windows non spegne il monitor. */
function useSchermoAcceso() {
  useEffect(() => {
    let blocco: WakeLockSentinel | null = null
    const chiedi = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock?.request('screen').then(
        (b) => (blocco = b),
        (e) => console.warn('il monitor può spegnersi', e),
      )
    }
    chiedi()
    document.addEventListener('visibilitychange', chiedi)
    return () => {
      document.removeEventListener('visibilitychange', chiedi)
      void blocco?.release()
    }
  }, [])
}
