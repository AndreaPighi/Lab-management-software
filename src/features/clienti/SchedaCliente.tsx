import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Archive, ArrowLeft, Building2, CalendarPlus, ClipboardPlus, Mail, MapPin, MessageCircle, Pencil, Phone, PackageOpen, Info, UserRound, Euro, ClipboardList, Clock } from 'lucide-react'
import { startOfMonth, parseISO } from 'date-fns'
import { useStato } from '../../api/mock/store'
import { eAperta, eInRitardo, faseDi, nomeContatto, tipoImpegnoPerId, totaleLavorazione } from '../../api/selettori'
import { useAvviso } from '../../components/avvisi'
import { Indicatore } from '../../components/grafici'
import { Avatar, Pillola, Pulsante, Puntino, Scheda, Suggerimento, Vuoto } from '../../components/ui'
import { fmt, maiuscolaIniziale, oggi } from '../../lib/dates'
import { cx, prezzoArrotondato } from '../../lib/format'
import { Comunicazioni, DialogoComunicazione } from '../lavorazioni/SchedaLavorazione'
import { RigaLavorazione } from '../lavorazioni/componenti'
import { useCreazione } from '../layout/creazione'
import { usePermesso } from '../../lib/sessione'

type TabCliente = 'panoramica' | 'lavorazioni' | 'agenda' | 'comunicazioni' | 'note'

export function SchedaCliente() {
  const { id } = useParams()
  const s = useStato()
  const crea = useCreazione()
  const vedePrezzi = usePermesso('prezzi')
  const avviso = useAvviso()
  const [scheda, setScheda] = useState<TabCliente>('panoramica')
  const [filtroLav, setFiltroLav] = useState<'aperte' | 'consegnate' | 'tutte'>('aperte')
  const [comunicazione, setComunicazione] = useState(false)
  const c = s.clienti.find((x) => x.id === id)

  const dati = useMemo(() => {
    if (!c) return null
    const lav = s.lavorazioni.filter((l) => l.clienteId === c.id)
    const inizioMese = startOfMonth(oggi())
    const consegnateMese = lav.filter((l) => faseDi(l) === 'consegnata' && l.consegnataIl && parseISO(l.consegnataIl) >= inizioMese)
    return {
      lav,
      aperte: lav.filter((l) => eAperta(l) || faseDi(l) === 'sospesa'),
      ritardo: lav.filter((l) => eInRitardo(l)),
      consegnateMese,
      valoreMese: consegnateMese.reduce((t, l) => t + totaleLavorazione(l), 0),
      dentisti: s.contatti.filter((k) => k.clienteId === c.id && k.ruolo === 'dentista'),
      altri: s.contatti.filter((k) => k.clienteId === c.id && k.ruolo !== 'dentista'),
      impegni: s.impegni.filter((e) => e.clienteId === c.id).sort((a, b) => b.inizio.localeCompare(a.inizio)),
      comunicazioni: s.comunicazioni.filter((m) => m.clienteId === c.id),
      attivita: s.attivita.filter((a) => a.clienteId === c.id && a.stato === 'da_fare'),
    }
  }, [s, c])

  if (!c || !dati) return <div className="p-10"><Vuoto titolo="Cliente non trovato" /></div>

  const nonAttiva = () => avviso({ tipo: 'info', testo: 'Nel prototipo questa funzione non è ancora attiva' })
  const tel = (c.whatsapp ?? c.telefono ?? '').replace(/\s/g, '')
  const lavFiltrate = (filtroLav === 'aperte' ? dati.aperte : filtroLav === 'consegnate' ? dati.lav.filter((l) => faseDi(l) === 'consegnata') : dati.lav).sort((a, b) =>
    b.ricevutaIl.localeCompare(a.ricevutaIl),
  )

  const SCHEDE: { id: TabCliente; nome: string; n?: number }[] = [
    { id: 'panoramica', nome: 'Panoramica' },
    { id: 'lavorazioni', nome: 'Lavorazioni', n: dati.lav.length },
    { id: 'agenda', nome: 'Appuntamenti', n: dati.impegni.length },
    { id: 'comunicazioni', nome: 'Comunicazioni', n: dati.comunicazioni.length },
    { id: 'note', nome: 'Note e condizioni' },
  ]

  return (
    <div className="mx-auto max-w-[1280px] px-6 py-6">
      <Link to="/clienti" className="mb-3 inline-flex items-center gap-1.5 text-[0.88rem] font-medium text-fg-3 hover:text-fg">
        <ArrowLeft className="size-4" /> Clienti
      </Link>

      <div className="mb-5 flex flex-wrap items-start gap-4">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-fg [&_svg]:size-7">
          {c.tipo === 'studio' ? <Building2 /> : <UserRound />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[1.55rem] leading-tight font-semibold tracking-[-0.01em] text-fg">{c.nome}</h1>
            <Pillola tono={c.stato === 'attivo' ? 'green' : 'gray'}>{c.stato === 'attivo' ? 'Attivo' : 'Inattivo'}</Pillola>
            {c.etichette.map((e) => <Pillola key={e} tono="sky" puntino={false}>{e}</Pillola>)}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[0.9rem] text-fg-2">
            <span className="inline-flex items-center gap-1.5"><MapPin className="size-4 text-fg-3" />{c.via}, {c.cap} {c.citta} ({c.provincia})</span>
            {c.telefono && <a href={`tel:${c.telefono.replace(/\s/g, '')}`} className="inline-flex items-center gap-1.5 hover:text-fg"><Phone className="size-4 text-fg-3" />{c.telefono}</a>}
            {c.email && <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1.5 hover:text-fg"><Mail className="size-4 text-fg-3" />{c.email}</a>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {tel && (
            <a href={`https://wa.me/39${tel}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-2 rounded-lg bg-green-600 px-3.5 text-[0.93rem] font-medium text-white hover:bg-green-700">
              <MessageCircle className="size-4" /> WhatsApp
            </a>
          )}
          <Pulsante icona={<Phone />} onClick={() => setComunicazione(true)}>Registra chiamata</Pulsante>
          <Pulsante icona={<Pencil />} onClick={nonAttiva}>Modifica</Pulsante>
          <Pulsante icona={<Archive />} onClick={nonAttiva} aria-label="Archivia cliente" className="w-9 px-0" />
        </div>
      </div>

      {c.daRicordare && (
        <div className="mb-5"><Suggerimento icona={<Info />}><span className="font-semibold">Da ricordare sempre: </span>{c.daRicordare}</Suggerimento></div>
      )}

      <div className="mb-5 flex gap-1 border-b border-line" role="tablist">
        {SCHEDE.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={scheda === t.id}
            onClick={() => setScheda(t.id)}
            className={cx(
              '-mb-px inline-flex h-10 items-center gap-1.5 border-b-2 px-3 text-[0.92rem] font-medium transition-colors',
              scheda === t.id ? 'border-accent text-fg' : 'border-transparent text-fg-3 hover:text-fg',
            )}
          >
            {t.nome}
            {t.n !== undefined && <span className="tabular rounded-full bg-surface-3 px-1.5 text-[0.75rem] text-fg-2">{t.n}</span>}
          </button>
        ))}
      </div>

      {scheda === 'panoramica' && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex min-w-0 flex-col gap-5">
            <div className={cx('grid gap-4', vedePrezzi ? 'grid-cols-3' : 'grid-cols-2')}>
              <Indicatore icona={<ClipboardList />} etichetta="Lavorazioni aperte" valore={dati.aperte.length} nota={dati.ritardo.length ? `${dati.ritardo.length} in ritardo` : 'Nessun ritardo'} allarme={dati.ritardo.length > 0} />
              <Indicatore icona={<Clock />} etichetta={`Consegnate a ${fmt(oggi(), 'MMMM')}`} valore={dati.consegnateMese.length} />
              {vedePrezzi && <Indicatore icona={<Euro />} etichetta={`Valore di ${fmt(oggi(), 'MMMM')}`} valore={prezzoArrotondato(dati.valoreMese)} />}
            </div>
            <Scheda titolo="Lavorazioni in corso" corpo="p-2"
              azioni={<Pulsante taglia="sm" variante="fantasma" icona={<ClipboardPlus />} onClick={() => crea.lavorazione({ clienteId: c.id })}>Nuova</Pulsante>}
            >
              {dati.aperte.length === 0 ? <Vuoto titolo="Nessuna lavorazione aperta" /> : [...dati.aperte].sort((a, b) => a.consegnaIl.localeCompare(b.consegnaIl)).map((l) => <RigaLavorazione key={l.id} s={s} l={l} />)}
            </Scheda>
            <Comunicazioni s={s} elenco={dati.comunicazioni.slice(0, 4)} onNuova={() => setComunicazione(true)} />
          </div>
          <div className="flex flex-col gap-5">
            <Scheda titolo={c.tipo === 'studio' ? 'Dentisti' : 'Contatto'} corpo="p-2">
              {dati.dentisti.length === 0 && <p className="p-2 text-[0.88rem] text-fg-3">Cliente privato: è anche il paziente.</p>}
              {dati.dentisti.map((k) => {
                const n = dati.lav.filter((l) => l.prescrittoreId === k.id && eAperta(l)).length
                return (
                  <div key={k.id} className="flex items-center gap-3 rounded-lg px-2 py-2">
                    <Avatar nome={`${k.nome} ${k.cognome}`} tono="slate" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-fg">{nomeContatto(k)}</p>
                      <p className="text-[0.8rem] text-fg-3">{k.telefono ?? 'Nessun telefono'} · {n} aperte</p>
                    </div>
                    {k.telefono && (
                      <a href={`https://wa.me/39${k.telefono.replace(/\s/g, '')}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp a ${nomeContatto(k)}`} className="inline-flex size-8 items-center justify-center rounded-lg text-green-700 ring-1 ring-line ring-inset hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-400/10">
                        <MessageCircle className="size-4" />
                      </a>
                    )}
                  </div>
                )
              })}
              {dati.altri.length > 0 && (
                <div className="mt-1 border-t border-line pt-1">
                  {dati.altri.map((k) => (
                    <div key={k.id} className="flex items-center gap-3 rounded-lg px-2 py-2">
                      <Avatar nome={`${k.nome} ${k.cognome}`} tono="gray" taglia="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[0.9rem] text-fg">{k.nome} {k.cognome}</p>
                        <p className="text-[0.78rem] text-fg-3">{k.ruolo === 'segreteria' ? 'Segreteria' : 'Altro'} · {k.telefono}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Scheda>
            <Scheda titolo="Azioni rapide" corpo="p-2">
              <div className="flex flex-col">
                <button type="button" onClick={() => crea.ritiro({ clienteId: c.id })} className="flex items-center gap-3 rounded-lg px-2 py-2 text-left text-[0.92rem] text-fg hover:bg-surface-2"><PackageOpen className="size-4 text-fg-3" />Ritiro da fare</button>
                <button type="button" onClick={() => crea.lavorazione({ clienteId: c.id })} className="flex items-center gap-3 rounded-lg px-2 py-2 text-left text-[0.92rem] text-fg hover:bg-surface-2"><ClipboardPlus className="size-4 text-fg-3" />Nuova lavorazione</button>
                <button type="button" onClick={() => crea.impegno({ clienteId: c.id })} className="flex items-center gap-3 rounded-lg px-2 py-2 text-left text-[0.92rem] text-fg hover:bg-surface-2"><CalendarPlus className="size-4 text-fg-3" />Nuovo appuntamento</button>
              </div>
            </Scheda>
            {dati.attivita.length > 0 && (
              <Scheda titolo="Attività da fare" corpo="p-2">
                {dati.attivita.map((a) => (
                  <p key={a.id} className="rounded-lg px-2 py-1.5 text-[0.9rem] text-fg">{a.titolo}</p>
                ))}
              </Scheda>
            )}
          </div>
        </div>
      )}

      {scheda === 'lavorazioni' && (
        <Scheda
          corpo="p-2"
          titolo={
            <span className="flex gap-1">
              {(['aperte', 'consegnate', 'tutte'] as const).map((f) => (
                <button key={f} type="button" onClick={() => setFiltroLav(f)} className={cx('rounded-full px-3 py-1 text-[0.86rem] font-medium', filtroLav === f ? 'bg-fg text-bg' : 'text-fg-2 hover:bg-surface-3')}>
                  {maiuscolaIniziale(f)}
                </button>
              ))}
            </span>
          }
        >
          {lavFiltrate.length === 0 ? <Vuoto titolo="Nessuna lavorazione" /> : lavFiltrate.map((l) => <RigaLavorazione key={l.id} s={s} l={l} />)}
        </Scheda>
      )}

      {scheda === 'agenda' && (
        <Scheda corpo="p-2" titolo="Appuntamenti" azioni={<Pulsante taglia="sm" variante="fantasma" icona={<CalendarPlus />} onClick={() => crea.impegno({ clienteId: c.id })}>Nuovo</Pulsante>}>
          {dati.impegni.length === 0 ? <Vuoto titolo="Nessun appuntamento" /> : dati.impegni.map((e) => (
            <div key={e.id} className="flex items-center gap-3 rounded-lg px-2.5 py-2">
              <Puntino tono={tipoImpegnoPerId(e.tipoId).tono} />
              <span className="tabular w-44 shrink-0 text-[0.88rem] text-fg-2">{maiuscolaIniziale(fmt(e.inizio, "EEE d MMM 'alle' HH:mm"))}</span>
              <span className="truncate text-fg">{e.titolo}</span>
            </div>
          ))}
        </Scheda>
      )}

      {scheda === 'comunicazioni' && <Comunicazioni s={s} elenco={dati.comunicazioni} onNuova={() => setComunicazione(true)} />}

      {scheda === 'note' && (
        <div className="grid gap-5 md:grid-cols-2">
          <Scheda titolo="Condizioni commerciali"><p className="text-fg-2">{c.condizioni ?? 'Nessuna condizione indicata.'}</p></Scheda>
          <Scheda titolo="Note"><p className="text-fg-2">{c.note ?? 'Nessuna nota.'}</p></Scheda>
        </div>
      )}

      <DialogoComunicazione aperto={comunicazione} clienteId={c.id} onChiudi={() => setComunicazione(false)} />
    </div>
  )
}
