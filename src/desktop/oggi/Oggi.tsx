/**
 * Pagina Oggi (docs §3.1): saluto, numeri del giorno e i riquadri scelti dal profilo.
 * I dati arrivano dal programma e si ricaricano dopo ogni modifica, quando la finestra
 * torna in primo piano e ogni due minuti; a mezzanotte la pagina passa al giorno nuovo.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { addDays } from 'date-fns'
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarDays,
  ClipboardList,
  ClipboardPlus,
  HardDrive,
  Hourglass,
  ListChecks,
  Loader2,
  MapPin,
  MonitorPlay,
  PackageCheck,
  PackageOpen,
  PauseCircle,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Timer,
  Truck,
} from 'lucide-react'
import {
  api,
  messaggioErrore,
  type AttivitaApi,
  type Copia,
  type CruscottoApi,
  type FermaApi,
  type ImpegnoApi,
  type LavorazioneInElenco,
  type RiquadroApi,
  type TappaApi,
  type TipoTappa,
} from '../../api/desktop'
import { useDesktop } from '../../api/sessione-desktop'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { BarreOrizzontali, ColonneRaggruppate } from '../../components/grafici'
import { Arcata } from '../../components/marchio'
import { Interruttore, Pulsante, PulsanteIcona, Puntino, Scheda, Spunta, Suggerimento, Vuoto } from '../../components/ui'
import { useCreazione } from '../../features/layout/creazione-contesto'
import { aISO, dataEstesa, eLavorativo, fmt, giorniLavorativiA, maiuscolaIniziale, oggi, saluto } from '../../lib/dates'
import { cx, plurale, prezzoArrotondato } from '../../lib/format'
import { usePermesso, useUtente } from '../../lib/sessione'
import { DialogoImpegno } from '../agenda/DialogoImpegno'
import { ModificaAttivita, RigaAttivita, useCompletaAttivita } from '../attivita/componenti'
import { attivitaCambiate, giornoRelativo, useAttivitaCambiate, useElenchiAgenda } from '../attivita/elenchi'
import { quandoCopia } from '../formati'
import { RigaLavorazione } from '../lavorazioni/componenti'
import { useCambiaStato } from '../lavorazioni/dialoghi'
import { eInRitardo, riassunto, statoDellaFase, statoDi, useElenchi } from '../lavorazioni/elenchi'
import { useRisorsa } from '../useRisorsa'

type IdRiquadro = 'giro' | 'scadenze' | 'agenda' | 'attivita' | 'attenzione' | 'carico' | 'stati' | 'andamento' | 'copie'

/** I riquadri disponibili, nell'ordine e con la visibilità predefiniti; la larghezza è su 12 colonne. */
const RIQUADRI: { id: IdRiquadro; titolo: string; visibile: boolean; larghezza: string }[] = [
  { id: 'giro', titolo: 'Giro di oggi', visibile: true, larghezza: 'col-span-12 xl:col-span-7' },
  { id: 'scadenze', titolo: 'In ritardo e in scadenza', visibile: true, larghezza: 'col-span-12 xl:col-span-5' },
  { id: 'agenda', titolo: 'Appuntamenti di oggi', visibile: true, larghezza: 'col-span-12 lg:col-span-6 xl:col-span-4' },
  { id: 'attivita', titolo: 'Attività di oggi', visibile: true, larghezza: 'col-span-12 lg:col-span-6 xl:col-span-4' },
  { id: 'attenzione', titolo: 'Da sistemare', visibile: true, larghezza: 'col-span-12 lg:col-span-6 xl:col-span-4' },
  { id: 'carico', titolo: 'Consegne dei prossimi giorni', visibile: false, larghezza: 'col-span-12 lg:col-span-6' },
  { id: 'stati', titolo: 'Lavorazioni aperte per stato', visibile: false, larghezza: 'col-span-12 lg:col-span-6' },
  { id: 'andamento', titolo: 'Ricevute e consegnate', visibile: false, larghezza: 'col-span-12 lg:col-span-6' },
  { id: 'copie', titolo: 'Copie di sicurezza', visibile: false, larghezza: 'col-span-12 lg:col-span-6 xl:col-span-4' },
]

const PREDEFINITI: RiquadroApi[] = RIQUADRI.map(({ id, visibile }) => ({ id, visibile }))

/** La scelta salvata, senza i riquadri che non esistono più e con quelli nuovi in fondo. */
function conPredefiniti(salvati: RiquadroApi[]): RiquadroApi[] {
  const noti = salvati.filter((r, i) => RIQUADRI.some((x) => x.id === r.id) && salvati.findIndex((x) => x.id === r.id) === i)
  return [...noti, ...PREDEFINITI.filter((p) => !noti.some((r) => r.id === p.id))]
}

const giornoDopo = (giorno: string, n: number) => aISO(addDays(new Date(`${giorno}T00:00`), n))

export function Oggi() {
  const e = useElenchi()
  const utente = useUtente()
  const avviso = useAvviso()
  const cambiaStato = useCambiaStato()
  const { completa, dialogo } = useCompletaAttivita()
  const [giorno, setGiorno] = useState(() => aISO(oggi()))
  const [versione, setVersione] = useState(0)
  const [personalizza, setPersonalizza] = useState(false)

  const chiavi = [giorno, versione]
  const cruscotto = useRisorsa(() => api.oggi(), chiavi)
  const giro = useRisorsa(() => api.giro(giorno), chiavi)
  const agenda = useRisorsa(() => api.agenda(giorno, giornoDopo(giorno, 7)), chiavi)
  const attivita = useRisorsa(() => api.attivita(), chiavi)
  const ritiri = useRisorsa(() => api.ritiriDaRegistrare(), chiavi)
  const scelta = useRisorsa(() => api.riquadriOggi(), [])
  /** L'ultima scelta fatta qui: ogni modifica parte da lei, così due clic rapidi non si perdono. */
  const ultimaScelta = useRef<RiquadroApi[] | null>(null)

  const ricarica = () => setVersione((v) => v + 1)
  useAttivitaCambiate(ricarica)

  useEffect(() => {
    const t = setInterval(() => {
      const adesso = aISO(oggi())
      if (adesso !== giorno) setGiorno(adesso)
      else setVersione((v) => v + 1)
    }, 120_000)
    const fuoco = () => setVersione((v) => v + 1)
    window.addEventListener('focus', fuoco)
    return () => {
      clearInterval(t)
      window.removeEventListener('focus', fuoco)
    }
  }, [giorno])

  if (cruscotto.errore && !cruscotto.dati) {
    return (
      <div className="mx-auto max-w-[1440px] px-6 py-6">
        <Vuoto icona={<AlertTriangle />} titolo="La pagina Oggi non è disponibile" testo={cruscotto.errore} />
      </div>
    )
  }
  if (!e || !cruscotto.dati) return null
  const c = cruscotto.dati
  const tappe = giro.dati

  // Una consegna fatta porta la lavorazione a "Consegnata"; ritiri e tappe sono attività.
  const segna = (t: TappaApi, fatta: boolean) => {
    if (t.tipo === 'consegna' && t.lavorazioneId) {
      const verso = statoDellaFase(e, fatta ? 'consegnata' : 'pronta')
      if (!verso || !t.statoId) return
      void cambiaStato({ id: t.lavorazioneId, codice: t.codice ?? '', statoId: t.statoId }, verso.id, attivitaCambiate)
      return
    }
    if (!t.attivitaId) return
    void completa(
      {
        id: t.attivitaId,
        tappa: t.tipo,
        lavorazioneId: t.lavorazioneId,
        senzaLavorazione: t.registrata,
        clienteId: t.clienteId,
        cliente: t.cliente,
        contattoId: t.contattoId,
        contatto: t.contatto,
      },
      fatta,
    )
  }

  const riquadri = conPredefiniti(scelta.dati ?? [])
  const salvaRiquadri = (cambia: (r: RiquadroApi[]) => RiquadroApi[]) => {
    const nuovi = cambia(ultimaScelta.current ?? riquadri)
    ultimaScelta.current = nuovi
    scelta.setDati(nuovi)
    api.salvaRiquadriOggi(nuovi).catch((err) => {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
      ultimaScelta.current = null
      void scelta.ricarica()
    })
  }

  const contenuto: Record<IdRiquadro, ReactNode> = {
    giro: <RiquadroGiro tappe={tappe} onSegna={segna} />,
    scadenze: <RiquadroScadenze scadenze={c.scadenze} />,
    agenda: <RiquadroAgenda impegni={agenda.dati?.impegni ?? null} giorno={giorno} />,
    attivita: <RiquadroAttivita elenco={attivita.dati} giorno={giorno} onCompleta={(a, f) => void completa(a, f)} />,
    attenzione: <RiquadroAttenzione ritiri={ritiri.dati ?? []} ferme={c.ferme} giorno={giorno} />,
    carico: <RiquadroCarico scadenze={c.scadenze} />,
    stati: <RiquadroStati c={c} />,
    andamento: <RiquadroAndamento c={c} />,
    copie: <RiquadroCopie />,
  }

  const daFare = (tipo: TipoTappa) => (tappe ?? []).filter((t) => t.tipo === tipo && !t.fatta).length
  const frase = [
    daFare('consegna') && plurale(daFare('consegna'), 'consegna', 'consegne'),
    daFare('ritiro') && plurale(daFare('ritiro'), 'ritiro', 'ritiri'),
    daFare('tappa') && plurale(daFare('tappa'), 'altra tappa', 'altre tappe'),
    c.indicatori.inRitardo && plurale(c.indicatori.inRitardo, 'lavorazione in ritardo', 'lavorazioni in ritardo'),
  ].filter(Boolean)

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-6">
      <Intestazione
        c={c}
        tappe={tappe ?? []}
        nome={utente.persona ? utente.nome : undefined}
        frase={frase.length ? `Oggi: ${frase.join(' · ')}.` : 'Nessuna consegna o ritiro in programma oggi.'}
        onPersonalizza={() => setPersonalizza(true)}
      />
      <Avvisi />

      <div className="grid grid-cols-12 gap-4">
        {riquadri
          .filter((r) => r.visibile)
          .map((r) => (
            <div key={r.id} className={cx(RIQUADRI.find((x) => x.id === r.id)?.larghezza, 'min-w-0')}>
              {contenuto[r.id as IdRiquadro]}
            </div>
          ))}
      </div>
      {riquadri.every((r) => !r.visibile) && (
        <div className="rounded-xl border border-line bg-surface">
          <Vuoto
            icona={<SlidersHorizontal />}
            titolo="Nessun riquadro scelto"
            azione={<Pulsante onClick={() => setPersonalizza(true)}>Scegli i riquadri</Pulsante>}
          />
        </div>
      )}

      {personalizza && (
        <Personalizza riquadri={riquadri} onCambia={salvaRiquadri} onRipristina={() => salvaRiquadri(() => PREDEFINITI)} onChiudi={() => setPersonalizza(false)} />
      )}
      {dialogo}
    </div>
  )
}

/* ------------------------------------------------------------------ Intestazione */

function Intestazione({
  c,
  tappe,
  nome,
  frase,
  onPersonalizza,
}: {
  c: CruscottoApi
  tappe: TappaApi[]
  nome?: string
  frase: string
  onPersonalizza: () => void
}) {
  const crea = useCreazione()
  const naviga = useNavigate()
  const avviso = useAvviso()
  const riepiloghi = usePermesso('riepiloghi')
  const i = c.indicatori
  const fatte = tappe.filter((t) => t.fatta).length
  const mese = fmt(oggi(), 'MMMM')
  const puntuali = i.consegnateMese ? `${i.puntualiMese} puntuali` : undefined
  const cifre: { etichetta: string; valore: string; nota?: string; vai: string; allarme?: boolean }[] = [
    { etichetta: 'Lavorazioni aperte', valore: String(i.aperte), vai: '/lavorazioni' },
    { etichetta: 'In ritardo', valore: String(i.inRitardo), vai: '/lavorazioni?vista=ritardo', allarme: i.inRitardo > 0 },
    { etichetta: 'Da consegnare in settimana', valore: String(i.daConsegnareSettimana), vai: '/lavorazioni?vista=settimana' },
    i.valoreMeseCent !== null
      ? {
          etichetta: `Valore di ${mese}`,
          valore: prezzoArrotondato(i.valoreMeseCent),
          nota: plurale(i.consegnateMese, 'consegnata', 'consegnate'),
          vai: riepiloghi ? '/riepiloghi' : '/lavorazioni?vista=consegnate',
        }
      : { etichetta: `Consegnate a ${mese}`, valore: String(i.consegnateMese), nota: puntuali, vai: '/lavorazioni?vista=consegnate' },
  ]

  return (
    <section className="intestazione-oggi relative mb-5 overflow-hidden rounded-2xl border border-line shadow-card">
      <Arcata className="pointer-events-none absolute -top-12 right-[-70px] w-[360px] text-accent opacity-[0.06] dark:opacity-[0.08]" />
      <div className="relative flex flex-wrap items-center gap-6 px-6 pt-6 pb-5">
        <div className="min-w-0 flex-1">
          <p className="text-[0.9rem] font-medium text-fg-3">{maiuscolaIniziale(dataEstesa(oggi()))}</p>
          <h1 className="mt-1 text-[1.9rem] leading-[1.1] font-bold tracking-[-0.02em] text-fg">
            {saluto()}
            {nome && <>, {nome}</>}
          </h1>
          <p className="mt-1.5 text-[1.02rem] text-fg-2">{frase}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Pulsante variante="primario" icona={<ClipboardPlus />} onClick={() => crea.lavorazione()} title="Nuova lavorazione (tasto N)">
              Nuova lavorazione
            </Pulsante>
            <Pulsante icona={<PackageOpen />} onClick={() => crea.ritiro()} title="Ritiro da fare (tasto R)">
              Ritiro da fare
            </Pulsante>
            <Pulsante variante="fantasma" icona={<SlidersHorizontal />} onClick={onPersonalizza}>
              Personalizza
            </Pulsante>
            <Pulsante
              variante="fantasma"
              icona={<MonitorPlay />}
              onClick={() => void api.apriSchermo().catch((e) => avviso({ tipo: 'errore', testo: messaggioErrore(e) }))}
              title="Le consegne in grande, da tenere accese al banco o su un secondo schermo"
            >
              Schermo laboratorio
            </Pulsante>
          </div>
        </div>
        <button type="button" onClick={() => naviga('/giro')} className="flex items-center gap-4 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-surface-2">
          <AnelloAvanzamento fatte={fatte} totale={tappe.length} />
          <span>
            <span className="block text-[0.95rem] font-semibold text-fg">Giro di oggi</span>
            <span className="block text-[0.84rem] text-fg-3">
              {tappe.length ? (tappe.length - fatte ? plurale(tappe.length - fatte, 'tappa da fare', 'tappe da fare') : 'Tutto fatto') : 'Nessuna tappa'}
            </span>
          </span>
        </button>
      </div>
      <dl className="relative grid grid-cols-2 border-t border-line md:grid-cols-4">
        {cifre.map((x, n) => (
          <button
            key={x.etichetta}
            type="button"
            onClick={() => naviga(x.vai)}
            className={cx('px-6 py-3.5 text-left transition-colors hover:bg-surface-2', n > 0 && 'md:border-l md:border-line', n % 2 === 1 && 'border-l border-line')}
          >
            <dt className="truncate text-[0.82rem] text-fg-3">{x.etichetta}</dt>
            <dd className={cx('tabular mt-0.5 text-[1.45rem] leading-tight font-bold tracking-tight', x.allarme ? 'text-red-600 dark:text-red-400' : 'text-fg')}>
              {x.valore}
              {x.nota && <span className="ml-2 text-[0.8rem] font-medium tracking-normal text-fg-3">{x.nota}</span>}
            </dd>
          </button>
        ))}
      </dl>
    </section>
  )
}

function AnelloAvanzamento({ fatte, totale }: { fatte: number; totale: number }) {
  const r = 30
  const c = 2 * Math.PI * r
  const quota = totale ? fatte / totale : 0
  return (
    <span className="relative inline-flex size-[76px] shrink-0 items-center justify-center">
      <svg viewBox="0 0 76 76" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="38" cy="38" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="7" />
        <circle
          cx="38"
          cy="38"
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - quota)}
          style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.2,0.8,0.2,1)' }}
        />
      </svg>
      <span className="tabular text-[1.1rem] leading-none font-bold text-fg">
        {fatte}
        <span className="text-[0.8rem] font-semibold text-fg-3">/{totale}</span>
      </span>
    </span>
  )
}

/**
 * Avvisi che compaiono solo quando serve: dati del laboratorio da completare (per chi gestisce
 * le impostazioni) e copie di sicurezza ferme da qualche giorno.
 */
function Avvisi() {
  const impostazioni = usePermesso('impostazioni')
  const laboratorio = useDesktop((s) => s.avvio?.laboratorio)
  const [copiaVecchia, setCopiaVecchia] = useState(false)
  const daCompletare = impostazioni && laboratorio && !(laboratorio.indirizzo && laboratorio.telefono && laboratorio.partitaIva)

  useEffect(() => {
    // La copia automatica del giorno parte all'avvio: si controlla dopo qualche secondo.
    const t = setTimeout(() => {
      api.copie().then(
        (r) => {
          const ultima = r.copie[0]
          setCopiaVecchia(!ultima || Date.now() - new Date(ultima.creataIl).getTime() > 3 * 86_400_000)
        },
        () => setCopiaVecchia(false),
      )
    }, 5000)
    return () => clearTimeout(t)
  }, [])

  if (!daCompletare && !copiaVecchia) return null
  return (
    <div className="mb-5 flex flex-col gap-2">
      {daCompletare && (
        <Suggerimento tono="blue">
          Completa i dati del laboratorio (indirizzo, telefono, partita IVA): compariranno sui cedolini di consegna.{' '}
          <Link to="/impostazioni/laboratorio" className="font-semibold underline underline-offset-2">
            Completa ora
          </Link>
        </Suggerimento>
      )}
      {copiaVecchia && (
        <Suggerimento tono="amber" icona={<HardDrive />}>
          L’ultima copia di sicurezza ha più di tre giorni.{' '}
          {impostazioni ? (
            <Link to="/impostazioni/backup" className="font-semibold underline underline-offset-2">
              Controlla le copie
            </Link>
          ) : (
            'Avvisa il titolare.'
          )}
        </Suggerimento>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ Pezzi comuni */

function Vai({ a, children }: { a: string; children: ReactNode }) {
  return (
    <Link to={a} className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[0.86rem] font-medium text-accent-soft-fg hover:bg-accent-soft">
      {children} <ArrowRight className="size-4" />
    </Link>
  )
}

function Attesa() {
  return <p className="px-2.5 py-6 text-center text-[0.88rem] text-fg-3">Caricamento…</p>
}

const TAPPE: Record<TipoTappa, { icona: ReactNode; nome: string }> = {
  consegna: { icona: <ArrowUp />, nome: 'Consegna' },
  ritiro: { icona: <ArrowDown />, nome: 'Ritiro' },
  tappa: { icona: <MapPin />, nome: 'Tappa' },
}

/** Tipo di tappa: solo testo e freccia, senza colori (↓ si ritira, ↑ si consegna). */
function IconaTappa({ tipo }: { tipo: TipoTappa }) {
  return (
    <span className="inline-flex items-center gap-1 text-[0.8rem] font-semibold text-fg-2 [&_svg]:size-3.5 [&_svg]:text-fg-3">
      {TAPPE[tipo].icona}
      {TAPPE[tipo].nome}
    </span>
  )
}

/* ------------------------------------------------------------------ Giro di oggi */

function RiquadroGiro({ tappe, onSegna }: { tappe: TappaApi[] | null; onSegna: (t: TappaApi, fatta: boolean) => void }) {
  const e = useElenchi()
  const crea = useCreazione()
  const oggiISO = aISO(oggi())
  const elenco = tappe ?? []
  const fatte = elenco.filter((t) => t.fatta).length
  return (
    <Scheda
      className="h-full"
      corpo="p-2"
      icona={<Truck />}
      titolo="Giro di oggi"
      sottotitolo={elenco.length ? `${fatte} di ${elenco.length} tappe fatte` : undefined}
      azioni={
        <>
          <Pulsante taglia="sm" variante="fantasma" icona={<PackageOpen />} onClick={() => crea.ritiro()}>
            Ritiro
          </Pulsante>
          <Vai a="/giro">Apri il giro</Vai>
        </>
      }
    >
      {tappe === null ? (
        <Attesa />
      ) : elenco.length === 0 ? (
        <Vuoto icona={<Truck />} titolo="Nessuna tappa oggi" testo="Le consegne del giorno compaiono da sole; un ritiro si aggiunge con il tasto R." />
      ) : (
        <ul className="flex flex-col">
          {elenco.map((t) => {
            const titolo = t.tipo === 'tappa' ? t.titolo : (t.cliente ?? t.titolo)
            const descrizione = t.tipo === 'consegna' && e ? riassunto(e, t.voci) : ''
            const dettaglio = [t.tipo === 'tappa' ? t.cliente : t.contatto, t.paziente, descrizione].filter(Boolean).join(' · ')
            const nonPronta = t.tipo === 'consegna' && !t.fatta && t.fase !== 'pronta' && t.statoId && e ? statoDi(e, t.statoId).nome : null
            return (
              <li key={t.chiave} className={cx('flex items-start gap-3 rounded-lg px-2.5 py-2.5 hover:bg-surface-2', t.fatta && 'opacity-60')}>
                <span className="pt-0.5">
                  <Spunta fatto={t.fatta} onCambia={(f) => onSegna(t, f)} etichetta={`Segna come fatta: ${TAPPE[t.tipo].nome} ${titolo}`} tono="green" />
                </span>
                <span className="tabular w-12 shrink-0 pt-0.5 text-[0.86rem] font-semibold text-fg" title={t.ora ? `Entro le ${t.ora}` : undefined}>
                  {t.ora ?? '—'}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <IconaTappa tipo={t.tipo} />
                    <span className={cx('truncate font-medium text-fg', t.fatta && 'line-through')}>{titolo}</span>
                  </div>
                  {dettaglio && <p className="mt-0.5 truncate text-[0.84rem] text-fg-3">{dettaglio}</p>}
                  {t.inRitardo && !t.fatta && t.giorno < oggiISO && (
                    <p className="mt-0.5 text-[0.8rem] font-semibold text-red-600 dark:text-red-400">
                      Rimasta indietro da {giornoRelativo(t.giorno).toLowerCase()}
                    </p>
                  )}
                  {nonPronta && (
                    <p className="mt-1 inline-flex items-center gap-1 text-[0.8rem] font-medium text-amber-700 dark:text-amber-400">
                      <Hourglass className="size-3.5" /> Non ancora pronta: {nonPronta.toLowerCase()}
                    </p>
                  )}
                </div>
                {t.codice && t.lavorazioneId && (
                  <Link to={`/lavorazioni/${t.lavorazioneId}`} className="tabular shrink-0 pt-0.5 text-[0.82rem] font-medium text-fg-3 hover:text-accent-soft-fg">
                    {t.codice}
                  </Link>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Scadenze */

const MASSIMO = 6
const perConsegna = (a: LavorazioneInElenco, b: LavorazioneInElenco) =>
  (a.consegnaIl + (a.consegnaOra ?? '99')).localeCompare(b.consegnaIl + (b.consegnaOra ?? '99'))

function RiquadroScadenze({ scadenze }: { scadenze: LavorazioneInElenco[] }) {
  const e = useElenchi()
  if (!e) return null
  const ritardo = scadenze.filter((l) => eInRitardo(l)).sort(perConsegna)
  const prossime = scadenze.filter((l) => !eInRitardo(l) && giorniLavorativiA(l.consegnaIl) <= 4).sort(perConsegna)
  return (
    <Scheda
      className="h-full"
      corpo="p-2"
      icona={<CalendarDays />}
      titolo="In ritardo e in scadenza"
      sottotitolo="Prossimi 4 giorni lavorativi"
      azioni={<Vai a="/lavorazioni">Tutte</Vai>}
    >
      {ritardo.length > 0 && (
        <div className={cx(prossime.length > 0 && 'mb-1 border-b border-line pb-1')}>
          <p className="px-2.5 pt-1.5 pb-0.5 text-[0.8rem] font-semibold text-red-700 dark:text-red-300">In ritardo</p>
          {ritardo.slice(0, MASSIMO).map((l) => (
            <RigaLavorazione key={l.id} e={e} l={l} />
          ))}
          {ritardo.length > MASSIMO && (
            <Link to="/lavorazioni?vista=ritardo" className="block px-2.5 py-2 text-[0.86rem] font-medium text-accent-soft-fg hover:underline">
              Tutte le {ritardo.length} in ritardo
            </Link>
          )}
        </div>
      )}
      {prossime.length === 0 && ritardo.length === 0 ? (
        <Vuoto titolo="Nessuna scadenza vicina" testo="Niente in ritardo e nessuna consegna nei prossimi giorni lavorativi." />
      ) : (
        prossime.slice(0, MASSIMO).map((l) => <RigaLavorazione key={l.id} e={e} l={l} />)
      )}
      {prossime.length > MASSIMO && (
        <Link to="/lavorazioni?vista=settimana" className="block px-2.5 py-2 text-[0.86rem] font-medium text-accent-soft-fg hover:underline">
          Altre {prossime.length - MASSIMO} in scadenza
        </Link>
      )}
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Appuntamenti */

function RiquadroAgenda({ impegni, giorno }: { impegni: ImpegnoApi[] | null; giorno: string }) {
  const crea = useCreazione()
  const ea = useElenchiAgenda()
  const [aperto, setAperto] = useState<ImpegnoApi | null>(null)
  const inizio = `${giorno}T00:00`
  const domani = `${giornoDopo(giorno, 1)}T00:00`
  const tutti = impegni ?? []
  // Di oggi: anche quelli di più giorni iniziati prima; per primi quelli per tutto il giorno.
  const diOggi = tutti
    .filter((i) => i.inizio < domani && i.fine > inizio)
    .sort((a, b) => Number(b.tuttoIlGiorno) - Number(a.tuttoIlGiorno) || a.inizio.localeCompare(b.inizio))
  const prossimi = tutti.filter((i) => i.inizio >= domani && !i.fatto).slice(0, 3)
  const adesso = fmt(new Date(), "yyyy-MM-dd'T'HH:mm")
  const tono = (i: ImpegnoApi) => ea?.tipiImpegno.find((t) => t.id === i.tipoId)?.tono ?? 'gray'

  return (
    <Scheda className="h-full" corpo="p-2" icona={<CalendarDays />} titolo="Appuntamenti di oggi" azioni={<Vai a="/agenda">Agenda</Vai>}>
      {impegni === null ? (
        <Attesa />
      ) : diOggi.length === 0 ? (
        <Vuoto
          titolo="Nessun appuntamento"
          azione={
            <Pulsante taglia="sm" icona={<Plus />} onClick={() => crea.impegno()}>
              Aggiungi appuntamento
            </Pulsante>
          }
        />
      ) : (
        <ul className="flex flex-col gap-1">
          {diOggi.map((i) => (
            <li key={i.id}>
              <button
                type="button"
                onClick={() => setAperto(i)}
                className={cx('flex w-full gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-surface-2', (i.fatto || (!i.tuttoIlGiorno && i.fine < adesso)) && 'opacity-55')}
              >
                <div className="tabular w-12 shrink-0 text-[0.86rem]">
                  {i.tuttoIlGiorno ? (
                    <p className="text-[0.78rem] leading-tight text-fg-3">Tutto il giorno</p>
                  ) : (
                    <>
                      <p className="font-semibold text-fg">{i.inizio < inizio ? '…' : i.inizio.slice(11, 16)}</p>
                      <p className="text-fg-3">{i.fine >= domani ? '…' : i.fine.slice(11, 16)}</p>
                    </>
                  )}
                </div>
                <div className="min-w-0 flex-1 rounded-lg bg-surface-2 px-3 py-2 ring-1 ring-line ring-inset">
                  <p className={cx('flex items-center gap-2 truncate text-[0.9rem] font-semibold text-fg', i.fatto && 'line-through')}>
                    <Puntino tono={tono(i)} />
                    <span className="truncate">{i.titolo}</span>
                  </p>
                  {(i.luogo || i.cliente) && <p className="truncate pl-4 text-[0.8rem] text-fg-3">{[i.cliente, i.luogo].filter(Boolean).join(' · ')}</p>}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {prossimi.length > 0 && (
        <div className="mt-1 border-t border-line px-2.5 pt-2 pb-1">
          <p className="mb-1 text-[0.76rem] font-semibold tracking-wide text-fg-3 uppercase">Prossimi</p>
          {prossimi.map((i) => (
            <button key={i.id} type="button" onClick={() => setAperto(i)} className="flex w-full items-center gap-2 py-0.5 text-left text-[0.86rem] text-fg-2 hover:text-fg">
              <Puntino tono={tono(i)} />
              <span className="tabular shrink-0 text-fg-3">
                {giornoRelativo(i.inizio.slice(0, 10))}
                {!i.tuttoIlGiorno && ` ${i.inizio.slice(11, 16)}`}
              </span>
              <span className="truncate">{i.titolo}</span>
            </button>
          ))}
        </div>
      )}
      {aperto && <DialogoImpegno impegno={aperto} onChiudi={() => setAperto(null)} />}
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Attività */

function RiquadroAttivita({
  elenco,
  giorno,
  onCompleta,
}: {
  elenco: AttivitaApi[] | null
  giorno: string
  onCompleta: (a: AttivitaApi, fatta: boolean) => void
}) {
  const crea = useCreazione()
  const io = useUtente()
  const [aperta, setAperta] = useState<AttivitaApi | null>(null)
  // Come il numero del menu: scadute o di oggi, mie o di nessuno in particolare.
  const daFare = (elenco ?? []).filter((a) => !a.fattaIl && a.scadenza && a.scadenza <= giorno && (!a.assegnataA || a.assegnataA === io.id))
  return (
    <Scheda
      className="h-full"
      corpo="p-2"
      icona={<ListChecks />}
      titolo="Attività"
      sottotitolo="Scadute e di oggi"
      azioni={
        <>
          <Pulsante taglia="sm" variante="fantasma" icona={<Plus />} onClick={() => crea.attivita()}>
            Aggiungi
          </Pulsante>
          <Vai a="/attivita">Tutte</Vai>
        </>
      }
    >
      {elenco === null ? (
        <Attesa />
      ) : daFare.length === 0 ? (
        <Vuoto titolo="Tutto fatto" testo="Nessuna attività scaduta o in programma per oggi." />
      ) : (
        <ul className="flex flex-col">
          {daFare.map((a) => (
            <RigaAttivita key={a.id} a={a} compatta onCompleta={onCompleta} onApri={setAperta} />
          ))}
        </ul>
      )}
      {aperta && <ModificaAttivita a={aperta} onChiudi={() => setAperta(null)} />}
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Da sistemare */

function RiquadroAttenzione({ ritiri, ferme, giorno }: { ritiri: AttivitaApi[]; ferme: FermaApi[]; giorno: string }) {
  const crea = useCreazione()
  const quando = (g: string | null) => (g ? giornoRelativo(g).toLowerCase() : 'senza data')
  const voci = ritiri.length + ferme.length
  return (
    <Scheda className="h-full" corpo="p-2" icona={<AlertTriangle />} titolo="Da sistemare" sottotitolo={voci ? undefined : 'Niente in sospeso'}>
      {voci === 0 ? (
        <Vuoto titolo="Niente da sistemare" testo="Ritiri registrati, nessuna lavorazione sospesa o presso laboratori esterni." />
      ) : (
        <ul className="flex flex-col">
          {ritiri.map((a) => (
            <li key={a.id} className="flex items-start gap-3 rounded-lg px-2.5 py-2">
              <span className="mt-0.5 rounded-md bg-surface-3 p-1.5 text-fg-2">
                <PackageOpen className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[0.9rem] font-medium text-fg">Ritiro da registrare</p>
                <p className="line-clamp-2 text-[0.8rem] text-fg-3">
                  {[a.cliente, a.contatto, a.fattaIl && `ritirato ${giornoRelativo(aISO(new Date(a.fattaIl))).toLowerCase()} alle ${fmt(new Date(a.fattaIl), 'HH:mm')}`]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <Pulsante
                taglia="sm"
                variante="primario"
                onClick={() => crea.lavorazione({ clienteId: a.clienteId ?? undefined, prescrittoreId: a.contattoId ?? undefined, daRitiroId: a.id })}
              >
                Registra
              </Pulsante>
            </li>
          ))}
          {ferme.map((l) => {
            const sospesa = l.fase === 'sospesa'
            const scaduto = !!l.giorno && l.giorno <= giorno
            return (
              <li key={l.id}>
                <Link to={`/lavorazioni/${l.id}`} className="group flex items-start gap-3 rounded-lg px-2.5 py-2 hover:bg-surface-2">
                  <span className="mt-0.5 rounded-md bg-surface-3 p-1.5 text-fg-2">{sospesa ? <PauseCircle className="size-4" /> : <Timer className="size-4" />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[0.9rem] font-medium text-fg group-hover:text-accent-soft-fg">
                      <span className="tabular text-fg-3">{l.codice}</span> {l.paziente ?? l.cliente}
                    </p>
                    <p className="truncate text-[0.8rem] text-fg-3">
                      {sospesa ? `Sospesa${l.motivo ? `: ${l.motivo}` : ''}` : `Presso ${l.motivo || 'un laboratorio esterno'}`}
                      {' · '}
                      <span className={cx(scaduto && 'font-semibold text-amber-700 dark:text-amber-400')}>
                        {sospesa ? `sollecitare ${quando(l.giorno)}` : `rientro previsto ${quando(l.giorno)}`}
                      </span>
                    </p>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Grafici facoltativi */

function RiquadroCarico({ scadenze }: { scadenze: LavorazioneInElenco[] }) {
  const oggiISO = aISO(oggi())
  // I giorni lavorativi, più quelli di chiusura in cui è prevista comunque una consegna.
  const giorni: Date[] = []
  for (let g = oggi(), n = 0; giorni.length < 8 && n < 30; g = addDays(g, 1), n++) {
    if (eLavorativo(g) || scadenze.some((l) => l.consegnaIl === aISO(g) && !eInRitardo(l))) giorni.push(g)
  }
  const colonne = [
    { etichetta: 'Ritardo', valore: scadenze.filter((l) => eInRitardo(l)).length, ritardo: true, titolo: 'Lavorazioni in ritardo' },
    ...giorni.map((g) => {
      const iso = aISO(g)
      return {
        etichetta: iso === oggiISO ? 'Oggi' : maiuscolaIniziale(fmt(g, 'EEE d')),
        valore: scadenze.filter((l) => l.consegnaIl === iso && !eInRitardo(l)).length,
        ritardo: false,
        titolo: maiuscolaIniziale(dataEstesa(g)),
      }
    }),
  ]
  const max = Math.max(1, ...colonne.map((c) => c.valore))
  return (
    <Scheda className="h-full" icona={<Truck />} titolo="Consegne dei prossimi giorni" sottotitolo="Giorni lavorativi e quelli con consegne">
      <div className="flex h-[120px] items-end justify-between gap-2" role="list">
        {colonne.map((c, i) => (
          <div key={c.etichetta} role="listitem" title={`${c.titolo}: ${c.valore}`} className="flex flex-1 flex-col items-center gap-1">
            <span className={cx('tabular text-[0.82rem] font-semibold', c.ritardo && c.valore ? 'text-red-600 dark:text-red-400' : 'text-fg')}>{c.valore}</span>
            <span className="flex h-20 w-full max-w-10 items-end overflow-hidden rounded-md bg-surface-3">
              <span
                className={cx('anim-cresci block w-full rounded-md', c.ritardo ? 'bg-red-500' : 'bg-accent')}
                style={{ height: `${(c.valore / max) * 100}%`, minHeight: c.valore ? 4 : 0, animationDelay: `${i * 40}ms` }}
              />
            </span>
            <span className="text-[0.74rem] whitespace-nowrap text-fg-3">{c.etichetta}</span>
          </div>
        ))}
      </div>
    </Scheda>
  )
}

function RiquadroStati({ c }: { c: CruscottoApi }) {
  const e = useElenchi()
  const naviga = useNavigate()
  if (!e) return null
  const quante = (id: string) => c.perStato.find((p) => p.statoId === id)?.quante ?? 0
  const voci = e.stati
    .filter((s) => s.fase !== 'consegnata' && s.fase !== 'annullata' && (s.attivo || quante(s.id) > 0))
    .sort((a, b) => a.ordine - b.ordine)
    .map((s) => ({
      etichetta: (
        <button type="button" onClick={() => naviga(`/lavorazioni?stato=${s.id}`)} className="flex items-center gap-2 hover:text-fg">
          <Puntino tono={s.tono} />
          {s.nome}
        </button>
      ),
      valore: quante(s.id),
      dettaglio: s.nome,
    }))
  const totale = c.perStato.reduce((t, p) => t + p.quante, 0)
  return (
    <Scheda className="h-full" icona={<ClipboardList />} titolo="Lavorazioni aperte per stato" sottotitolo={`${totale} in totale, sospese comprese`}>
      <BarreOrizzontali voci={voci} />
    </Scheda>
  )
}

function RiquadroAndamento({ c }: { c: CruscottoApi }) {
  const gruppi = c.andamento.map((s, i) => {
    const inizio = new Date(`${s.inizio}T00:00`)
    const fine = addDays(inizio, 6)
    return {
      etichetta: i === c.andamento.length - 1 ? 'Questa sett.' : `${fmt(inizio, 'd')}–${fmt(fine, 'd MMM')}`,
      valori: [s.ricevute, s.consegnate],
    }
  })
  return (
    <Scheda className="h-full" icona={<PackageCheck />} titolo="Ricevute e consegnate" sottotitolo={`Ultime ${c.andamento.length} settimane`}>
      <ColonneRaggruppate gruppi={gruppi} serie={['Ricevute', 'Consegnate']} />
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Copie di sicurezza */

function RiquadroCopie() {
  const avviso = useAvviso()
  const gestione = usePermesso('impostazioni')
  const [copie, setCopie] = useState<Copia[] | null>(null)
  const [inCorso, setInCorso] = useState(false)

  const carica = () => api.copie().then((r) => setCopie(r.copie), () => setCopie([]))
  useEffect(() => {
    void carica()
  }, [])

  const creaOra = async () => {
    setInCorso(true)
    try {
      await api.creaCopia()
      avviso({ tipo: 'successo', testo: 'Copia creata e verificata' })
      void carica()
    } catch (e) {
      avviso({ tipo: 'errore', testo: messaggioErrore(e) })
    } finally {
      setInCorso(false)
    }
  }

  const ultima = copie?.[0]
  return (
    <Scheda className="h-full" titolo="Copie di sicurezza" icona={<HardDrive />} azioni={gestione && <Vai a="/impostazioni/backup">Dettagli</Vai>}>
      {copie === null ? (
        <p className="py-3 text-fg-3">Controllo delle copie…</p>
      ) : ultima ? (
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-accent" />
          <div>
            <p className="font-semibold text-fg">Ultima copia: {quandoCopia(ultima).toLowerCase()}</p>
            <p className="mt-0.5 text-[0.88rem] text-fg-3">
              Verificata · {copie.length === 1 ? '1 copia' : `${copie.length} copie`} su questo PC · una nuova ogni giorno, da sola
            </p>
          </div>
        </div>
      ) : (
        <p className="py-1 text-fg-2">Nessuna copia ancora: la prima si crea in automatico all’avvio.</p>
      )}
      <Pulsante className="mt-4" taglia="sm" onClick={() => void creaOra()} disabled={inCorso} icona={inCorso ? <Loader2 className="animate-spin" /> : <HardDrive />}>
        {inCorso ? 'Copia in corso…' : 'Crea una copia ora'}
      </Pulsante>
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Personalizzazione */

function Personalizza({
  riquadri,
  onCambia,
  onRipristina,
  onChiudi,
}: {
  riquadri: RiquadroApi[]
  onCambia: (cambia: (r: RiquadroApi[]) => RiquadroApi[]) => void
  onRipristina: () => void
  onChiudi: () => void
}) {
  const sposta = (id: string, verso: -1 | 1) =>
    onCambia((attuali) => {
      const i = attuali.findIndex((x) => x.id === id)
      const j = i + verso
      if (i < 0 || j < 0 || j >= attuali.length) return attuali
      const nuovi = [...attuali]
      ;[nuovi[i], nuovi[j]] = [nuovi[j], nuovi[i]]
      return nuovi
    })
  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo="Personalizza la pagina Oggi"
      descrizione="Scegli quali riquadri vedere e in che ordine. Ogni profilo ha le sue preferenze."
      piede={
        <>
          <Pulsante variante="fantasma" onClick={onRipristina}>
            Ripristina predefiniti
          </Pulsante>
          <Pulsante variante="primario" onClick={onChiudi}>
            Fatto
          </Pulsante>
        </>
      }
    >
      <ul className="flex flex-col gap-1.5">
        {riquadri.map((r, i) => {
          const titolo = RIQUADRI.find((x) => x.id === r.id)?.titolo ?? r.id
          return (
            <li key={r.id} className="flex items-center gap-3 rounded-lg border border-line bg-surface-2 px-3 py-2">
              <Interruttore attivo={r.visibile} etichetta={`Mostra ${titolo}`} onCambia={(v) => onCambia((attuali) => attuali.map((x) => (x.id === r.id ? { ...x, visibile: v } : x)))} />
              <span className={cx('flex-1 text-[0.93rem]', r.visibile ? 'text-fg' : 'text-fg-3')}>{titolo}</span>
              <PulsanteIcona etichetta={`Sposta su: ${titolo}`} disabled={i === 0} onClick={() => sposta(r.id, -1)} className="size-8 disabled:opacity-30">
                <ArrowUp />
              </PulsanteIcona>
              <PulsanteIcona etichetta={`Sposta giù: ${titolo}`} disabled={i === riquadri.length - 1} onClick={() => sposta(r.id, 1)} className="size-8 disabled:opacity-30">
                <ArrowDown />
              </PulsanteIcona>
            </li>
          )
        })}
      </ul>
    </Dialogo>
  )
}
