import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Building2, Plus, Search, UserRound } from 'lucide-react'
import { useStato } from '../../api/mock/store'
import { eAperta, eInRitardo, faseDi } from '../../api/selettori'
import { Avatar, CampoTesto, IntestazionePagina, Pillola, Pulsante, Segmenti, Vuoto } from '../../components/ui'
import { dataBreve } from '../../lib/dates'
import { contiene, cx, plurale } from '../../lib/format'
import { useAvviso } from '../../components/avvisi'

export function Clienti() {
  const s = useStato()
  const avviso = useAvviso()
  const [testo, setTesto] = useState('')
  const [stato, setStato] = useState<'attivi' | 'inattivi' | 'tutti'>('attivi')

  const elenco = useMemo(
    () =>
      s.clienti
        .filter((c) => (stato === 'tutti' ? true : stato === 'attivi' ? c.stato === 'attivo' : c.stato === 'inattivo'))
        .filter(
          (c) =>
            !testo ||
            contiene(c.nome, testo) ||
            contiene(c.citta, testo) ||
            s.contatti.some((k) => k.clienteId === c.id && contiene(`${k.nome} ${k.cognome}`, testo)),
        )
        .map((c) => {
          const lav = s.lavorazioni.filter((l) => l.clienteId === c.id)
          const ultima = [...lav].sort((a, b) => b.ricevutaIl.localeCompare(a.ricevutaIl))[0]
          return {
            c,
            dentisti: s.contatti.filter((k) => k.clienteId === c.id && k.ruolo === 'dentista'),
            aperte: lav.filter(eAperta).length,
            ritardo: lav.filter((l) => eInRitardo(l)).length,
            consegnate: lav.filter((l) => faseDi(l) === 'consegnata').length,
            ultima,
          }
        })
        .sort((a, b) => b.aperte - a.aperte || a.c.nome.localeCompare(b.c.nome)),
    [s, testo, stato],
  )

  return (
    <div className="mx-auto max-w-[1280px] px-6 py-6">
      <IntestazionePagina
        titolo="Clienti"
        sottotitolo={`${s.clienti.filter((c) => c.stato === 'attivo').length} attivi · studi dentistici e privati`}
        azioni={<Pulsante variante="primario" icona={<Plus />} onClick={() => avviso({ tipo: 'info', testo: 'Nel prototipo questa funzione non è ancora attiva' })}>Nuovo cliente</Pulsante>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-3" aria-hidden="true" />
          <CampoTesto value={testo} onChange={(e) => setTesto(e.target.value)} placeholder="Cerca studio, città o dentista…" className="w-72 pl-8" aria-label="Cerca clienti" />
        </div>
        <Segmenti nome="Stato" valore={stato} onCambia={setStato} opzioni={[{ valore: 'attivi', etichetta: 'Attivi' }, { valore: 'inattivi', etichetta: 'Inattivi' }, { valore: 'tutti', etichetta: 'Tutti' }]} />
      </div>

      {elenco.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface"><Vuoto icona={<Search />} titolo="Nessun cliente trovato" /></div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {elenco.map(({ c, dentisti, aperte, ritardo, consegnate, ultima }) => (
            <Link
              key={c.id}
              to={`/clienti/${c.id}`}
              className={cx('group flex flex-col rounded-xl border border-line bg-surface p-4 shadow-card transition-colors hover:border-line-strong', c.stato === 'inattivo' && 'opacity-70')}
            >
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-fg-2 [&_svg]:size-5">
                  {c.tipo === 'studio' ? <Building2 /> : <UserRound />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-fg group-hover:text-accent-soft-fg">{c.nome}</p>
                  <p className="truncate text-[0.86rem] text-fg-3">{c.citta} ({c.provincia}){c.tipo === 'privato' && ' · privato'}</p>
                </div>
                {c.stato === 'inattivo' && <Pillola tono="gray">Inattivo</Pillola>}
                {c.etichette.filter((e) => e !== 'Privato').map((e) => <Pillola key={e} tono="sky" puntino={false}>{e}</Pillola>)}
              </div>
              {dentisti.length > 0 && (
                <div className="mt-3 flex items-center gap-2">
                  <div className="flex -space-x-1.5">
                    {dentisti.slice(0, 4).map((k) => <Avatar key={k.id} nome={`${k.nome} ${k.cognome}`} tono="slate" taglia="sm" />)}
                  </div>
                  <span className="truncate text-[0.84rem] text-fg-2">{plurale(dentisti.length, 'dentista', 'dentisti')}: {dentisti.map((k) => k.cognome).join(', ')}</span>
                </div>
              )}
              <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-[0.8rem]">
                <div>
                  <dt className="text-fg-3">Aperte</dt>
                  <dd className="tabular text-[1.05rem] font-semibold text-fg">{aperte}{ritardo > 0 && <span className="ml-1 text-[0.78rem] font-semibold text-red-600 dark:text-red-400">({ritardo} in ritardo)</span>}</dd>
                </div>
                <div>
                  <dt className="text-fg-3">Consegnate</dt>
                  <dd className="tabular text-[1.05rem] font-semibold text-fg">{consegnate}</dd>
                </div>
                <div>
                  <dt className="text-fg-3">Ultimo lavoro</dt>
                  <dd className="tabular text-[0.9rem] font-medium text-fg-2">{ultima ? dataBreve(ultima.ricevutaIl) : '—'}</dd>
                </div>
              </dl>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
