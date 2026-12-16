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
import { ArrowDown, ArrowUp, Download, Kanban, List, Plus, Search } from 'lucide-react'
import { endOfWeek, parseISO } from 'date-fns'
import { azioni, leggi, useStato, type Stato } from '../../api/mock/store'
import { stati } from '../../api/mock/dati-demo'
import {
  clienteDi,
  contattoDi,
  eAperta,
  eInRitardo,
  faseDi,
  nomeContatto,
  nomePaziente,
  riassuntoLavorazione,
  statoPerId,
  totaleLavorazione,
} from '../../api/selettori'
import type { Lavorazione } from '../../api/types'
import { useAvviso } from '../../components/avvisi'
import { CampoTesto, IntestazionePagina, Pulsante, Puntino, Segmenti, Selezione, Vuoto } from '../../components/ui'
import { dataCompatta, oggi } from '../../lib/dates'
import { contiene, cx, prezzo } from '../../lib/format'
import { useCreazione } from '../layout/creazione'
import { ChipScadenza, IconaPriorita, PillolaStato } from './componenti'
import { usePermesso } from '../../lib/sessione'

type Filtro = 'aperte' | 'ritardo' | 'settimana' | 'consegnate' | 'tutte'
type Ordine = { campo: 'codice' | 'paziente' | 'cliente' | 'consegna' | 'stato' | 'prezzo'; verso: 1 | -1 }

export function Lavorazioni() {
  const s = useStato()
  const crea = useCreazione()
  const [parametri, setParametri] = useSearchParams()
  const [testo, setTesto] = useState('')
  const [clienteId, setClienteId] = useState('')
  const [ordine, setOrdine] = useState<Ordine>({ campo: 'consegna', verso: 1 })
  const vista = (parametri.get('mostra') as 'elenco' | 'lavagna') ?? 'elenco'
  const filtro = (parametri.get('vista') as Filtro) ?? 'aperte'
  const statoFiltro = parametri.get('stato') ?? ''

  const imposta = (chiave: string, valore: string) => {
    const p = new URLSearchParams(parametri)
    if (valore) p.set(chiave, valore)
    else p.delete(chiave)
    setParametri(p, { replace: true })
  }

  /** Filtri comuni a elenco e lavagna: cliente e testo libero. */
  const cercate = useMemo(
    () =>
      s.lavorazioni.filter((l) => {
        if (clienteId && l.clienteId !== clienteId) return false
        if (!testo) return true
        const cliente = clienteDi(s, l.clienteId)
        const dentista = contattoDi(s, l.prescrittoreId)
        return [l.codice, nomePaziente(s, l.pazienteId), cliente?.nome, nomeContatto(dentista), riassuntoLavorazione(l), l.descrizione].some((t) =>
          contiene(t, testo),
        )
      }),
    [s, clienteId, testo],
  )

  const filtrate = useMemo(() => {
    const fineSettimana = endOfWeek(oggi(), { weekStartsOn: 1 })
    return cercate.filter((l) => {
      if (statoFiltro) return l.statoId === statoFiltro
      if (filtro === 'aperte') return eAperta(l) || faseDi(l) === 'sospesa'
      if (filtro === 'ritardo') return eInRitardo(l)
      if (filtro === 'settimana') return eAperta(l) && parseISO(l.consegnaIl) <= fineSettimana
      if (filtro === 'consegnate') return faseDi(l) === 'consegnata'
      return true
    })
  }, [cercate, filtro, statoFiltro])

  const conteggi = useMemo(
    () => ({
      aperte: s.lavorazioni.filter((l) => eAperta(l) || faseDi(l) === 'sospesa').length,
      ritardo: s.lavorazioni.filter((l) => eInRitardo(l)).length,
      settimana: s.lavorazioni.filter((l) => eAperta(l) && parseISO(l.consegnaIl) <= endOfWeek(oggi(), { weekStartsOn: 1 })).length,
      consegnate: s.lavorazioni.filter((l) => faseDi(l) === 'consegnata').length,
      tutte: s.lavorazioni.length,
    }),
    [s],
  )

  const filtri: { id: Filtro; nome: string }[] = [
    { id: 'aperte', nome: 'Aperte' },
    { id: 'ritardo', nome: 'In ritardo' },
    { id: 'settimana', nome: 'In consegna questa settimana' },
    { id: 'consegnate', nome: 'Consegnate' },
    { id: 'tutte', nome: 'Tutte' },
  ]

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-6">
      <IntestazionePagina
        titolo="Lavorazioni"
        sottotitolo={`${conteggi.aperte} aperte · ${conteggi.ritardo} in ritardo`}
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
            <Pulsante icona={<Download />} title="Esporta l'elenco filtrato in Excel o CSV">Esporta</Pulsante>
            <Pulsante variante="primario" icona={<Plus />} onClick={() => crea.lavorazione()}>
              Nuova lavorazione
            </Pulsante>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {vista === 'elenco' && (
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filtro rapido">
            {filtri.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={!statoFiltro && filtro === f.id}
                onClick={() => {
                  const p = new URLSearchParams(parametri)
                  p.delete('stato')
                  if (f.id === 'aperte') p.delete('vista')
                  else p.set('vista', f.id)
                  setParametri(p, { replace: true })
                }}
                className={cx(
                  'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[0.86rem] font-medium transition-colors',
                  !statoFiltro && filtro === f.id ? 'bg-fg text-bg' : 'text-fg-2 hover:bg-surface-3',
                )}
              >
                {f.nome}
                <span className={cx('tabular text-[0.78rem]', !statoFiltro && filtro === f.id ? 'opacity-70' : 'text-fg-3', f.id === 'ritardo' && conteggi.ritardo > 0 && filtro !== 'ritardo' && 'font-bold text-red-600 dark:text-red-400')}>
                  {conteggi[f.id]}
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="flex-1" />
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-3" aria-hidden="true" />
          <CampoTesto value={testo} onChange={(e) => setTesto(e.target.value)} placeholder="Filtra per codice, paziente, studio…" className="w-60 pl-8" aria-label="Filtra lavorazioni" />
        </div>
        <Selezione value={clienteId} onChange={(e) => setClienteId(e.target.value)} className="w-52" aria-label="Filtra per cliente">
          <option value="">Tutti i clienti</option>
          {s.clienti.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </Selezione>
        {vista === 'elenco' && (
          <Selezione value={statoFiltro} onChange={(e) => imposta('stato', e.target.value)} className="w-44" aria-label="Filtra per stato">
            <option value="">Tutti gli stati</option>
            {stati.map((st) => <option key={st.id} value={st.id}>{st.nome}</option>)}
          </Selezione>
        )}
      </div>

      {vista === 'elenco' ? (
        <TabellaLavorazioni s={s} righe={filtrate} ordine={ordine} onOrdina={setOrdine} />
      ) : (
        <Lavagna s={s} lavorazioni={cercate} />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ Elenco */

function TabellaLavorazioni({ s, righe, ordine, onOrdina }: { s: Stato; righe: Lavorazione[]; ordine: Ordine; onOrdina: (o: Ordine) => void }) {
  const vedePrezzi = usePermesso('prezzi')
  const naviga = useNavigate()
  const ordinate = useMemo(() => {
    const valore = (l: Lavorazione): string | number => {
      switch (ordine.campo) {
        case 'codice': return l.codice
        case 'paziente': return nomePaziente(s, l.pazienteId)
        case 'cliente': return clienteDi(s, l.clienteId)?.nome ?? ''
        case 'consegna': return l.consegnaIl + (l.consegnaOra ?? '99')
        case 'stato': return statoPerId(l.statoId).ordine
        case 'prezzo': return totaleLavorazione(l)
      }
    }
    return [...righe].sort((a, b) => {
      const x = valore(a)
      const y = valore(b)
      return (typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string)) * ordine.verso
    })
  }, [righe, ordine, s])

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
        <thead className="sticky top-0 border-b border-line bg-surface-2 text-[0.82rem] text-fg-3">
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
          {ordinate.map((l) => {
            const cliente = clienteDi(s, l.clienteId)
            const dentista = contattoDi(s, l.prescrittoreId)
            return (
              <tr
                key={l.id}
                onClick={() => naviga(`/lavorazioni/${l.id}`)}
                className={cx('cursor-pointer border-b border-line text-[0.92rem] transition-colors last:border-0 hover:bg-surface-2', faseDi(l) === 'annullata' && 'opacity-55')}
              >
                <td className="px-3 py-2.5">
                  <Link to={`/lavorazioni/${l.id}`} onClick={(e) => e.stopPropagation()} className="tabular font-semibold text-fg hover:text-accent-soft-fg">
                    {l.codice}
                  </Link>
                  <p className="tabular text-[0.78rem] whitespace-nowrap text-fg-3">ricevuta {dataCompatta(l.ricevutaIl)}</p>
                </td>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-1.5 font-medium whitespace-nowrap text-fg">
                    {nomePaziente(s, l.pazienteId)}
                    <IconaPriorita prioritaId={l.prioritaId} />
                  </span>
                  {l.etaPaziente && <p className="text-[0.8rem] text-fg-3">{l.etaPaziente} anni</p>}
                </td>
                <td className="max-w-[240px] px-3 py-2.5">
                  <p className="truncate text-fg">{cliente?.nome}</p>
                  <p className="truncate text-[0.8rem] text-fg-3">{dentista ? nomeContatto(dentista) : cliente?.tipo === 'privato' ? 'Cliente privato' : '—'}</p>
                </td>
                <td className="max-w-[260px] px-3 py-2.5">
                  <p className="truncate text-fg-2">{riassuntoLavorazione(l)}</p>
                  {l.rifacimentoDi && <p className="text-[0.78rem] font-medium text-orange-700 dark:text-orange-300">Rifacimento</p>}
                </td>
                <td className="px-3 py-2.5"><ChipScadenza l={l} /></td>
                <td className="px-3 py-2.5"><PillolaStato statoId={l.statoId} /></td>
                {vedePrezzi && <td className="tabular px-3 py-2.5 text-right text-fg-2">{prezzo(totaleLavorazione(l))}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="border-t border-line bg-surface-2 px-4 py-2 text-[0.82rem] text-fg-3">
        {righe.length} {righe.length === 1 ? 'lavorazione' : 'lavorazioni'}
        {vedePrezzi && ` · totale ${prezzo(righe.reduce((t, l) => t + totaleLavorazione(l), 0))}`}
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ Lavagna */

const COLONNE = ['s-ricevuta', 's-lavorazione', 's-prova', 's-esterno', 's-pronta', 's-sospesa']

function Lavagna({ s, lavorazioni }: { s: Stato; lavorazioni: Lavorazione[] }) {
  const avviso = useAvviso()
  const [trascinata, setTrascinata] = useState<Lavorazione | null>(null)
  const sensori = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const fine = (e: DragEndEvent) => {
    setTrascinata(null)
    const statoId = e.over?.id as string | undefined
    const l = lavorazioni.find((x) => x.id === e.active.id)
    if (!l || !statoId || l.statoId === statoId) return
    const prima = leggi()
    azioni.cambiaStato(l.id, statoId)
    avviso({ tipo: 'successo', testo: `${l.codice} spostata in “${statoPerId(statoId).nome}”`, annulla: () => azioni.ripristina(prima) })
  }

  return (
    <DndContext sensors={sensori} onDragStart={(e) => setTrascinata(lavorazioni.find((l) => l.id === e.active.id) ?? null)} onDragEnd={fine} onDragCancel={() => setTrascinata(null)}>
      <div className="flex gap-3 overflow-x-auto pb-3">
        {COLONNE.map((id) => (
          <ColonnaLavagna key={id} statoId={id} s={s} lavorazioni={lavorazioni.filter((l) => l.statoId === id)} />
        ))}
      </div>
      <p className="mt-1 text-[0.82rem] text-fg-3">Trascina una scheda in un'altra colonna per cambiarne lo stato. Le consegnate si trovano nell'elenco.</p>
      <DragOverlay dropAnimation={null}>{trascinata && <SchedaLavagna s={s} l={trascinata} sollevata />}</DragOverlay>
    </DndContext>
  )
}

function ColonnaLavagna({ statoId, s, lavorazioni }: { statoId: string; s: Stato; lavorazioni: Lavorazione[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: statoId })
  const st = statoPerId(statoId)
  const ordinate = [...lavorazioni].sort((a, b) => a.consegnaIl.localeCompare(b.consegnaIl))
  return (
    <section
      ref={setNodeRef}
      aria-label={st.nome}
      className={cx(
        'flex w-[250px] shrink-0 flex-col rounded-xl border bg-surface-2/70 transition-colors',
        isOver ? 'border-accent bg-accent-soft/60' : 'border-line',
      )}
    >
      <header className="flex items-center gap-2 px-3 pt-3 pb-2">
        <Puntino tono={st.tono} />
        <h2 className="text-[0.9rem] font-semibold text-fg">{st.nome}</h2>
        <span className="tabular ml-auto rounded-full bg-surface-3 px-2 text-[0.78rem] font-semibold text-fg-2">{lavorazioni.length}</span>
      </header>
      <div className="flex min-h-24 flex-col gap-2 px-2 pb-2">
        {ordinate.map((l) => <SchedaTrascinabile key={l.id} s={s} l={l} />)}
        {lavorazioni.length === 0 && <p className="px-2 py-4 text-center text-[0.84rem] text-fg-3">Nessuna</p>}
      </div>
    </section>
  )
}

function SchedaTrascinabile({ s, l }: { s: Stato; l: Lavorazione }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: l.id })
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className={cx('touch-none', isDragging && 'opacity-30')}>
      <SchedaLavagna s={s} l={l} />
    </div>
  )
}

function SchedaLavagna({ s, l, sollevata }: { s: Stato; l: Lavorazione; sollevata?: boolean }) {
  const cliente = clienteDi(s, l.clienteId)
  const dentista = contattoDi(s, l.prescrittoreId)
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
        <IconaPriorita prioritaId={l.prioritaId} />
      </div>
      <p className="text-[0.92rem] leading-snug font-semibold text-fg">{nomePaziente(s, l.pazienteId)}</p>
      <p className="mt-0.5 line-clamp-2 text-[0.84rem] text-fg-2">{riassuntoLavorazione(l)}</p>
      <p className="mt-0.5 truncate text-[0.8rem] text-fg-3">{dentista ? `${nomeContatto(dentista, true)} · ` : ''}{cliente?.nome}</p>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <ChipScadenza l={l} compatto />
        {l.materiale.some((m) => m.daRestituire && !m.restituito) && (
          <span className="text-[0.74rem] text-fg-3" title="Materiale da restituire allo studio">↩ da restituire</span>
        )}
      </div>
    </Link>
  )
}
