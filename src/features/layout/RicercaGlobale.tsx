import * as D from '@radix-ui/react-dialog'
import { CalendarDays, ClipboardList, CornerDownLeft, ListChecks, Search, User, Users } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useStato } from '../../api/mock/store'
import { clienteDi, contattoDi, nomeContatto, nomePaziente, riassuntoLavorazione, statoPerId } from '../../api/selettori'
import { Kbd, Pillola } from '../../components/ui'
import { dataCompatta, fmt } from '../../lib/dates'
import { contiene, cx } from '../../lib/format'

interface Risultato {
  id: string
  gruppo: string
  icona: ReactNode
  titolo: string
  sottotitolo?: string
  extra?: ReactNode
  vai: string
}

/**
 * Ricerca globale (Ctrl+K): clienti, dentisti, pazienti, lavorazioni (anche per codice),
 * appuntamenti e attività. Ignora maiuscole e accenti.
 */
export function RicercaGlobale({ aperta, onChiudi }: { aperta: boolean; onChiudi: () => void }) {
  const s = useStato()
  const naviga = useNavigate()
  const [q, setQ] = useState('')
  const [attivo, setAttivo] = useState(0)
  const elenco = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (aperta) {
      setQ('')
      setAttivo(0)
    }
  }, [aperta])

  const risultati = useMemo<Risultato[]>(() => {
    const t = q.trim()
    if (!t) {
      return s.lavorazioni
        .filter((l) => statoPerId(l.statoId).fase !== 'consegnata')
        .slice(-5)
        .reverse()
        .map((l) => ({
          id: l.id,
          gruppo: 'Lavorazioni recenti',
          icona: <ClipboardList />,
          titolo: `${l.codice} · ${nomePaziente(s, l.pazienteId)}`,
          sottotitolo: `${riassuntoLavorazione(l)} · ${clienteDi(s, l.clienteId)?.nome}`,
          extra: <Pillola tono={statoPerId(l.statoId).tono}>{statoPerId(l.statoId).nome}</Pillola>,
          vai: `/lavorazioni/${l.id}`,
        }))
    }
    const r: Risultato[] = []
    s.lavorazioni
      .filter(
        (l) =>
          contiene(l.codice, t) ||
          contiene(nomePaziente(s, l.pazienteId), t) ||
          contiene(riassuntoLavorazione(l), t) ||
          contiene(l.descrizione, t),
      )
      .slice(0, 6)
      .forEach((l) =>
        r.push({
          id: l.id,
          gruppo: 'Lavorazioni',
          icona: <ClipboardList />,
          titolo: `${l.codice} · ${nomePaziente(s, l.pazienteId)}`,
          sottotitolo: `${riassuntoLavorazione(l)} · ${clienteDi(s, l.clienteId)?.nome} · consegna ${dataCompatta(l.consegnaIl)}`,
          extra: <Pillola tono={statoPerId(l.statoId).tono}>{statoPerId(l.statoId).nome}</Pillola>,
          vai: `/lavorazioni/${l.id}`,
        }),
      )
    s.clienti
      .filter((c) => contiene(c.nome, t) || contiene(c.citta, t))
      .slice(0, 4)
      .forEach((c) =>
        r.push({ id: c.id, gruppo: 'Clienti', icona: <Users />, titolo: c.nome, sottotitolo: `${c.via}, ${c.citta}`, vai: `/clienti/${c.id}` }),
      )
    s.contatti
      .filter((k) => contiene(`${k.nome} ${k.cognome}`, t))
      .slice(0, 4)
      .forEach((k) =>
        r.push({
          id: k.id,
          gruppo: 'Dentisti e contatti',
          icona: <User />,
          titolo: nomeContatto(k),
          sottotitolo: clienteDi(s, k.clienteId)?.nome,
          vai: `/clienti/${k.clienteId}`,
        }),
      )
    s.pazienti
      .filter((p) => contiene(`${p.nome} ${p.cognome}`, t))
      .slice(0, 4)
      .forEach((p) => {
        const l = [...s.lavorazioni].reverse().find((x) => x.pazienteId === p.id)
        r.push({
          id: p.id,
          gruppo: 'Pazienti',
          icona: <User />,
          titolo: `${p.nome} ${p.cognome}`,
          sottotitolo: `${clienteDi(s, p.clienteId)?.nome}${l ? ` · ultima lavorazione ${l.codice}` : ''}`,
          vai: l ? `/lavorazioni/${l.id}` : `/clienti/${p.clienteId}`,
        })
      })
    s.impegni
      .filter((e) => contiene(e.titolo, t))
      .slice(0, 3)
      .forEach((e) =>
        r.push({ id: e.id, gruppo: 'Agenda', icona: <CalendarDays />, titolo: e.titolo, sottotitolo: fmt(e.inizio, "EEEE d MMMM 'alle' HH:mm"), vai: '/agenda' }),
      )
    s.attivita
      .filter((a) => contiene(a.titolo, t))
      .slice(0, 3)
      .forEach((a) =>
        r.push({
          id: a.id,
          gruppo: 'Attività',
          icona: <ListChecks />,
          titolo: a.titolo,
          sottotitolo: [clienteDi(s, a.clienteId)?.nome, nomeContatto(contattoDi(s, a.contattoId))].filter(Boolean).join(' · '),
          vai: '/attivita',
        }),
      )
    return r
  }, [q, s])

  useEffect(() => setAttivo(0), [q])

  const apri = (r?: Risultato) => {
    if (!r) return
    onChiudi()
    naviga(r.vai)
  }

  const gruppi = risultati.reduce<Record<string, Risultato[]>>((acc, r) => {
    ;(acc[r.gruppo] ??= []).push(r)
    return acc
  }, {})

  return (
    <D.Root open={aperta} onOpenChange={(v) => !v && onChiudi()}>
      <D.Portal>
        <D.Overlay className="anim-dissolvenza fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px] dark:bg-black/60" />
        <D.Content
          className="anim-comparsa fixed top-[12vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-[640px] -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-surface shadow-pop focus:outline-none"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setAttivo((a) => Math.min(a + 1, risultati.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setAttivo((a) => Math.max(a - 1, 0))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              apri(risultati[attivo])
            }
          }}
        >
          <D.Title className="sr-only">Ricerca globale</D.Title>
          <D.Description className="sr-only">Cerca in tutto il gestionale</D.Description>
          <div className="flex items-center gap-3 border-b border-line px-4">
            <Search className="size-5 text-fg-3" aria-hidden="true" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cerca per nome, codice, paziente, studio…"
              aria-label="Testo da cercare"
              className="h-14 flex-1 bg-transparent text-[1.05rem] text-fg placeholder:text-fg-3 focus:outline-none"
            />
            <Kbd>Esc</Kbd>
          </div>
          <div ref={elenco} className="max-h-[56vh] overflow-y-auto p-2">
            {risultati.length === 0 ? (
              <p className="px-3 py-10 text-center text-fg-3">Nessun risultato per “{q}”.</p>
            ) : (
              Object.entries(gruppi).map(([gruppo, voci]) => (
                <div key={gruppo} className="mb-1">
                  <p className="px-3 pt-2 pb-1 text-[0.75rem] font-semibold tracking-wide text-fg-3 uppercase">{gruppo}</p>
                  {voci.map((r) => {
                    const i = risultati.indexOf(r)
                    return (
                      <button
                        key={r.gruppo + r.id}
                        type="button"
                        onMouseMove={() => setAttivo(i)}
                        onClick={() => apri(r)}
                        className={cx(
                          'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left [&>svg]:size-4',
                          i === attivo ? 'bg-accent-soft' : 'hover:bg-surface-2',
                        )}
                      >
                        <span className={cx('shrink-0 [&_svg]:size-4', i === attivo ? 'text-accent-soft-fg' : 'text-fg-3')}>{r.icona}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[0.93rem] font-medium text-fg">{r.titolo}</span>
                          {r.sottotitolo && <span className="block truncate text-[0.82rem] text-fg-3">{r.sottotitolo}</span>}
                        </span>
                        {r.extra}
                        {i === attivo && <CornerDownLeft className="size-4 shrink-0 text-fg-3" aria-hidden="true" />}
                      </button>
                    )
                  })}
                </div>
              ))
            )}
          </div>
          <div className="flex items-center gap-4 border-t border-line bg-surface-2 px-4 py-2 text-[0.78rem] text-fg-3">
            <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> per scegliere</span>
            <span className="flex items-center gap-1"><Kbd>Invio</Kbd> per aprire</span>
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}
