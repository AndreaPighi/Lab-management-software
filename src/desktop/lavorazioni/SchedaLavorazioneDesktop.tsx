import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  Check,
  ChevronDown,
  History,
  Info,
  MessageCircle,
  MoreHorizontal,
  PackageCheck,
  PauseCircle,
  Pencil,
  Phone,
  Printer,
  RotateCcw,
  Trash2,
  Truck,
} from 'lucide-react'
import { api, messaggioErrore, type ElenchiApi, type EventoStorico, type LavorazioneApi, type MaterialeRicevutoApi } from '../../api/desktop'
import { useDesktop } from '../../api/sessione-desktop'
import type { Fase } from '../../api/types'
import { useAvviso } from '../../components/avvisi'
import { Menu, SeparatoreMenu, TitoloMenu, VoceMenu } from '../../components/dialogo'
import { Pulsante, PulsanteIcona, Puntino, Scheda, Suggerimento, Vuoto } from '../../components/ui'
import { SchemaArcata } from '../../features/lavorazioni/SchemaArcata'
import { dataBreve, dataEstesa, fmt, giorniLavorativiA, maiuscolaIniziale } from '../../lib/dates'
import { cx, plurale, prezzo } from '../../lib/format'
import { usePermesso } from '../../lib/sessione'
import { DialogoComunicazione } from '../clienti/dialoghi'
import { Comunicazioni } from '../clienti/SchedaClienteDesktop'
import { apri, indirizzoCompleto, linkWhatsapp, numeroWhatsapp } from '../collegamenti'
import { useRisorsa } from '../useRisorsa'
import { CampiScheda } from '../campi'
import { Allegati } from './Allegati'
import { SchedaAttivita } from '../attivita/componenti'
import { useAttivitaCambiate } from '../attivita/elenchi'
import { AnteprimaCedolino } from './Cedolino'
import { ChipScadenza, IconaPriorita, PillolaStato } from './componenti'
import { DialogoLavorazione } from './DialogoLavorazione'
import { DialogoConsegna, DialogoEliminaLavorazione, DialogoEsterno, DialogoRifacimento, DialogoSospendi, useCambiaStato } from './dialoghi'
import { doveVoce, eChiusa, nomeCompleto, nomeTipologia, prioritaDi, riassunto, statoDellaFase, statoDi, useElenchi } from './elenchi'

type Finestra = 'modifica' | 'consegna' | 'sospendi' | 'esterno' | 'rifacimento' | 'elimina' | 'comunicazione' | 'cedolino'

/** Il percorso tipico di un lavoro; esterno, sospesa e annullata compaiono a parte quando servono. */
const PERCORSO: Fase[] = ['da_iniziare', 'in_corso', 'in_prova', 'pronta', 'consegnata']

/** Il pulsante principale: il passo successivo più probabile. */
const PROSSIMO: Partial<Record<Fase, { fase: Fase; testo: string; icona: ReactNode }>> = {
  da_iniziare: { fase: 'in_corso', testo: 'Inizia lavorazione', icona: <Check /> },
  in_corso: { fase: 'pronta', testo: 'Segna come pronta', icona: <PackageCheck /> },
  in_prova: { fase: 'in_corso', testo: 'Rientrata dalla prova', icona: <RotateCcw /> },
  esterna: { fase: 'in_corso', testo: 'Rientrata dal lab. esterno', icona: <RotateCcw /> },
  pronta: { fase: 'consegnata', testo: 'Segna come consegnata', icona: <Truck /> },
  sospesa: { fase: 'in_corso', testo: 'Riprendi lavorazione', icona: <RotateCcw /> },
}

export function SchedaLavorazioneDesktop() {
  const { id = '' } = useParams()
  const e = useElenchi()
  const naviga = useNavigate()
  const avviso = useAvviso()
  const vedePrezzi = usePermesso('prezzi')
  const puoEliminare = usePermesso('eliminazioni')
  const cambiaStato = useCambiaStato()
  const { dati, errore, ricarica } = useRisorsa(() => api.schedaLavorazione(id), [id])
  const [finestra, setFinestra] = useState<Finestra | null>(null)
  const lab = useDesktop((s) => s.avvio?.laboratorio)
  useAttivitaCambiate(() => void ricarica())

  // Ctrl+P qui apre il cedolino; con l'anteprima aperta stampa davvero.
  useEffect(() => {
    const tasto = (ev: KeyboardEvent) => {
      if (!(ev.ctrlKey || ev.metaKey) || ev.key.toLowerCase() !== 'p' || finestra === 'cedolino') return
      ev.preventDefault()
      if (finestra === null) setFinestra('cedolino')
    }
    window.addEventListener('keydown', tasto)
    return () => window.removeEventListener('keydown', tasto)
  }, [finestra])

  if (errore && !dati) {
    return (
      <div className="p-10">
        <Vuoto titolo="Lavorazione non trovata" testo={errore} azione={<Link to="/lavorazioni" className="font-medium text-accent-soft-fg underline">Torna alle lavorazioni</Link>} />
      </div>
    )
  }
  if (!dati || !e) return null

  const { lavorazione: l, storico, cliente, contatti, dentista, paziente, originale, rifacimenti, comunicazioni, allegati } = dati
  const chiusa = eChiusa(l.fase)
  const prossimo = PROSSIMO[l.fase]
  const statoProssimo = prossimo && statoDellaFase(e, prossimo.fase)
  const chiudi = () => setFinestra(null)
  const aggiorna = () => void ricarica()

  const scegliStato = (statoId: string) => {
    const s = statoDi(e, statoId)
    if (s.fase === 'sospesa') setFinestra('sospendi')
    else if (s.fase === 'esterna') setFinestra('esterno')
    else void cambiaStato(l, s.id, aggiorna)
  }

  const restituito = async (m: MaterialeRicevutoApi, v: boolean) => {
    try {
      await api.segnaRestituito(m.id, v)
      aggiorna()
    } catch (err) {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
    }
  }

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
            <PillolaStato stato={statoDi(e, l.statoId)} />
            <IconaPriorita priorita={prioritaDi(e, l.prioritaId)} conTesto />
            {originale && (
              <Link to={`/lavorazioni/${originale.id}`} className="inline-flex h-6 items-center rounded-full bg-surface-2 px-2.5 text-[0.8rem] font-medium text-fg-2 ring-1 ring-line ring-inset hover:underline">
                Rifacimento di {originale.codice}{l.motivoRifacimento ? ` · ${l.motivoRifacimento}` : ''}
              </Link>
            )}
          </div>
          <h1 className="text-[1.55rem] leading-tight font-semibold tracking-[-0.01em] text-fg">{riassunto(e, l.voci)}</h1>
          <p className="mt-1 text-fg-2">
            {paziente ? nomeCompleto(paziente) : cliente.tipo === 'privato' ? cliente.nome : 'Paziente non indicato'}
            {paziente?.sesso && ` · ${paziente.sesso}`}
            {l.etaPaziente !== null && ` · ${l.etaPaziente} anni`}
            <span className="text-fg-3">
              {' · '}
              {!paziente && cliente.tipo === 'privato' ? 'Cliente privato' : cliente.nome}
              {dentista && ` · ${nomeCompleto(dentista)}`}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Menu innesco={<Pulsante icona={<ChevronDown />} className="flex-row-reverse">Cambia stato</Pulsante>}>
            <TitoloMenu>Sposta in</TitoloMenu>
            {e.stati.filter((s) => s.attivo || s.id === l.statoId).map((s) => (
              <VoceMenu key={s.id} icona={<Puntino tono={s.tono} />} onSeleziona={() => scegliStato(s.id)} disabilitata={s.id === l.statoId}>
                {s.nome}
              </VoceMenu>
            ))}
          </Menu>
          <Pulsante icona={<Pencil />} onClick={() => setFinestra('modifica')}>Modifica</Pulsante>
          {(l.fase === 'pronta' || l.fase === 'consegnata') && (
            <Pulsante icona={<Printer />} onClick={() => setFinestra('cedolino')}>Cedolino</Pulsante>
          )}
          <Menu innesco={<PulsanteIcona etichetta="Altre azioni" variante="secondario"><MoreHorizontal /></PulsanteIcona>}>
            <VoceMenu icona={<Printer />} onSeleziona={() => setFinestra('cedolino')}>Stampa il cedolino</VoceMenu>
            {!chiusa && <VoceMenu icona={<CalendarClock />} onSeleziona={() => setFinestra('consegna')}>Sposta la consegna</VoceMenu>}
            <VoceMenu icona={<Phone />} onSeleziona={() => setFinestra('comunicazione')}>Registra comunicazione</VoceMenu>
            <SeparatoreMenu />
            <VoceMenu icona={<RotateCcw />} onSeleziona={() => setFinestra('rifacimento')}>Crea rifacimento</VoceMenu>
            {!chiusa && l.fase !== 'esterna' && <VoceMenu icona={<Building2 />} onSeleziona={() => setFinestra('esterno')}>Affida a laboratorio esterno</VoceMenu>}
            {!chiusa && l.fase !== 'sospesa' && <VoceMenu icona={<PauseCircle />} onSeleziona={() => setFinestra('sospendi')}>Sospendi</VoceMenu>}
            {puoEliminare && (
              <>
                <SeparatoreMenu />
                <VoceMenu icona={<Trash2 />} pericolo onSeleziona={() => setFinestra('elimina')}>Elimina definitivamente…</VoceMenu>
              </>
            )}
          </Menu>
          {prossimo && statoProssimo && (
            <Pulsante variante="primario" icona={prossimo.icona} onClick={() => void cambiaStato(l, statoProssimo.id, aggiorna)}>
              {prossimo.testo}
            </Pulsante>
          )}
        </div>
      </div>

      <Percorso e={e} l={l} storico={storico} />

      {l.fase === 'sospesa' && l.sospensione && (
        <div className="mb-5">
          <Suggerimento icona={<PauseCircle />}>
            <span className="font-semibold">Sospesa:</span> {l.sospensione.motivo}
            {l.sospensione.sollecitareIl && <>. Da sollecitare il {dataBreve(l.sospensione.sollecitareIl)}.</>}
          </Suggerimento>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Voci e={e} l={l} vedePrezzi={vedePrezzi} />

          <div className="grid gap-5 md:grid-cols-2">
            <Scheda titolo="Descrizione e note" azioni={<Pulsante taglia="sm" variante="fantasma" icona={<Pencil />} onClick={() => setFinestra('modifica')}>Modifica</Pulsante>}>
              {l.descrizione ? <p className="leading-relaxed whitespace-pre-line text-fg-2">{l.descrizione}</p> : <p className="text-fg-3">Nessuna indicazione.</p>}
              {Object.keys(l.campi).length > 0 && (
                <div className="mt-3 border-t border-line pt-3">
                  <CampiScheda entita="lavorazione" valori={l.campi} />
                </div>
              )}
              {l.note && (
                <div className="mt-3 border-t border-line pt-3">
                  <p className="text-[0.8rem] font-medium text-fg-3">Note interne</p>
                  <p className="text-[0.92rem] whitespace-pre-line text-fg-2">{l.note}</p>
                </div>
              )}
            </Scheda>
            <Scheda titolo="Materiale ricevuto" corpo="p-2">
              {l.materiale.length === 0 ? (
                <p className="p-2 text-fg-3">Nessun materiale registrato.</p>
              ) : (
                <ul>
                  {l.materiale.map((m) => (
                    <li key={m.id} className="flex min-h-10 items-center gap-3 rounded-lg px-2 py-1.5">
                      <span className="flex-1 text-[0.92rem] text-fg">{m.nome}</span>
                      {m.daRestituire ? (
                        <label className="flex cursor-pointer items-center gap-2 text-[0.84rem]">
                          <span className={m.restituitoIl ? 'text-fg-2' : 'font-medium text-amber-700 dark:text-amber-400'}>
                            {m.restituitoIl ? `Restituito il ${dataBreve(m.restituitoIl)}` : 'Da restituire'}
                          </span>
                          <input
                            type="checkbox"
                            checked={!!m.restituitoIl}
                            onChange={(x) => void restituito(m, x.target.checked)}
                            className="size-4 accent-[var(--accent)]"
                            aria-label={`${m.nome} restituito allo studio`}
                          />
                        </label>
                      ) : (
                        <span className="text-[0.8rem] text-fg-3">Resta in laboratorio</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Scheda>
          </div>

          <Allegati lavorazioneId={l.id} elenco={allegati} onCambiati={aggiorna} />

          <Comunicazioni
            elenco={comunicazioni}
            totale={comunicazioni.length}
            contatti={contatti}
            onNuova={() => setFinestra('comunicazione')}
            onEliminata={aggiorna}
            conLavorazione={false}
          />
        </div>

        {/* Colonna laterale */}
        <div className="flex flex-col gap-5">
          <Consegna l={l} onSposta={() => setFinestra('consegna')} />

          <SchedaAttivita elenco={dati.attivita} clienteId={cliente.id} lavorazioneId={l.id} />

          <Scheda titolo="Cliente">
            <Link to={`/clienti/${cliente.id}`} className="font-semibold text-fg hover:text-accent-soft-fg">{cliente.nome}</Link>
            {indirizzoCompleto(cliente) && <p className="text-[0.86rem] text-fg-3">{indirizzoCompleto(cliente)}</p>}
            {cliente.telefono && <p className="tabular text-[0.86rem] text-fg-3 select-all">{cliente.telefono}</p>}
            {dentista && (
              <div className="mt-3 flex items-center gap-2 border-t border-line pt-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[0.8rem] text-fg-3">Prescritta da</p>
                  <p className="truncate font-medium text-fg">{nomeCompleto(dentista)}</p>
                  {dentista.telefono && <p className="tabular text-[0.84rem] text-fg-3 select-all">{dentista.telefono}</p>}
                </div>
                {numeroWhatsapp(dentista.whatsapp, dentista.telefono) && (
                  <PulsanteIcona etichetta={`WhatsApp a ${nomeCompleto(dentista)}`} variante="secondario" onClick={() => apri(linkWhatsapp(numeroWhatsapp(dentista.whatsapp, dentista.telefono)!))}>
                    <MessageCircle className="text-green-600 dark:text-green-400" />
                  </PulsanteIcona>
                )}
              </div>
            )}
            {cliente.daRicordare && (
              <div className="mt-3">
                <Suggerimento icona={<Info />}><span className="whitespace-pre-line">{cliente.daRicordare}</span></Suggerimento>
              </div>
            )}
          </Scheda>

          {l.esterno && (
            <Scheda titolo="Laboratorio esterno" icona={<Building2 />}>
              <p className="font-medium text-fg">{l.esterno.laboratorio}</p>
              {(() => {
                const lab = e.laboratoriEsterni.find((x) => x.id === l.esterno?.laboratorioId)
                return lab?.telefono ? <p className="tabular text-[0.86rem] text-fg-3 select-all">{lab.telefono}</p> : null
              })()}
              <dl className="mt-2 grid grid-cols-2 gap-2 text-[0.86rem]">
                <div><dt className="text-fg-3">Inviata il</dt><dd className="text-fg">{l.esterno.inviataIl ? dataBreve(l.esterno.inviataIl) : '—'}</dd></div>
                {l.esterno.rientrataIl ? (
                  <div><dt className="text-fg-3">Rientrata il</dt><dd className="text-fg">{dataBreve(l.esterno.rientrataIl)}</dd></div>
                ) : (
                  <div><dt className="text-fg-3">Rientro previsto</dt><dd className="font-semibold text-fg">{l.esterno.rientroPrevisto ? dataBreve(l.esterno.rientroPrevisto) : '—'}</dd></div>
                )}
              </dl>
            </Scheda>
          )}

          {rifacimenti.length > 0 && (
            <Scheda titolo="Rifacimenti" icona={<RotateCcw />} corpo="p-2">
              {rifacimenti.map((r) => (
                <Link key={r.id} to={`/lavorazioni/${r.id}`} className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 hover:bg-surface-2">
                  <span className="min-w-0 truncate text-[0.9rem] text-fg">
                    <span className="tabular font-semibold">{r.codice}</span>{r.motivo && <span className="text-fg-2"> · {r.motivo}</span>}
                  </span>
                  {r.statoId && <PillolaStato stato={statoDi(e, r.statoId)} />}
                </Link>
              ))}
            </Scheda>
          )}

          <Storico e={e} storico={storico} />
        </div>
      </div>

      {finestra === 'cedolino' && lab && (
        <AnteprimaCedolino d={{ lab, e, l, cliente, dentista, paziente, originale: originale?.codice ?? null }} onChiudi={chiudi} />
      )}
      {finestra === 'modifica' && <DialogoLavorazione lavorazione={l} paziente={paziente} onChiudi={chiudi} onSalvata={aggiorna} />}
      {finestra === 'consegna' && <DialogoConsegna l={l} onChiudi={chiudi} onFatto={aggiorna} />}
      {finestra === 'sospendi' && <DialogoSospendi l={l} onChiudi={chiudi} onFatto={aggiorna} />}
      {finestra === 'esterno' && <DialogoEsterno l={l} onChiudi={chiudi} onFatto={aggiorna} />}
      {finestra === 'rifacimento' && <DialogoRifacimento l={l} onChiudi={chiudi} />}
      {finestra === 'elimina' && (
        <DialogoEliminaLavorazione
          l={l}
          onChiudi={chiudi}
          onEliminata={() => {
            avviso({ tipo: 'successo', testo: `Lavorazione ${l.codice} eliminata. Prima è stata fatta una copia di sicurezza.` })
            naviga('/lavorazioni')
          }}
        />
      )}
      {finestra === 'comunicazione' && (
        <DialogoComunicazione
          clienteId={cliente.id}
          contatti={contatti}
          contattoIniziale={l.prescrittoreId ?? undefined}
          lavorazione={{ id: l.id, codice: l.codice }}
          onChiudi={chiudi}
          onSalvato={aggiorna}
        />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ Percorso degli stati */

function Percorso({ e, l, storico }: { e: ElenchiApi; l: LavorazioneApi; storico: EventoStorico[] }) {
  const tappe = PERCORSO.map((f) => statoDellaFase(e, f)).filter((s) => !!s)
  const attuale = tappe.findIndex((s) => s.id === l.statoId)
  const raggiunti = new Set(storico.filter((c) => c.daStatoId !== c.aStatoId).map((c) => c.aStatoId))
  const fuoriPercorso = attuale === -1
  return (
    <ol className="mb-5 flex overflow-x-auto rounded-xl border border-line bg-surface p-1.5 shadow-card" aria-label="Avanzamento">
      {tappe.map((s, i) => {
        const corrente = i === attuale
        const fatto = !corrente && raggiunti.has(s.id) && (fuoriPercorso || i < attuale)
        const quando = [...storico].reverse().find((c) => c.aStatoId === s.id && c.daStatoId !== c.aStatoId)?.quando
        return (
          <li key={s.id} className={cx('flex min-w-36 flex-1 items-center gap-2.5 rounded-lg px-3 py-2', corrente && 'bg-accent-soft')} aria-current={corrente ? 'step' : undefined}>
            <span
              className={cx(
                'flex size-6 shrink-0 items-center justify-center rounded-full text-[0.75rem] font-bold',
                corrente ? 'bg-accent text-accent-fg' : fatto ? 'bg-green-600 text-white' : 'bg-surface-3 text-fg-3',
              )}
            >
              {fatto || (corrente && s.fase === 'consegnata') ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <span className="min-w-0">
              <span className={cx('block truncate text-[0.88rem] font-semibold', corrente ? 'text-accent-soft-fg' : fatto ? 'text-fg' : 'text-fg-3')}>{s.nome}</span>
              <span className="block truncate text-[0.76rem] text-fg-3">
                {quando && (corrente || fatto) ? fmt(quando, 'd MMM, HH:mm') : s.fase === 'in_prova' ? 'Se prevista' : '—'}
              </span>
            </span>
          </li>
        )
      })}
      {fuoriPercorso && (
        <li className="flex min-w-44 items-center gap-2.5 rounded-lg bg-accent-soft px-3 py-2" aria-current="step">
          <Puntino tono={statoDi(e, l.statoId).tono} className="size-2.5" />
          <span className="text-[0.88rem] font-semibold text-accent-soft-fg">Ora: {statoDi(e, l.statoId).nome}</span>
        </li>
      )}
    </ol>
  )
}

/* ------------------------------------------------------------------ Voci */

function Voci({ e, l, vedePrezzi }: { e: ElenchiApi; l: LavorazioneApi; vedePrezzi: boolean }) {
  const elementi = l.voci.flatMap((v) => v.elementi)
  return (
    <Scheda
      titolo="Lavoro da eseguire"
      corpo="p-0"
      azioni={vedePrezzi && l.totaleCent !== null && <span className="tabular pr-1 text-[0.95rem] font-semibold text-fg">{prezzo(l.totaleCent)}</span>}
    >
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
                <p className="font-medium text-fg">{nomeTipologia(e, v.tipologiaId)}</p>
                <p className="text-[0.82rem] text-fg-3">
                  {[doveVoce(v), v.quantita > 1 && `${v.quantita} ${v.elementi.length ? 'elementi' : 'pezzi'}`, v.note].filter(Boolean).join(' · ')}
                </p>
              </td>
              <td className="px-4 py-2.5 text-fg-2">{v.materiale || '—'}</td>
              <td className="px-4 py-2.5 text-fg-2">{v.colore || '—'}</td>
              {vedePrezzi && <td className="tabular px-4 py-2.5 text-right text-fg-2">{prezzo(v.prezzoCent ?? 0)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {elementi.length > 0 && (
        <div className="border-t border-line px-4 py-2">
          <SchemaArcata selezionati={elementi} solaLettura compatto />
        </div>
      )}
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Consegna */

function Consegna({ l, onSposta }: { l: LavorazioneApi; onSposta: () => void }) {
  const chiusa = eChiusa(l.fase)
  return (
    <section className="rounded-xl border border-line bg-surface p-4 shadow-card">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="text-[0.95rem] font-semibold text-fg">{l.fase === 'consegnata' && l.consegnataIl ? 'Consegnata' : 'Consegna'}</h2>
        {!chiusa && <Pulsante taglia="sm" variante="fantasma" icona={<CalendarClock />} onClick={onSposta}>Sposta</Pulsante>}
      </div>
      {l.fase === 'consegnata' && l.consegnataIl ? (
        <>
          <p className="text-[1.25rem] font-semibold text-fg">{maiuscolaIniziale(fmt(l.consegnataIl, 'EEEE d MMMM'))}</p>
          <p className="text-[0.88rem] text-fg-3">alle {fmt(l.consegnataIl, 'HH:mm')} · prevista per il {dataBreve(l.consegnaIl)}</p>
        </>
      ) : (
        <>
          <p className="text-[1.25rem] font-semibold text-fg">{maiuscolaIniziale(dataEstesa(l.consegnaIl))}</p>
          <p className="mb-2.5 text-[0.88rem] text-fg-3">{l.consegnaOra ? `entro le ${l.consegnaOra}` : 'in giornata'} · ricevuta il {dataBreve(l.ricevutaIl)}</p>
          {!chiusa && l.fase !== 'sospesa' && (
            <ChipLavorativi l={l} />
          )}
        </>
      )}
    </section>
  )
}

function ChipLavorativi({ l }: { l: LavorazioneApi }) {
  const giorni = giorniLavorativiA(l.consegnaIl)
  if (giorni <= 2) return <ChipScadenza l={l} />
  return <p className="text-[0.88rem] text-fg-2">{plurale(giorni, 'giorno lavorativo', 'giorni lavorativi')} da oggi</p>
}

/* ------------------------------------------------------------------ Storico */

function Storico({ e, storico }: { e: ElenchiApi; storico: EventoStorico[] }) {
  return (
    <Scheda titolo="Storico" icona={<History />}>
      <ol className="relative flex flex-col gap-3.5 before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-px before:bg-line">
        {[...storico].reverse().map((c) => {
          const s = statoDi(e, c.aStatoId)
          const evento = c.daStatoId === c.aStatoId
          return (
            <li key={c.id} className="relative flex gap-3">
              <Puntino tono={evento ? 'gray' : s.tono} className="relative z-10 mt-1.5 size-[11px] ring-2 ring-surface" />
              <div className="min-w-0">
                {evento ? (
                  <p className="text-[0.9rem] text-fg">{c.nota}</p>
                ) : (
                  <>
                    <p className="text-[0.9rem] text-fg">
                      {c.daStatoId ? <>Passata a <span className="font-semibold">{s.nome}</span></> : <>Registrata come <span className="font-semibold">{s.nome}</span></>}
                    </p>
                    {c.nota && <p className="text-[0.84rem] text-fg-2">{c.nota}</p>}
                  </>
                )}
                <p className="text-[0.78rem] text-fg-3">
                  {maiuscolaIniziale(fmt(c.quando, "EEE d MMM yyyy 'alle' HH:mm"))}
                  {c.autore && ` · ${c.autore}`}
                </p>
              </div>
            </li>
          )
        })}
      </ol>
    </Scheda>
  )
}
