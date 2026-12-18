/**
 * Agenda: appuntamenti, consegne, ritiri e tappe del giro, attività con una data.
 * Gli appuntamenti si creano selezionando una fascia e si spostano trascinandoli;
 * anche consegne e attività si spostano di giorno (e di ora) trascinandole.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import listPlugin from '@fullcalendar/list'
import interactionPlugin from '@fullcalendar/interaction'
import itLocale from '@fullcalendar/core/locales/it'
import type { DatesSetArg, EventClickArg, EventContentArg, EventDropArg, EventInput } from '@fullcalendar/core'
import type { EventResizeDoneArg } from '@fullcalendar/interaction'
import { addDays, addMinutes, format, parseISO } from 'date-fns'
import { ArrowDown, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, Flag, ListChecks, MapPin, Pencil, Plus, RotateCcw } from 'lucide-react'
import { api, messaggioErrore, type AttivitaApi, type ConsegnaApi, type DatiAttivita, type ImpegnoApi, type PeriodoApi } from '../../api/desktop'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { Pulsante, PulsanteIcona, Puntino, Segmenti, Vuoto } from '../../components/ui'
import { useCreazione } from '../../features/layout/creazione-contesto'
import { useDesktop } from '../../api/sessione-desktop'
import { aISO, aISOOra, chiusuraDel, eFestivo, festivitaItaliane, fmt, leggiCalendario, maiuscolaIniziale, oggi } from '../../lib/dates'
import { cx } from '../../lib/format'
import { ModificaAttivita } from '../attivita/componenti'
import { attivitaCambiate, useAttivitaCambiate, useElenchiAgenda } from '../attivita/elenchi'
import { PulsanteConferma } from '../clienti/dialoghi'
import { eInRitardo, riassunto, useElenchi } from '../lavorazioni/elenchi'
import { DialogoImpegno } from './DialogoImpegno'

type Vista = 'timeGridDay' | 'timeGridWeek' | 'dayGridMonth' | 'listWeek'
type Livello = 'impegni' | 'consegne' | 'giro' | 'attivita'
type Evento =
  | { tipo: 'impegno'; impegno: ImpegnoApi }
  | { tipo: 'consegna'; consegna: ConsegnaApi; ritardo: boolean }
  | { tipo: 'attivita'; attivita: AttivitaApi; scaduta: boolean }

const VISTE: Vista[] = ['timeGridDay', 'timeGridWeek', 'dayGridMonth', 'listWeek']
const TUTTI: Record<Livello, boolean> = { impegni: true, consegne: true, giro: true, attivita: true }

function leggiVista(): Vista {
  const v = localStorage.getItem('gl-agenda-vista') as Vista | null
  return v && VISTE.includes(v) ? v : 'timeGridWeek'
}
function leggiLivelli(): Record<Livello, boolean> {
  try {
    return { ...TUTTI, ...(JSON.parse(localStorage.getItem('gl-agenda-livelli') ?? '{}') as Partial<Record<Livello, boolean>>) }
  } catch {
    return TUTTI
  }
}

/** I dati di un'attività da rimandare al programma, con la nuova data. */
const datiAttivita = (a: AttivitaApi, scadenza: string | null, ora: string | null): DatiAttivita => ({
  tipoId: a.tipoId,
  titolo: a.titolo,
  scadenza,
  ora,
  clienteId: a.clienteId,
  contattoId: a.contattoId,
  lavorazioneId: a.lavorazioneId,
  assegnataA: a.assegnataA,
  prioritaId: a.prioritaId,
  promemoria: a.promemoria,
  note: a.note,
})

/** All'apertura il calendario mostra l'ora attuale (un'ora prima), dentro l'orario di lavoro. */
const dueCifre = (n: number) => String(n).padStart(2, '0')

/** Ore mostrate nella griglia: un'ora prima dell'inizio e una dopo la fine del lavoro (Impostazioni). */
function fasciaOraria() {
  const c = leggiCalendario()
  const [hi] = c.inizio.split(':').map(Number)
  const [hf, mf] = c.fine.split(':').map(Number)
  const da = Math.max(0, hi - 1)
  const a = Math.min(24, hf + (mf > 0 ? 2 : 1))
  return {
    da,
    a,
    giorni: c.giorniLavorativi.flatMap((lavora, i) => (lavora ? [(i + 1) % 7] : [])),
    inizio: c.inizio,
    fine: c.fine,
  }
}

function oraDiPartenza() {
  const { da, a } = fasciaOraria()
  const h = Math.min(Math.max(da, a - 4), Math.max(da, new Date().getHours() - 1))
  return `${dueCifre(h)}:00:00`
}

const quando = (d: Date, tuttoIlGiorno: boolean) => fmt(d, tuttoIlGiorno ? 'EEEE d MMMM' : "EEEE d MMMM 'alle' HH:mm")

export function Agenda() {
  const naviga = useNavigate()
  // Si ridisegna quando cambiano giorni, orari o chiusure del laboratorio.
  const impostazioni = useDesktop((s) => s.avvio?.calendario)
  const fascia = useMemo(fasciaOraria, [impostazioni])
  const avviso = useAvviso()
  const crea = useCreazione()
  const ea = useElenchiAgenda()
  const el = useElenchi()
  const calendario = useRef<FullCalendar>(null)
  const [vista, setVista] = useState<Vista>(leggiVista)
  const [livelli, setLivelli] = useState(leggiLivelli)
  const [titolo, setTitolo] = useState('')
  const [periodo, setPeriodo] = useState<{ da: string; a: string } | null>(null)
  const [dati, setDati] = useState<PeriodoApi | null>(null)
  const [errore, setErrore] = useState('')
  const [versione, setVersione] = useState(0)
  const [partenza] = useState(oraDiPartenza)
  const [impegnoAperto, setImpegnoAperto] = useState<ImpegnoApi | null>(null)
  const [attivitaAperta, setAttivitaAperta] = useState<AttivitaApi | null>(null)

  const [parametri, setParametri] = useSearchParams()
  const giornoRichiesto = parametri.get('giorno')
  const impegnoRichiesto = parametri.get('impegno')

  useAttivitaCambiate(() => setVersione((v) => v + 1))
  useEffect(() => localStorage.setItem('gl-agenda-vista', vista), [vista])
  useEffect(() => localStorage.setItem('gl-agenda-livelli', JSON.stringify(livelli)), [livelli])

  useEffect(() => {
    if (!periodo) return
    let attivo = true
    api.agenda(periodo.da, periodo.a).then(
      (p) => {
        if (!attivo) return
        setDati(p)
        setErrore('')
      },
      (err) => attivo && setErrore(messaggioErrore(err)),
    )
    return () => {
      attivo = false
    }
  }, [periodo, versione])

  const eventi = useMemo<EventInput[]>(() => {
    if (!dati || !ea) return []
    const e: EventInput[] = []
    const oggiISO = aISO(oggi())
    if (livelli.impegni) {
      for (const i of dati.impegni) {
        const tipo = ea.tipiImpegno.find((t) => t.id === i.tipoId)
        e.push({
          id: `imp:${i.id}`,
          title: i.titolo,
          start: i.inizio,
          end: i.fine,
          allDay: i.tuttoIlGiorno,
          editable: true,
          extendedProps: { tipo: 'impegno', impegno: i, tono: tipo?.tono ?? 'gray' },
        })
      }
    }
    if (livelli.consegne) {
      for (const c of dati.consegne) {
        // Una consegna con l'ora occupa la mezz'ora prima della scadenza.
        const scade = c.consegnaOra ? parseISO(`${c.consegnaIl}T${c.consegnaOra}`) : null
        const chi = c.paziente ? `${c.paziente} · ${c.cliente}` : c.cliente
        e.push({
          id: `cons:${c.lavorazioneId}`,
          title: `Consegna ${c.codice} · ${chi}`,
          start: scade ? aISOOra(addMinutes(scade, -30)) : c.consegnaIl,
          end: scade ? aISOOra(scade) : undefined,
          allDay: !scade,
          editable: true,
          durationEditable: false,
          extendedProps: { tipo: 'consegna', consegna: c, ritardo: eInRitardo(c) },
        })
      }
    }
    for (const a of dati.attivita) {
      if (a.fattaIl || !a.scadenza) continue
      if (a.tappa ? !livelli.giro : !livelli.attivita) continue
      const inizio = a.ora ? parseISO(`${a.scadenza}T${a.ora}`) : null
      e.push({
        id: `att:${a.id}`,
        title: a.tappa === 'ritiro' && a.cliente ? `Ritiro · ${a.cliente}` : a.titolo,
        start: inizio ? aISOOra(inizio) : a.scadenza,
        end: inizio ? aISOOra(addMinutes(inizio, 30)) : undefined,
        allDay: !inizio,
        editable: true,
        durationEditable: false,
        extendedProps: { tipo: 'attivita', attivita: a, scaduta: a.scadenza < oggiISO },
      })
    }
    if (periodo) {
      const anni = new Set([Number(periodo.da.slice(0, 4)), Number(periodo.a.slice(0, 4))])
      for (const anno of anni) {
        for (const f of festivitaItaliane(anno)) {
          e.push({ start: f.data, allDay: true, display: 'background', title: f.nome, classNames: ['giorno-festivo'] })
        }
      }
      // Chiusure del laboratorio (ferie, santo patrono…), se non è già festa.
      for (let d = parseISO(periodo.da); aISO(d) <= periodo.a; d = addDays(d, 1)) {
        const nome = !eFestivo(d) && chiusuraDel(d)
        if (nome) e.push({ start: aISO(d), allDay: true, display: 'background', title: nome, classNames: ['giorno-festivo'] })
      }
    }
    return e
  }, [dati, ea, livelli, periodo, impostazioni])

  const cal = () => calendario.current?.getApi()

  // Dalla ricerca: l'agenda va al giorno dell'appuntamento e ne apre il dettaglio.
  useEffect(() => {
    if (!giornoRichiesto || !/^\d{4}-\d{2}-\d{2}$/.test(giornoRichiesto)) return
    calendario.current?.getApi().gotoDate(giornoRichiesto)
    if (impegnoRichiesto) {
      api.agenda(giornoRichiesto, giornoRichiesto).then(
        (p) => {
          const i = p.impegni.find((x) => x.id === impegnoRichiesto)
          if (i) setImpegnoAperto(i)
        },
        (err) => avviso({ tipo: 'errore', testo: messaggioErrore(err) }),
      )
    }
    setParametri({}, { replace: true })
  }, [giornoRichiesto, impegnoRichiesto, setParametri, avviso])

  const cambiaVista = (v: Vista) => {
    setVista(v)
    cal()?.changeView(v)
  }

  const date = (info: DatesSetArg) => {
    setTitolo(info.view.title)
    const da = aISO(info.start)
    const a = aISO(addDays(info.end, -1))
    setPeriodo((p) => (p?.da === da && p.a === a ? p : { da, a }))
  }

  /** Esegue lo spostamento; se il programma lo rifiuta l'evento torna dov'era. */
  const sposta = async (info: EventDropArg | EventResizeDoneArg) => {
    const ev = info.event
    const p = ev.extendedProps as Evento
    const inizio = ev.start
    if (!inizio) return info.revert()
    const fine = ev.end ?? (ev.allDay ? addDays(inizio, 1) : addMinutes(inizio, 30))
    try {
      if (p.tipo === 'impegno') {
        const prima = p.impegno
        await api.spostaImpegno(prima.id, aISOOra(inizio), aISOOra(fine), ev.allDay)
        avviso({
          tipo: 'successo',
          testo:
            'endDelta' in info
              ? `Appuntamento ${ev.allDay ? `fino a ${fmt(addDays(fine, -1), 'EEEE d MMMM')}` : `fino alle ${format(fine, 'HH:mm')}`}`
              : `Appuntamento spostato a ${quando(inizio, ev.allDay)}`,
          annulla: () => void annulla(() => api.spostaImpegno(prima.id, prima.inizio, prima.fine, prima.tuttoIlGiorno)),
        })
      } else if (p.tipo === 'consegna') {
        const c = p.consegna
        const ora = ev.allDay ? null : format(fine, 'HH:mm')
        await api.spostaConsegna(c.lavorazioneId, aISO(inizio), ora, '')
        avviso({
          tipo: 'successo',
          testo: `Consegna ${c.codice} spostata a ${quando(ev.allDay ? inizio : fine, ev.allDay)}`,
          annulla: () => void annulla(() => api.spostaConsegna(c.lavorazioneId, c.consegnaIl, c.consegnaOra, '')),
        })
      } else {
        const a = p.attivita
        await api.salvaAttivita(a.id, datiAttivita(a, aISO(inizio), ev.allDay ? null : format(inizio, 'HH:mm')))
        avviso({
          tipo: 'successo',
          testo: `${a.tappa === 'ritiro' ? 'Ritiro spostato' : a.tappa ? 'Tappa spostata' : 'Attività spostata'} a ${quando(inizio, ev.allDay)}`,
          annulla: () => void annulla(() => api.salvaAttivita(a.id, datiAttivita(a, a.scadenza, a.ora))),
        })
      }
      attivitaCambiate()
    } catch (err) {
      info.revert()
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
    }
  }

  const annulla = async (azione: () => Promise<unknown>) => {
    try {
      await azione()
      attivitaCambiate()
    } catch (err) {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
    }
  }

  const clic = (info: EventClickArg) => {
    const p = info.event.extendedProps as Evento | Record<string, never>
    if (!('tipo' in p)) return
    if (p.tipo === 'impegno') setImpegnoAperto(p.impegno)
    else if (p.tipo === 'consegna') naviga(`/lavorazioni/${p.consegna.lavorazioneId}`)
    else setAttivitaAperta(p.attivita)
  }

  const LIVELLI: { id: Livello; nome: string; campione: ReactNode }[] = [
    { id: 'impegni', nome: 'Appuntamenti', campione: <CalendarDays className="size-3.5 text-fg-2" /> },
    { id: 'consegne', nome: 'Consegne', campione: <Flag className="size-3.5 text-fg-2" /> },
    { id: 'giro', nome: 'Ritiri e tappe', campione: <ArrowDown className="size-3.5 text-fg-2" /> },
    { id: 'attivita', nome: 'Attività', campione: <ListChecks className="size-3.5 text-fg-2" /> },
  ]

  return (
    <div className="flex h-full flex-col px-6 pt-5 pb-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="mr-2 text-[1.55rem] leading-tight font-semibold tracking-[-0.01em] text-fg">Agenda</h1>
        <div className="flex items-center gap-1">
          <Pulsante taglia="sm" onClick={() => cal()?.today()}>Oggi</Pulsante>
          <PulsanteIcona etichetta="Periodo precedente" className="size-8" onClick={() => cal()?.prev()}><ChevronLeft /></PulsanteIcona>
          <PulsanteIcona etichetta="Periodo successivo" className="size-8" onClick={() => cal()?.next()}><ChevronRight /></PulsanteIcona>
        </div>
        <p className="text-[1.05rem] font-semibold text-fg">{maiuscolaIniziale(titolo)}</p>
        <div className="flex-1" />
        <Segmenti
          nome="Vista del calendario"
          valore={vista}
          onCambia={cambiaVista}
          opzioni={[
            { valore: 'timeGridDay', etichetta: 'Giorno' },
            { valore: 'timeGridWeek', etichetta: 'Settimana' },
            { valore: 'dayGridMonth', etichetta: 'Mese' },
            { valore: 'listWeek', etichetta: 'Elenco' },
          ]}
        />
        <Pulsante variante="primario" icona={<Plus />} onClick={() => crea.impegno()}>Appuntamento</Pulsante>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[0.82rem] text-fg-3">Mostra:</span>
        {LIVELLI.map((lv) => (
          <button
            key={lv.id}
            type="button"
            aria-pressed={livelli[lv.id]}
            onClick={() => setLivelli((x) => ({ ...x, [lv.id]: !x[lv.id] }))}
            className={cx(
              'inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[0.82rem] font-medium ring-1 transition-colors ring-inset',
              livelli[lv.id] ? 'bg-surface text-fg ring-line-strong' : 'text-fg-3 line-through ring-line opacity-70',
            )}
          >
            {lv.campione}
            {lv.nome}
          </button>
        ))}
        <span className="ml-3 hidden text-[0.8rem] text-fg-3 lg:inline">Clic su una fascia oraria per aggiungere · trascina per spostare</span>
      </div>

      {errore && !dati ? (
        <Vuoto icona={<CalendarDays />} titolo="Agenda non disponibile" testo={errore} />
      ) : (
        <div className="calendario min-h-[560px] flex-1 overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          <FullCalendar
            ref={calendario}
            plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
            locale={itLocale}
            initialView={vista}
            headerToolbar={false}
            firstDay={1}
            height="100%"
            events={eventi}
            nowIndicator
            selectable
            selectMirror
            editable
            forceEventDuration
            defaultTimedEventDuration="00:30"
            dayMaxEvents={4}
            slotMinTime={`${dueCifre(fascia.da)}:00:00`}
            slotMaxTime={`${dueCifre(fascia.a)}:00:00`}
            scrollTime={partenza}
            slotDuration="00:30:00"
            snapDuration="00:15:00"
            businessHours={{ daysOfWeek: fascia.giorni, startTime: fascia.inizio, endTime: fascia.fine }}
            allDayText="Giorno"
            slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            dayHeaderFormat={vista === 'dayGridMonth' ? { weekday: 'short' } : { weekday: 'short', day: 'numeric' }}
            noEventsText="Niente in questo periodo"
            datesSet={date}
            dayCellClassNames={(arg) => (eFestivo(arg.date) || chiusuraDel(arg.date) ? ['giorno-festivo'] : [])}
            select={(info) => {
              cal()?.unselect()
              // Nel mese un clic su un giorno propone un appuntamento alle 9, non per tutto il giorno.
              const unGiorno = info.allDay && aISO(addDays(info.start, 1)) === aISO(info.end)
              if (info.view.type === 'dayGridMonth' && unGiorno) {
                const g = aISO(info.start)
                crea.impegno({ inizio: `${g}T09:00`, fine: `${g}T09:30` })
              } else {
                crea.impegno({ inizio: aISOOra(info.start), fine: aISOOra(info.end), tuttoIlGiorno: info.allDay })
              }
            }}
            eventDrop={(info) => void sposta(info)}
            eventResize={(info) => void sposta(info)}
            eventClick={clic}
            eventContent={(arg) => <ContenutoEvento arg={arg} riassuntoDi={(c) => (el ? riassunto(el, c.voci) : '')} />}
          />
        </div>
      )}

      {ea && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
          {ea.tipiImpegno.filter((t) => t.attivo).map((t) => (
            <span key={t.id} className="inline-flex items-center gap-1.5 text-[0.8rem] text-fg-3"><Puntino tono={t.tono} />{t.nome}</span>
          ))}
        </div>
      )}

      {impegnoAperto && <DettaglioImpegno impegno={impegnoAperto} onChiudi={() => setImpegnoAperto(null)} />}
      {attivitaAperta && <ModificaAttivita a={attivitaAperta} onChiudi={() => setAttivitaAperta(null)} />}
    </div>
  )
}

/** Aspetto di ciascun evento: appuntamenti pieni, consegne tratteggiate, tappe e attività in grigio. */
function ContenutoEvento({ arg, riassuntoDi }: { arg: EventContentArg; riassuntoDi: (c: ConsegnaApi) => string }) {
  if (arg.event.display === 'background') {
    return <span className="block px-1.5 pt-0.5 text-[0.72rem] font-semibold text-red-700/80 dark:text-red-300/80">{arg.event.title}</span>
  }
  const p = arg.event.extendedProps as Evento & { tono?: 'gray' }
  const orario = arg.timeText && !arg.event.allDay ? arg.timeText : ''
  const lista = arg.view.type.startsWith('list')
  const mese = arg.view.type === 'dayGridMonth'

  if (p.tipo === 'consegna') {
    const c = p.consegna
    return (
      <div
        title={`${arg.event.title}\n${riassuntoDi(c)}${c.consegnaOra ? `\nEntro le ${c.consegnaOra}` : ''}`}
        className={cx(
          'flex h-full w-full items-start gap-1 overflow-hidden rounded-md border-[1.5px] border-dashed px-1.5 py-0.5 text-[0.78rem] font-semibold',
          p.ritardo
            ? 'border-red-500 bg-red-50 text-red-800 dark:border-red-400 dark:bg-red-500/15 dark:text-red-200'
            : 'border-fg-3 bg-surface text-fg',
          lista && 'border-0 bg-transparent p-0',
        )}
      >
        <Flag className={cx('mt-[2px] size-3 shrink-0', p.ritardo ? 'text-red-600 dark:text-red-400' : 'text-fg-2')} aria-hidden="true" />
        {mese && c.consegnaOra && <span className="tabular shrink-0 font-medium">{c.consegnaOra}</span>}
        <span className="truncate">{arg.event.title}</span>
      </div>
    )
  }
  if (p.tipo === 'attivita') {
    const tappa = !!p.attivita.tappa
    return (
      <div
        title={arg.event.title}
        className={cx(
          'flex h-full w-full items-start gap-1 overflow-hidden rounded-md px-1.5 py-0.5 text-[0.78rem] font-medium',
          tappa ? 'bg-surface-3 text-fg ring-1 ring-line-strong ring-inset' : 'bg-surface-3 text-fg-2',
          p.scaduta && 'text-red-700 dark:text-red-300',
          lista && 'bg-transparent p-0 ring-0',
        )}
      >
        {tappa ? <ArrowDown className="mt-[2px] size-3 shrink-0" aria-hidden="true" /> : <ListChecks className="mt-[2px] size-3 shrink-0" aria-hidden="true" />}
        {orario && mese && <span className="tabular shrink-0">{orario}</span>}
        <span className="truncate">{arg.event.title}</span>
      </div>
    )
  }
  if (p.tipo !== 'impegno') return null
  const i = p.impegno
  if (lista) {
    return (
      <span className={cx('text-fg', i.fatto && 'text-fg-3 line-through')}>
        {arg.event.title}
        {i.luogo && <span className="text-fg-3"> · {i.luogo}</span>}
      </span>
    )
  }
  const suggerimento = [arg.event.title, i.cliente, i.luogo].filter(Boolean).join('\n')
  // Mezz'ora o meno: ora e titolo su una riga, altrimenti il titolo resterebbe tagliato.
  const breve = !mese && !arg.event.allDay && arg.event.start && arg.event.end && arg.event.end.getTime() - arg.event.start.getTime() <= 30 * 60_000
  if (breve) {
    return (
      <div
        className={cx('flex h-full w-full items-start gap-1.5 overflow-hidden rounded-md bg-accent-soft px-1.5 py-0.5 text-[0.78rem] leading-tight text-accent-soft-fg', i.fatto && 'opacity-55')}
        title={suggerimento}
      >
        <Puntino tono={p.tono ?? 'gray'} className="mt-[5px] size-1.5" />
        <span className="tabular shrink-0 font-medium opacity-80">{fmt(arg.event.start!, 'HH:mm')}</span>
        <span className={cx('truncate font-semibold', i.fatto && 'line-through')}>{arg.event.title}</span>
      </div>
    )
  }
  return (
    <div
      className={cx('h-full w-full overflow-hidden rounded-md bg-accent-soft px-1.5 py-1 text-[0.8rem] leading-tight text-accent-soft-fg', i.fatto && 'opacity-55')}
      title={suggerimento}
    >
      {orario && !mese && (
        <p className="tabular flex items-center gap-1.5 text-[0.72rem] font-medium opacity-80">
          <Puntino tono={p.tono ?? 'gray'} className="size-1.5" />
          {orario}
        </p>
      )}
      <p className={cx('truncate font-semibold', i.fatto && 'line-through')}>
        {mese && orario && <span className="tabular mr-1 font-medium opacity-80">{orario}</span>}
        {arg.event.title}
      </p>
      {i.luogo && !mese && <p className="truncate text-[0.72rem] opacity-75">{i.luogo}</p>}
    </div>
  )
}

/** Riepilogo di un appuntamento: da qui si modifica, si segna come fatto o si elimina. */
function DettaglioImpegno({ impegno, onChiudi }: { impegno: ImpegnoApi; onChiudi: () => void }) {
  const ea = useElenchiAgenda()
  const avviso = useAvviso()
  const [modifica, setModifica] = useState(false)
  const [invio, setInvio] = useState(false)
  const tipo = ea?.tipiImpegno.find((t) => t.id === impegno.tipoId)
  const inizio = parseISO(impegno.inizio)
  const fine = parseISO(impegno.fine)
  const ultimoGiorno = impegno.tuttoIlGiorno ? addDays(fine, -1) : fine
  const piuGiorni = aISO(ultimoGiorno) !== aISO(inizio)

  if (modifica) return <DialogoImpegno impegno={impegno} onChiudi={onChiudi} />

  const esegui = async (azione: () => Promise<unknown>, testo: string) => {
    setInvio(true)
    try {
      await azione()
      attivitaCambiate()
      avviso({ tipo: 'successo', testo })
      onChiudi()
    } catch (err) {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
      setInvio(false)
    }
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={impegno.titolo}
      descrizione={
        tipo && (
          <span className="inline-flex items-center gap-1.5">
            <Puntino tono={tipo.tono} />
            {tipo.nome}
            {impegno.fatto && ' · fatto'}
          </span>
        )
      }
      piede={
        <>
          <span className="mr-auto">
            <PulsanteConferma disabled={invio} onConferma={() => void esegui(() => api.eliminaImpegno(impegno.id), 'Appuntamento eliminato')}>
              Elimina
            </PulsanteConferma>
          </span>
          <Pulsante icona={<Pencil />} onClick={() => setModifica(true)}>Modifica</Pulsante>
          {impegno.fatto ? (
            <Pulsante icona={<RotateCcw />} disabled={invio} onClick={() => void esegui(() => api.completaImpegno(impegno.id, false), 'Appuntamento di nuovo da fare')}>
              Da fare
            </Pulsante>
          ) : (
            <Pulsante variante="primario" icona={<Check />} disabled={invio} onClick={() => void esegui(() => api.completaImpegno(impegno.id, true), 'Appuntamento fatto')}>
              Fatto
            </Pulsante>
          )}
        </>
      }
    >
      <dl className="flex flex-col gap-3 text-[0.92rem]">
        <div className="flex items-center gap-3">
          <dt className="sr-only">Quando</dt>
          <CalendarDays className="size-4 shrink-0 text-fg-3" />
          <dd className="text-fg">
            {maiuscolaIniziale(fmt(inizio, 'EEEE d MMMM yyyy'))}
            {piuGiorni && ` – ${fmt(ultimoGiorno, 'EEEE d MMMM')}`}
          </dd>
        </div>
        <div className="flex items-center gap-3">
          <dt className="sr-only">Orario</dt>
          <Clock className="size-4 shrink-0 text-fg-3" />
          <dd className="tabular text-fg">{impegno.tuttoIlGiorno ? 'Tutto il giorno' : `${fmt(inizio, 'HH:mm')} – ${fmt(fine, 'HH:mm')}`}</dd>
        </div>
        {impegno.luogo && (
          <div className="flex items-center gap-3">
            <dt className="sr-only">Luogo</dt>
            <MapPin className="size-4 shrink-0 text-fg-3" />
            <dd className="text-fg">{impegno.luogo}</dd>
          </div>
        )}
        {impegno.cliente && (
          <div>
            <dt className="text-[0.8rem] text-fg-3">Cliente</dt>
            <dd>
              <Link to={`/clienti/${impegno.clienteId}`} className="text-fg hover:underline" onClick={onChiudi}>{impegno.cliente}</Link>
              {impegno.contatto && <span className="text-fg-2"> · {impegno.contatto}</span>}
            </dd>
          </div>
        )}
        {impegno.lavorazione && (
          <div>
            <dt className="text-[0.8rem] text-fg-3">Lavorazione</dt>
            <dd>
              <Link to={`/lavorazioni/${impegno.lavorazioneId}`} className="tabular text-fg hover:underline" onClick={onChiudi}>{impegno.lavorazione}</Link>
            </dd>
          </div>
        )}
        {impegno.descrizione && (
          <div>
            <dt className="text-[0.8rem] text-fg-3">Note</dt>
            <dd className="whitespace-pre-line text-fg-2">{impegno.descrizione}</dd>
          </div>
        )}
        {impegno.creatoDa && <p className="text-[0.8rem] text-fg-3">Aggiunto da {impegno.creatoDa}</p>}
      </dl>
    </Dialogo>
  )
}
