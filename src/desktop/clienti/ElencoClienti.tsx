import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { FileSpreadsheet, Phone, Plus, Search, Users } from 'lucide-react'
import { api, type ClienteInElenco } from '../../api/desktop'
import { CampoTesto, IntestazionePagina, Monogramma, Pulsante, Segmenti, Selezione, Vuoto } from '../../components/ui'
import { contiene, cx, plurale } from '../../lib/format'
import { usePermesso } from '../../lib/sessione'
import { useEsporta } from '../esportazioni'
import { useRisorsa } from '../useRisorsa'
import { DialogoCliente } from './dialoghi'

type Tipo = 'tutti' | 'studio' | 'privato'

/** Elenco dei clienti: ricerca istantanea per nome, città, dentista, telefono o etichetta. */
export function ElencoClienti() {
  const naviga = useNavigate()
  const { dati: clienti, errore } = useRisorsa(() => api.clienti(), [])
  const [testo, setTesto] = useState('')
  const [tipo, setTipo] = useState<Tipo>('tutti')
  const [archiviati, setArchiviati] = useState(false)
  const [etichetta, setEtichetta] = useState('')
  const [nuovo, setNuovo] = useState(false)
  const esportazione = usePermesso('riepiloghi')
  const { esporta, inCorso } = useEsporta()

  const etichette = useMemo(() => [...new Set((clienti ?? []).flatMap((c) => c.etichette))].sort((a, b) => a.localeCompare(b, 'it')), [clienti])
  const attivi = (clienti ?? []).filter((c) => !c.archiviato)
  const quantiArchiviati = (clienti ?? []).length - attivi.length

  const elenco = useMemo(
    () =>
      (clienti ?? []).filter(
        (c) =>
          c.archiviato === archiviati &&
          (tipo === 'tutti' || c.tipo === tipo) &&
          (!etichetta || c.etichette.includes(etichetta)) &&
          (!testo ||
            contiene(c.nome, testo) ||
            contiene(c.citta, testo) ||
            contiene(c.telefono.replace(/\s/g, ''), testo.replace(/\s/g, '')) ||
            c.dentisti.some((d) => contiene(d, testo)) ||
            c.etichette.some((e) => contiene(e, testo))),
      ),
    [clienti, testo, tipo, archiviati, etichetta],
  )

  const nessunCliente = clienti !== null && clienti.length === 0

  return (
    <div className="mx-auto max-w-[1280px] px-6 py-6">
      <IntestazionePagina
        titolo="Clienti"
        sottotitolo={!clienti ? 'Caricamento…' : attivi.length ? `${plurale(attivi.length, 'cliente', 'clienti')} · studi dentistici e privati` : 'Studi dentistici e privati'}
        azioni={<Pulsante variante="primario" icona={<Plus />} onClick={() => setNuovo(true)}>Nuovo cliente</Pulsante>}
      />

      {errore && <p className="mb-4 text-danger">{errore}</p>}

      {nessunCliente ? (
        <div className="rounded-2xl border border-line bg-surface shadow-card">
          <Vuoto
            icona={<Users />}
            titolo="Nessun cliente ancora"
            testo="Inizia dagli studi con cui lavori più spesso. Dentisti e pazienti si aggiungono poi dalla scheda di ogni studio."
            azione={<Pulsante variante="primario" icona={<Plus />} onClick={() => setNuovo(true)}>Aggiungi il primo cliente</Pulsante>}
          />
        </div>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-3" aria-hidden="true" />
              <CampoTesto
                value={testo}
                onChange={(e) => setTesto(e.target.value)}
                placeholder="Cerca nome, città, dentista, telefono…"
                className="w-80 pl-8"
                aria-label="Cerca clienti"
                autoFocus
              />
            </div>
            <Segmenti nome="Tipo" valore={tipo} onCambia={setTipo} opzioni={[{ valore: 'tutti', etichetta: 'Tutti' }, { valore: 'studio', etichetta: 'Studi' }, { valore: 'privato', etichetta: 'Privati' }]} />
            {etichette.length > 0 && (
              <Selezione value={etichetta} onChange={(e) => setEtichetta(e.target.value)} className="w-48" aria-label="Etichetta">
                <option value="">Tutte le etichette</option>
                {etichette.map((e) => <option key={e} value={e}>{e}</option>)}
              </Selezione>
            )}
            <span className="flex-1" />
            {(quantiArchiviati > 0 || archiviati) && (
              <button type="button" onClick={() => setArchiviati((a) => !a)} className="rounded-lg px-2.5 py-1.5 text-[0.88rem] font-medium text-fg-3 hover:bg-surface-3 hover:text-fg">
                {archiviati ? '← Torna ai clienti attivi' : `Archiviati (${quantiArchiviati})`}
              </button>
            )}
            {esportazione && (
              <Pulsante
                icona={<FileSpreadsheet />}
                disabled={!elenco.length || inCorso}
                onClick={() => void esporta(() => api.esportaClienti(elenco.map((c) => c.id)))}
                title="Esporta in Excel i clienti elencati"
              >
                Excel
              </Pulsante>
            )}
          </div>

          {clienti && elenco.length === 0 ? (
            <div className="rounded-xl border border-line bg-surface">
              <Vuoto icona={<Search />} titolo={archiviati ? 'Nessun cliente archiviato' : 'Nessun cliente trovato'} testo={testo ? 'Prova con meno lettere, o cerca per città o dentista.' : undefined} />
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {elenco.map((c) => <SchedaInElenco key={c.id} c={c} />)}
            </div>
          )}
        </>
      )}

      {nuovo && <DialogoCliente cliente={null} onChiudi={() => setNuovo(false)} onSalvato={(c) => naviga(`/clienti/${c.id}`)} />}
    </div>
  )
}

function SchedaInElenco({ c }: { c: ClienteInElenco }) {
  return (
    <Link
      to={`/clienti/${c.id}`}
      className={cx(
        'group flex flex-col rounded-2xl border border-line bg-surface p-4 shadow-card transition-all hover:-translate-y-px hover:border-line-strong hover:shadow-pop',
        c.archiviato && 'opacity-75',
      )}
    >
      <div className="flex items-start gap-3">
        <Monogramma nome={c.nome} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-fg group-hover:text-accent-soft-fg">{c.nome}</p>
          <p className="truncate text-[0.86rem] text-fg-3">
            {[c.citta && `${c.citta}${c.provincia ? ` (${c.provincia})` : ''}`, c.tipo === 'privato' && 'privato'].filter(Boolean).join(' · ') || '—'}
          </p>
        </div>
      </div>
      {c.etichette.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1">
          {c.etichette.map((e) => <span key={e} className="rounded-md bg-surface-3 px-1.5 py-0.5 text-[0.76rem] text-fg-2">{e}</span>)}
        </div>
      )}
      <div className="mt-auto pt-3">
        <div className="flex items-center gap-3 border-t border-line pt-3 text-[0.84rem] text-fg-2">
          <span className="min-w-0 flex-1 truncate">
            {c.tipo === 'studio'
              ? c.dentisti.length
                ? `${plurale(c.dentisti.length, 'dentista', 'dentisti')}: ${c.dentisti.join(', ')}`
                : 'Nessun dentista inserito'
              : c.pazienti
                ? plurale(c.pazienti, 'paziente', 'pazienti')
                : 'Privato'}
          </span>
          {c.telefono && (
            <span className="tabular inline-flex shrink-0 items-center gap-1 text-fg-3">
              <Phone className="size-3.5" />
              {c.telefono}
            </span>
          )}
        </div>
      </div>
    </Link>
  )
}
