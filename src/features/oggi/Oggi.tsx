import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarDays,
  ClipboardList,
  ClipboardPlus,
  ListChecks,
  PackageCheck,
  PackageOpen,
  PauseCircle,
  SlidersHorizontal,
  Truck,
  Hourglass,
  MapPin,
  Timer,
} from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Arcata } from '../../components/marchio'
import { usePermesso, useUtente } from '../../lib/sessione'
import { Link, useNavigate } from 'react-router'
import { addDays, differenceInCalendarDays, endOfWeek, isWithinInterval, parseISO, startOfMonth, startOfWeek, subWeeks } from 'date-fns'
import { azioni, useStato, type Stato, type WidgetDashboard } from '../../api/mock/store'
import { stati } from '../../api/mock/dati-demo'
import {
  attivitaAperte,
  clienteDi,
  contattoDi,
  eAperta,
  eInRitardo,
  faseDi,
  gruppoAttivita,
  lavorazioneDi,
  nomeContatto,
  oggiISO,
  ritiriDaRegistrare,
  tappeDelGiorno,
  tipoAttivitaPerId,
  tipoImpegnoPerId,
  totaleLavorazione,
} from '../../api/selettori'
import type { Tappa } from '../../api/types'
import { BarreOrizzontali, ColonneRaggruppate } from '../../components/grafici'
import { Dialogo } from '../../components/dialogo'
import { Interruttore, PulsanteIcona, Pulsante, Puntino, Scheda, Spunta, Vuoto } from '../../components/ui'
import { useAvviso } from '../../components/avvisi'
import { aISO, dataBreve, dataEstesa, eLavorativo, fmt, giorniLavorativiA, maiuscolaIniziale, oggi, ora, saluto } from '../../lib/dates'
import { cx, plurale, prezzoArrotondato } from '../../lib/format'
import { RigaLavorazione } from '../lavorazioni/componenti'
import { useCompletaTappa } from '../giro/completaTappa'
import { useCreazione } from '../layout/creazione'

/** Dimensione di ogni riquadro nella griglia (12 colonne). */
const LARGHEZZA: Record<string, string> = {
  carico: 'col-span-12 lg:col-span-6',
  giro: 'col-span-12 xl:col-span-7',
  scadenze: 'col-span-12 xl:col-span-5',
  agenda: 'col-span-12 lg:col-span-6 xl:col-span-4',
  attivita: 'col-span-12 lg:col-span-6 xl:col-span-4',
  attenzione: 'col-span-12 lg:col-span-6 xl:col-span-4',
  stati: 'col-span-12 lg:col-span-6',
  andamento: 'col-span-12 lg:col-span-6',
}

export function Oggi() {
  const s = useStato()
  const [personalizza, setPersonalizza] = useState(false)
  const { completa, dialogo } = useCompletaTappa()

  const d = useMemo(() => calcola(s), [s])
  const utente = useUtente()
  const prezzi = usePermesso('prezzi')

  const riquadri: Record<string, ReactNode> = {
    carico: <RiquadroCarico d={d} />,
    giro: <RiquadroGiro tappe={d.tappe} s={s} onCompleta={completa} />,
    scadenze: <RiquadroScadenze s={s} d={d} />,
    agenda: <RiquadroAgenda s={s} />,
    attivita: <RiquadroAttivita s={s} />,
    attenzione: <RiquadroAttenzione s={s} />,
    stati: <RiquadroStati s={s} />,
    andamento: <RiquadroAndamento s={s} />,
  }

  const frase = [
    d.tappe.filter((t) => t.tipo === 'consegna' && !t.completata).length &&
      plurale(d.tappe.filter((t) => t.tipo === 'consegna' && !t.completata).length, 'consegna', 'consegne'),
    d.tappe.filter((t) => t.tipo === 'ritiro' && !t.completata).length &&
      plurale(d.tappe.filter((t) => t.tipo === 'ritiro' && !t.completata).length, 'ritiro', 'ritiri'),
    d.ritardo.length && plurale(d.ritardo.length, 'lavorazione in ritardo', 'lavorazioni in ritardo'),
  ].filter(Boolean)

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-6">
      <Intestazione
        d={d}
        prezzi={prezzi}
        nome={utente.persona ? utente.nome : undefined}
        frase={frase.length ? `Oggi: ${frase.join(' · ')}.` : 'Nessuna consegna o ritiro in programma oggi.'}
        onPersonalizza={() => setPersonalizza(true)}
      />

      <div className="grid grid-cols-12 gap-4">
        {s.widget
          .filter((w) => w.visibile)
          .map((w) => (
            <div key={w.id} className={cx(LARGHEZZA[w.id], 'min-w-0')}>
              {riquadri[w.id]}
            </div>
          ))}
      </div>

      <PersonalizzaDashboard aperto={personalizza} onChiudi={() => setPersonalizza(false)} widget={s.widget} />
      {dialogo}
    </div>
  )
}

function calcola(s: Stato) {
  const giorno = oggiISO()
  const aperte = s.lavorazioni.filter(eAperta)
  const ritardo = s.lavorazioni.filter((l) => eInRitardo(l))
  const settimana = { start: oggi(), end: endOfWeek(oggi(), { weekStartsOn: 1 }) }
  const daConsegnareSettimana = aperte.filter((l) => isWithinInterval(parseISO(l.consegnaIl), settimana))
  const inizioMese = startOfMonth(oggi())
  const consegnateMese = s.lavorazioni.filter(
    (l) => faseDi(l) === 'consegnata' && l.consegnataIl && parseISO(l.consegnataIl) >= inizioMese,
  )
  const puntuali = consegnateMese.filter((l) => l.consegnataIl!.slice(0, 10) <= l.consegnaIl)
  return {
    tappe: tappeDelGiorno(s, giorno),
    aperte,
    ritardo,
    daConsegnareSettimana,
    consegnateMese,
    valoreMese: consegnateMese.reduce((t, l) => t + totaleLavorazione(l), 0),
    puntualita: consegnateMese.length ? puntuali.length / consegnateMese.length : 1,
  }
}

type Dati = ReturnType<typeof calcola>

/* ------------------------------------------------------------------ Intestazione */

function Intestazione({ d, nome, frase, prezzi, onPersonalizza }: { d: Dati; nome?: string; frase: string; prezzi: boolean; onPersonalizza: () => void }) {
  const crea = useCreazione()
  const naviga = useNavigate()
  const fatte = d.tappe.filter((t) => t.completata).length
  const mese = fmt(oggi(), 'MMMM')
  const cifre = [
    { etichetta: 'Lavorazioni aperte', valore: String(d.aperte.length), vai: '/lavorazioni' },
    { etichetta: 'In ritardo', valore: String(d.ritardo.length), vai: '/lavorazioni?vista=ritardo', allarme: d.ritardo.length > 0 },
    { etichetta: 'Da consegnare in settimana', valore: String(d.daConsegnareSettimana.length), vai: '/lavorazioni?vista=settimana' },
    prezzi
      ? { etichetta: `Valore di ${mese}`, valore: prezzoArrotondato(d.valoreMese), vai: '/riepiloghi' }
      : { etichetta: `Consegnate a ${mese}`, valore: String(d.consegnateMese.length), vai: '/lavorazioni?vista=consegnate' },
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
            <Pulsante variante="primario" icona={<ClipboardPlus />} onClick={() => crea.lavorazione()}>Nuova lavorazione</Pulsante>
            <Pulsante icona={<PackageOpen />} onClick={() => crea.ritiro()}>Ritiro da fare</Pulsante>
            <Pulsante variante="fantasma" icona={<SlidersHorizontal />} onClick={onPersonalizza}>Personalizza</Pulsante>
          </div>
        </div>
        <button
          type="button"
          onClick={() => naviga('/giro')}
          className="flex items-center gap-4 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-surface-2"
        >
          <AnelloAvanzamento fatte={fatte} totale={d.tappe.length} />
          <span>
            <span className="block text-[0.95rem] font-semibold text-fg">Giro di oggi</span>
            <span className="block text-[0.84rem] text-fg-3">{d.tappe.length ? `${d.tappe.length - fatte} tappe da fare` : 'Nessuna tappa'}</span>
          </span>
        </button>
      </div>
      <dl className="relative grid grid-cols-2 border-t border-line md:grid-cols-4">
        {cifre.map((c, i) => (
          <button
            key={c.etichetta}
            type="button"
            onClick={() => naviga(c.vai)}
            className={cx('px-6 py-3.5 text-left transition-colors hover:bg-surface-2', i > 0 && 'md:border-l md:border-line', i % 2 === 1 && 'border-l border-line md:border-l')}
          >
            <dt className="truncate text-[0.82rem] text-fg-3">{c.etichetta}</dt>
            <dd className={cx('tabular mt-0.5 text-[1.45rem] leading-tight font-bold tracking-tight', c.allarme ? 'text-red-600 dark:text-red-400' : 'text-fg')}>{c.valore}</dd>
          </button>
        ))}
      </dl>
    </section>
  )
}

/** Consegne dei prossimi giorni lavorativi: riquadro facoltativo (nascosto in partenza). */
function RiquadroCarico({ d }: { d: Dati }) {
  const giorni: Date[] = []
  for (let g = oggi(); giorni.length < 8; g = addDays(g, 1)) if (eLavorativo(g)) giorni.push(g)
  const colonne = [
    { etichetta: 'Ritardo', valore: d.ritardo.length, tono: 'ritardo' as const, titolo: 'Lavorazioni in ritardo' },
    ...giorni.map((g) => {
      const iso = aISO(g)
      return {
        etichetta: iso === oggiISO() ? 'Oggi' : maiuscolaIniziale(fmt(g, 'EEE d')),
        valore: d.aperte.filter((l) => l.consegnaIl === iso && !eInRitardo(l)).length,
        tono: 'normale' as const,
        titolo: maiuscolaIniziale(dataEstesa(g)),
      }
    }),
  ]
  const max = Math.max(1, ...colonne.map((c) => c.valore))
  return (
    <Scheda className="h-full" icona={<Truck />} titolo="Consegne in arrivo" sottotitolo="Prossimi giorni lavorativi">
      <div className="flex h-[120px] items-end justify-between gap-2" role="list">
        {colonne.map((c, i) => (
          <div key={c.etichetta} role="listitem" title={`${c.titolo}: ${c.valore}`} className="flex flex-1 flex-col items-center gap-1">
            <span className={cx('tabular text-[0.82rem] font-semibold', c.tono === 'ritardo' && c.valore ? 'text-red-600 dark:text-red-400' : 'text-fg')}>{c.valore}</span>
            <span className="flex h-20 w-full max-w-10 items-end overflow-hidden rounded-md bg-surface-3">
              <span
                className={cx('anim-cresci block w-full rounded-md', c.tono === 'ritardo' ? 'bg-red-500' : 'bg-accent')}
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

/* ------------------------------------------------------------------ Giro di oggi */

/** Tipo di tappa: solo testo e freccia, senza colori (↓ si ritira, ↑ si consegna). */
export function IconaTappa({ tipo }: { tipo: Tappa['tipo'] }) {
  const icone = { ritiro: <ArrowDown />, consegna: <ArrowUp />, tappa: <MapPin /> }
  const nomi = { ritiro: 'Ritiro', consegna: 'Consegna', tappa: 'Tappa' }
  return (
    <span className="inline-flex items-center gap-1 text-[0.8rem] font-semibold text-fg-2 [&_svg]:size-3.5 [&_svg]:text-fg-3">
      {icone[tipo]}
      {nomi[tipo]}
    </span>
  )
}

function RiquadroGiro({ tappe, s, onCompleta }: { tappe: Tappa[]; s: Stato; onCompleta: (t: Tappa, f: boolean) => void }) {
  const crea = useCreazione()
  const fatte = tappe.filter((t) => t.completata).length
  return (
    <Scheda
      className="h-full"
      corpo="p-2"
      icona={<Truck />}
      titolo="Giro di oggi"
      sottotitolo={tappe.length ? `${fatte} di ${tappe.length} tappe fatte` : undefined}
      azioni={
        <>
          <Pulsante taglia="sm" variante="fantasma" icona={<PackageOpen />} onClick={() => crea.ritiro()}>
            Ritiro
          </Pulsante>
          <Link to="/giro" className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[0.86rem] font-medium text-accent-soft-fg hover:bg-accent-soft">
            Apri il giro <ArrowRight className="size-4" />
          </Link>
        </>
      }
    >
      {tappe.length === 0 ? (
        <Vuoto icona={<Truck />} titolo="Nessuna tappa oggi" testo="I ritiri e le consegne previsti per oggi compariranno qui." />
      ) : (
        <ul className="flex flex-col">
          {tappe.map((t) => {
            const cliente = clienteDi(s, t.clienteId)
            const lav = lavorazioneDi(s, t.lavorazioneId)
            const nonPronta = t.tipo === 'consegna' && lav && faseDi(lav) !== 'pronta' && !t.completata
            return (
              <li key={t.id} className={cx('flex items-start gap-3 rounded-lg px-2.5 py-2.5 hover:bg-surface-2', t.completata && 'opacity-60')}>
                <span className="pt-0.5">
                  <Spunta fatto={t.completata} onCambia={(f) => onCompleta(t, f)} etichetta={`Segna come fatta: ${t.titolo}`} />
                </span>
                <span className="tabular w-12 shrink-0 pt-0.5 text-[0.86rem] font-semibold text-fg">{t.ora ?? '—'}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <IconaTappa tipo={t.tipo} />
                    <span className={cx('truncate font-medium text-fg', t.completata && 'line-through')}>{cliente?.nome}</span>
                  </div>
                  <p className="mt-0.5 truncate text-[0.84rem] text-fg-3">
                    {t.dettaglio ?? t.titolo} · {cliente?.citta}
                  </p>
                  {nonPronta && (
                    <p className="mt-1 inline-flex items-center gap-1 text-[0.8rem] font-medium text-amber-700 dark:text-amber-400">
                      <Hourglass className="size-3.5" /> Non ancora pronta
                    </p>
                  )}
                </div>
                {lav && (
                  <Link to={`/lavorazioni/${lav.id}`} className="shrink-0 pt-0.5 text-[0.82rem] font-medium text-fg-3 hover:text-accent-soft-fg">
                    {lav.codice}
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

function RiquadroScadenze({ s, d }: { s: Stato; d: Dati }) {
  const prossime = d.aperte
    .filter((l) => !eInRitardo(l))
    .filter((l) => {
      const g = differenceInCalendarDays(parseISO(l.consegnaIl), oggi())
      return g >= 0 && giorniLavorativiA(l.consegnaIl) <= 4
    })
    .sort((a, b) => (a.consegnaIl + (a.consegnaOra ?? '99')).localeCompare(b.consegnaIl + (b.consegnaOra ?? '99')))
  return (
    <Scheda className="h-full" corpo="p-2" icona={<CalendarDays />} titolo="In ritardo e in scadenza" sottotitolo="Prossimi 4 giorni lavorativi"
      azioni={<Link to="/lavorazioni" className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[0.86rem] font-medium text-accent-soft-fg hover:bg-accent-soft">Tutte <ArrowRight className="size-4" /></Link>}
    >
      {d.ritardo.length > 0 && (
        <div className="mb-1 border-b border-line pb-1">
          <p className="px-2.5 pt-1.5 pb-0.5 text-[0.8rem] font-semibold text-red-700 dark:text-red-300">In ritardo</p>
          {d.ritardo.map((l) => (
            <RigaLavorazione key={l.id} s={s} l={l} />
          ))}
        </div>
      )}
      {prossime.length === 0 && d.ritardo.length === 0 ? (
        <Vuoto titolo="Nessuna scadenza vicina" />
      ) : (
        prossime.slice(0, 6).map((l) => <RigaLavorazione key={l.id} s={s} l={l} />)
      )}
      {prossime.length > 6 && (
        <Link to="/lavorazioni?vista=settimana" className="block px-2.5 py-2 text-[0.86rem] font-medium text-accent-soft-fg hover:underline">
          Altre {prossime.length - 6} in scadenza
        </Link>
      )}
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Agenda di oggi */

function RiquadroAgenda({ s }: { s: Stato }) {
  const crea = useCreazione()
  const giorno = oggiISO()
  const impegni = s.impegni.filter((e) => e.inizio.startsWith(giorno)).sort((a, b) => a.inizio.localeCompare(b.inizio))
  const adesso = new Date()
  return (
    <Scheda className="h-full" corpo="p-2" icona={<CalendarDays />} titolo="Appuntamenti di oggi"
      azioni={<Link to="/agenda" className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[0.86rem] font-medium text-accent-soft-fg hover:bg-accent-soft">Agenda <ArrowRight className="size-4" /></Link>}
    >
      {impegni.length === 0 ? (
        <Vuoto titolo="Nessun appuntamento" azione={<Pulsante taglia="sm" onClick={() => crea.impegno()}>Aggiungi appuntamento</Pulsante>} />
      ) : (
        <ul className="flex flex-col gap-1">
          {impegni.map((e) => {
            const tipo = tipoImpegnoPerId(e.tipoId)
            const passato = parseISO(e.fine) < adesso
            return (
              <li key={e.id} className={cx('flex gap-3 rounded-lg px-2.5 py-2', passato && 'opacity-55')}>
                <div className="tabular w-12 shrink-0 text-[0.86rem]">
                  <p className="font-semibold text-fg">{ora(e.inizio)}</p>
                  <p className="text-fg-3">{ora(e.fine)}</p>
                </div>
                <div className="min-w-0 flex-1 rounded-lg bg-surface-2 px-3 py-2 ring-1 ring-line ring-inset">
                  <p className="flex items-center gap-2 truncate text-[0.9rem] font-semibold text-fg"><Puntino tono={tipo.tono} />{e.titolo}</p>
                  <p className="truncate pl-4 text-[0.8rem] text-fg-3">{e.luogo ?? tipo.nome}</p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <ProssimiImpegni s={s} />
    </Scheda>
  )
}

function ProssimiImpegni({ s }: { s: Stato }) {
  const domani = fmt(addDays(oggi(), 1), 'yyyy-MM-dd')
  const prossimi = s.impegni
    .filter((e) => e.inizio.slice(0, 10) >= domani && !e.tuttoIlGiorno)
    .sort((a, b) => a.inizio.localeCompare(b.inizio))
    .slice(0, 2)
  if (!prossimi.length) return null
  return (
    <div className="mt-1 border-t border-line px-2.5 pt-2 pb-1">
      <p className="mb-1 text-[0.76rem] font-semibold tracking-wide text-fg-3 uppercase">Prossimi</p>
      {prossimi.map((e) => (
        <p key={e.id} className="flex items-center gap-2 py-0.5 text-[0.86rem] text-fg-2">
          <Puntino tono={tipoImpegnoPerId(e.tipoId).tono} />
          <span className="tabular shrink-0 text-fg-3">{fmt(e.inizio, 'EEE HH:mm')}</span>
          <span className="truncate">{e.titolo}</span>
        </p>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ Attività */

function RiquadroAttivita({ s }: { s: Stato }) {
  const avviso = useAvviso()
  const crea = useCreazione()
  const elenco = attivitaAperte(s)
    .filter((a) => ['scadute', 'oggi'].includes(gruppoAttivita(a)))
    .sort((a, b) => (a.scadenza ?? '').localeCompare(b.scadenza ?? ''))
  return (
    <Scheda className="h-full" corpo="p-2" icona={<ListChecks />} titolo="Attività" sottotitolo="Scadute e di oggi"
      azioni={<Pulsante taglia="sm" variante="fantasma" onClick={() => crea.attivita()}>Aggiungi</Pulsante>}
    >
      {elenco.length === 0 ? (
        <Vuoto titolo="Tutto fatto" testo="Nessuna attività scaduta o in programma per oggi." />
      ) : (
        <ul className="flex flex-col">
          {elenco.map((a) => {
            const scaduta = gruppoAttivita(a) === 'scadute'
            const cliente = clienteDi(s, a.clienteId)
            return (
              <li key={a.id} className="flex items-start gap-3 rounded-lg px-2.5 py-2 hover:bg-surface-2">
                <Spunta
                  fatto={false}
                  etichetta={`Completa: ${a.titolo}`}
                  onCambia={() => {
                    azioni.completaAttivita(a.id, true)
                    avviso({ tipo: 'successo', testo: 'Attività completata', annulla: () => azioni.completaAttivita(a.id, false) })
                  }}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[0.92rem] leading-snug text-fg">{a.titolo}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[0.8rem] text-fg-3">
                    <span>{tipoAttivitaPerId(a.tipoId).nome}</span>
                    {cliente && <span className="truncate">· {cliente.nome}</span>}
                    {scaduta && (
                      <span className="font-semibold text-red-600 dark:text-red-400">· Scaduta {dataBreve(a.scadenza!)}</span>
                    )}
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Da sistemare */

function RiquadroAttenzione({ s }: { s: Stato }) {
  const crea = useCreazione()
  const ritiri = ritiriDaRegistrare(s)
  const sospese = s.lavorazioni.filter((l) => faseDi(l) === 'sospesa')
  const esterne = s.lavorazioni.filter((l) => faseDi(l) === 'esterna')
  const voci: ReactNode[] = []

  ritiri.forEach((a) => {
    const contatto = contattoDi(s, a.contattoId)
    voci.push(
      <li key={a.id} className="flex items-start gap-3 rounded-lg px-2.5 py-2">
        <span className="mt-0.5 rounded-md bg-surface-3 p-1.5 text-fg-2"><PackageOpen className="size-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[0.9rem] font-medium text-fg">Ritiro da registrare</p>
          <p className="truncate text-[0.8rem] text-fg-3">
            {clienteDi(s, a.clienteId)?.nome} · {nomeContatto(contatto, true)} · ritirato alle {a.completataIl ? ora(a.completataIl) : ''}
          </p>
        </div>
        <Pulsante taglia="sm" variante="primario" onClick={() => crea.lavorazione({ clienteId: a.clienteId, prescrittoreId: a.contattoId, daRitiroId: a.id })}>
          Registra
        </Pulsante>
      </li>,
    )
  })
  sospese.forEach((l) =>
    voci.push(
      <li key={l.id} className="flex items-start gap-3 rounded-lg px-2.5 py-2">
        <span className="mt-0.5 rounded-md bg-surface-3 p-1.5 text-fg-2"><PauseCircle className="size-4" /></span>
        <Link to={`/lavorazioni/${l.id}`} className="min-w-0 flex-1 hover:underline">
          <p className="text-[0.9rem] font-medium text-fg">{l.codice} sospesa</p>
          <p className="truncate text-[0.8rem] text-fg-3">
            {l.sospensione?.motivo} · sollecitare {l.sospensione && l.sospensione.sollecitareIl <= oggiISO() ? 'oggi' : dataBreve(l.sospensione!.sollecitareIl)}
          </p>
        </Link>
      </li>,
    ),
  )
  esterne.forEach((l) =>
    voci.push(
      <li key={l.id} className="flex items-start gap-3 rounded-lg px-2.5 py-2">
        <span className="mt-0.5 rounded-md bg-surface-3 p-1.5 text-fg-2"><Timer className="size-4" /></span>
        <Link to={`/lavorazioni/${l.id}`} className="min-w-0 flex-1 hover:underline">
          <p className="text-[0.9rem] font-medium text-fg">{l.codice} presso laboratorio esterno</p>
          <p className="truncate text-[0.8rem] text-fg-3">
            {l.esterno?.laboratorio} · rientro previsto {fmt(l.esterno!.rientroPrevisto, 'EEEE d')}
          </p>
        </Link>
      </li>,
    ),
  )
  return (
    <Scheda className="h-full" corpo="p-2" icona={<AlertTriangle />} titolo="Da sistemare">
      {voci.length ? <ul className="flex flex-col">{voci}</ul> : <Vuoto titolo="Niente da sistemare" testo="Ritiri registrati, nessuna lavorazione sospesa o presso laboratori esterni." />}
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Lavorazioni per stato */

function RiquadroStati({ s }: { s: Stato }) {
  const naviga = useNavigate()
  const aperte = s.lavorazioni.filter((l) => eAperta(l) || faseDi(l) === 'sospesa')
  const voci = stati
    .filter((st) => !['consegnata', 'annullata'].includes(st.fase))
    .map((st) => ({
      etichetta: (
        <button type="button" onClick={() => naviga(`/lavorazioni?stato=${st.id}`)} className="flex items-center gap-2 hover:text-fg">
          <Puntino tono={st.tono} />
          {st.nome}
        </button>
      ),
      valore: aperte.filter((l) => l.statoId === st.id).length,
      dettaglio: st.nome,
    }))
  return (
    <Scheda className="h-full" icona={<ClipboardList />} titolo="Lavorazioni aperte per stato" sottotitolo={`${aperte.length} in totale`}>
      <BarreOrizzontali voci={voci} />
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Andamento */

function RiquadroAndamento({ s }: { s: Stato }) {
  const settimane = [3, 2, 1, 0].map((n) => {
    const inizio = startOfWeek(subWeeks(oggi(), n), { weekStartsOn: 1 })
    const fine = endOfWeek(inizio, { weekStartsOn: 1 })
    const dentro = (d?: string) => !!d && isWithinInterval(parseISO(d), { start: inizio, end: fine })
    return {
      etichetta: n === 0 ? 'Questa sett.' : `${fmt(inizio, 'd')}–${fmt(fine, 'd MMM')}`,
      valori: [s.lavorazioni.filter((l) => dentro(l.ricevutaIl)).length, s.lavorazioni.filter((l) => dentro(l.consegnataIl)).length],
    }
  })
  return (
    <Scheda className="h-full" icona={<PackageCheck />} titolo="Ricevute e consegnate" sottotitolo="Ultime 4 settimane">
      <ColonneRaggruppate gruppi={settimane} serie={['Ricevute', 'Consegnate']} />
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Personalizzazione */

function PersonalizzaDashboard({ aperto, onChiudi, widget }: { aperto: boolean; onChiudi: () => void; widget: WidgetDashboard[] }) {
  const sposta = (i: number, dir: -1 | 1) => {
    const nuovo = [...widget]
    const [w] = nuovo.splice(i, 1)
    nuovo.splice(i + dir, 0, w)
    azioni.impostaWidget(nuovo)
  }
  return (
    <Dialogo
      aperto={aperto}
      onChiudi={onChiudi}
      titolo="Personalizza la pagina Oggi"
      descrizione="Scegli quali riquadri vedere e in che ordine. Ogni profilo ha le sue preferenze."
      piede={
        <>
          <Pulsante variante="fantasma" onClick={() => azioni.ripristinaWidget()}>Ripristina predefiniti</Pulsante>
          <Pulsante variante="primario" onClick={onChiudi}>Fatto</Pulsante>
        </>
      }
    >
      <ul className="flex flex-col gap-1.5">
        {widget.map((w, i) => (
          <li key={w.id} className="flex items-center gap-3 rounded-lg border border-line bg-surface-2 px-3 py-2">
            <Interruttore
              attivo={w.visibile}
              etichetta={`Mostra ${w.titolo}`}
              onCambia={(v) => azioni.impostaWidget(widget.map((x) => (x.id === w.id ? { ...x, visibile: v } : x)))}
            />
            <span className={cx('flex-1 text-[0.93rem]', w.visibile ? 'text-fg' : 'text-fg-3')}>{w.titolo}</span>
            <PulsanteIcona etichetta="Sposta su" disabled={i === 0} onClick={() => sposta(i, -1)} className="size-8 disabled:opacity-30">
              <ArrowUp />
            </PulsanteIcona>
            <PulsanteIcona etichetta="Sposta giù" disabled={i === widget.length - 1} onClick={() => sposta(i, 1)} className="size-8 disabled:opacity-30">
              <ArrowDown />
            </PulsanteIcona>
          </li>
        ))}
      </ul>
    </Dialogo>
  )
}
