/**
 * Pagina Attività: le cose da fare che non sono lavorazioni (chiamare, ordinare, controllare…).
 * Ritiri e tappe stanno nel giro. Le completate restano visibili per 14 giorni.
 */
import { useMemo, useState, type FormEvent } from 'react'
import { ChevronDown, ChevronRight, ListChecks, Plus, Search } from 'lucide-react'
import { api, messaggioErrore, type AttivitaApi } from '../../api/desktop'
import { useDesktop } from '../../api/sessione-desktop'
import { useAvviso } from '../../components/avvisi'
import { CampoTesto, IntestazionePagina, Kbd, Pulsante, Selezione, Vuoto } from '../../components/ui'
import { useCreazione } from '../../features/layout/creazione-contesto'
import { contiene, cx } from '../../lib/format'
import { useUtente } from '../../lib/sessione'
import { useRisorsa } from '../useRisorsa'
import { ModificaAttivita, RigaAttivita, useCompletaAttivita } from './componenti'
import { attivitaCambiate, gruppoDi, useAttivitaCambiate, useElenchiAgenda, type Gruppo } from './elenchi'

const GRUPPI: { id: Gruppo; nome: string; classe: string }[] = [
  { id: 'scadute', nome: 'Scadute', classe: 'text-red-700 dark:text-red-300' },
  { id: 'oggi', nome: 'Oggi', classe: 'text-fg' },
  { id: 'prossime', nome: 'Prossimi giorni', classe: 'text-fg' },
  { id: 'senza', nome: 'Senza scadenza', classe: 'text-fg' },
]

export function ElencoAttivita() {
  const ea = useElenchiAgenda()
  const io = useUtente()
  const profili = useDesktop((s) => s.avvio?.profili ?? [])
  const crea = useCreazione()
  const avviso = useAvviso()
  const { dati, errore, ricarica } = useRisorsa(() => api.attivita(), [])
  useAttivitaCambiate(() => void ricarica())
  const { completa, dialogo } = useCompletaAttivita()
  const [testo, setTesto] = useState('')
  const [tipoId, setTipoId] = useState('')
  const [chi, setChi] = useState('')
  const [conFatte, setConFatte] = useState(false)
  const [rapida, setRapida] = useState('')
  const [aperta, setAperta] = useState<AttivitaApi | null>(null)

  const elenco = useMemo(
    () =>
      (dati ?? [])
        .filter((a) => !tipoId || a.tipoId === tipoId)
        .filter((a) => !chi || (chi === 'mie' ? !a.assegnataA || a.assegnataA === io.id : a.assegnataA === chi))
        .filter((a) => !testo || [a.titolo, a.cliente, a.contatto, a.lavorazione, a.note].some((x) => contiene(x ?? '', testo))),
    [dati, tipoId, chi, testo, io.id],
  )

  if (errore && !dati) {
    return (
      <div className="mx-auto max-w-[1080px] px-6 py-6">
        <Vuoto titolo="Attività non disponibili" testo={errore} />
      </div>
    )
  }
  if (!dati || !ea) return null

  const daFare = elenco.filter((a) => !a.fattaIl)
  const fatte = elenco.filter((a) => a.fattaIl).sort((a, b) => (b.fattaIl ?? '').localeCompare(a.fattaIl ?? ''))
  const scadute = dati.filter((a) => !a.fattaIl && gruppoDi(a) === 'scadute').length
  const tipi = ea.tipiAttivita.filter((t) => !t.tappa && t.attivo)
  const altri = profili.filter((p) => p.id !== io.id && p.attivo !== false)

  const aggiungiRapida = async (ev: FormEvent) => {
    ev.preventDefault()
    const titolo = rapida.trim()
    const tipo = tipi.find((t) => t.id === 'ta-altro') ?? tipi[0]
    if (!titolo || !tipo) return
    try {
      await api.salvaAttivita(null, {
        tipoId: tipo.id, titolo, scadenza: null, ora: null, clienteId: null, contattoId: null, lavorazioneId: null,
        assegnataA: io.id, prioritaId: null, promemoria: false, note: '',
      })
      setRapida('')
      attivitaCambiate()
      avviso({ tipo: 'successo', testo: 'Attività aggiunta, senza scadenza' })
    } catch (err) {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
    }
  }

  const riga = (a: AttivitaApi) => (
    <RigaAttivita key={a.id} a={a} onCompleta={(x, v) => void completa(x, v)} onApri={setAperta} />
  )

  return (
    <div className="mx-auto max-w-[1080px] px-6 py-6">
      <IntestazionePagina
        titolo="Attività"
        sottotitolo={`${dati.filter((a) => !a.fattaIl).length} da fare${scadute ? ` · ${scadute} scadute` : ''}`}
        azioni={
          <Pulsante variante="primario" icona={<Plus />} onClick={() => crea.attivita()} title="Nuova attività (tasto T)">
            Nuova attività
          </Pulsante>
        }
      />

      <form onSubmit={(ev) => void aggiungiRapida(ev)} className="mb-4 flex items-center gap-2 rounded-xl border border-line bg-surface p-2 shadow-card">
        <Plus className="ml-1.5 size-5 text-fg-3" aria-hidden="true" />
        <input
          value={rapida}
          onChange={(x) => setRapida(x.target.value)}
          maxLength={200}
          placeholder="Scrivi un’attività e premi Invio (es. Ordinare i dischi di zirconia)"
          aria-label="Aggiungi rapidamente un’attività"
          className="h-9 flex-1 bg-transparent text-[0.95rem] text-fg placeholder:text-fg-3 focus:outline-none"
        />
        <Pulsante type="submit" taglia="sm" disabled={!rapida.trim()}>Aggiungi</Pulsante>
      </form>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-3" aria-hidden="true" />
          <CampoTesto value={testo} onChange={(x) => setTesto(x.target.value)} placeholder="Cerca…" className="w-56 pl-8" aria-label="Cerca nelle attività" />
        </div>
        <Selezione value={tipoId} onChange={(x) => setTipoId(x.target.value)} className="w-48" aria-label="Tipo">
          <option value="">Tutti i tipi</option>
          {tipi.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </Selezione>
        <Selezione value={chi} onChange={(x) => setChi(x.target.value)} className="w-48" aria-label="Per chi">
          <option value="">Di tutti</option>
          <option value="mie">Le mie</option>
          {altri.map((p) => <option key={p.id} value={p.id}>Per {p.nome}</option>)}
        </Selezione>
      </div>

      <div className="flex flex-col gap-5">
        {GRUPPI.map((g) => {
          const voci = daFare.filter((a) => gruppoDi(a) === g.id)
          if (!voci.length) return null
          return (
            <section key={g.id}>
              <h2 className={cx('mb-2 flex items-center gap-2 text-[0.82rem] font-semibold tracking-wide uppercase', g.classe)}>
                {g.nome} <span className="tabular rounded-full bg-surface-3 px-1.5 text-[0.75rem] text-fg-2">{voci.length}</span>
              </h2>
              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-card">{voci.map(riga)}</ul>
            </section>
          )
        })}
        {daFare.length === 0 && (
          <div className="rounded-xl border border-line bg-surface">
            {dati.length === 0 ? (
              <Vuoto
                icona={<ListChecks />}
                titolo="Nessuna attività"
                testo="Qui finiscono le cose da ricordare: chiamate, ordini, controlli. Da qualsiasi schermata basta premere il tasto T."
                azione={
                  <span className="inline-flex items-center gap-1.5 text-[0.86rem] text-fg-3">
                    Scorciatoia <Kbd>T</Kbd>
                  </span>
                }
              />
            ) : (
              <Vuoto icona={<ListChecks />} titolo={elenco.length === dati.length ? 'Tutto fatto' : 'Nessuna attività trovata'} />
            )}
          </div>
        )}
        {fatte.length > 0 && (
          <section>
            <button
              type="button"
              onClick={() => setConFatte((v) => !v)}
              className="mb-2 flex items-center gap-1.5 text-[0.82rem] font-semibold tracking-wide text-fg-3 uppercase hover:text-fg"
            >
              {conFatte ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
              Fatte negli ultimi 14 giorni <span className="tabular rounded-full bg-surface-3 px-1.5 text-[0.75rem]">{fatte.length}</span>
            </button>
            {conFatte && <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">{fatte.map(riga)}</ul>}
          </section>
        )}
      </div>
      {aperta && <ModificaAttivita a={aperta} onChiudi={() => setAperta(null)} />}
      {dialogo}
    </div>
  )
}
