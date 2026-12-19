/**
 * Impostazioni → Agenda e orari: giorni e orari di lavoro, preavviso delle consegne, chiusure
 * (ferie, santo patrono…) e tipi di appuntamento e di attività. Le festività nazionali sono già comprese.
 */
import { useState, type FormEvent } from 'react'
import { CalendarOff, Clock, Plus, Trash2, Truck } from 'lucide-react'
import { api, messaggioErrore, type Calendario, type Chiusura } from '../../api/desktop'
import { azioniDesktop, useDesktop } from '../../api/sessione-desktop'
import { useAvviso } from '../../components/avvisi'
import { Campo, CampoTesto, Interruttore, Pulsante, PulsanteIcona, Scheda, Selezione } from '../../components/ui'
import { dataBreve, dataConGiorno, festivitaItaliane, maiuscolaIniziale, oggi, traGiorni } from '../../lib/dates'
import { cx } from '../../lib/format'
import { BarraSalva } from '../ImpostazioniDesktop'
import { TipiAgenda } from './Elenchi'

const GIORNI = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica']

function quandoChiusura(c: Chiusura) {
  if (c.ogniAnno) {
    const g = (d: string) => maiuscolaIniziale(dataConGiorno(d).replace(/^\S+ /, ''))
    return c.dal === c.al ? `${g(c.dal)}, ogni anno` : `dal ${g(c.dal)} al ${g(c.al)}, ogni anno`
  }
  return c.dal === c.al ? dataBreve(c.dal) : `dal ${dataBreve(c.dal)} al ${dataBreve(c.al)}`
}

export function CalendarioDesktop() {
  const avviso = useAvviso()
  const salvato = useDesktop((s) => s.avvio?.calendario)
  const [dati, setDati] = useState<Calendario | null>(salvato ?? null)
  const [invio, setInvio] = useState(false)
  const [nuova, setNuova] = useState<Chiusura | null>(null)
  if (!dati || !salvato) return null

  const modificato = JSON.stringify(dati) !== JSON.stringify(salvato)
  const cambia = <K extends keyof Calendario>(k: K, v: Calendario[K]) => setDati({ ...dati, [k]: v })
  const anno = oggi().getFullYear()

  const salva = async (e?: FormEvent, conDati = dati) => {
    e?.preventDefault()
    setInvio(true)
    try {
      const nuovo = await api.salvaCalendario(conDati)
      azioniDesktop.impostaCalendario(nuovo)
      setDati(nuovo)
      avviso({ tipo: 'successo', testo: 'Agenda e orari salvati' })
      return true
    } catch (err) {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
      return false
    } finally {
      setInvio(false)
    }
  }

  const aggiungi = async () => {
    if (!nuova) return
    const c = { ...nuova, al: nuova.al < nuova.dal ? nuova.dal : nuova.al }
    if (await salva(undefined, { ...dati, chiusure: [...dati.chiusure, c] })) setNuova(null)
  }

  return (
    <>
      <form onSubmit={salva}>
        <div className="mb-5">
          <h2 className="text-[1.2rem] font-semibold text-fg">Agenda e orari</h2>
          <p className="mt-1 max-w-2xl text-fg-2">
            Giorni e orari di lavoro, chiusure e preavviso delle consegne. Servono a calcolare le date di consegna proposte, i giorni lavorativi che mancano e le ore evidenziate in agenda. Le festività nazionali sono già comprese.
          </p>
        </div>
        <div className="flex flex-col gap-5">
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Scheda titolo="Giorni di lavoro" icona={<Clock />} corpo="p-0">
              {GIORNI.map((g, i) => (
                <label key={g} className="flex h-11 items-center gap-3 border-b border-line px-4 last:border-0">
                  <Interruttore
                    attivo={dati.giorniLavorativi[i]}
                    onCambia={(v) => cambia('giorniLavorativi', dati.giorniLavorativi.map((x, j) => (j === i ? v : x)))}
                    etichetta={`${g} lavorativo`}
                  />
                  <span className={cx('flex-1', dati.giorniLavorativi[i] ? 'text-fg' : 'text-fg-3')}>{g}</span>
                  {!dati.giorniLavorativi[i] && <span className="text-[0.84rem] text-fg-3">chiuso</span>}
                </label>
              ))}
            </Scheda>
            <div className="flex flex-col gap-5">
              <Scheda titolo="Orario di lavoro">
                <div className="flex items-end gap-3">
                  <Campo etichetta="Dalle">
                    <CampoTesto type="time" value={dati.inizio} onChange={(e) => cambia('inizio', e.target.value)} className="w-32" />
                  </Campo>
                  <Campo etichetta="Alle">
                    <CampoTesto type="time" value={dati.fine} onChange={(e) => cambia('fine', e.target.value)} className="w-32" />
                  </Campo>
                </div>
                <p className="mt-3 text-[0.84rem] text-fg-3">In agenda queste ore sono evidenziate; la griglia parte un’ora prima e finisce un’ora dopo.</p>
              </Scheda>
              <Scheda titolo="Consegne" icona={<Truck />} corpo="flex flex-col gap-4 p-4">
                <Campo etichetta="Segnala le consegne in arrivo con" aiuto="Le lavorazioni da consegnare entro questo margine sono evidenziate negli elenchi.">
                  <Selezione value={String(dati.preavvisoGiorni)} onChange={(e) => cambia('preavvisoGiorni', Number(e.target.value))} className="w-72">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n === 1 ? '1 giorno lavorativo' : `${n} giorni lavorativi`} di anticipo
                      </option>
                    ))}
                  </Selezione>
                </Campo>
                <Campo etichetta="Una giornata è piena con" aiuto="Scegliendo una consegna in un giorno pieno, il programma propone un giorno più libero.">
                  <Selezione value={String(dati.giornataPiena)} onChange={(e) => cambia('giornataPiena', Number(e.target.value))} className="w-72">
                    {[...new Set([2, 3, 4, 5, 6, 8, 10, 12, 15, 20, dati.giornataPiena])].filter(Boolean).sort((a, b) => a - b).map((n) => (
                      <option key={n} value={n}>{n} consegne</option>
                    ))}
                    <option value="0">Non avvisare</option>
                  </Selezione>
                </Campo>
              </Scheda>
            </div>
          </div>

          <Scheda
            titolo="Chiusure"
            sottotitolo="Ferie, ponti, santo patrono: in quei giorni non si propongono consegne"
            icona={<CalendarOff />}
            corpo="p-0"
            azioni={
              !nuova && (
                <Pulsante taglia="sm" variante="fantasma" icona={<Plus />} onClick={() => setNuova({ nome: '', dal: traGiorni(1), al: traGiorni(1), ogniAnno: false })}>
                  Aggiungi chiusura
                </Pulsante>
              )
            }
          >
            {dati.chiusure.length === 0 && !nuova && <p className="px-4 py-3 text-[0.9rem] text-fg-3">Nessuna chiusura oltre alle festività nazionali.</p>}
            <ul>
              {dati.chiusure.map((c, i) => (
                <li key={`${c.nome}-${c.dal}-${i}`} className="flex min-h-11 items-center gap-3 border-b border-line px-4 py-1.5 last:border-0">
                  <span className="font-medium text-fg">{c.nome}</span>
                  <span className="flex-1 text-[0.88rem] text-fg-2">{quandoChiusura(c)}</span>
                  <PulsanteIcona
                    etichetta={`Togli la chiusura ${c.nome}`}
                    className="size-7"
                    disabled={invio}
                    onClick={() => void salva(undefined, { ...dati, chiusure: dati.chiusure.filter((_, j) => j !== i) })}
                  >
                    <Trash2 />
                  </PulsanteIcona>
                </li>
              ))}
            </ul>
            {nuova && (
              <div className="flex flex-wrap items-end gap-3 border-t border-line bg-surface-2 px-4 py-3">
                <Campo etichetta="Nome" className="min-w-52 flex-1">
                  <CampoTesto value={nuova.nome} onChange={(e) => setNuova({ ...nuova, nome: e.target.value })} placeholder="Es. Ferie estive"
                    maxLength={40}
                    autoFocus
                    onKeyDown={(e) => {
                      // Invio aggiunge la chiusura, senza salvare il resto del modulo.
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        if (nuova.nome.trim()) void aggiungi()
                      }
                    }}
                  />
                </Campo>
                <Campo etichetta="Dal">
                  <CampoTesto type="date" value={nuova.dal} onChange={(e) => setNuova({ ...nuova, dal: e.target.value, al: nuova.al < e.target.value ? e.target.value : nuova.al })} className="w-40" />
                </Campo>
                <Campo etichetta="Al">
                  <CampoTesto type="date" value={nuova.al} min={nuova.dal} onChange={(e) => setNuova({ ...nuova, al: e.target.value })} className="w-40" />
                </Campo>
                <label className="flex h-9 items-center gap-2">
                  <Interruttore attivo={nuova.ogniAnno} onCambia={(v) => setNuova({ ...nuova, ogniAnno: v })} etichetta="Ogni anno" />
                  <span className="text-[0.9rem] text-fg">Ogni anno</span>
                </label>
                <div className="flex gap-2">
                  <Pulsante variante="fantasma" onClick={() => setNuova(null)}>Annulla</Pulsante>
                  <Pulsante variante="primario" disabled={!nuova.nome.trim() || !nuova.dal || invio} onClick={() => void aggiungi()}>Aggiungi</Pulsante>
                </div>
              </div>
            )}
            <details className="border-t border-line px-4 py-3">
              <summary className="cursor-pointer text-[0.88rem] text-fg-2">Festività nazionali {anno}, già comprese</summary>
              <ul className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                {festivitaItaliane(anno).map((f) => (
                  <li key={f.data} className="flex justify-between gap-3 text-[0.86rem]">
                    <span className="text-fg">{f.nome}</span>
                    <span className="text-fg-3">{maiuscolaIniziale(dataConGiorno(f.data))}</span>
                  </li>
                ))}
              </ul>
            </details>
          </Scheda>
        </div>
        <BarraSalva visibile={modificato} invio={invio} onAnnulla={() => setDati(salvato)} />
      </form>

      <div className="mt-8">
        <h3 className="mb-1 text-[1.05rem] font-semibold text-fg">Tipi di appuntamento e di attività</h3>
        <p className="mb-4 max-w-2xl text-fg-2">Il colore distingue gli impegni in agenda. Ritiro e altra tappa servono al giro e restano sempre attivi.</p>
        <TipiAgenda />
      </div>
    </>
  )
}
