/**
 * Giro del giorno (§4.4): consegne, ritiri e altre tappe, nell'ordine scelto trascinandole.
 * Le consegne arrivano da sole dalle lavorazioni; segnandole fatte la lavorazione passa a "Consegnata".
 * Nel giro di oggi compare anche ciò che è rimasto indietro nei giorni prima.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { addDays } from 'date-fns'
import { ArrowDown, ArrowUp, ClipboardPlus, GripVertical, Hourglass, Info, Map as IconaMappa, MapPin, Navigation, PackageOpen, Pencil, Phone, Printer, Undo2 } from 'lucide-react'
import { api, messaggioErrore, type AttivitaApi, type TappaApi, type TipoTappa } from '../../api/desktop'
import { useDesktop } from '../../api/sessione-desktop'
import { useAvviso } from '../../components/avvisi'
import { IntestazionePagina, Pulsante, PulsanteIcona, Scheda, Spunta, Vuoto } from '../../components/ui'
import { useCreazione } from '../../features/layout/creazione-contesto'
import { aISO, dataConGiorno, eFestivo, fmt, maiuscolaIniziale, oggi } from '../../lib/dates'
import { cx, plurale } from '../../lib/format'
import { ModificaAttivita, useCompletaAttivita } from '../attivita/componenti'
import { attivitaCambiate, giornoRelativo, useAttivitaCambiate } from '../attivita/elenchi'
import { apri, linkMappa } from '../collegamenti'
import { AnteprimaCedolini, type DatiCedolino } from '../lavorazioni/Cedolino'
import { useCambiaStato } from '../lavorazioni/dialoghi'
import { riassunto, statoDellaFase, statoDi, useElenchi } from '../lavorazioni/elenchi'
import { useRisorsa } from '../useRisorsa'

const GIORNI = 7

export function Giro() {
  const e = useElenchi()
  const lab = useDesktop((s) => s.avvio?.laboratorio)
  const crea = useCreazione()
  const avviso = useAvviso()
  const cambiaStato = useCambiaStato()
  const { completa, dialogo } = useCompletaAttivita()
  const oggiISO = aISO(oggi())
  const [giorno, setGiorno] = useState(oggiISO)
  const tappe = useRisorsa(() => api.giro(giorno), [giorno])
  const giorni = useRisorsa(() => api.giorniGiro(oggiISO, GIORNI), [oggiISO])
  const ritiri = useRisorsa(() => api.ritiriDaRegistrare(), [])
  const [modifica, setModifica] = useState<AttivitaApi | null>(null)
  const [cedolini, setCedolini] = useState<DatiCedolino[] | null>(null)
  const [preparazione, setPreparazione] = useState(false)
  const sensori = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))

  const ricarica = () => {
    void tappe.ricarica()
    void giorni.ricarica()
    void ritiri.ricarica()
  }
  useAttivitaCambiate(ricarica)

  // A mezzanotte (o al ritorno dopo una notte) "oggi" cambia: si torna al giro del giorno nuovo.
  useEffect(() => {
    const t = setInterval(() => {
      if (aISO(oggi()) !== oggiISO) setGiorno(aISO(oggi()))
    }, 60_000)
    return () => clearInterval(t)
  }, [oggiISO])

  if (tappe.errore && !tappe.dati) {
    return (
      <div className="mx-auto max-w-[1180px] px-6 py-6">
        <Vuoto titolo="Giro non disponibile" testo={tappe.errore} />
      </div>
    )
  }
  if (!e) return null

  const elenco = tappe.dati ?? []
  const daFare = elenco.filter((t) => !t.fatta)
  const consegne = daFare.filter((t) => t.tipo === 'consegna' && t.lavorazioneId)
  const stato = (fase: 'consegnata' | 'pronta') => statoDellaFase(e, fase)

  const trascina = (ev: DragEndEvent) => {
    if (!ev.over || ev.active.id === ev.over.id) return
    const chiavi = elenco.map((t) => t.chiave)
    const nuovo = arrayMove(chiavi, chiavi.indexOf(String(ev.active.id)), chiavi.indexOf(String(ev.over.id)))
    tappe.setDati(nuovo.map((c) => elenco.find((t) => t.chiave === c)!))
    api.ordinaGiro(giorno, nuovo).catch((err) => {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
      void tappe.ricarica()
    })
  }

  const segna = (t: TappaApi, fatta: boolean) => {
    if (t.tipo === 'consegna' && t.lavorazioneId) {
      const verso = stato(fatta ? 'consegnata' : 'pronta')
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

  // Il materiale dello studio (es. il modello) torna con la consegna.
  const riportato = async (t: TappaApi) => {
    try {
      for (const m of t.daRestituire) await api.segnaRestituito(m.id, true)
      void tappe.ricarica()
      avviso({
        tipo: 'successo',
        testo: `${t.codice}: ${t.daRestituire.map((m) => m.nome.toLowerCase()).join(', ')} riportat${t.daRestituire.length > 1 ? 'i' : 'o'}`,
        annulla: () =>
          void Promise.all(t.daRestituire.map((m) => api.segnaRestituito(m.id, false))).then(
            () => void tappe.ricarica(),
            (err) => avviso({ tipo: 'errore', testo: messaggioErrore(err) }),
          ),
      })
    } catch (err) {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
    }
  }

  const apriModifica = async (t: TappaApi) => {
    if (!t.attivitaId) return
    try {
      setModifica(await api.leggiAttivita(t.attivitaId))
    } catch (err) {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
    }
  }

  const preparaCedolini = async () => {
    if (!lab) return
    setPreparazione(true)
    try {
      const schede = await Promise.all(consegne.map((t) => api.schedaLavorazione(t.lavorazioneId!)))
      setCedolini(
        schede.map((s) => ({
          lab, e, l: s.lavorazione, cliente: s.cliente, dentista: s.dentista, paziente: s.paziente, originale: s.originale?.codice ?? null,
        })),
      )
    } catch (err) {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
    } finally {
      setPreparazione(false)
    }
  }

  // Percorso: dal laboratorio, per le tappe ancora da fare nell'ordine dell'elenco, e ritorno.
  const indirizzi = daFare.map((t) => t.indirizzo).filter(Boolean)
  const partenza = lab?.indirizzo.trim() ?? ''
  const percorso = `https://www.google.com/maps/dir/${[partenza, ...indirizzi, partenza].filter(Boolean).map(encodeURIComponent).join('/')}`
  const nomeGiorno = giorno === oggiISO ? 'oggi' : giornoRelativo(giorno).toLowerCase()

  return (
    <div className="mx-auto max-w-[1180px] px-6 py-6">
      <IntestazionePagina
        titolo="Giro"
        sottotitolo="Consegne, ritiri e altre tappe, nell'ordine in cui farle"
        azioni={
          <>
            <Pulsante
              icona={<Printer />}
              disabled={!consegne.length || preparazione}
              onClick={() => void preparaCedolini()}
              title={`Stampa i cedolini delle consegne di ${nomeGiorno}`}
            >
              Cedolini{consegne.length ? ` (${consegne.length})` : ''}
            </Pulsante>
            <Pulsante variante="primario" icona={<PackageOpen />} onClick={() => crea.ritiro()} title="Ritiro da fare (tasto R)">
              Ritiro da fare
            </Pulsante>
          </>
        }
      />

      <div className="mb-5 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Giorno del giro">
        {Array.from({ length: GIORNI }, (_, i) => {
          const d = addDays(oggi(), i)
          const iso = aISO(d)
          const n = giorni.dati?.find((g) => g.giorno === iso)?.daFare ?? 0
          const attivo = iso === giorno
          const chiuso = !!eFestivo(d) || d.getDay() === 0
          return (
            <button
              key={iso}
              type="button"
              role="tab"
              aria-selected={attivo}
              onClick={() => setGiorno(iso)}
              className={cx(
                'flex min-w-[96px] flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors',
                attivo ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:border-line-strong',
                chiuso && !attivo && 'opacity-60',
              )}
            >
              <span className={cx('text-[0.78rem] font-medium', attivo ? 'text-accent-soft-fg' : 'text-fg-3')}>
                {i === 0 ? 'Oggi' : i === 1 ? 'Domani' : maiuscolaIniziale(fmt(d, 'EEEE'))}
              </span>
              <span className={cx('text-[0.95rem] font-semibold', attivo ? 'text-accent-soft-fg' : 'text-fg')}>{fmt(d, 'd MMM')}</span>
              <span className="tabular text-[0.76rem] text-fg-3">{n ? `${n} da fare` : '—'}</span>
            </button>
          )
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Scheda
          titolo={maiuscolaIniziale(dataConGiorno(giorno))}
          sottotitolo={
            elenco.length ? `${elenco.length - daFare.length} di ${elenco.length} fatte${elenco.length > 1 ? ' · trascina per cambiare l’ordine' : ''}` : undefined
          }
          corpo="p-2"
        >
          {!tappe.dati ? null : elenco.length === 0 ? (
            <Vuoto
              icona={<MapPin />}
              titolo="Nessuna tappa"
              testo="Le consegne compaiono da sole nel giorno previsto. Quando un dentista chiama per un ritiro, premi R."
            />
          ) : (
            <DndContext sensors={sensori} collisionDetection={closestCenter} onDragEnd={trascina}>
              <SortableContext items={elenco.map((t) => t.chiave)} strategy={verticalListSortingStrategy}>
                <ol className="flex flex-col gap-1.5">
                  {elenco.map((t, i) => (
                    <RigaTappa
                      key={t.chiave}
                      t={t}
                      numero={i + 1}
                      oggiISO={oggiISO}
                      descrizione={t.tipo === 'consegna' ? riassunto(e, t.voci) : ''}
                      nonPronta={t.tipo === 'consegna' && !t.fatta && t.fase !== 'pronta' && t.statoId ? statoDi(e, t.statoId).nome : null}
                      onSegna={(f) => segna(t, f)}
                      onModifica={() => void apriModifica(t)}
                      onRiportato={() => void riportato(t)}
                    />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
          )}
        </Scheda>

        <div className="flex flex-col gap-5">
          <Scheda titolo="Percorso" icona={<Navigation />}>
            <p className="text-[0.9rem] text-fg-2">
              {indirizzi.length
                ? `${plurale(indirizzi.length, 'tappa da fare', 'tappe da fare')}, nell'ordine dell'elenco${partenza ? ', partendo dal laboratorio' : ''}.`
                : daFare.length
                  ? 'Le tappe da fare non hanno un indirizzo.'
                  : 'Nessuna tappa da fare.'}
            </p>
            <Pulsante variante="primario" className="mt-3 w-full" icona={<IconaMappa />} disabled={!indirizzi.length} onClick={() => apri(percorso)}>
              Apri il percorso nelle mappe
            </Pulsante>
            <p className="mt-2 text-[0.78rem] text-fg-3">Si apre nel browser: è l’unico momento in cui gli indirizzi escono dal programma, e solo quando lo chiedi.</p>
          </Scheda>

          {(ritiri.dati?.length ?? 0) > 0 && <RitiriDaRegistrare elenco={ritiri.dati!} />}
        </div>
      </div>

      {modifica && <ModificaAttivita a={modifica} onChiudi={() => setModifica(null)} />}
      {cedolini && cedolini.length > 0 && (
        <AnteprimaCedolini elenco={cedolini} titolo={`Cedolini del ${fmt(giorno, 'd MMMM')}`} onChiudi={() => setCedolini(null)} />
      )}
      {dialogo}
    </div>
  )
}

const ICONE: Record<TipoTappa, { icona: ReactNode; nome: string }> = {
  consegna: { icona: <ArrowUp />, nome: 'Consegna' },
  ritiro: { icona: <ArrowDown />, nome: 'Ritiro' },
  tappa: { icona: <MapPin />, nome: 'Tappa' },
}

function RigaTappa({
  t,
  numero,
  oggiISO,
  descrizione,
  nonPronta,
  onSegna,
  onModifica,
  onRiportato,
}: {
  t: TappaApi
  numero: number
  oggiISO: string
  descrizione: string
  nonPronta: string | null
  onSegna: (fatta: boolean) => void
  onModifica: () => void
  onRiportato: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: t.chiave })
  const tipo = ICONE[t.tipo]
  const titolo = t.tipo === 'tappa' ? t.titolo : (t.cliente ?? t.titolo)
  const ritardo = t.inRitardo && !t.fatta
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cx(
        'flex items-start gap-3 rounded-xl border border-line bg-surface p-3 transition-shadow',
        isDragging && 'relative z-10 shadow-pop',
        t.fatta && 'bg-surface-2',
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Sposta la tappa ${numero}`}
        className="mt-0.5 cursor-grab touch-none rounded p-0.5 text-fg-3 hover:bg-surface-3 hover:text-fg active:cursor-grabbing"
      >
        <GripVertical className="size-4" />
      </button>
      <span
        className={cx(
          'tabular mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-[0.78rem] font-bold',
          t.fatta ? 'bg-surface-3 text-fg-3' : 'bg-fg text-bg',
        )}
      >
        {numero}
      </span>
      <div className={cx('min-w-0 flex-1', t.fatta && 'opacity-60')}>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <span className="inline-flex items-center gap-1 text-[0.8rem] font-semibold text-fg-2 [&_svg]:size-3.5 [&_svg]:text-fg-3">
            {tipo.icona}
            {tipo.nome}
          </span>
          {t.ora && <span className="tabular text-[0.84rem] font-semibold text-fg">entro le {t.ora}</span>}
          {ritardo && (
            <span className="text-[0.8rem] font-semibold text-red-600 dark:text-red-400">
              {t.giorno < oggiISO ? `Rimasta indietro da ${giornoRelativo(t.giorno).toLowerCase()}` : 'In ritardo'}
            </span>
          )}
          {t.fatta && <span className="text-[0.8rem] font-medium text-green-700 dark:text-green-400">Fatta</span>}
        </div>
        <p className={cx('mt-1 font-semibold text-fg', t.fatta && 'line-through')}>
          {titolo}
          {t.tipo === 'tappa' && t.cliente && <span className="font-normal text-fg-2"> · {t.cliente}</span>}
        </p>
        {t.indirizzo && (
          <button
            type="button"
            onClick={() => apri(linkMappa(t.indirizzo))}
            title="Apri nelle mappe"
            className="flex items-center gap-1 text-left text-[0.86rem] text-fg-2 hover:text-fg hover:underline"
          >
            <MapPin className="size-3.5 shrink-0 text-fg-3" /> {t.indirizzo}
          </button>
        )}
        <p className="mt-1 text-[0.86rem] text-fg-3">
          {[t.contatto, t.paziente, descrizione].filter(Boolean).join(' · ')}
          {t.codice && t.lavorazioneId && (
            <>
              {(t.contatto || t.paziente || descrizione) && ' · '}
              <Link to={`/lavorazioni/${t.lavorazioneId}`} className="tabular font-medium text-accent-soft-fg hover:underline">
                {t.codice}
              </Link>
            </>
          )}
        </p>
        {t.note && <p className="mt-1 text-[0.86rem] whitespace-pre-line text-fg-2">{t.note}</p>}
        {t.daRestituire.length > 0 && (
          <p className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-[0.8rem] font-medium text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
              <Undo2 className="size-3.5" /> Riportare: {t.daRestituire.map((m) => m.nome.toLowerCase()).join(', ')}
            </span>
            {t.fatta && (
              <Pulsante taglia="sm" variante="secondario" onClick={onRiportato}>
                Riportato
              </Pulsante>
            )}
          </p>
        )}
        {nonPronta && (
          <p className="mt-1.5 flex items-center gap-1.5 text-[0.8rem] font-medium text-amber-700 dark:text-amber-400">
            <Hourglass className="size-3.5" /> Non ancora pronta: {nonPronta.toLowerCase()}
          </p>
        )}
        {t.daRicordare && !t.fatta && (
          <p className="mt-1.5 flex items-start gap-1.5 text-[0.8rem] text-fg-3">
            <Info className="mt-0.5 size-3.5 shrink-0" /> <span className="whitespace-pre-line">{t.daRicordare}</span>
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <div className="flex items-center gap-1.5">
          {t.attivitaId && (
            <PulsanteIcona etichetta="Modifica" variante="fantasma" className="size-8" onClick={onModifica}>
              <Pencil />
            </PulsanteIcona>
          )}
          <Spunta fatto={t.fatta} onCambia={onSegna} etichetta={`Segna come fatta: ${tipo.nome} ${titolo}`} tono="green" />
        </div>
        {t.telefono && (
          <span className="tabular inline-flex items-center gap-1 text-[0.82rem] text-fg-3 select-all">
            <Phone className="size-3.5" aria-hidden="true" />
            {t.telefono}
          </span>
        )}
      </div>
    </li>
  )
}

/** Ritiri fatti di cui non è ancora stata registrata la lavorazione. */
function RitiriDaRegistrare({ elenco }: { elenco: AttivitaApi[] }) {
  const crea = useCreazione()
  const avviso = useAvviso()
  const nonServe = async (a: AttivitaApi) => {
    try {
      await api.ritiroSenzaLavorazione(a.id)
      attivitaCambiate()
    } catch (err) {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
    }
  }
  return (
    <Scheda titolo="Ritiri da registrare" icona={<ClipboardPlus />} sottotitolo="Lavori ritirati, non ancora registrati" corpo="p-2">
      <ul>
        {elenco.map((a) => (
          <li key={a.id} className="rounded-lg px-2 py-2">
            <p className="font-medium text-fg">{a.cliente ?? a.titolo}</p>
            <p className="text-[0.8rem] text-fg-3">
              {[a.contatto, a.fattaIl ? `ritirato ${giornoRelativo(aISO(new Date(a.fattaIl))).toLowerCase()}` : null].filter(Boolean).join(' · ')}
            </p>
            <div className="mt-1.5 flex gap-1.5">
              <Pulsante
                taglia="sm"
                variante="primario"
                onClick={() => crea.lavorazione({ clienteId: a.clienteId ?? undefined, prescrittoreId: a.contattoId ?? undefined, daRitiroId: a.id })}
              >
                Registra
              </Pulsante>
              <Pulsante taglia="sm" variante="fantasma" onClick={() => void nonServe(a)} title="Il ritiro non diventa una lavorazione">
                Non serve
              </Pulsante>
            </div>
          </li>
        ))}
      </ul>
    </Scheda>
  )
}
