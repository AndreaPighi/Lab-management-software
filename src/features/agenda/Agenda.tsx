import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import listPlugin from '@fullcalendar/list'
import interactionPlugin from '@fullcalendar/interaction'
import itLocale from '@fullcalendar/core/locales/it'
import type { EventContentArg, EventDropArg, EventInput } from '@fullcalendar/core'
import type { EventResizeDoneArg } from '@fullcalendar/interaction'
import { addMinutes, format } from 'date-fns'
import { ArrowDown, ChevronLeft, ChevronRight, Flag, ListChecks, Plus, CalendarDays, MapPin, Clock, Trash2, Check } from 'lucide-react'
import { azioni, leggi, useStato } from '../../api/mock/store'
import {
  clienteDi,
  codiceBreve,
  contattoDi,
  eAperta,
  eInRitardo,
  lavorazioneDi,
  nomeContatto,
  nomePaziente,
  riassuntoLavorazione,
  tipoAttivitaPerId,
  tipoImpegnoPerId,
} from '../../api/selettori'
import type { Impegno } from '../../api/types'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { Pulsante, PulsanteIcona, Puntino, Segmenti } from '../../components/ui'
import { pieno } from '../../components/toni'
import { tipiImpegno } from '../../api/mock/dati-demo'
import { dataBreve, eFestivo, festivitaItaliane, fmt, maiuscolaIniziale, oggi } from '../../lib/dates'
import { cx } from '../../lib/format'
import { useCreazione } from '../layout/creazione'

type Vista = 'timeGridDay' | 'timeGridWeek' | 'dayGridMonth' | 'listWeek'
type Livello = 'impegni' | 'scadenze' | 'giro' | 'attivita'

const aOra = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm")

export function Agenda() {
  const s = useStato()
  const naviga = useNavigate()
  const avviso = useAvviso()
  const crea = useCreazione()
  const calendario = useRef<FullCalendar>(null)
  const [vista, setVista] = useState<Vista>('timeGridWeek')
  const [titolo, setTitolo] = useState('')
  const [livelli, setLivelli] = useState<Record<Livello, boolean>>({ impegni: true, scadenze: true, giro: true, attivita: true })
  const [aperto, setAperto] = useState<Impegno | null>(null)

  const eventi = useMemo<EventInput[]>(() => {
    const e: EventInput[] = []
    if (livelli.impegni) {
      s.impegni.forEach((x) =>
        e.push({
          id: x.id,
          title: x.titolo,
          start: x.inizio,
          end: x.fine,
          allDay: x.tuttoIlGiorno,
          editable: true,
          extendedProps: { tipo: 'impegno', tono: tipoImpegnoPerId(x.tipoId).tono, luogo: x.luogo, fatto: x.stato === 'completato' },
        }),
      )
    }
    if (livelli.scadenze) {
      s.lavorazioni.filter(eAperta).forEach((l) => {
        const inizio = l.consegnaOra ? `${l.consegnaIl}T${l.consegnaOra}` : l.consegnaIl
        e.push({
          id: `scad-${l.id}`,
          title: `Consegna ${codiceBreve(l.codice)} · ${nomePaziente(s, l.pazienteId, true)}`,
          start: l.consegnaOra ? aOra(addMinutes(new Date(inizio), -30)) : inizio,
          end: l.consegnaOra ? inizio : undefined,
          allDay: !l.consegnaOra,
          editable: true,
          durationEditable: false,
          extendedProps: { tipo: 'scadenza', lavorazioneId: l.id, ritardo: eInRitardo(l), dettaglio: `${riassuntoLavorazione(l)} · ${clienteDi(s, l.clienteId)?.nome}` },
        })
      })
    }
    s.attivita
      .filter((a) => a.scadenza && a.stato === 'da_fare')
      .forEach((a) => {
        const tappa = tipoAttivitaPerId(a.tipoId).tappa
        if (tappa ? !livelli.giro : !livelli.attivita) return
        e.push({
          id: `att-${a.id}`,
          title: tappa ? `${tipoAttivitaPerId(a.tipoId).nome}: ${clienteDi(s, a.clienteId)?.nome ?? a.titolo}` : a.titolo,
          start: a.ora ? `${a.scadenza}T${a.ora}` : a.scadenza,
          end: a.ora ? aOra(addMinutes(new Date(`${a.scadenza}T${a.ora}`), 30)) : undefined,
          allDay: !a.ora,
          editable: true,
          durationEditable: false,
          extendedProps: { tipo: tappa ? 'tappa' : 'attivita', attivitaId: a.id },
        })
      })
    const anno = oggi().getFullYear()
    ;[anno, anno + 1].forEach((y) =>
      festivitaItaliane(y).forEach((f) => e.push({ start: f.data, allDay: true, display: 'background', title: f.nome, classNames: ['giorno-festivo'] })),
    )
    return e
  }, [s, livelli])

  const api = () => calendario.current?.getApi()

  const sposta = (info: EventDropArg | EventResizeDoneArg) => {
    const ev = info.event
    const prima = leggi()
    const p = ev.extendedProps as { tipo: string; lavorazioneId?: string; attivitaId?: string }
    const inizio = ev.start!
    if (p.tipo === 'impegno') {
      const fine = ev.end ?? addMinutes(inizio, 30)
      azioni.spostaImpegno(ev.id, aOra(inizio), aOra(fine), ev.allDay)
      avviso({ tipo: 'successo', testo: `Impegno spostato a ${fmt(inizio, ev.allDay ? 'EEEE d MMMM' : "EEEE d MMMM 'alle' HH:mm")}`, annulla: () => azioni.ripristina(prima) })
    } else if (p.tipo === 'scadenza' && p.lavorazioneId) {
      const fine = ev.end ?? addMinutes(inizio, 30)
      const data = format(inizio, 'yyyy-MM-dd')
      azioni.spostaConsegna(p.lavorazioneId, data, ev.allDay ? undefined : format(fine, 'HH:mm'))
      avviso({ tipo: 'successo', testo: `Consegna spostata a ${fmt(inizio, 'EEEE d MMMM')}`, annulla: () => azioni.ripristina(prima) })
    } else if (p.attivitaId) {
      azioni.spostaAttivita(p.attivitaId, format(inizio, 'yyyy-MM-dd'), ev.allDay ? undefined : format(inizio, 'HH:mm'))
      avviso({ tipo: 'successo', testo: `Spostata a ${fmt(inizio, 'EEEE d MMMM')}`, annulla: () => azioni.ripristina(prima) })
    }
  }

  const LIVELLI: { id: Livello; nome: string; campione: ReactNode }[] = [
    { id: 'impegni', nome: 'Appuntamenti', campione: <span className="size-3 rounded-[3px] bg-blue-200 dark:bg-blue-500/40" /> },
    { id: 'scadenze', nome: 'Consegne', campione: <Flag className="size-3.5 text-red-600 dark:text-red-400" /> },
    { id: 'giro', nome: 'Ritiri e tappe', campione: <ArrowDown className="size-3.5 text-orange-600 dark:text-orange-400" /> },
    { id: 'attivita', nome: 'Attività', campione: <ListChecks className="size-3.5 text-fg-2" /> },
  ]

  return (
    <div className="flex h-full flex-col px-6 pt-5 pb-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="mr-2 text-[1.55rem] leading-tight font-semibold tracking-[-0.01em] text-fg">Agenda</h1>
        <div className="flex items-center gap-1">
          <Pulsante taglia="sm" onClick={() => api()?.today()}>Oggi</Pulsante>
          <PulsanteIcona etichetta="Periodo precedente" className="size-8" onClick={() => api()?.prev()}><ChevronLeft /></PulsanteIcona>
          <PulsanteIcona etichetta="Periodo successivo" className="size-8" onClick={() => api()?.next()}><ChevronRight /></PulsanteIcona>
        </div>
        <p className="text-[1.05rem] font-semibold text-fg">{maiuscolaIniziale(titolo)}</p>
        <div className="flex-1" />
        <Segmenti
          nome="Vista del calendario"
          valore={vista}
          onCambia={(v) => { setVista(v); api()?.changeView(v) }}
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
          dayMaxEvents={4}
          slotMinTime="07:00:00"
          slotMaxTime="20:30:00"
          scrollTime="08:00:00"
          slotDuration="00:30:00"
          snapDuration="00:15:00"
          businessHours={{ daysOfWeek: [1, 2, 3, 4, 5], startTime: '08:00', endTime: '19:30' }}
          allDayText="Giorno"
          slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          dayHeaderFormat={vista === 'dayGridMonth' ? { weekday: 'short' } : { weekday: 'short', day: 'numeric' }}
          noEventsText="Nessun impegno in questo periodo"
          datesSet={(info) => setTitolo(info.view.title)}
          dayCellClassNames={(arg) => (eFestivo(arg.date) ? ['giorno-festivo'] : [])}
          select={(info) => {
            crea.impegno({ inizio: aOra(info.start), fine: aOra(info.end), tuttoIlGiorno: info.allDay })
            api()?.unselect()
          }}
          eventDrop={sposta}
          eventResize={sposta}
          eventClick={(info) => {
            const p = info.event.extendedProps as { tipo: string; lavorazioneId?: string }
            if (p.tipo === 'scadenza' && p.lavorazioneId) naviga(`/lavorazioni/${p.lavorazioneId}`)
            else if (p.tipo === 'impegno') setAperto(s.impegni.find((x) => x.id === info.event.id) ?? null)
            else naviga(p.tipo === 'tappa' ? '/giro' : '/attivita')
          }}
          eventContent={(arg) => <ContenutoEvento arg={arg} />}
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        {tipiImpegno.map((t) => (
          <span key={t.id} className="inline-flex items-center gap-1.5 text-[0.8rem] text-fg-3"><Puntino tono={t.tono} />{t.nome}</span>
        ))}
      </div>

      <DettaglioImpegno impegno={aperto} onChiudi={() => setAperto(null)} />
    </div>
  )
}

/** Aspetto di ciascun evento: le consegne hanno uno stile diverso dagli appuntamenti. */
function ContenutoEvento({ arg }: { arg: EventContentArg }) {
  const p = arg.event.extendedProps as { tipo?: string; tono?: keyof typeof pieno; ritardo?: boolean; luogo?: string; fatto?: boolean; dettaglio?: string }
  if (arg.event.display === 'background') {
    return <span className="block px-1.5 pt-0.5 text-[0.72rem] font-semibold text-red-700/80 dark:text-red-300/80">{arg.event.title}</span>
  }
  const orario = arg.timeText && !arg.event.allDay ? arg.timeText : ''
  const lista = arg.view.type.startsWith('list')

  if (p.tipo === 'scadenza') {
    return (
      <div
        title={`${arg.event.title}\n${p.dettaglio ?? ''}`}
        className={cx(
          'flex h-full w-full items-start gap-1 overflow-hidden rounded-md border-[1.5px] border-dashed px-1.5 py-0.5 text-[0.78rem] font-semibold',
          p.ritardo
            ? 'border-red-500 bg-red-50 text-red-800 dark:border-red-400 dark:bg-red-500/15 dark:text-red-200'
            : 'border-fg-3 bg-surface text-fg',
          lista && 'border-0 bg-transparent p-0',
        )}
      >
        <Flag className={cx('mt-[2px] size-3 shrink-0', p.ritardo ? 'text-red-600 dark:text-red-400' : 'text-fg-2')} aria-hidden="true" />
        <span className="truncate">{arg.event.title}</span>
      </div>
    )
  }
  if (p.tipo === 'tappa' || p.tipo === 'attivita') {
    const tappa = p.tipo === 'tappa'
    return (
      <div
        title={arg.event.title}
        className={cx(
          'flex h-full w-full items-start gap-1 overflow-hidden rounded-md px-1.5 py-0.5 text-[0.78rem] font-medium',
          tappa ? 'bg-surface-3 text-fg ring-1 ring-line-strong ring-inset' : 'bg-surface-3 text-fg-2',
          lista && 'bg-transparent p-0 ring-0',
        )}
      >
        {tappa ? <ArrowDown className="mt-[2px] size-3 shrink-0" aria-hidden="true" /> : <ListChecks className="mt-[2px] size-3 shrink-0" aria-hidden="true" />}
        {orario && arg.view.type === 'dayGridMonth' && <span className="tabular shrink-0">{orario}</span>}
        <span className="truncate">{arg.event.title}</span>
      </div>
    )
  }
  const tono = p.tono ?? 'blue'
  if (lista) {
    return <span className="text-fg">{arg.event.title}{p.luogo && <span className="text-fg-3"> · {p.luogo}</span>}</span>
  }
  return (
    <div className={cx('h-full w-full overflow-hidden rounded-md bg-accent-soft px-1.5 py-1 text-[0.8rem] leading-tight text-accent-soft-fg', p.fatto && 'opacity-55')} title={arg.event.title}>
      {orario && arg.view.type !== 'dayGridMonth' && <p className="tabular flex items-center gap-1.5 text-[0.72rem] font-medium opacity-80"><Puntino tono={tono} className="size-1.5" />{orario}</p>}
      <p className="truncate font-semibold">
        {arg.view.type === 'dayGridMonth' && orario && <span className="tabular mr-1 font-medium opacity-80">{orario}</span>}
        {arg.event.title}
      </p>
      {p.luogo && arg.view.type !== 'dayGridMonth' && <p className="truncate text-[0.72rem] opacity-75">{p.luogo}</p>}
    </div>
  )
}

function DettaglioImpegno({ impegno, onChiudi }: { impegno: Impegno | null; onChiudi: () => void }) {
  const s = useStato()
  const avviso = useAvviso()
  if (!impegno) return null
  const tipo = tipoImpegnoPerId(impegno.tipoId)
  const cliente = clienteDi(s, impegno.clienteId)
  const contatto = contattoDi(s, impegno.contattoId)
  const lav = lavorazioneDi(s, impegno.lavorazioneId)
  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={impegno.titolo}
      descrizione={tipo.nome}
      piede={
        <>
          <Pulsante variante="fantasma" icona={<Trash2 />} className="mr-auto text-danger" onClick={() => avviso({ tipo: 'info', testo: 'Nel prototipo questa funzione non è ancora attiva' })}>Elimina</Pulsante>
          <Pulsante onClick={onChiudi}>Chiudi</Pulsante>
          <Pulsante variante="primario" icona={<Check />} onClick={() => { onChiudi(); avviso({ tipo: 'successo', testo: 'Impegno segnato come completato' }) }}>Completato</Pulsante>
        </>
      }
    >
      <dl className="flex flex-col gap-3 text-[0.92rem]">
        <div className="flex items-center gap-3"><dt className="sr-only">Quando</dt><CalendarDays className="size-4 text-fg-3" /><dd className="text-fg">{maiuscolaIniziale(fmt(impegno.inizio, 'EEEE d MMMM yyyy'))}</dd></div>
        {!impegno.tuttoIlGiorno && <div className="flex items-center gap-3"><dt className="sr-only">Orario</dt><Clock className="size-4 text-fg-3" /><dd className="tabular text-fg">{fmt(impegno.inizio, 'HH:mm')} – {fmt(impegno.fine, 'HH:mm')}</dd></div>}
        {impegno.luogo && <div className="flex items-center gap-3"><dt className="sr-only">Luogo</dt><MapPin className="size-4 text-fg-3" /><dd className="text-fg">{impegno.luogo}</dd></div>}
        {cliente && <div><dt className="text-[0.8rem] text-fg-3">Cliente</dt><dd className="text-fg">{cliente.nome}{contatto && ` · ${nomeContatto(contatto)}`}</dd></div>}
        {lav && <div><dt className="text-[0.8rem] text-fg-3">Lavorazione</dt><dd className="text-fg">{lav.codice} · {riassuntoLavorazione(lav)} · consegna {dataBreve(lav.consegnaIl)}</dd></div>}
        <div className="flex items-center gap-2"><Puntino tono={tipo.tono} /><span className="text-fg-2">{impegno.stato === 'completato' ? 'Completato' : 'Da fare'}</span></div>
      </dl>
    </Dialogo>
  )
}
