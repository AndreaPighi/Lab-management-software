import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ChevronDown, ChevronRight, ListChecks, Plus, Search } from 'lucide-react'
import { azioni, useStato, type Stato } from '../../api/mock/store'
import { tipiAttivita, utenti } from '../../api/mock/dati-demo'
import { clienteDi, contattoDi, gruppoAttivita, lavorazioneDi, nomeContatto, tipoAttivitaPerId, utentePerId } from '../../api/selettori'
import type { Attivita as TAttivita } from '../../api/types'
import { useAvviso } from '../../components/avvisi'
import { CampoTesto, IntestazionePagina, Pillola, Pulsante, Selezione, Spunta, Vuoto } from '../../components/ui'
import { dataBreve, fmt, maiuscolaIniziale } from '../../lib/dates'
import { contiene, cx } from '../../lib/format'
import { IconaPriorita } from '../lavorazioni/componenti'
import { useCreazione } from '../layout/creazione'

const GRUPPI = [
  { id: 'scadute', nome: 'Scadute', classe: 'text-red-700 dark:text-red-300' },
  { id: 'oggi', nome: 'Oggi', classe: 'text-fg' },
  { id: 'prossime', nome: 'Prossimi giorni', classe: 'text-fg' },
  { id: 'senza', nome: 'Senza scadenza', classe: 'text-fg' },
] as const

export function Attivita() {
  const s = useStato()
  const crea = useCreazione()
  const [testo, setTesto] = useState('')
  const [tipoId, setTipoId] = useState('')
  const [utenteId, setUtenteId] = useState('')
  const [mostraFatte, setMostraFatte] = useState(false)
  const [rapida, setRapida] = useState('')
  const avviso = useAvviso()

  const elenco = useMemo(
    () =>
      s.attivita
        .filter((a) => !tipoAttivitaPerId(a.tipoId).tappa)
        .filter((a) => !tipoId || a.tipoId === tipoId)
        .filter((a) => !utenteId || (a.assegnataA ?? 'u-titolare') === utenteId)
        .filter((a) => !testo || contiene(a.titolo, testo) || contiene(clienteDi(s, a.clienteId)?.nome, testo))
        .sort((a, b) => (a.scadenza ?? '9999').localeCompare(b.scadenza ?? '9999') || (a.ora ?? '').localeCompare(b.ora ?? '')),
    [s, tipoId, utenteId, testo],
  )
  const aperte = elenco.filter((a) => a.stato === 'da_fare')
  const fatte = elenco.filter((a) => a.stato === 'completata')

  const aggiungiRapida = () => {
    if (!rapida.trim()) return
    azioni.aggiungiAttivita({ tipoId: 'ta-altro', titolo: rapida.trim(), prioritaId: 'p-normale', stato: 'da_fare', assegnataA: s.utenteId })
    setRapida('')
    avviso({ tipo: 'successo', testo: 'Attività aggiunta (senza scadenza)' })
  }

  return (
    <div className="mx-auto max-w-[1080px] px-6 py-6">
      <IntestazionePagina
        titolo="Attività"
        sottotitolo={`${aperte.length} da fare · ${aperte.filter((a) => gruppoAttivita(a) === 'scadute').length} scadute`}
        azioni={<Pulsante variante="primario" icona={<Plus />} onClick={() => crea.attivita()}>Nuova attività</Pulsante>}
      />

      <form
        onSubmit={(e) => {
          e.preventDefault()
          aggiungiRapida()
        }}
        className="mb-4 flex items-center gap-2 rounded-xl border border-line bg-surface p-2 shadow-card"
      >
        <Plus className="ml-1.5 size-5 text-fg-3" aria-hidden="true" />
        <input
          value={rapida}
          onChange={(e) => setRapida(e.target.value)}
          placeholder="Scrivi un'attività e premi Invio (es. Ordinare i dischi di zirconia)"
          aria-label="Aggiungi rapidamente un'attività"
          className="h-9 flex-1 bg-transparent text-[0.95rem] text-fg placeholder:text-fg-3 focus:outline-none"
        />
        <Pulsante type="submit" taglia="sm" disabled={!rapida.trim()}>Aggiungi</Pulsante>
      </form>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-3" aria-hidden="true" />
          <CampoTesto value={testo} onChange={(e) => setTesto(e.target.value)} placeholder="Cerca…" className="w-56 pl-8" aria-label="Cerca nelle attività" />
        </div>
        <Selezione value={tipoId} onChange={(e) => setTipoId(e.target.value)} className="w-48" aria-label="Tipo">
          <option value="">Tutti i tipi</option>
          {tipiAttivita.filter((t) => !t.tappa).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </Selezione>
        <Selezione value={utenteId} onChange={(e) => setUtenteId(e.target.value)} className="w-48" aria-label="Assegnate a">
          <option value="">Assegnate a tutti</option>
          {utenti.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
        </Selezione>
      </div>

      <div className="flex flex-col gap-5">
        {GRUPPI.map((g) => {
          const voci = aperte.filter((a) => gruppoAttivita(a) === g.id)
          if (!voci.length) return null
          return (
            <section key={g.id}>
              <h2 className={cx('mb-2 flex items-center gap-2 text-[0.82rem] font-semibold tracking-wide uppercase', g.classe)}>
                {g.nome} <span className="tabular rounded-full bg-surface-3 px-1.5 text-[0.75rem] text-fg-2">{voci.length}</span>
              </h2>
              <ul className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
                {voci.map((a) => <RigaAttivita key={a.id} s={s} a={a} />)}
              </ul>
            </section>
          )
        })}
        {aperte.length === 0 && (
          <div className="rounded-xl border border-line bg-surface"><Vuoto icona={<ListChecks />} titolo="Nessuna attività da fare" /></div>
        )}
        {fatte.length > 0 && (
          <section>
            <button type="button" onClick={() => setMostraFatte((v) => !v)} className="mb-2 flex items-center gap-1.5 text-[0.82rem] font-semibold tracking-wide text-fg-3 uppercase hover:text-fg">
              {mostraFatte ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
              Completate <span className="tabular rounded-full bg-surface-3 px-1.5 text-[0.75rem]">{fatte.length}</span>
            </button>
            {mostraFatte && (
              <ul className="overflow-hidden rounded-xl border border-line bg-surface">
                {fatte.map((a) => <RigaAttivita key={a.id} s={s} a={a} />)}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  )
}

function RigaAttivita({ s, a }: { s: Stato; a: TAttivita }) {
  const avviso = useAvviso()
  const tipo = tipoAttivitaPerId(a.tipoId)
  const cliente = clienteDi(s, a.clienteId)
  const contatto = contattoDi(s, a.contattoId)
  const lav = lavorazioneDi(s, a.lavorazioneId)
  const fatta = a.stato === 'completata'
  const scaduta = !fatta && gruppoAttivita(a) === 'scadute'
  return (
    <li className="flex items-start gap-3 border-b border-line px-4 py-3 last:border-0 hover:bg-surface-2">
      <span className="pt-0.5">
        <Spunta
          fatto={fatta}
          etichetta={`${fatta ? 'Riapri' : 'Completa'}: ${a.titolo}`}
          onCambia={(v) => {
            azioni.completaAttivita(a.id, v)
            if (v) avviso({ tipo: 'successo', testo: 'Attività completata', annulla: () => azioni.completaAttivita(a.id, false) })
          }}
        />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cx('text-[0.95rem] text-fg', fatta && 'text-fg-3 line-through')}>{a.titolo}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.82rem] text-fg-3">
          <Pillola tono={tipo.tono} className="h-5 text-[0.75rem]">{tipo.nome}</Pillola>
          {cliente && <Link to={`/clienti/${cliente.id}`} className="hover:text-fg hover:underline">{cliente.nome}{contatto && ` · ${nomeContatto(contatto, true)}`}</Link>}
          {lav && <Link to={`/lavorazioni/${lav.id}`} className="font-medium text-accent-soft-fg hover:underline">{lav.codice}</Link>}
          {a.assegnataA && a.assegnataA !== s.utenteId && <span>· per {utentePerId(a.assegnataA).nome}</span>}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <IconaPriorita prioritaId={a.prioritaId} conTesto />
        {a.scadenza && (
          <span className={cx('tabular text-[0.84rem]', scaduta ? 'font-semibold text-red-600 dark:text-red-400' : 'text-fg-2')}>
            {fatta && a.completataIl ? `Fatta ${fmt(a.completataIl, "d MMM 'alle' HH:mm")}` : `${maiuscolaIniziale(fmt(a.scadenza, 'EEE d MMM'))}${a.ora ? ` · ${a.ora}` : ''}`}
          </span>
        )}
        {scaduta && <span className="text-[0.76rem] font-medium text-red-600 dark:text-red-400">Scaduta il {dataBreve(a.scadenza!)}</span>}
      </div>
    </li>
  )
}
