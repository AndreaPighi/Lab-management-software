import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { ArrowDown, ArrowUp, ClipboardList, FileSpreadsheet, Kanban, List, Plus, Search } from 'lucide-react'
import { endOfWeek, parseISO } from 'date-fns'
import { api, type ElenchiApi, type LavorazioneInElenco, type StatoLavorazioneApi } from '../../api/desktop'
import type { Fase } from '../../api/types'
import { CampoTesto, IntestazionePagina, Pulsante, Puntino, Segmenti, Selezione, Vuoto } from '../../components/ui'
import { useCreazione } from '../../features/layout/creazione-contesto'
import { dataCompatta, oggi } from '../../lib/dates'
import { contiene, cx, plurale, prezzo } from '../../lib/format'
import { usePermesso } from '../../lib/sessione'
import { useEsporta } from '../esportazioni'
import { useRisorsa } from '../useRisorsa'
import { ChipScadenza, IconaPriorita, PillolaStato } from './componenti'
import { DialogoEsterno, DialogoSospendi, useCambiaStato } from './dialoghi'
import { eAperta, eInRitardo, persona, prioritaDi, riassunto, statoDi, useElenchi } from './elenchi'

type Filtro = 'aperte' | 'ritardo' | 'settimana' | 'consegnate' | 'tutte'
type Ordine = { campo: 'codice' | 'paziente' | 'cliente' | 'consegna' | 'stato' | 'prezzo'; verso: 1 | -1 }

const FILTRI: { id: Filtro; nome: string }[] = [
  { id: 'aperte', nome: 'Aperte' },
  { id: 'ritardo', nome: 'In ritardo' },
  { id: 'settimana', nome: 'In consegna questa settimana' },
  { id: 'consegnate', nome: 'Consegnate' },
  { id: 'tutte', nome: 'Tutte' },
]

const apertaOSospesa = (l: LavorazioneInElenco) => eAperta(l.fase) || l.fase === 'sospesa'

export function ElencoLavorazioni() {
  const e = useElenchi()
  const crea = useCreazione()
  const [parametri, setParametri] = useSearchParams()
  const { dati, errore, ricarica, setDati } = useRisorsa(() => api.lavorazioni(), [])
  const [testo, setTesto] = useState('')
  const [ordine, setOrdine] = useState<Ordine>({ campo: 'consegna', verso: 1 })
  const vista = parametri.get('mostra') === 'lavagna' ? 'lavagna' : 'elenco'
  const filtro = (FILTRI.find((f) => f.id === parametri.get('vista'))?.id ?? 'aperte') as Filtro
  const statoFiltro = parametri.get('stato') ?? ''
  const clienteId = parametri.get('cliente') ?? ''
  const esportazione = usePermesso('riepiloghi')
  const { esporta, inCorso } = useEsporta()

  const imposta = (chiave: string, valore: string) => {
    const p = new URLSearchParams(parametri)
    if (valore) p.set(chiave, valore)
    else p.delete(chiave)
    setParametri(p, { replace: true })
  }

  const tutte = dati ?? []
  const clienti = useMemo(() => {
    const m = new Map<string, string>()
    for (const l of tutte) m.set(l.clienteId, l.cliente)
    return [...m].sort((a, b) => a[1].localeCompare(b[1], 'it'))
  }, [tutte])

  /** Filtri comuni a elenco e lavagna: cliente e testo libero. */
  const cercate = useMemo(
    () =>
      !e
        ? []
        : tutte.filter((l) => {
            if (clienteId && l.clienteId !== clienteId) return false
            if (!testo.trim()) return true
            return [l.codice, l.paziente ?? '', l.cliente, l.dentista ?? '', riassunto(e, l.voci)].some((t) => contiene(t, testo.trim()))
          }),
    [tutte, e, clienteId, testo],
  )

  const fineSettimana = endOfWeek(oggi(), { weekStartsOn: 1 })
  const regola: Record<Filtro, (l: LavorazioneInElenco) => boolean> = {
    aperte: apertaOSospesa,
    ritardo: (l) => eInRitardo(l),
    // Come in Oggi: da oggi a domenica. Quelle dei giorni scorsi sono in «In ritardo».
    settimana: (l) => eAperta(l.fase) && parseISO(l.consegnaIl) >= oggi() && parseISO(l.consegnaIl) <= fineSettimana,
    consegnate: (l) => l.fase === 'consegnata',
    tutte: () => true,
  }
  const filtrate = cercate.filter((l) => (statoFiltro ? l.statoId === statoFiltro : regola[filtro](l)))
  const conteggi = Object.fromEntries(FILTRI.map((f) => [f.id, tutte.filter(regola[f.id]).length])) as Record<Filtro, number>
  const sospese = tutte.filter((l) => l.fase === 'sospesa').length

  if (errore && !dati) {
    return (
      <div className="p-10">
        <Vuoto titolo="Lavorazioni non disponibili" testo={errore} />
      </div>
    )
  }
  if (!dati || !e) return null

  if (dati.length === 0) {
    return (
      <div className="mx-auto max-w-[1440px] px-6 py-6">
        <IntestazionePagina titolo="Lavorazioni" />
        <div className="rounded-xl border border-line bg-surface">
          <Vuoto
            icona={<ClipboardList />}
            titolo="Nessuna lavorazione ancora"
            testo="Registra il primo lavoro arrivato: cliente, paziente, cosa fare e per quando. Da qualsiasi schermata basta premere il tasto N."
            azione={<Pulsante variante="primario" icona={<Plus />} onClick={() => crea.lavorazione()}>Nuova lavorazione</Pulsante>}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-6">
      <IntestazionePagina
        titolo="Lavorazioni"
        sottotitolo={[
          `${conteggi.aperte - sospese} aperte`,
          sospese > 0 && plurale(sospese, 'sospesa', 'sospese'),
          `${conteggi.ritardo} in ritardo`,
        ].filter(Boolean).join(' · ')}
        azioni={
          <>
            <Segmenti
              nome="Visualizzazione"
              valore={vista}
              onCambia={(v) => imposta('mostra', v === 'elenco' ? '' : v)}
              opzioni={[
                { valore: 'elenco', etichetta: <><List /> Elenco</> },
                { valore: 'lavagna', etichetta: <><Kanban /> Lavagna</> },
              ]}
            />
            <Pulsante variante="primario" icona={<Plus />} onClick={() => crea.lavorazione(clienteId ? { clienteId } : undefined)} title="Nuova lavorazione (tasto N)">
              Nuova lavorazione
            </Pulsante>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {vista === 'elenco' && (
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filtro rapido">
            {FILTRI.map((f) => {
              const attivo = !statoFiltro && filtro === f.id
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={attivo}
                  onClick={() => {
                    const p = new URLSearchParams(parametri)
                    p.delete('stato')
                    if (f.id === 'aperte') p.delete('vista')
                    else p.set('vista', f.id)
                    setParametri(p, { replace: true })
                  }}
                  className={cx(
                    'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[0.86rem] font-medium transition-colors',
                    attivo ? 'bg-fg text-bg' : 'text-fg-2 hover:bg-surface-3',
                  )}
                >
                  {f.nome}
                  <span
                    className={cx(
                      'tabular text-[0.78rem]',
                      attivo ? 'opacity-70' : 'text-fg-3',
                      f.id === 'ritardo' && conteggi.ritardo > 0 && !attivo && 'font-bold text-red-600 dark:text-red-400',
                    )}
                  >
                    {conteggi[f.id]}
                  </span>
                </button>
              )
            })}
          </div>
        )}
        <div className="flex-1" />
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-3" aria-hidden="true" />
          <CampoTesto value={testo} onChange={(x) => setTesto(x.target.value)} placeholder="Codice, paziente, studio…" className="w-60 pl-8" aria-label="Filtra lavorazioni" />
        </div>
        <Selezione value={clienteId} onChange={(x) => imposta('cliente', x.target.value)} className="w-52" aria-label="Filtra per cliente">
          <option value="">Tutti i clienti</option>
          {clienti.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
        </Selezione>
        {vista === 'elenco' && (
          <Selezione value={statoFiltro} onChange={(x) => imposta('stato', x.target.value)} className="w-44" aria-label="Filtra per stato">
            <option value="">Tutti gli stati</option>
            {e.stati.filter((s) => s.attivo || s.id === statoFiltro).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </Selezione>
        )}
        {vista === 'elenco' && esportazione && (
          <Pulsante
            icona={<FileSpreadsheet />}
            disabled={!filtrate.length || inCorso}
            onClick={() => void esporta(() => api.esportaLavorazioni(ordina(e, filtrate, ordine).map((l) => l.id)))}
            title="Esporta in Excel le lavorazioni elencate, nell'ordine della tabella"
          >
            Excel
          </Pulsante>
        )}
      </div>

      {vista === 'elenco' ? (
        <Tabella e={e} righe={filtrate} ordine={ordine} onOrdina={setOrdine} />
      ) : (
        <Lavagna
          e={e}
          lavorazioni={cercate}
          onSpostata={(id, stato) => setDati((d) => d?.map((l) => (l.id === id ? { ...l, statoId: stato.id, fase: stato.fase } : l)) ?? d)}
          ricarica={() => void ricarica()}
        />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ Elenco */

/** Le righe nell'ordine scelto cliccando le intestazioni (anche per l'esportazione in Excel). */
function ordina(e: ElenchiApi, righe: LavorazioneInElenco[], ordine: Ordine) {
  const valore = (l: LavorazioneInElenco): string | number => {
    switch (ordine.campo) {
      case 'codice': return l.codice
      case 'paziente': return l.paziente ?? ''
      case 'cliente': return l.cliente
      case 'consegna': return l.consegnaIl + (l.consegnaOra ?? '99')
      case 'stato': return statoDi(e, l.statoId).ordine
      case 'prezzo': return l.totaleCent ?? 0
    }
  }
  return [...righe].sort((a, b) => {
    const x = valore(a)
    const y = valore(b)
    return (typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string, 'it')) * ordine.verso
  })
}

function Tabella({ e, righe, ordine, onOrdina }: { e: ElenchiApi; righe: LavorazioneInElenco[]; ordine: Ordine; onOrdina: (o: Ordine) => void }) {
  const vedePrezzi = usePermesso('prezzi')
  const naviga = useNavigate()
  const ordinate = useMemo(() => ordina(e, righe, ordine), [righe, ordine, e])

  const Intestazione = ({ campo, children, destra }: { campo: Ordine['campo']; children: string; destra?: boolean }) => {
    const attivo = ordine.campo === campo
    return (
      <th scope="col" aria-sort={attivo ? (ordine.verso === 1 ? 'ascending' : 'descending') : 'none'} className={cx('px-3 py-2.5 font-medium', destra && 'text-right')}>
        <button
          type="button"
          onClick={() => onOrdina({ campo, verso: attivo ? (ordine.verso === 1 ? -1 : 1) : 1 })}
          className={cx('inline-flex items-center gap-1 hover:text-fg', attivo && 'text-fg')}
        >
          {children}
          {attivo && (ordine.verso === 1 ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />)}
        </button>
      </th>
    )
  }

  if (righe.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-surface">
        <Vuoto icona={<Search />} titolo="Nessuna lavorazione trovata" testo="Prova a cambiare i filtri o il testo di ricerca." />
      </div>
    )
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface shadow-card">
      <table className="w-full min-w-[980px] border-collapse text-left">
        <thead className="border-b border-line bg-surface-2 text-[0.82rem] text-fg-3">
          <tr>
            <Intestazione campo="codice">Codice</Intestazione>
            <Intestazione campo="paziente">Paziente</Intestazione>
            <Intestazione campo="cliente">Cliente e dentista</Intestazione>
            <th scope="col" className="px-3 py-2.5 font-medium">Lavoro</th>
            <Intestazione campo="consegna">Consegna</Intestazione>
            <Intestazione campo="stato">Stato</Intestazione>
            {vedePrezzi && <Intestazione campo="prezzo" destra>Prezzo</Intestazione>}
          </tr>
        </thead>
        <tbody>
          {ordinate.map((l) => (
            <tr
              key={l.id}
              onClick={() => naviga(`/lavorazioni/${l.id}`)}
              className={cx('cursor-pointer border-b border-line text-[0.92rem] transition-colors last:border-0 hover:bg-surface-2', l.fase === 'annullata' && 'opacity-55')}
            >
              <td className="px-3 py-2.5">
                <Link to={`/lavorazioni/${l.id}`} onClick={(x) => x.stopPropagation()} className="tabular font-semibold text-fg hover:text-accent-soft-fg">
                  {l.codice}
                </Link>
                <p className="tabular text-[0.78rem] whitespace-nowrap text-fg-3">ricevuta {dataCompatta(l.ricevutaIl)}</p>
              </td>
              <td className="px-3 py-2.5">
                <span className="flex items-center gap-1.5 font-medium whitespace-nowrap text-fg">
                  {l.paziente ?? <span className="font-normal text-fg-3">—</span>}
                  <IconaPriorita priorita={prioritaDi(e, l.prioritaId)} />
                </span>
                {l.etaPaziente !== null && <p className="text-[0.8rem] text-fg-3">{l.etaPaziente} anni</p>}
              </td>
              <td className="max-w-[240px] px-3 py-2.5">
                <p className="truncate text-fg">{l.cliente}</p>
                <p className="truncate text-[0.8rem] text-fg-3">{l.dentista ?? (l.clienteTipo === 'privato' ? 'Cliente privato' : '—')}</p>
              </td>
              <td className="max-w-[260px] px-3 py-2.5">
                <p className="truncate text-fg-2">{riassunto(e, l.voci)}</p>
                {(l.rifacimento || l.daRestituire) && (
                  <p className="text-[0.78rem] text-fg-3">
                    {[l.rifacimento && 'Rifacimento', l.daRestituire && 'Materiale da restituire'].filter(Boolean).join(' · ')}
                  </p>
                )}
              </td>
              <td className="px-3 py-2.5"><ChipScadenza l={l} /></td>
              <td className="px-3 py-2.5"><PillolaStato stato={statoDi(e, l.statoId)} /></td>
              {vedePrezzi && <td className="tabular px-3 py-2.5 text-right text-fg-2">{prezzo(l.totaleCent ?? 0)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-line bg-surface-2 px-4 py-2 text-[0.82rem] text-fg-3">
        {righe.length} {righe.length === 1 ? 'lavorazione' : 'lavorazioni'}
        {vedePrezzi && ` · totale ${prezzo(righe.reduce((t, l) => t + (l.totaleCent ?? 0), 0))}`}
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ Lavagna */

/** Le colonne della lavagna: i lavori aperti e quelli sospesi. Consegnate e annullate sono nell'elenco. */
const FASI_LAVAGNA: Fase[] = ['da_iniziare', 'in_corso', 'in_prova', 'esterna', 'pronta', 'sospesa']

function Lavagna({
  e,
  lavorazioni,
  onSpostata,
  ricarica,
}: {
  e: ElenchiApi
  lavorazioni: LavorazioneInElenco[]
  onSpostata: (id: string, stato: StatoLavorazioneApi) => void
  ricarica: () => void
}) {
  const cambiaStato = useCambiaStato()
  const [trascinata, setTrascinata] = useState<LavorazioneInElenco | null>(null)
  const [richiesta, setRichiesta] = useState<{ fase: 'sospesa' | 'esterna'; l: LavorazioneInElenco } | null>(null)
  const sensori = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  // Uno stato disattivato resta in lavagna finché contiene lavorazioni, così nessuna sparisce.
  const colonne = e.stati
    .filter((s) => FASI_LAVAGNA.includes(s.fase) && (s.attivo || lavorazioni.some((l) => l.statoId === s.id)))
    .sort((a, b) => a.ordine - b.ordine)

  const fine = (ev: DragEndEvent) => {
    setTrascinata(null)
    const stato = colonne.find((s) => s.id === ev.over?.id)
    const l = lavorazioni.find((x) => x.id === ev.active.id)
    if (!l || !stato || !stato.attivo || l.statoId === stato.id) return
    // Sospendere o affidare all'esterno chiede qualche dato in più.
    if (stato.fase === 'sospesa' || stato.fase === 'esterna') return setRichiesta({ fase: stato.fase, l })
    onSpostata(l.id, stato)
    void cambiaStato(l, stato.id, ricarica)
  }

  return (
    <DndContext
      sensors={sensori}
      onDragStart={(ev) => setTrascinata(lavorazioni.find((l) => l.id === ev.active.id) ?? null)}
      onDragEnd={fine}
      onDragCancel={() => setTrascinata(null)}
    >
      <div className="flex gap-3 overflow-x-auto pb-3">
        {colonne.map((s) => (
          <Colonna key={s.id} e={e} stato={s} lavorazioni={lavorazioni.filter((l) => l.statoId === s.id)} />
        ))}
      </div>
      <p className="mt-1 text-[0.82rem] text-fg-3">Trascina una scheda in un'altra colonna per cambiarne lo stato. Le consegnate si trovano nell'elenco.</p>
      <DragOverlay dropAnimation={null}>{trascinata && <SchedaLavagna e={e} l={trascinata} sollevata />}</DragOverlay>
      {richiesta?.fase === 'sospesa' && <DialogoSospendi l={richiesta.l} onChiudi={() => setRichiesta(null)} onFatto={ricarica} />}
      {richiesta?.fase === 'esterna' && <DialogoEsterno l={richiesta.l} onChiudi={() => setRichiesta(null)} onFatto={ricarica} />}
    </DndContext>
  )
}

function Colonna({ e, stato, lavorazioni }: { e: ElenchiApi; stato: StatoLavorazioneApi; lavorazioni: LavorazioneInElenco[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: stato.id })
  return (
    <section
      ref={setNodeRef}
      aria-label={stato.nome}
      className={cx('flex min-w-[220px] flex-1 basis-0 flex-col rounded-xl border bg-surface-2/70 transition-colors', isOver ? 'border-accent bg-accent-soft/60' : 'border-line')}
    >
      <header className="flex items-center gap-2 px-3 pt-3 pb-2">
        <Puntino tono={stato.tono} />
        <h2 className="text-[0.9rem] font-semibold text-fg">{stato.nome}</h2>
        <span className="tabular ml-auto rounded-full bg-surface-3 px-2 text-[0.78rem] font-semibold text-fg-2">{lavorazioni.length}</span>
      </header>
      <div className="flex min-h-24 flex-col gap-2 px-2 pb-2">
        {lavorazioni.map((l) => <Trascinabile key={l.id} e={e} l={l} />)}
        {lavorazioni.length === 0 && <p className="px-2 py-4 text-center text-[0.84rem] text-fg-3">Nessuna</p>}
      </div>
    </section>
  )
}

function Trascinabile({ e, l }: { e: ElenchiApi; l: LavorazioneInElenco }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: l.id })
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className={cx('touch-none', isDragging && 'opacity-30')}>
      <SchedaLavagna e={e} l={l} />
    </div>
  )
}

function SchedaLavagna({ e, l, sollevata }: { e: ElenchiApi; l: LavorazioneInElenco; sollevata?: boolean }) {
  return (
    <Link
      to={`/lavorazioni/${l.id}`}
      draggable={false}
      className={cx(
        'block rounded-lg border border-line bg-surface p-3 shadow-card transition-shadow hover:border-line-strong',
        sollevata && 'rotate-[1.5deg] shadow-pop',
        eInRitardo(l) && 'border-red-300 dark:border-red-400/40',
      )}
    >
      <div className="mb-1 flex items-center gap-2">
        <span className="tabular text-[0.78rem] font-semibold text-fg-3">{l.codice}</span>
        <IconaPriorita priorita={prioritaDi(e, l.prioritaId)} />
      </div>
      <p className="text-[0.92rem] leading-snug font-semibold text-fg">{persona(l)}</p>
      <p className="mt-0.5 line-clamp-2 text-[0.84rem] text-fg-2">{riassunto(e, l.voci)}</p>
      <p className="mt-0.5 truncate text-[0.8rem] text-fg-3">
        {!l.paziente && l.clienteTipo === 'privato' ? 'Cliente privato' : `${l.dentista ? `${l.dentista} · ` : ''}${l.cliente}`}
      </p>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        {l.fase === 'sospesa' && l.sollecitareIl ? (
          <span className="text-[0.78rem] font-medium text-fg-2">Sollecitare {dataCompatta(l.sollecitareIl)}</span>
        ) : (
          <ChipScadenza l={l} compatto />
        )}
        {l.daRestituire && <span className="text-[0.74rem] whitespace-nowrap text-fg-3" title="Materiale da restituire allo studio">↩ da restituire</span>}
      </div>
    </Link>
  )
}
