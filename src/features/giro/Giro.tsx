import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { addDays } from 'date-fns'
import { GripVertical, Hourglass, Info, Map, MapPin, Navigation, PackageOpen, Phone, Printer, Undo2 } from 'lucide-react'
import { azioni, useStato, type Stato } from '../../api/mock/store'
import { clienteDi, contattoDi, faseDi, lavorazioneDi, nomeContatto, tappeDelGiorno } from '../../api/selettori'
import type { Tappa } from '../../api/types'
import { IntestazionePagina, Pulsante, Scheda, Spunta, Suggerimento, Vuoto } from '../../components/ui'
import { aISO, dataConGiorno, eFestivo, fmt, maiuscolaIniziale, oggi } from '../../lib/dates'
import { cx, plurale } from '../../lib/format'
import { IconaTappa } from '../oggi/Oggi'
import { useCreazione } from '../layout/creazione'
import { useCompletaTappa } from './completaTappa'
import { AnteprimaCedolini } from '../lavorazioni/Cedolino'

/** Giro del giorno: ritiri, consegne e altre tappe, in ordine modificabile (§4.4). */
export function Giro() {
  const s = useStato()
  const crea = useCreazione()
  const giorni = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(oggi(), i)), [])
  const [giorno, setGiorno] = useState(aISO(oggi()))
  const { completa, dialogo } = useCompletaTappa()
  const [cedolini, setCedolini] = useState(false)
  const tappe = tappeDelGiorno(s, giorno)
  const daConsegnare = tappe
    .filter((t) => t.tipo === 'consegna' && !t.completata)
    .map((t) => lavorazioneDi(s, t.lavorazioneId))
    .filter((l) => !!l)
  const sensori = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  const fine = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return
    const ids = tappe.map((t) => t.id)
    azioni.riordinaGiro(giorno, arrayMove(ids, ids.indexOf(e.active.id as string), ids.indexOf(e.over.id as string)))
  }

  const daFare = tappe.filter((t) => !t.completata)
  const indirizzi = daFare.map((t) => {
    const c = clienteDi(s, t.clienteId)
    return c ? `${c.via}, ${c.cap} ${c.citta}` : ''
  })
  const percorso = `https://www.google.com/maps/dir/${indirizzi.map(encodeURIComponent).join('/')}`

  return (
    <div className="mx-auto max-w-[1180px] px-6 py-6">
      <IntestazionePagina
        titolo="Giro"
        sottotitolo="Ritiri e consegne da fare in auto o in moto"
        azioni={
          <>
            <Pulsante icona={<Printer />} disabled={!daConsegnare.length} onClick={() => setCedolini(true)} title="Stampa i cedolini delle consegne del giorno">
              Cedolini{daConsegnare.length ? ` (${daConsegnare.length})` : ''}
            </Pulsante>
            <Pulsante variante="primario" icona={<PackageOpen />} onClick={() => crea.ritiro()}>Ritiro da fare</Pulsante>
          </>
        }
      />

      <div className="mb-5 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Giorno">
        {giorni.map((d, i) => {
          const iso = aISO(d)
          const n = tappeDelGiorno(s, iso).filter((t) => !t.completata).length
          const attivo = iso === giorno
          const festivo = eFestivo(d) || d.getDay() === 0
          return (
            <button
              key={iso}
              type="button"
              role="tab"
              aria-selected={attivo}
              onClick={() => setGiorno(iso)}
              className={cx(
                'flex min-w-[92px] flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors',
                attivo ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-line-strong',
                festivo && !attivo && 'opacity-60',
              )}
            >
              <span className={cx('text-[0.78rem] font-medium', attivo ? 'text-accent-soft-fg' : 'text-fg-3')}>
                {i === 0 ? 'Oggi' : i === 1 ? 'Domani' : maiuscolaIniziale(fmt(d, 'EEEE'))}
              </span>
              <span className={cx('text-[0.95rem] font-semibold', attivo ? 'text-accent-soft-fg' : 'text-fg')}>{fmt(d, 'd MMM')}</span>
              <span className="tabular text-[0.76rem] text-fg-3">{n ? plurale(n, 'tappa', 'tappe') : '—'}</span>
            </button>
          )
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Scheda
          titolo={maiuscolaIniziale(dataConGiorno(giorno))}
          sottotitolo={tappe.length ? `${tappe.filter((t) => t.completata).length} di ${tappe.length} fatte · trascina per cambiare l'ordine` : undefined}
          corpo="p-2"
        >
          {tappe.length === 0 ? (
            <Vuoto icona={<MapPin />} titolo="Nessuna tappa" testo="Aggiungi un ritiro quando un dentista chiama. Le consegne compaiono da sole nel giorno previsto." />
          ) : (
            <DndContext sensors={sensori} collisionDetection={closestCenter} onDragEnd={fine}>
              <SortableContext items={tappe.map((t) => t.id)} strategy={verticalListSortingStrategy}>
                <ol className="flex flex-col gap-1.5">
                  {tappe.map((t, i) => (
                    <RigaTappa key={t.id} s={s} t={t} numero={i + 1} onCompleta={completa} />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
          )}
        </Scheda>

        <div className="flex flex-col gap-5">
          <Scheda titolo="Percorso" icona={<Navigation />}>
            <p className="text-[0.9rem] text-fg-2">
              {daFare.length ? `${plurale(daFare.length, 'tappa da fare', 'tappe da fare')}, nell'ordine dell'elenco.` : 'Tutte le tappe sono state fatte.'}
            </p>
            <a
              href={daFare.length ? percorso : undefined}
              target="_blank"
              rel="noreferrer"
              aria-disabled={!daFare.length}
              className={cx('mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-accent text-[0.93rem] font-medium text-accent-fg hover:bg-accent-hover', !daFare.length && 'pointer-events-none opacity-50')}
            >
              <Map className="size-4" /> Apri il percorso nelle mappe
            </a>
            <p className="mt-2 text-[0.78rem] text-fg-3">Si apre nel browser. È l'unico caso in cui il programma usa Internet, e solo su tua richiesta.</p>
          </Scheda>
          <Suggerimento tono="blue" icona={<Info />}>
            Le <strong>consegne</strong> si aggiungono da sole nel giorno di consegna della lavorazione. Segnandole come fatte, la lavorazione passa a “Consegnata”.
          </Suggerimento>
        </div>
      </div>
      {dialogo}
      <AnteprimaCedolini aperto={cedolini} s={s} lavorazioni={daConsegnare} onChiudi={() => setCedolini(false)} />
    </div>
  )
}

function RigaTappa({ s, t, numero, onCompleta }: { s: Stato; t: Tappa; numero: number; onCompleta: (t: Tappa, f: boolean) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: t.id })
  const cliente = clienteDi(s, t.clienteId)
  const contatto = contattoDi(s, t.contattoId)
  const lav = lavorazioneDi(s, t.lavorazioneId)
  const restituire = t.tipo === 'consegna' ? lav?.materiale.filter((m) => m.daRestituire && !m.restituito) ?? [] : []
  const nonPronta = t.tipo === 'consegna' && lav && faseDi(lav) !== 'pronta' && !t.completata
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cx(
        'flex items-start gap-3 rounded-xl border border-line bg-surface p-3 transition-shadow',
        isDragging && 'relative z-10 shadow-pop',
        t.completata && 'bg-surface-2',
      )}
    >
      <button type="button" {...attributes} {...listeners} aria-label={`Sposta la tappa ${numero}`} className="mt-0.5 cursor-grab touch-none rounded p-0.5 text-fg-3 hover:bg-surface-3 hover:text-fg active:cursor-grabbing">
        <GripVertical className="size-4" />
      </button>
      <span className={cx('tabular mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-[0.78rem] font-bold', t.completata ? 'bg-surface-3 text-fg-3' : 'bg-fg text-bg')}>{numero}</span>
      <div className={cx('min-w-0 flex-1', t.completata && 'opacity-60')}>
        <div className="flex flex-wrap items-center gap-2">
          <IconaTappa tipo={t.tipo} />
          {t.ora && <span className="tabular text-[0.86rem] font-semibold text-fg">entro le {t.ora}</span>}
          {t.completata && <span className="text-[0.8rem] font-medium text-green-700 dark:text-green-400">Fatta</span>}
        </div>
        <p className={cx('mt-1 font-semibold text-fg', t.completata && 'line-through')}>{cliente?.nome}</p>
        <p className="flex items-center gap-1 text-[0.86rem] text-fg-2">
          <MapPin className="size-3.5 shrink-0 text-fg-3" /> {cliente?.via}, {cliente?.citta}
        </p>
        <p className="mt-1 text-[0.86rem] text-fg-3">
          {t.dettaglio}
          {lav && (
            <> · <Link to={`/lavorazioni/${lav.id}`} className="font-medium text-accent-soft-fg hover:underline">{lav.codice}</Link></>
          )}
        </p>
        {restituire.length > 0 && (
          <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-[0.8rem] font-medium text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
            <Undo2 className="size-3.5" /> Riportare: {restituire.map((m) => m.voce.toLowerCase()).join(', ')}
          </p>
        )}
        {nonPronta && (
          <p className="mt-1.5 inline-flex items-center gap-1.5 text-[0.8rem] font-medium text-amber-700 dark:text-amber-400">
            <Hourglass className="size-3.5" /> Non ancora pronta ({lav && faseDi(lav) === 'in_corso' ? 'in lavorazione' : 'stato da verificare'})
          </p>
        )}
        {cliente?.daRicordare && !t.completata && <p className="mt-1.5 text-[0.8rem] text-fg-3">ℹ {cliente.daRicordare}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <div className="flex items-center gap-2">
          {(contatto?.telefono || cliente?.telefono) && (
            <a href={`tel:${(contatto?.telefono ?? cliente?.telefono ?? '').replace(/\s/g, '')}`} aria-label={`Chiama ${contatto ? nomeContatto(contatto) : cliente?.nome}`} className="inline-flex size-8 items-center justify-center rounded-lg text-fg-3 ring-1 ring-line ring-inset hover:bg-surface-2 hover:text-fg">
              <Phone className="size-4" />
            </a>
          )}
          <Spunta fatto={t.completata} onCambia={(f) => onCompleta(t, f)} etichetta={`Segna come fatta: ${t.titolo}`} tono="green" />
        </div>
      </div>
    </li>
  )
}
