/**
 * Pezzi comuni delle attività: la riga, il completamento (con "Annulla" e, per i ritiri,
 * la proposta di registrare la lavorazione) e la scheda per le pagine di lavorazione e cliente.
 */
import { useState } from 'react'
import { Link } from 'react-router'
import { BellRing, ChevronDown, ChevronRight, Link2, ListChecks, Plus } from 'lucide-react'
import { api, messaggioErrore, type AttivitaApi } from '../../api/desktop'
import type { Id } from '../../api/types'
import { useAvviso } from '../../components/avvisi'
import { Pulsante, Scheda, Spunta } from '../../components/ui'
import { useCreazione } from '../../features/layout/creazione-contesto'
import { cx } from '../../lib/format'
import { useUtente } from '../../lib/sessione'
import { IconaPriorita } from '../lavorazioni/componenti'
import { prioritaDi, useElenchi } from '../lavorazioni/elenchi'
import { DialogoAttivita, DialogoRitiro, DialogoRitiroFatto, type RitiroFatto } from './dialoghi'
import { attivitaCambiate, gruppoDi, quandoAttivita, quandoFatta, tipoAttivitaDi, useElenchiAgenda } from './elenchi'

/** Completa o riapre un'attività. Un ritiro appena fatto propone di registrare la lavorazione. */
export function useCompletaAttivita() {
  const avviso = useAvviso()
  const [ritiro, setRitiro] = useState<RitiroFatto | null>(null)

  const completa = async (a: Pick<AttivitaApi, 'id' | 'tappa' | 'lavorazioneId' | 'senzaLavorazione' | 'clienteId' | 'cliente' | 'contattoId' | 'contatto'>, fatta: boolean) => {
    try {
      await api.completaAttivita(a.id, fatta)
      attivitaCambiate()
      if (!fatta) return
      if (a.tappa === 'ritiro' && !a.lavorazioneId && !a.senzaLavorazione) {
        setRitiro({ attivitaId: a.id, clienteId: a.clienteId, cliente: a.cliente, contattoId: a.contattoId, contatto: a.contatto })
        return
      }
      avviso({
        tipo: 'successo',
        testo: a.tappa ? 'Tappa fatta' : 'Attività completata',
        annulla: () =>
          void api.completaAttivita(a.id, false).then(attivitaCambiate, (err) => avviso({ tipo: 'errore', testo: messaggioErrore(err) })),
      })
    } catch (err) {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
    }
  }

  const dialogo = ritiro ? <DialogoRitiroFatto r={ritiro} onChiudi={() => setRitiro(null)} /> : null
  return { completa, dialogo }
}

/** La finestra giusta per modificare un'attività: ritiri e tappe hanno la loro. */
export function ModificaAttivita({ a, onChiudi }: { a: AttivitaApi; onChiudi: () => void }) {
  return a.tappa ? <DialogoRitiro attivita={a} onChiudi={onChiudi} /> : <DialogoAttivita attivita={a} onChiudi={onChiudi} />
}

export function RigaAttivita({
  a,
  onCompleta,
  onApri,
  mostraCliente = true,
  mostraLavorazione = true,
  compatta = false,
}: {
  a: AttivitaApi
  onCompleta: (a: AttivitaApi, fatta: boolean) => void
  onApri: (a: AttivitaApi) => void
  mostraCliente?: boolean
  mostraLavorazione?: boolean
  compatta?: boolean
}) {
  const ea = useElenchiAgenda()
  const e = useElenchi()
  const io = useUtente()
  const fatta = !!a.fattaIl
  const gruppo = gruppoDi(a)
  const tipo = ea ? tipoAttivitaDi(ea, a.tipoId).nome : ''
  const perAltri = a.assegnataA && a.assegnataA !== io.id ? a.assegnataANome : null

  return (
    <li className={cx('flex items-start gap-3 rounded-lg px-2.5 py-2 hover:bg-surface-2', !compatta && 'px-4 py-3')}>
      <span className="pt-0.5">
        <Spunta fatto={fatta} etichetta={`${fatta ? 'Riapri' : 'Fatta'}: ${a.titolo}`} onCambia={(v) => onCompleta(a, v)} />
      </span>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onApri(a)}
          className={cx('max-w-full text-left text-fg hover:text-accent-soft-fg', compatta ? 'text-[0.92rem]' : 'text-[0.95rem]', fatta && 'text-fg-3 line-through')}
        >
          {a.titolo}
        </button>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.8rem] text-fg-3">
          {tipo && tipo !== a.titolo && <span>{tipo}</span>}
          {mostraCliente && a.cliente && a.clienteId && (
            <Link to={`/clienti/${a.clienteId}`} className="hover:text-fg hover:underline">
              {a.cliente}
              {a.contatto && ` · ${a.contatto}`}
            </Link>
          )}
          {!mostraCliente && a.contatto && <span>{a.contatto}</span>}
          {mostraLavorazione && a.lavorazione && a.lavorazioneId && (
            <Link to={`/lavorazioni/${a.lavorazioneId}`} className="tabular font-medium text-accent-soft-fg hover:underline">
              {a.lavorazione}
            </Link>
          )}
          {perAltri && <span>per {perAltri}</span>}
          {a.promemoria && !fatta && <BellRing className="size-3.5" aria-label="Con promemoria" />}
          {a.automatica && <Link2 className="size-3.5" aria-label="Creata dalla lavorazione" />}
          {compatta && a.note && <span className="max-w-full truncate">{a.note.split('\n')[0]}</span>}
        </div>
        {a.note && !compatta && <p className="mt-1 line-clamp-2 text-[0.84rem] whitespace-pre-line text-fg-2">{a.note}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
        {e && !fatta && <IconaPriorita priorita={prioritaDi(e, a.prioritaId)} />}
        <span
          className={cx(
            'tabular text-[0.82rem]',
            fatta
              ? 'text-fg-3'
              : gruppo === 'scadute'
                ? 'font-semibold text-red-600 dark:text-red-400'
                : gruppo === 'oggi'
                  ? 'font-semibold text-amber-700 dark:text-amber-400'
                  : 'text-fg-2',
          )}
        >
          {fatta && a.fattaIl ? quandoFatta(a.fattaIl) : gruppo === 'senza' ? '' : quandoAttivita(a)}
        </span>
        {fatta && a.fattaDa && <span className="text-[0.76rem] text-fg-3">da {a.fattaDa}</span>}
      </div>
    </li>
  )
}

/** Scheda "Attività" nelle pagine di una lavorazione o di un cliente. */
export function SchedaAttivita({
  elenco,
  clienteId,
  lavorazioneId,
}: {
  elenco: AttivitaApi[]
  clienteId?: Id
  lavorazioneId?: Id
}) {
  const crea = useCreazione()
  const { completa, dialogo } = useCompletaAttivita()
  const [aperta, setAperta] = useState<AttivitaApi | null>(null)
  const [conFatte, setConFatte] = useState(false)
  const daFare = elenco.filter((a) => !a.fattaIl)
  const fatte = elenco.filter((a) => a.fattaIl)
  const riga = (a: AttivitaApi) => (
    <RigaAttivita
      key={a.id}
      a={a}
      compatta
      mostraCliente={!clienteId && !lavorazioneId}
      mostraLavorazione={!lavorazioneId}
      onCompleta={(x, v) => void completa(x, v)}
      onApri={setAperta}
    />
  )

  return (
    <Scheda
      titolo="Attività"
      icona={<ListChecks />}
      corpo="p-2"
      azioni={
        <Pulsante taglia="sm" variante="fantasma" icona={<Plus />} onClick={() => crea.attivita({ clienteId, lavorazioneId })}>
          Aggiungi
        </Pulsante>
      }
    >
      {daFare.length === 0 ? <p className="px-2.5 py-2 text-[0.9rem] text-fg-3">Niente da fare.</p> : <ul>{daFare.map(riga)}</ul>}
      {fatte.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setConFatte((v) => !v)}
            className="mt-1 flex items-center gap-1 px-2.5 py-1 text-[0.8rem] font-medium text-fg-3 hover:text-fg"
          >
            {conFatte ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            Fatte di recente ({fatte.length})
          </button>
          {conFatte && <ul>{fatte.map(riga)}</ul>}
        </>
      )}
      {aperta && <ModificaAttivita a={aperta} onChiudi={() => setAperta(null)} />}
      {dialogo}
    </Scheda>
  )
}
