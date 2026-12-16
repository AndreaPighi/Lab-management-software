import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import {
  ArrowLeft,
  CalendarClock,
  Check,
  ChevronDown,
  Copy,
  FileText,
  Image,
  Box,
  ListChecks,
  MessageCircle,
  MoreHorizontal,
  PauseCircle,
  Pencil,
  Phone,
  Paperclip,
  Printer,
  RotateCcw,
  Trash2,
  Truck,
  Upload,
  Info,
  Building2,
  History,
  PackageCheck,
} from 'lucide-react'
import { azioni, leggi, useStato, type Stato } from '../../api/mock/store'
import { laboratoriEsterni, motiviRifacimento, stati } from '../../api/mock/dati-demo'
import {
  clienteDi,
  contattoDi,
  descriviVoce,
  faseDi,
  lavorazioneDi,
  nomeContatto,
  riassuntoLavorazione,
  statoPerId,
  tipoAttivitaPerId,
  tipologiaPerId,
  totaleLavorazione,
  utentePerId,
} from '../../api/selettori'
import type { Comunicazione, Lavorazione } from '../../api/types'
import { useAvviso } from '../../components/avvisi'
import { Dialogo, Menu, SeparatoreMenu, TitoloMenu, VoceMenu } from '../../components/dialogo'
import { AreaTesto, Campo, CampoTesto, Pulsante, Puntino, Scheda, Segmenti, Selezione, Spunta, Suggerimento, Vuoto } from '../../components/ui'
import { dataBreve, dataEstesa, descriviScadenza, fmt, giorniLavorativiA, maiuscolaIniziale, traGiorni } from '../../lib/dates'
import { cx, plurale, prezzo } from '../../lib/format'
import { useCreazione } from '../layout/creazione'
import { ChipScadenza, IconaPriorita, PillolaStato } from './componenti'
import { SchemaArcata } from './SchemaArcata'
import { AnteprimaCedolini } from './Cedolino'
import { usePermesso } from '../../lib/sessione'

const PERCORSO = ['s-ricevuta', 's-lavorazione', 's-prova', 's-pronta', 's-consegnata']

export function SchedaLavorazione() {
  const { id } = useParams()
  const s = useStato()
  const l = lavorazioneDi(s, id)
  if (!l) {
    return (
      <div className="p-10">
        <Vuoto titolo="Lavorazione non trovata" azione={<Link to="/lavorazioni" className="text-accent-soft-fg underline">Torna alle lavorazioni</Link>} />
      </div>
    )
  }
  return <Dettaglio s={s} l={l} />
}

function Dettaglio({ s, l }: { s: Stato; l: Lavorazione }) {
  const avviso = useAvviso()
  const crea = useCreazione()
  const [dialogo, setDialogo] = useState<'consegna' | 'sospendi' | 'rifacimento' | 'esterno' | 'comunicazione' | 'cedolino' | null>(null)
  const vedePrezzi = usePermesso('prezzi')
  const puoEliminare = usePermesso('eliminazioni')
  const cliente = clienteDi(s, l.clienteId)!
  const dentista = contattoDi(s, l.prescrittoreId)
  const paziente = s.pazienti.find((p) => p.id === l.pazienteId)
  const fase = faseDi(l)
  const originale = lavorazioneDi(s, l.rifacimentoDi)
  const rifacimenti = s.lavorazioni.filter((x) => x.rifacimentoDi === l.id)

  const cambia = (statoId: string, nota?: string) => {
    const prima = leggi()
    azioni.cambiaStato(l.id, statoId, nota)
    avviso({ tipo: 'successo', testo: `Stato cambiato in “${statoPerId(statoId).nome}”`, annulla: () => azioni.ripristina(prima) })
  }

  const prossima =
    fase === 'da_iniziare' ? { stato: 's-lavorazione', testo: 'Inizia lavorazione', icona: <Check /> }
    : fase === 'in_corso' ? { stato: 's-pronta', testo: 'Segna come pronta', icona: <PackageCheck /> }
    : fase === 'in_prova' ? { stato: 's-lavorazione', testo: 'Rientrata dalla prova', icona: <RotateCcw /> }
    : fase === 'esterna' ? { stato: 's-lavorazione', testo: 'Rientrata dal lab. esterno', icona: <RotateCcw /> }
    : fase === 'pronta' ? { stato: 's-consegnata', testo: 'Segna come consegnata', icona: <Truck /> }
    : fase === 'sospesa' ? { stato: 's-lavorazione', testo: 'Riprendi lavorazione', icona: <RotateCcw /> }
    : null

  const nonImplementata = () => avviso({ tipo: 'info', testo: 'Nel prototipo questa funzione non è ancora attiva' })

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-6">
      <Link to="/lavorazioni" className="mb-3 inline-flex items-center gap-1.5 text-[0.88rem] font-medium text-fg-3 hover:text-fg">
        <ArrowLeft className="size-4" /> Lavorazioni
      </Link>

      {/* Intestazione */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className="tabular text-[0.95rem] font-semibold text-fg-3">{l.codice}</span>
            <PillolaStato statoId={l.statoId} />
            <IconaPriorita prioritaId={l.prioritaId} conTesto />
            {originale && (
              <Link to={`/lavorazioni/${originale.id}`} className="inline-flex h-6 items-center rounded-full bg-orange-50 px-2.5 text-[0.8rem] font-medium text-orange-800 ring-1 ring-orange-200 ring-inset hover:underline dark:bg-orange-400/12 dark:text-orange-300 dark:ring-orange-400/25">
                Rifacimento di {originale.codice} · {l.motivoRifacimento}
              </Link>
            )}
          </div>
          <h1 className="text-[1.55rem] leading-tight font-semibold tracking-[-0.01em] text-fg">{riassuntoLavorazione(l)}</h1>
          <p className="mt-1 text-fg-2">
            {paziente ? `${paziente.nome} ${paziente.cognome}` : 'Paziente non indicato'}
            {paziente?.sesso && ` · ${paziente.sesso}`}
            {l.etaPaziente && ` · ${l.etaPaziente} anni`}
            <span className="text-fg-3"> · {cliente.nome}{dentista && ` · ${nomeContatto(dentista)}`}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Menu
            innesco={<Pulsante icona={<ChevronDown />} className="flex-row-reverse">Cambia stato</Pulsante>}
          >
            <TitoloMenu>Sposta in</TitoloMenu>
            {stati.map((st) => (
              <VoceMenu key={st.id} icona={<Puntino tono={st.tono} />} onSeleziona={() => (st.id === 's-sospesa' ? setDialogo('sospendi') : st.id === 's-esterno' ? setDialogo('esterno') : cambia(st.id))} disabilitata={st.id === l.statoId}>
                {st.nome}
              </VoceMenu>
            ))}
          </Menu>
          {(fase === 'pronta' || fase === 'consegnata') && (
            <Pulsante icona={<Printer />} onClick={() => setDialogo('cedolino')}>Cedolino</Pulsante>
          )}
          {prossima && (
            <Pulsante variante="primario" icona={prossima.icona} onClick={() => cambia(prossima.stato)}>
              {prossima.testo}
            </Pulsante>
          )}
          <Menu innesco={<Pulsante aria-label="Altre azioni" className="w-9 px-0"><MoreHorizontal /></Pulsante>}>
            <VoceMenu icona={<Pencil />} onSeleziona={nonImplementata}>Modifica</VoceMenu>
            <VoceMenu icona={<CalendarClock />} onSeleziona={() => setDialogo('consegna')}>Sposta la consegna</VoceMenu>
            <VoceMenu icona={<ListChecks />} onSeleziona={() => crea.attivita({ lavorazioneId: l.id })}>Aggiungi attività</VoceMenu>
            <VoceMenu icona={<Phone />} onSeleziona={() => setDialogo('comunicazione')}>Registra comunicazione</VoceMenu>
            <SeparatoreMenu />
            <VoceMenu icona={<RotateCcw />} onSeleziona={() => setDialogo('rifacimento')}>Crea rifacimento</VoceMenu>
            <VoceMenu icona={<Building2 />} onSeleziona={() => setDialogo('esterno')}>Affida a laboratorio esterno</VoceMenu>
            <VoceMenu icona={<PauseCircle />} onSeleziona={() => setDialogo('sospendi')}>Sospendi</VoceMenu>
            <VoceMenu icona={<Copy />} onSeleziona={nonImplementata}>Duplica</VoceMenu>
            <VoceMenu icona={<Printer />} onSeleziona={() => setDialogo('cedolino')}>Stampa cedolino</VoceMenu>
            {puoEliminare && (
              <>
                <SeparatoreMenu />
                <VoceMenu icona={<Trash2 />} pericolo onSeleziona={nonImplementata}>Elimina…</VoceMenu>
              </>
            )}
          </Menu>
        </div>
      </div>

      <Percorso l={l} />

      {fase === 'sospesa' && l.sospensione && (
        <div className="mb-5">
          <Suggerimento icona={<PauseCircle />}>
            <span className="font-semibold">Sospesa:</span> {l.sospensione.motivo}. Promemoria per sollecitare: {dataBreve(l.sospensione.sollecitareIl)}.
          </Suggerimento>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Scheda titolo="Lavoro da eseguire" corpo="p-0" azioni={vedePrezzi && <span className="tabular pr-1 text-[0.95rem] font-semibold text-fg">{prezzo(totaleLavorazione(l))}</span>}>
            <table className="w-full text-left text-[0.92rem]">
              <thead className="border-b border-line text-[0.8rem] text-fg-3">
                <tr>
                  <th className="px-4 py-2 font-medium">Voce</th>
                  <th className="px-4 py-2 font-medium">Materiale</th>
                  <th className="px-4 py-2 font-medium">Colore</th>
                  {vedePrezzi && <th className="px-4 py-2 text-right font-medium">Prezzo</th>}
                </tr>
              </thead>
              <tbody>
                {l.voci.map((v) => (
                  <tr key={v.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-fg">{tipologiaPerId(v.tipologiaId).nome}</p>
                      <p className="text-[0.82rem] text-fg-3">{descriviVoce(v).split(' · ')[1] ?? ''}{v.quantita > 1 && ` · ${v.quantita} elementi`}</p>
                    </td>
                    <td className="px-4 py-2.5 text-fg-2">{v.materiale ?? '—'}</td>
                    <td className="px-4 py-2.5 text-fg-2">{v.colore ?? '—'}</td>
                    {vedePrezzi && <td className="tabular px-4 py-2.5 text-right text-fg-2">{prezzo(v.prezzoCent)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            {l.voci.some((v) => v.elementi.length) && (
              <div className="border-t border-line px-4 py-2">
                <SchemaArcata selezionati={l.voci.flatMap((v) => v.elementi)} solaLettura compatto />
              </div>
            )}
          </Scheda>

          <div className="grid gap-5 md:grid-cols-2">
            <Scheda titolo="Descrizione e note">
              {l.descrizione ? <p className="leading-relaxed whitespace-pre-line text-fg-2">{l.descrizione}</p> : <p className="text-fg-3">Nessuna nota.</p>}
            </Scheda>
            <Scheda titolo="Materiale ricevuto" corpo="p-2">
              {l.materiale.length === 0 ? (
                <p className="p-2 text-fg-3">Nessun materiale registrato.</p>
              ) : (
                <ul>
                  {l.materiale.map((m) => (
                    <li key={m.voce} className="flex items-center gap-3 rounded-lg px-2 py-2">
                      <span className="flex-1 text-[0.92rem] text-fg">{m.voce}</span>
                      {m.daRestituire ? (
                        <span className={cx('text-[0.8rem] font-medium', m.restituito ? 'text-green-700 dark:text-green-400' : 'text-amber-700 dark:text-amber-400')}>
                          {m.restituito ? 'Restituito' : 'Da restituire'}
                        </span>
                      ) : (
                        <span className="text-[0.8rem] text-fg-3">Resta in laboratorio</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Scheda>
          </div>

          <Scheda titolo="Allegati" icona={<Paperclip />} azioni={<Pulsante taglia="sm" variante="fantasma" icona={<Upload />} onClick={nonImplementata}>Aggiungi file</Pulsante>}>
            {l.allegati.length === 0 ? (
              <div className="rounded-lg border border-dashed border-line-strong px-4 py-6 text-center text-[0.88rem] text-fg-3">
                Trascina qui foto, PDF o scansioni. Il gestionale ne conserva una copia, inclusa nei backup.
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {l.allegati.map((a) => (
                  <button key={a.id} type="button" onClick={nonImplementata} className="flex items-center gap-3 rounded-lg border border-line p-2.5 text-left hover:bg-surface-2">
                    <span className="flex size-10 items-center justify-center rounded-lg bg-surface-3 text-fg-3 [&_svg]:size-5">
                      {a.tipo === 'immagine' ? <Image /> : a.tipo === 'scansione' ? <Box /> : <FileText />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[0.88rem] font-medium text-fg">{a.nome}</span>
                      <span className="block text-[0.78rem] text-fg-3">{(a.dimensione / 1_000_000).toLocaleString('it-IT', { maximumFractionDigits: 1 })} MB</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </Scheda>

          <Comunicazioni s={s} elenco={s.comunicazioni.filter((c) => c.lavorazioneId === l.id)} onNuova={() => setDialogo('comunicazione')} />
        </div>

        {/* Colonna laterale */}
        <div className="flex flex-col gap-5">
          <Consegna l={l} onSposta={() => setDialogo('consegna')} />

          <Scheda titolo="Cliente">
            <Link to={`/clienti/${cliente.id}`} className="font-semibold text-fg hover:text-accent-soft-fg">{cliente.nome}</Link>
            <p className="text-[0.86rem] text-fg-3">{cliente.via}, {cliente.citta}</p>
            {dentista && (
              <div className="mt-3 flex items-center gap-2 border-t border-line pt-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[0.8rem] text-fg-3">Prescritta da</p>
                  <p className="truncate font-medium text-fg">{nomeContatto(dentista)}</p>
                </div>
                <BottoniContatto telefono={dentista.telefono} />
              </div>
            )}
            {cliente.daRicordare && (
              <div className="mt-3">
                <Suggerimento icona={<Info />}>{cliente.daRicordare}</Suggerimento>
              </div>
            )}
          </Scheda>

          {l.esterno && (
            <Scheda titolo="Laboratorio esterno" icona={<Building2 />}>
              <p className="font-medium text-fg">{l.esterno.laboratorio}</p>
              <dl className="mt-2 grid grid-cols-2 gap-2 text-[0.86rem]">
                <div><dt className="text-fg-3">Inviata il</dt><dd className="text-fg">{dataBreve(l.esterno.inviataIl)}</dd></div>
                <div><dt className="text-fg-3">Rientro previsto</dt><dd className="font-semibold text-fg">{dataBreve(l.esterno.rientroPrevisto)}</dd></div>
              </dl>
            </Scheda>
          )}

          <AttivitaCollegate s={s} l={l} />

          {rifacimenti.length > 0 && (
            <Scheda titolo="Rifacimenti" corpo="p-2">
              {rifacimenti.map((r) => (
                <Link key={r.id} to={`/lavorazioni/${r.id}`} className="flex items-center justify-between rounded-lg px-2 py-2 hover:bg-surface-2">
                  <span className="text-[0.9rem] font-medium text-fg">{r.codice} · {r.motivoRifacimento}</span>
                  <PillolaStato statoId={r.statoId} />
                </Link>
              ))}
            </Scheda>
          )}

          <Storico l={l} />
        </div>
      </div>

      <DialogoConsegna aperto={dialogo === 'consegna'} l={l} onChiudi={() => setDialogo(null)} />
      <AnteprimaCedolini aperto={dialogo === 'cedolino'} s={s} lavorazioni={[l]} onChiudi={() => setDialogo(null)} />
      <DialogoSospendi aperto={dialogo === 'sospendi'} l={l} onChiudi={() => setDialogo(null)} />
      <DialogoEsterno aperto={dialogo === 'esterno'} l={l} onChiudi={() => setDialogo(null)} />
      <DialogoRifacimento aperto={dialogo === 'rifacimento'} l={l} onChiudi={() => setDialogo(null)} />
      <DialogoComunicazione aperto={dialogo === 'comunicazione'} clienteId={l.clienteId} contattoId={l.prescrittoreId} lavorazioneId={l.id} onChiudi={() => setDialogo(null)} />
    </div>
  )
}

/* ------------------------------------------------------------------ Percorso degli stati */

function Percorso({ l }: { l: Lavorazione }) {
  const raggiunti = new Set(l.storico.map((c) => c.aStatoId))
  const fase = faseDi(l)
  const attuale = PERCORSO.indexOf(l.statoId)
  return (
    <ol className="mb-5 flex overflow-x-auto rounded-xl border border-line bg-surface p-1.5 shadow-card" aria-label="Avanzamento">
      {PERCORSO.map((id, i) => {
        const st = statoPerId(id)
        const corrente = l.statoId === id
        const fatto = !corrente && (raggiunti.has(id) && (attuale === -1 || i < attuale || fase === 'consegnata'))
        const quando = [...l.storico].reverse().find((c) => c.aStatoId === id)?.quando
        return (
          <li key={id} className={cx('flex min-w-36 flex-1 items-center gap-2.5 rounded-lg px-3 py-2', corrente && 'bg-accent-soft')} aria-current={corrente ? 'step' : undefined}>
            <span
              className={cx(
                'flex size-6 shrink-0 items-center justify-center rounded-full text-[0.75rem] font-bold',
                corrente ? 'bg-accent text-accent-fg' : fatto ? 'bg-green-600 text-white' : 'bg-surface-3 text-fg-3',
              )}
            >
              {fatto ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <span className="min-w-0">
              <span className={cx('block truncate text-[0.88rem] font-semibold', corrente ? 'text-accent-soft-fg' : fatto ? 'text-fg' : 'text-fg-3')}>{st.nome}</span>
              <span className="block truncate text-[0.76rem] text-fg-3">{quando ? fmt(quando, 'd MMM, HH:mm') : id === 's-prova' ? 'Se prevista' : '—'}</span>
            </span>
          </li>
        )
      })}
      {['esterna', 'sospesa', 'annullata'].includes(fase) && (
        <li className="flex min-w-44 items-center gap-2.5 rounded-lg bg-accent-soft px-3 py-2" aria-current="step">
          <Puntino tono={statoPerId(l.statoId).tono} className="size-2.5" />
          <span className="text-[0.88rem] font-semibold text-accent-soft-fg">Ora: {statoPerId(l.statoId).nome}</span>
        </li>
      )}
    </ol>
  )
}

/* ------------------------------------------------------------------ Consegna */

function Consegna({ l, onSposta }: { l: Lavorazione; onSposta: () => void }) {
  const chiusa = ['consegnata', 'annullata'].includes(faseDi(l))
  const sc = descriviScadenza(l.consegnaIl, l.consegnaOra)
  return (
    <section className={cx('rounded-xl border p-4 shadow-card', !chiusa && sc.tono === 'ritardo' ? 'border-red-200 bg-red-50/60 dark:border-red-400/30 dark:bg-red-400/[0.06]' : 'border-line bg-surface')}>
      <div className="mb-1 flex items-center justify-between">
        <h2 className="text-[0.95rem] font-semibold text-fg">{chiusa && l.consegnataIl ? 'Consegnata' : 'Consegna'}</h2>
        {!chiusa && <Pulsante taglia="sm" variante="fantasma" icona={<CalendarClock />} onClick={onSposta}>Sposta</Pulsante>}
      </div>
      {chiusa && l.consegnataIl ? (
        <>
          <p className="text-[1.25rem] font-semibold text-fg">{maiuscolaIniziale(fmt(l.consegnataIl, 'EEEE d MMMM'))}</p>
          <p className="text-[0.88rem] text-fg-3">alle {fmt(l.consegnataIl, 'HH:mm')} · prevista per il {dataBreve(l.consegnaIl)}</p>
        </>
      ) : (
        <>
          <p className="text-[1.25rem] font-semibold text-fg">{maiuscolaIniziale(dataEstesa(l.consegnaIl).replace(/ \d{4}$/, ''))}</p>
          <p className="mb-2.5 text-[0.88rem] text-fg-3">{l.consegnaOra ? `entro le ${l.consegnaOra}` : 'in giornata'} · ricevuta il {dataBreve(l.ricevutaIl)}</p>
          {sc.tono === 'normale' ? (
            <p className="text-[0.88rem] text-fg-2">{plurale(giorniLavorativiA(l.consegnaIl), 'giorno lavorativo', 'giorni lavorativi')} da oggi</p>
          ) : (
            <ChipScadenza l={l} />
          )}
        </>
      )}
    </section>
  )
}

function BottoniContatto({ telefono }: { telefono?: string }) {
  if (!telefono) return null
  const numero = telefono.replace(/\s/g, '')
  return (
    <div className="flex gap-1">
      <a href={`tel:${numero}`} aria-label={`Chiama ${telefono}`} title={`Chiama ${telefono}`} className="inline-flex size-9 items-center justify-center rounded-lg text-fg-2 ring-1 ring-line-strong ring-inset hover:bg-surface-2">
        <Phone className="size-4" />
      </a>
      <a href={`https://wa.me/39${numero}`} target="_blank" rel="noreferrer" aria-label="Apri la chat WhatsApp" title="Apri la chat WhatsApp" className="inline-flex size-9 items-center justify-center rounded-lg bg-green-600 text-white hover:bg-green-700">
        <MessageCircle className="size-4" />
      </a>
    </div>
  )
}
export { BottoniContatto }

/* ------------------------------------------------------------------ Storico */

function Storico({ l }: { l: Lavorazione }) {
  return (
    <Scheda titolo="Storico" icona={<History />}>
      <ol className="relative flex flex-col gap-3.5 before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-px before:bg-line">
        {[...l.storico].reverse().map((c, i) => {
          const st = statoPerId(c.aStatoId)
          return (
            <li key={i} className="relative flex gap-3 pl-0">
              <Puntino tono={st.tono} className="relative z-10 mt-1.5 size-[11px] ring-2 ring-surface" />
              <div className="min-w-0">
                <p className="text-[0.9rem] text-fg">
                  {c.daStatoId ? <>Passata a <span className="font-semibold">{st.nome}</span></> : <>Registrata come <span className="font-semibold">{st.nome}</span></>}
                </p>
                {c.nota && <p className="text-[0.84rem] text-fg-2">{c.nota}</p>}
                <p className="text-[0.78rem] text-fg-3">{fmt(c.quando, "EEE d MMM yyyy 'alle' HH:mm")} · {utentePerId(c.utenteId).nome}</p>
              </div>
            </li>
          )
        })}
      </ol>
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Attività collegate */

function AttivitaCollegate({ s, l }: { s: Stato; l: Lavorazione }) {
  const crea = useCreazione()
  const elenco = s.attivita.filter((a) => a.lavorazioneId === l.id)
  return (
    <Scheda titolo="Attività" icona={<ListChecks />} corpo="p-2" azioni={<Pulsante taglia="sm" variante="fantasma" onClick={() => crea.attivita({ lavorazioneId: l.id })}>Aggiungi</Pulsante>}>
      {elenco.length === 0 ? (
        <p className="p-2 text-[0.88rem] text-fg-3">Nessuna attività collegata.</p>
      ) : (
        <ul>
          {elenco.map((a) => (
            <li key={a.id} className="flex items-start gap-3 rounded-lg px-2 py-2">
              <Spunta fatto={a.stato === 'completata'} onCambia={(v) => azioni.completaAttivita(a.id, v)} etichetta={a.titolo} />
              <div className="min-w-0">
                <p className={cx('text-[0.9rem] text-fg', a.stato === 'completata' && 'text-fg-3 line-through')}>{a.titolo}</p>
                <p className="text-[0.78rem] text-fg-3">{tipoAttivitaPerId(a.tipoId).nome}{a.scadenza && ` · ${dataBreve(a.scadenza)}`}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Comunicazioni */

const CANALI: Record<Comunicazione['canale'], { nome: string; icona: ReactNode }> = {
  telefono: { nome: 'Telefonata', icona: <Phone /> },
  whatsapp: { nome: 'WhatsApp', icona: <MessageCircle /> },
  email: { nome: 'Email', icona: <FileText /> },
  persona: { nome: 'Di persona', icona: <Building2 /> },
}

export function Comunicazioni({ s, elenco, onNuova }: { s: Stato; elenco: Comunicazione[]; onNuova: () => void }) {
  return (
    <Scheda titolo="Comunicazioni" icona={<MessageCircle />} corpo="p-2" azioni={<Pulsante taglia="sm" variante="fantasma" icona={<Phone />} onClick={onNuova}>Registra</Pulsante>}>
      {elenco.length === 0 ? (
        <p className="p-2 text-[0.88rem] text-fg-3">Nessuna comunicazione registrata. Annota qui telefonate e messaggi importanti.</p>
      ) : (
        <ul>
          {elenco.map((c) => (
            <li key={c.id} className="flex gap-3 rounded-lg px-2 py-2.5">
              <span className={cx('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full [&_svg]:size-4', c.canale === 'whatsapp' ? 'bg-green-50 text-green-700 dark:bg-green-400/12 dark:text-green-300' : 'bg-surface-3 text-fg-2')}>
                {CANALI[c.canale].icona}
              </span>
              <div className="min-w-0">
                <p className="text-[0.92rem] text-fg">{c.testo}</p>
                <p className="text-[0.78rem] text-fg-3">
                  {CANALI[c.canale].nome} · {nomeContatto(contattoDi(s, c.contattoId)) || clienteDi(s, c.clienteId)?.nome} · {fmt(c.quando, "d MMM 'alle' HH:mm")}
                  {c.lavorazioneId && !elenco.every((x) => x.lavorazioneId === c.lavorazioneId) && ` · ${lavorazioneDi(s, c.lavorazioneId)?.codice}`}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Dialoghi */

function DialogoConsegna({ aperto, l, onChiudi }: { aperto: boolean; l: Lavorazione; onChiudi: () => void }) {
  const avviso = useAvviso()
  const [data, setData] = useState(l.consegnaIl)
  const [ora, setOra] = useState(l.consegnaOra ?? '')
  const [motivo, setMotivo] = useState('')
  return (
    <Dialogo
      aperto={aperto}
      onChiudi={onChiudi}
      titolo="Sposta la consegna"
      descrizione={`Attuale: ${dataBreve(l.consegnaIl)}${l.consegnaOra ? ` entro le ${l.consegnaOra}` : ''}`}
      piede={
        <>
          <Pulsante onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante
            variante="primario"
            onClick={() => {
              const prima = leggi()
              azioni.spostaConsegna(l.id, data, ora || undefined)
              onChiudi()
              avviso({ tipo: 'successo', testo: `Consegna spostata al ${dataBreve(data)}`, annulla: () => azioni.ripristina(prima) })
            }}
          >
            Sposta
          </Pulsante>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex gap-3">
          <Campo etichetta="Nuova data" htmlFor="sc-data"><CampoTesto id="sc-data" type="date" value={data} min={l.ricevutaIl} onChange={(e) => setData(e.target.value)} /></Campo>
          <Campo etichetta="Entro le" htmlFor="sc-ora"><CampoTesto id="sc-ora" type="time" value={ora} onChange={(e) => setOra(e.target.value)} className="w-28" /></Campo>
        </div>
        <Campo etichetta="Motivo (facoltativo)" htmlFor="sc-motivo" aiuto="Resta nello storico della lavorazione.">
          <CampoTesto id="sc-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="es. richiesto dal dentista" />
        </Campo>
      </div>
    </Dialogo>
  )
}

function DialogoSospendi({ aperto, l, onChiudi }: { aperto: boolean; l: Lavorazione; onChiudi: () => void }) {
  const avviso = useAvviso()
  const [motivo, setMotivo] = useState('')
  const [data, setData] = useState(traGiorni(2))
  return (
    <Dialogo
      aperto={aperto}
      onChiudi={onChiudi}
      titolo="Sospendi la lavorazione"
      descrizione="Alla data indicata comparirà un'attività per sollecitare."
      piede={
        <>
          <Pulsante onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante
            variante="primario"
            disabled={!motivo.trim()}
            onClick={() => {
              azioni.cambiaStato(l.id, 's-sospesa', motivo)
              azioni.aggiungiAttivita({ tipoId: 'ta-sollecito', titolo: `Sollecitare: ${motivo}`, scadenza: data, clienteId: l.clienteId, contattoId: l.prescrittoreId, lavorazioneId: l.id, prioritaId: 'p-normale', stato: 'da_fare' })
              onChiudi()
              avviso({ tipo: 'successo', testo: 'Lavorazione sospesa, promemoria creato' })
            }}
          >
            Sospendi
          </Pulsante>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Campo etichetta="Motivo" obbligatorio htmlFor="so-motivo">
          <CampoTesto id="so-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="es. in attesa di nuova impronta" autoFocus />
        </Campo>
        <Campo etichetta="Sollecitare il" htmlFor="so-data"><CampoTesto id="so-data" type="date" value={data} onChange={(e) => setData(e.target.value)} /></Campo>
      </div>
    </Dialogo>
  )
}

function DialogoEsterno({ aperto, l, onChiudi }: { aperto: boolean; l: Lavorazione; onChiudi: () => void }) {
  const avviso = useAvviso()
  const [lab, setLab] = useState(laboratoriEsterni[0])
  const [rientro, setRientro] = useState(traGiorni(5))
  const stretto = rientro >= l.consegnaIl
  return (
    <Dialogo
      aperto={aperto}
      onChiudi={onChiudi}
      titolo="Affida a un laboratorio esterno"
      piede={
        <>
          <Pulsante onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante variante="primario" onClick={() => { azioni.cambiaStato(l.id, 's-esterno', `Inviata a ${lab}`); onChiudi(); avviso({ tipo: 'successo', testo: `Affidata a ${lab}` }) }}>Conferma</Pulsante>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Campo etichetta="Laboratorio" htmlFor="es-lab">
          <Selezione id="es-lab" value={lab} onChange={(e) => setLab(e.target.value)}>{laboratoriEsterni.map((x) => <option key={x}>{x}</option>)}</Selezione>
        </Campo>
        <Campo etichetta="Rientro previsto" htmlFor="es-rientro"><CampoTesto id="es-rientro" type="date" value={rientro} onChange={(e) => setRientro(e.target.value)} /></Campo>
        {stretto && <Suggerimento tono="red" icona={<Info />}>Il rientro previsto non lascia margine prima della consegna al dentista ({dataBreve(l.consegnaIl)}).</Suggerimento>}
      </div>
    </Dialogo>
  )
}

function DialogoRifacimento({ aperto, l, onChiudi }: { aperto: boolean; l: Lavorazione; onChiudi: () => void }) {
  const avviso = useAvviso()
  const [motivo, setMotivo] = useState(motiviRifacimento[0])
  const [gratuito, setGratuito] = useState<'si' | 'no'>('si')
  return (
    <Dialogo
      aperto={aperto}
      onChiudi={onChiudi}
      titolo="Crea rifacimento"
      descrizione={`Nuova lavorazione collegata a ${l.codice}, con gli stessi dati.`}
      piede={
        <>
          <Pulsante onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante
            variante="primario"
            onClick={() => {
              const nuova = azioni.aggiungiLavorazione({
                ...l,
                ricevutaIl: traGiorni(0),
                consegnaIl: traGiorni(5),
                consegnaOra: undefined,
                statoId: 's-ricevuta',
                voci: l.voci.map((v) => ({ ...v, prezzoCent: gratuito === 'si' ? 0 : v.prezzoCent })),
                rifacimentoDi: l.id,
                motivoRifacimento: motivo,
                consegnataIl: undefined,
                esterno: undefined,
                sospensione: undefined,
                allegati: [],
              })
              onChiudi()
              avviso({ tipo: 'successo', testo: `Rifacimento ${nuova.codice} creato` })
            }}
          >
            Crea rifacimento
          </Pulsante>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Campo etichetta="Motivo" htmlFor="rf-motivo">
          <Selezione id="rf-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)}>{motiviRifacimento.map((m) => <option key={m}>{m}</option>)}</Selezione>
        </Campo>
        <Campo etichetta="Prezzo">
          <Segmenti nome="Prezzo del rifacimento" valore={gratuito} onCambia={setGratuito} opzioni={[{ valore: 'si', etichetta: 'Gratuito' }, { valore: 'no', etichetta: 'Come l’originale' }]} />
        </Campo>
      </div>
    </Dialogo>
  )
}

export function DialogoComunicazione({
  aperto,
  clienteId,
  contattoId,
  lavorazioneId,
  onChiudi,
}: {
  aperto: boolean
  clienteId: string
  contattoId?: string
  lavorazioneId?: string
  onChiudi: () => void
}) {
  const avviso = useAvviso()
  const s = useStato()
  const [canale, setCanale] = useState<Comunicazione['canale']>('telefono')
  const [testo, setTesto] = useState('')
  const [chi, setChi] = useState(contattoId ?? '')
  return (
    <Dialogo
      aperto={aperto}
      onChiudi={onChiudi}
      titolo="Registra una comunicazione"
      descrizione="Una riga basta: resta nello storico del cliente e della lavorazione."
      piede={
        <>
          <Pulsante onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante
            variante="primario"
            disabled={!testo.trim()}
            onClick={() => {
              azioni.registraComunicazione({ clienteId, contattoId: chi || undefined, lavorazioneId, canale, testo: testo.trim() })
              setTesto('')
              onChiudi()
              avviso({ tipo: 'successo', testo: 'Comunicazione registrata' })
            }}
          >
            Registra
          </Pulsante>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Segmenti nome="Canale" valore={canale} onCambia={setCanale} opzioni={(Object.keys(CANALI) as Comunicazione['canale'][]).map((c) => ({ valore: c, etichetta: CANALI[c].nome }))} />
        <Campo etichetta="Con chi" htmlFor="co-chi">
          <Selezione id="co-chi" value={chi} onChange={(e) => setChi(e.target.value)}>
            <option value="">Lo studio</option>
            {s.contatti.filter((k) => k.clienteId === clienteId).map((k) => <option key={k.id} value={k.id}>{k.ruolo === 'dentista' ? nomeContatto(k) : `${k.nome} ${k.cognome}`}</option>)}
          </Selezione>
        </Campo>
        <Campo etichetta="Cosa è stato detto" htmlFor="co-testo">
          <AreaTesto id="co-testo" value={testo} onChange={(e) => setTesto(e.target.value)} autoFocus placeholder="es. chiede di anticipare la consegna a giovedì" />
        </Campo>
      </div>
    </Dialogo>
  )
}

