/**
 * Ricerca in tutto il programma (Ctrl+K): lavorazioni (anche per codice), clienti, dentisti e contatti,
 * pazienti, appuntamenti e attività. Non bada a maiuscole e accenti e cerca ogni parola scritta.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import * as D from '@radix-ui/react-dialog'
import { ArrowDown, CalendarDays, ClipboardList, CornerDownLeft, ListChecks, MapPin, Search, User, UserRound, Users } from 'lucide-react'
import { api, messaggioErrore, type AttivitaApi, type TipoTrovato, type TrovatoApi } from '../api/desktop'
import { useAvviso } from '../components/avvisi'
import { Kbd } from '../components/ui'
import { cx, normalizza } from '../lib/format'
import { ModificaAttivita } from './attivita/componenti'
import { giornoRelativo } from './attivita/elenchi'
import { PillolaStato } from './lavorazioni/componenti'
import { statoDi, useElenchi } from './lavorazioni/elenchi'

const GRUPPI: Record<TipoTrovato, { nome: string; icona: ReactNode }> = {
  lavorazione: { nome: 'Lavorazioni', icona: <ClipboardList /> },
  cliente: { nome: 'Clienti', icona: <Users /> },
  contatto: { nome: 'Dentisti e contatti', icona: <User /> },
  paziente: { nome: 'Pazienti', icona: <UserRound /> },
  impegno: { nome: 'Appuntamenti', icona: <CalendarDays /> },
  attivita: { nome: 'Attività', icona: <ListChecks /> },
}

const ORDINE: TipoTrovato[] = ['lavorazione', 'cliente', 'contatto', 'paziente', 'impegno', 'attivita']

/** Testo abbastanza lungo da cercare: almeno una parola di due lettere. */
const daCercare = (q: string) => normalizza(q).split(/[^\p{L}\p{N}]+/u).some((p) => p.length >= 2)

export function RicercaDesktop({ aperta, onChiudi }: { aperta: boolean; onChiudi: () => void }) {
  const naviga = useNavigate()
  const avviso = useAvviso()
  const e = useElenchi()
  const [q, setQ] = useState('')
  const [risultati, setRisultati] = useState<TrovatoApi[] | null>(null)
  const [errore, setErrore] = useState('')
  const [attivo, setAttivo] = useState(0)
  const [attivita, setAttivita] = useState<AttivitaApi | null>(null)

  useEffect(() => {
    if (!aperta) return
    setQ('')
    setRisultati(null)
    setErrore('')
    setAttivo(0)
  }, [aperta])

  // Si cerca quando si smette di scrivere per un attimo; una risposta vecchia non sovrascrive la nuova.
  useEffect(() => {
    if (!daCercare(q)) {
      setRisultati(null)
      return
    }
    let valida = true
    const t = setTimeout(() => {
      api.cerca(q).then(
        (r) => {
          if (!valida) return
          setRisultati(ORDINE.flatMap((tipo) => r.filter((x) => x.tipo === tipo)))
          setErrore('')
          setAttivo(0)
        },
        (err) => valida && setErrore(messaggioErrore(err)),
      )
    }, 150)
    return () => {
      valida = false
      clearTimeout(t)
    }
  }, [q])

  const apri = async (r?: TrovatoApi) => {
    if (!r) return
    onChiudi()
    switch (r.tipo) {
      case 'lavorazione':
        return naviga(`/lavorazioni/${r.id}`)
      case 'cliente':
        return naviga(`/clienti/${r.id}`)
      case 'contatto':
        return r.clienteId && naviga(`/clienti/${r.clienteId}`)
      case 'paziente':
        return naviga(r.lavorazioneId ? `/lavorazioni/${r.lavorazioneId}` : `/clienti/${r.clienteId}`)
      case 'impegno':
        return naviga(`/agenda?giorno=${r.giorno ?? ''}&impegno=${r.id}`)
      case 'attivita':
        try {
          setAttivita(await api.leggiAttivita(r.id))
        } catch (err) {
          avviso({ tipo: 'errore', testo: messaggioErrore(err) })
        }
    }
  }

  const elenco = risultati ?? []
  const gruppi = ORDINE.map((tipo) => ({ tipo, voci: elenco.filter((r) => r.tipo === tipo) })).filter((g) => g.voci.length)

  return (
    <>
      <D.Root open={aperta} onOpenChange={(v) => !v && onChiudi()}>
        <D.Portal>
          <D.Overlay className="anim-dissolvenza fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px] dark:bg-black/60" />
          <D.Content
            className="anim-comparsa fixed top-[12vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-[640px] -translate-x-1/2 overflow-hidden rounded-2xl border border-line bg-surface shadow-pop focus:outline-none"
            onKeyDown={(ev) => {
              if (ev.key === 'ArrowDown') {
                ev.preventDefault()
                setAttivo((a) => Math.min(a + 1, elenco.length - 1))
              } else if (ev.key === 'ArrowUp') {
                ev.preventDefault()
                setAttivo((a) => Math.max(a - 1, 0))
              } else if (ev.key === 'Enter') {
                ev.preventDefault()
                void apri(elenco[attivo])
              }
            }}
          >
            <D.Title className="sr-only">Cerca nel programma</D.Title>
            <D.Description className="sr-only">Lavorazioni, clienti, dentisti, pazienti, appuntamenti e attività</D.Description>
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search className="size-5 text-fg-3" aria-hidden="true" />
              <input
                autoFocus
                value={q}
                onChange={(ev) => setQ(ev.target.value)}
                placeholder="Cerca per codice, paziente, studio, dentista…"
                aria-label="Testo da cercare"
                className="h-14 flex-1 bg-transparent text-[1.05rem] text-fg placeholder:text-fg-3 focus:outline-none"
              />
              <Kbd>Esc</Kbd>
            </div>
            <div className="max-h-[56vh] overflow-y-auto p-2" aria-live="polite">
              {errore ? (
                <p className="px-3 py-10 text-center text-fg-3">{errore}</p>
              ) : !daCercare(q) ? (
                <p className="px-3 py-8 text-center text-[0.92rem] text-fg-3">
                  Scrivi almeno due lettere: il codice di una lavorazione, il nome di un paziente, di uno studio o di un dentista, un appuntamento, un’attività.
                </p>
              ) : risultati === null ? (
                <p className="px-3 py-10 text-center text-fg-3">Ricerca…</p>
              ) : elenco.length === 0 ? (
                <p className="px-3 py-10 text-center text-fg-3">Nessun risultato per “{q.trim()}”.</p>
              ) : (
                gruppi.map((g) => (
                  <div key={g.tipo} className="mb-1">
                    <p className="px-3 pt-2 pb-1 text-[0.75rem] font-semibold tracking-wide text-fg-3 uppercase">{GRUPPI[g.tipo].nome}</p>
                    {g.voci.map((r) => {
                      const i = elenco.indexOf(r)
                      const icona = r.tappa === 'ritiro' ? <ArrowDown /> : r.tappa === 'tappa' ? <MapPin /> : GRUPPI[r.tipo].icona
                      return (
                        <button
                          key={r.tipo + r.id}
                          type="button"
                          onMouseMove={() => setAttivo(i)}
                          onClick={() => void apri(r)}
                          className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left', i === attivo ? 'bg-accent-soft' : 'hover:bg-surface-2')}
                        >
                          <span className={cx('shrink-0 [&_svg]:size-4', i === attivo ? 'text-accent-soft-fg' : 'text-fg-3')}>{icona}</span>
                          <span className={cx('min-w-0 flex-1', r.chiuso && 'opacity-60')}>
                            <span className="block truncate text-[0.93rem] font-medium text-fg">{r.titolo}</span>
                            <span className="block truncate text-[0.82rem] text-fg-3">{dettaglio(r)}</span>
                          </span>
                          {r.tipo === 'lavorazione' && r.statoId && e ? <PillolaStato stato={statoDi(e, r.statoId)} /> : null}
                          {i === attivo && <CornerDownLeft className="size-4 shrink-0 text-fg-3" aria-hidden="true" />}
                        </button>
                      )
                    })}
                  </div>
                ))
              )}
            </div>
            <div className="flex items-center gap-4 border-t border-line bg-surface-2 px-4 py-2 text-[0.78rem] text-fg-3">
              <span className="flex items-center gap-1">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd> per scegliere
              </span>
              <span className="flex items-center gap-1">
                <Kbd>Invio</Kbd> per aprire
              </span>
            </div>
          </D.Content>
        </D.Portal>
      </D.Root>
      {attivita && <ModificaAttivita a={attivita} onChiudi={() => setAttivita(null)} />}
    </>
  )
}

/** La seconda riga: chi, dove e quando. */
function dettaglio(r: TrovatoApi) {
  const parti = [r.dettaglio]
  if (r.tipo === 'lavorazione' && r.giorno) parti.push(`consegna ${giornoRelativo(r.giorno).toLowerCase()}`)
  if ((r.tipo === 'impegno' || r.tipo === 'attivita') && r.giorno) parti.unshift(giornoRelativo(r.giorno))
  if (r.tipo === 'impegno' && r.chiuso) parti.push('fatto')
  else if (r.tipo === 'attivita' && r.chiuso) parti.push('fatta')
  else if (r.tipo === 'cliente' && r.chiuso) parti.push('archiviato')
  else if (r.tipo === 'contatto' && r.chiuso) parti.push('non più attivo')
  return parti.filter(Boolean).join(' · ')
}
