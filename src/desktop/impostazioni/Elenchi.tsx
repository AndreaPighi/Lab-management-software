/**
 * Impostazioni → elenchi modificabili (docs §3.1 "Impostazioni"): stati e priorità, tipologie e materiali,
 * altri elenchi delle lavorazioni, tipi di impegno e di attività.
 * Una voce usata non si elimina: si disattiva, e i lavori già registrati restano come sono.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Info, Loader2, Pencil, Plus } from 'lucide-react'
import { api, messaggioErrore, type ConfigurazioneApi, type DatiVoceElenco, type Elenco, type LaboratorioEsternoApi, type VoceElencoApi } from '../../api/desktop'
import type { Fase, Tono } from '../../api/types'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { punto } from '../../components/toni'
import { AreaTesto, Campo, CampoTesto, Interruttore, Pulsante, PulsanteIcona, Puntino, Scheda, Segmenti, Selezione, Suggerimento, Vuoto } from '../../components/ui'
import { cx, plurale } from '../../lib/format'
import { usePermesso } from '../../lib/sessione'
import { ricaricaElenchiAgenda } from '../attivita/elenchi'
import { PulsanteConferma } from '../clienti/dialoghi'
import { ErroreGenerale } from '../errori'
import { ricaricaElenchi, useElenchi } from '../lavorazioni/elenchi'
import { centesimi, testoImporto, unita } from '../lavorazioni/listino'
import { useRisorsa } from '../useRisorsa'

export const TONI: { tono: Tono; nome: string }[] = [
  { tono: 'slate', nome: 'Grigio blu' },
  { tono: 'gray', nome: 'Grigio' },
  { tono: 'blue', nome: 'Blu' },
  { tono: 'sky', nome: 'Azzurro' },
  { tono: 'teal', nome: 'Verde acqua' },
  { tono: 'green', nome: 'Verde' },
  { tono: 'amber', nome: 'Ambra' },
  { tono: 'orange', nome: 'Arancione' },
  { tono: 'red', nome: 'Rosso' },
  { tono: 'pink', nome: 'Rosa' },
  { tono: 'violet', nome: 'Viola' },
]

export const NOMI_FASE: Record<Fase, string> = {
  da_iniziare: 'Da iniziare',
  in_corso: 'In corso',
  in_prova: 'In prova dal dentista',
  esterna: 'Presso un laboratorio esterno',
  pronta: 'Pronta',
  consegnata: 'Consegnata',
  sospesa: 'Sospesa',
  annullata: 'Annullata',
}

/** Titoli delle finestre: [nuova voce, modifica]. */
const TITOLI: Record<Elenco, [string, string]> = {
  stati: ['Nuovo stato', 'Modifica lo stato'],
  priorita: ['Nuova priorità', 'Modifica la priorità'],
  categorie: ['Nuova categoria', 'Modifica la categoria'],
  tipologie: ['Nuova tipologia', 'Modifica la tipologia'],
  materiali: ['Nuovo materiale', 'Modifica il materiale'],
  colori: ['Nuovo colore', 'Modifica il colore'],
  materialeRicevuto: ['Nuova voce del materiale ricevuto', 'Modifica la voce'],
  motiviRifacimento: ['Nuovo motivo di rifacimento', 'Modifica il motivo'],
  tipiAttivita: ['Nuovo tipo di attività', 'Modifica il tipo di attività'],
  tipiImpegno: ['Nuovo tipo di appuntamento', 'Modifica il tipo di appuntamento'],
}

const CON_TONO: Elenco[] = ['stati', 'priorita', 'categorie', 'tipiAttivita', 'tipiImpegno']

/** Dopo ogni modifica si aggiornano anche gli elenchi usati dalle altre schermate. */
function aggiornaTutto(ricarica: () => Promise<void>) {
  void ricarica()
  void ricaricaElenchi()
  void ricaricaElenchiAgenda()
}

export function useConfigurazione() {
  return useRisorsa(() => api.configurazioneElenchi(), [])
}

function Intestazione({ titolo, testo }: { titolo: string; testo: string }) {
  return (
    <div className="mb-5">
      <h2 className="text-[1.2rem] font-semibold text-fg">{titolo}</h2>
      <p className="mt-1 max-w-2xl text-fg-2">{testo}</p>
    </div>
  )
}

function Caricamento({ errore }: { errore: string | null }) {
  return errore ? <Vuoto titolo="Elenchi non disponibili" testo={errore} /> : <p className="py-6 text-fg-3">Caricamento…</p>
}

/* ------------------------------------------------------------------ Elenco di voci */

function ElencoVoci({
  elenco,
  titolo,
  sottotitolo,
  voci,
  uso,
  dettaglio,
  aDestra,
  onModifica,
  onNuova,
  onRiordinato,
  riordinabile = true,
}: {
  elenco: Elenco
  titolo: ReactNode
  sottotitolo?: string
  voci: VoceElencoApi[]
  /** Testo dell'uso, es. "3 lavorazioni"; vuoto se non serve. */
  uso?: (n: number) => string
  dettaglio?: (v: VoceElencoApi) => ReactNode
  /** Per le tipologie, il prezzo di listino. */
  aDestra?: (v: VoceElencoApi) => ReactNode
  onModifica: (v: VoceElencoApi) => void
  onNuova?: () => void
  onRiordinato: () => void
  riordinabile?: boolean
}) {
  const avviso = useAvviso()
  const [ordine, setOrdine] = useState<VoceElencoApi[] | null>(null)
  const righe = ordine ?? voci
  const conTono = CON_TONO.includes(elenco)

  const sposta = async (i: number, verso: -1 | 1) => {
    const nuove = [...righe]
    ;[nuove[i], nuove[i + verso]] = [nuove[i + verso], nuove[i]]
    setOrdine(nuove)
    try {
      await api.riordinaElenco(elenco, nuove.map((v) => v.id))
      onRiordinato()
    } catch (e) {
      avviso({ tipo: 'errore', testo: messaggioErrore(e) })
    } finally {
      setOrdine(null)
    }
  }

  return (
    <Scheda
      titolo={titolo}
      sottotitolo={sottotitolo}
      corpo="p-0"
      azioni={onNuova && <Pulsante taglia="sm" variante="fantasma" icona={<Plus />} onClick={onNuova}>Aggiungi</Pulsante>}
    >
      {righe.length === 0 && <p className="px-4 py-3 text-[0.9rem] text-fg-3">Nessuna voce.</p>}
      <ul>
        {righe.map((v, i) => (
          <li key={v.id} className="group flex min-h-11 items-center gap-3 border-b border-line px-4 py-1.5 last:border-0">
            {conTono && v.tono && <Puntino tono={v.tono} className="size-2.5 shrink-0" />}
            <button type="button" onClick={() => onModifica(v)} className={cx('min-w-0 truncate text-left text-[0.93rem] hover:underline', v.attiva ? 'text-fg' : 'text-fg-3')}>
              {v.nome}
            </button>
            {!v.attiva && <span className="shrink-0 rounded-full bg-surface-3 px-2 py-0.5 text-[0.75rem] text-fg-3">disattivata</span>}
            {dettaglio?.(v)}
            <span className="flex-1" />
            {uso && v.usata > 0 && <span className="shrink-0 text-[0.82rem] text-fg-3 tabular">{uso(v.usata)}</span>}
            {riordinabile && (
              <span className="flex shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                <PulsanteIcona etichetta={`Sposta su: ${v.nome}`} className="size-7 disabled:opacity-30" disabled={i === 0 || !!ordine} onClick={() => sposta(i, -1)}>
                  <ArrowUp />
                </PulsanteIcona>
                <PulsanteIcona etichetta={`Sposta giù: ${v.nome}`} className="size-7 disabled:opacity-30" disabled={i === righe.length - 1 || !!ordine} onClick={() => sposta(i, 1)}>
                  <ArrowDown />
                </PulsanteIcona>
              </span>
            )}
            {aDestra?.(v)}
            <PulsanteIcona etichetta={`Modifica: ${v.nome}`} className="size-7 shrink-0" onClick={() => onModifica(v)}>
              <Pencil />
            </PulsanteIcona>
          </li>
        ))}
      </ul>
    </Scheda>
  )
}

/** Il prezzo di listino si scrive direttamente sulla riga: si salva con Invio o passando a un'altra casella. */
function PrezzoInRiga({ voce, onSalvato }: { voce: VoceElencoApi; onSalvato: () => void }) {
  const avviso = useAvviso()
  const salvato = voce.prezzoCent === null ? '' : testoImporto(voce.prezzoCent)
  /** Null: la casella mostra il prezzo salvato. */
  const [testo, setTesto] = useState<string | null>(null)
  // Arrivato l'elenco aggiornato, la casella torna a mostrare il prezzo salvato.
  useEffect(() => setTesto(null), [voce.prezzoCent])

  const salva = async () => {
    if (testo === null || testo.trim() === salvato) return setTesto(null)
    const c = testo.trim() ? centesimi(testo) : null
    if (testo.trim() && c === null) {
      avviso({ tipo: 'errore', testo: 'Scrivi solo l’importo, es. 150,00.' })
      return setTesto(null)
    }
    if (c === voce.prezzoCent) return setTesto(null)
    try {
      await api.salvaVoceElenco('tipologie', voce.id, { nome: voce.nome, prezzoCent: c })
      onSalvato()
    } catch (e) {
      avviso({ tipo: 'errore', testo: messaggioErrore(e) })
      setTesto(null)
    }
  }

  return (
    <label className="flex shrink-0 items-center gap-1 text-[0.86rem] text-fg-3">
      <input
        data-prezzo
        inputMode="decimal"
        value={testo ?? salvato}
        placeholder="—"
        aria-label={`Prezzo di listino: ${voce.nome}`}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setTesto(e.target.value)}
        onBlur={() => void salva()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setTesto(null)
          if (e.key !== 'Enter') return
          // Invio passa al prezzo dopo, così si compila tutto il listino di seguito.
          const caselle = [...document.querySelectorAll<HTMLInputElement>('input[data-prezzo]')]
          const dopo = caselle[caselle.indexOf(e.currentTarget) + 1]
          if (dopo) dopo.focus()
          else e.currentTarget.blur()
        }}
        className="tabular h-8 w-24 rounded-md border border-line bg-transparent px-2 text-right text-[0.93rem] text-fg placeholder:text-fg-3 hover:border-line-strong focus:border-accent focus:bg-surface focus:ring-2 focus:ring-[var(--ring)] focus:outline-none"
      />
      €
    </label>
  )
}

/* ------------------------------------------------------------------ Finestra di una voce */

type Apertura = { elenco: Elenco; voce: VoceElencoApi | null; categoriaId?: string }

function DialogoVoce({
  apertura,
  configurazione,
  onChiudi,
  onSalvato,
}: {
  apertura: Apertura
  configurazione: ConfigurazioneApi
  onChiudi: () => void
  onSalvato: () => void
}) {
  const avviso = useAvviso()
  const { elenco, voce } = apertura
  const [dati, setDati] = useState<Required<Omit<DatiVoceElenco, 'tono' | 'fase' | 'categoriaId' | 'prezzoCent'>> & Pick<DatiVoceElenco, 'tono' | 'fase' | 'categoriaId'>>({
    nome: voce?.nome ?? '',
    tono: voce?.tono ?? (CON_TONO.includes(elenco) ? 'slate' : undefined),
    attiva: voce?.attiva ?? true,
    fase: voce?.fase ?? (elenco === 'stati' ? 'in_corso' : undefined),
    categoriaId: voce?.categoriaId ?? apertura.categoriaId ?? configurazione.categorie.find((c) => c.attiva)?.id,
    perElementi: voce?.perElementi ?? true,
    aPezzi: voce?.aPezzi ?? false,
    daRestituire: voce?.daRestituire ?? false,
    predefinita: voce?.predefinita ?? false,
  })
  const vedePrezzi = usePermesso('prezzi')
  const [prezzo, setPrezzo] = useState(voce?.prezzoCent == null ? '' : testoImporto(voce.prezzoCent))
  const [errore, setErrore] = useState('')
  const [invio, setInvio] = useState(false)
  const cambia = <K extends keyof typeof dati>(k: K, v: (typeof dati)[K]) => {
    setDati((d) => ({ ...d, [k]: v }))
    setErrore('')
  }
  const delGiro = !!voce?.tappa
  const usata = (voce?.usata ?? 0) > 0

  const salva = async (e: FormEvent) => {
    e.preventDefault()
    const prezzoCent = prezzo.trim() ? centesimi(prezzo) : null
    if (prezzo.trim() && prezzoCent === null) return setErrore('Controlla il prezzo: scrivi solo l’importo, es. 150,00.')
    setInvio(true)
    try {
      await api.salvaVoceElenco(elenco, voce?.id ?? null, elenco === 'tipologie' && vedePrezzi ? { ...dati, prezzoCent } : dati)
      avviso({ tipo: 'successo', testo: voce ? 'Modifica salvata' : `Voce aggiunta: ${dati.nome.trim()}` })
      onSalvato()
      onChiudi()
    } catch (err) {
      setErrore(messaggioErrore(err))
    } finally {
      setInvio(false)
    }
  }

  const elimina = async () => {
    if (!voce) return
    setInvio(true)
    try {
      await api.eliminaVoceElenco(elenco, voce.id)
      avviso({ tipo: 'successo', testo: `Voce eliminata: ${voce.nome}` })
      onSalvato()
      onChiudi()
    } catch (err) {
      setErrore(messaggioErrore(err))
    } finally {
      setInvio(false)
    }
  }

  const eliminabile = voce && elenco !== 'priorita' && !delGiro
  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={TITOLI[elenco][voce ? 1 : 0]}
      piede={
        <div className="flex w-full items-center gap-2">
          {eliminabile && !usata && <PulsanteConferma onConferma={elimina} disabled={invio}>Elimina</PulsanteConferma>}
          <span className="flex-1" />
          <Pulsante variante="fantasma" onClick={onChiudi} disabled={invio}>Annulla</Pulsante>
          <Pulsante type="submit" form="dialogo-voce" variante="primario" disabled={invio || !dati.nome.trim()} icona={invio ? <Loader2 className="animate-spin" /> : undefined}>
            Salva
          </Pulsante>
        </div>
      }
    >
      <form id="dialogo-voce" onSubmit={salva} className="flex flex-col gap-4">
        <Campo etichetta="Nome" obbligatorio>
          <CampoTesto value={dati.nome} onChange={(e) => cambia('nome', e.target.value)} maxLength={elenco === 'priorita' ? 30 : 60} />
        </Campo>

        {elenco === 'stati' && (
          <Campo
            etichetta="Gruppo"
            aiuto={voce ? 'Il gruppo non cambia dopo la creazione.' : 'Dice al programma cosa significa lo stato: per esempio, una lavorazione in uno stato del gruppo «Pronta» compare tra quelle da consegnare.'}
          >
            {voce ? (
              <p className="text-fg">{NOMI_FASE[dati.fase!]}</p>
            ) : (
              <Selezione value={dati.fase} onChange={(e) => cambia('fase', e.target.value as Fase)}>
                {(Object.keys(NOMI_FASE) as Fase[]).map((f) => <option key={f} value={f}>{NOMI_FASE[f]}</option>)}
              </Selezione>
            )}
          </Campo>
        )}

        {elenco === 'tipologie' && (
          <>
            <Campo etichetta="Categoria">
              <Selezione value={dati.categoriaId} onChange={(e) => cambia('categoriaId', e.target.value)}>
                {configurazione.categorie
                  .filter((c) => c.attiva || c.id === dati.categoriaId)
                  .map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </Selezione>
            </Campo>
            <Campo
              etichetta="Come si indica"
              aiuto={usata ? 'Già usata in alcune lavorazioni: per cambiarlo crea una tipologia nuova.' : 'Elementi: si scelgono i denti (corone, ponti…). Arcata: superiore, inferiore o entrambe (protesi mobili, bite…). Quantità: solo un numero (attacchi, saldature…).'}
            >
              <div className={cx(usata && 'pointer-events-none opacity-60')}>
                <Segmenti
                  nome="Come si indica"
                  valore={dati.perElementi ? 'elementi' : dati.aPezzi ? 'pezzi' : 'arcata'}
                  onCambia={(v) => {
                    cambia('perElementi', v === 'elementi')
                    cambia('aPezzi', v === 'pezzi')
                  }}
                  opzioni={[
                    { valore: 'elementi', etichetta: 'Elementi dentali' },
                    { valore: 'arcata', etichetta: 'Arcata' },
                    { valore: 'pezzi', etichetta: 'Quantità' },
                  ]}
                />
              </div>
            </Campo>
            {vedePrezzi && (
              <Campo etichetta={`Prezzo di listino ${unita(dati)} (€)`} aiuto="Si propone da solo quando si registra un lavoro.">
                <CampoTesto
                  inputMode="decimal"
                  value={prezzo}
                  placeholder="Nessuno"
                  onChange={(e) => {
                    setPrezzo(e.target.value)
                    setErrore('')
                  }}
                  className="tabular w-40"
                />
              </Campo>
            )}
          </>
        )}

        {dati.tono && (
          <Campo etichetta="Colore">
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Colore">
              {TONI.map((t) => (
                <button
                  key={t.tono}
                  type="button"
                  role="radio"
                  aria-checked={dati.tono === t.tono}
                  aria-label={t.nome}
                  title={t.nome}
                  onClick={() => cambia('tono', t.tono)}
                  className={cx('grid size-8 place-items-center rounded-full ring-offset-2 ring-offset-surface transition', dati.tono === t.tono ? 'ring-2 ring-accent' : 'hover:bg-surface-3')}
                >
                  <span className={cx('size-4 rounded-full', punto[t.tono])} />
                </button>
              ))}
            </div>
          </Campo>
        )}

        {elenco === 'materialeRicevuto' && (
          <label className="flex items-center gap-3">
            <Interruttore attivo={dati.daRestituire} onCambia={(v) => cambia('daRestituire', v)} etichetta="Proponi da restituire" />
            <span className="text-fg">Proponi «da restituire» quando si sceglie</span>
          </label>
        )}

        {elenco === 'priorita' && (
          <label className="flex items-center gap-3">
            <Interruttore attivo={dati.predefinita} onCambia={(v) => cambia('predefinita', v)} etichetta="Priorità proposta" />
            <span className="text-fg">Proposta per le lavorazioni nuove</span>
          </label>
        )}

        {elenco !== 'priorita' && (
          <div className="flex flex-col gap-1">
            <label className={cx('flex items-center gap-3', delGiro && 'opacity-60')}>
              <Interruttore attivo={dati.attiva} onCambia={(v) => !delGiro && cambia('attiva', v)} etichetta="Attiva" />
              <span className="text-fg">Attiva</span>
            </label>
            <p className="text-[0.8rem] text-fg-3">
              {delGiro
                ? 'Serve al giro: resta sempre attiva.'
                : 'Le voci disattivate non vengono più proposte, ma restano nei lavori già registrati.'}
            </p>
          </div>
        )}

        {voce && usata && eliminabile && (
          <p className="flex items-start gap-2 text-[0.84rem] text-fg-3">
            <Info className="mt-0.5 size-4 shrink-0" />
            {elenco === 'categorie' ? 'Contiene delle tipologie: non si può eliminare, ma si può disattivare.' : 'È già usata: non si può eliminare, ma si può disattivare.'}
          </p>
        )}
        <ErroreGenerale testo={errore} />
      </form>
    </Dialogo>
  )
}

/* ------------------------------------------------------------------ Sezioni */

const usoLavorazioni = (n: number) => plurale(n, 'lavorazione', 'lavorazioni')

export function StatiDesktop() {
  const r = useConfigurazione()
  const [apri, setApri] = useState<Apertura | null>(null)
  const c = r.dati
  return (
    <>
      <Intestazione
        titolo="Stati e priorità"
        testo="Gli stati seguono il lavoro dalla ricezione alla consegna. Ogni stato appartiene a un gruppo fisso: così la pagina Oggi, il giro e i riepiloghi sanno sempre cosa è in corso, pronto o consegnato."
      />
      {!c ? (
        <Caricamento errore={r.errore} />
      ) : (
        <div className="flex flex-col gap-5">
          <ElencoVoci
            elenco="stati"
            titolo="Stati delle lavorazioni"
            sottotitolo="Nell’ordine in cui compaiono nella lavagna e nei menu"
            voci={c.stati}
            uso={usoLavorazioni}
            dettaglio={(v) =>
              v.fase && NOMI_FASE[v.fase].toLowerCase() !== v.nome.toLowerCase() && <span className="shrink-0 text-[0.82rem] text-fg-3">{NOMI_FASE[v.fase]}</span>
            }
            onModifica={(v) => setApri({ elenco: 'stati', voce: v })}
            onNuova={() => setApri({ elenco: 'stati', voce: null })}
            onRiordinato={() => aggiornaTutto(r.ricarica)}
          />
          <ElencoVoci
            elenco="priorita"
            titolo="Priorità"
            sottotitolo="Tre livelli fissi: si possono rinominare e cambiare di colore"
            voci={c.priorita}
            riordinabile={false}
            dettaglio={(v) => v.predefinita && <span className="shrink-0 text-[0.82rem] text-fg-3">proposta</span>}
            onModifica={(v) => setApri({ elenco: 'priorita', voce: v })}
            onRiordinato={() => aggiornaTutto(r.ricarica)}
          />
          <Suggerimento tono="blue" icona={<Info />}>
            Uno stato usato da qualche lavorazione non si elimina: si disattiva e non viene più proposto. Ogni gruppo tiene sempre almeno uno stato attivo.
          </Suggerimento>
        </div>
      )}
      {apri && c && <DialogoVoce apertura={apri} configurazione={c} onChiudi={() => setApri(null)} onSalvato={() => aggiornaTutto(r.ricarica)} />}
    </>
  )
}

export function TipologieDesktop() {
  const r = useConfigurazione()
  const vedePrezzi = usePermesso('prezzi')
  const [apri, setApri] = useState<Apertura | null>(null)
  const c = r.dati
  return (
    <>
      <Intestazione
        titolo="Tipologie e listino"
        testo={
          vedePrezzi
            ? 'I lavori che fa il laboratorio, con il loro prezzo: quando si registra una lavorazione il prezzo si compila da solo. Per cambiarlo scrivi sulla riga. I lavori già registrati non cambiano mai.'
            : 'Le voci proposte quando si registra una lavorazione. I lavori già registrati non cambiano mai.'
        }
      />
      {!c ? (
        <Caricamento errore={r.errore} />
      ) : (
        <div className="flex flex-col gap-5">
          <ElencoVoci
            elenco="categorie"
            titolo="Categorie"
            sottotitolo="Raggruppano le tipologie"
            voci={c.categorie}
            uso={(n) => plurale(n, 'tipologia', 'tipologie')}
            onModifica={(v) => setApri({ elenco: 'categorie', voce: v })}
            onNuova={() => setApri({ elenco: 'categorie', voce: null })}
            onRiordinato={() => aggiornaTutto(r.ricarica)}
          />
          {c.categorie.map((cat) => (
            <ElencoVoci
              key={cat.id}
              elenco="tipologie"
              titolo={
                <span className={cx('flex items-center gap-2', !cat.attiva && 'text-fg-3')}>
                  {cat.tono && <Puntino tono={cat.tono} />}
                  {cat.nome}
                  {!cat.attiva && <span className="text-[0.8rem] font-normal">(disattivata)</span>}
                </span>
              }
              voci={c.tipologie.filter((t) => t.categoriaId === cat.id)}
              uso={(n) => plurale(n, 'voce', 'voci')}
              dettaglio={(v) => <span className="shrink-0 text-[0.82rem] text-fg-3">{unita({ perElementi: !!v.perElementi, aPezzi: !!v.aPezzi })}</span>}
              aDestra={vedePrezzi ? (v) => <PrezzoInRiga voce={v} onSalvato={() => aggiornaTutto(r.ricarica)} /> : undefined}
              onModifica={(v) => setApri({ elenco: 'tipologie', voce: v })}
              onNuova={() => setApri({ elenco: 'tipologie', voce: null, categoriaId: cat.id })}
              onRiordinato={() => aggiornaTutto(r.ricarica)}
            />
          ))}
          <div className="grid gap-5 lg:grid-cols-2">
            <ElencoVoci
              elenco="materiali"
              titolo="Materiali"
              voci={c.materiali}
              onModifica={(v) => setApri({ elenco: 'materiali', voce: v })}
              onNuova={() => setApri({ elenco: 'materiali', voce: null })}
              onRiordinato={() => aggiornaTutto(r.ricarica)}
            />
            <ElencoVoci
              elenco="colori"
              titolo="Colori"
              voci={c.colori}
              onModifica={(v) => setApri({ elenco: 'colori', voce: v })}
              onNuova={() => setApri({ elenco: 'colori', voce: null })}
              onRiordinato={() => aggiornaTutto(r.ricarica)}
            />
          </div>
        </div>
      )}
      {apri && c && <DialogoVoce apertura={apri} configurazione={c} onChiudi={() => setApri(null)} onSalvato={() => aggiornaTutto(r.ricarica)} />}
    </>
  )
}

export function AltriElenchiDesktop() {
  const r = useConfigurazione()
  const elenchi = useElenchi()
  const [apri, setApri] = useState<Apertura | null>(null)
  const [lab, setLab] = useState<LaboratorioEsternoApi | 'nuovo' | null>(null)
  const c = r.dati
  return (
    <>
      <Intestazione titolo="Altri elenchi" testo="Materiale che arriva dagli studi, motivi dei rifacimenti e laboratori a cui si affidano alcuni lavori." />
      {!c ? (
        <Caricamento errore={r.errore} />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <ElencoVoci
              elenco="materialeRicevuto"
              titolo="Materiale ricevuto"
              voci={c.materialeRicevuto}
              dettaglio={(v) => v.daRestituire && <span className="shrink-0 text-[0.82rem] text-fg-3">da restituire</span>}
              onModifica={(v) => setApri({ elenco: 'materialeRicevuto', voce: v })}
              onNuova={() => setApri({ elenco: 'materialeRicevuto', voce: null })}
              onRiordinato={() => aggiornaTutto(r.ricarica)}
            />
            <ElencoVoci
              elenco="motiviRifacimento"
              titolo="Motivi di rifacimento"
              voci={c.motiviRifacimento}
              onModifica={(v) => setApri({ elenco: 'motiviRifacimento', voce: v })}
              onNuova={() => setApri({ elenco: 'motiviRifacimento', voce: null })}
              onRiordinato={() => aggiornaTutto(r.ricarica)}
            />
          </div>
          <Scheda
            titolo="Laboratori esterni"
            sottotitolo="A cui si affidano alcuni lavori (es. gli scheletrati)"
            corpo="p-0"
            azioni={<Pulsante taglia="sm" variante="fantasma" icona={<Plus />} onClick={() => setLab('nuovo')}>Aggiungi</Pulsante>}
          >
            {elenchi?.laboratoriEsterni.length === 0 && (
              <p className="px-4 py-3 text-[0.9rem] text-fg-3">Nessun laboratorio esterno. Si possono aggiungere anche mentre si affida un lavoro.</p>
            )}
            <ul>
              {elenchi?.laboratoriEsterni.map((l) => (
                <li key={l.id} className="flex min-h-11 items-center gap-3 border-b border-line px-4 py-1.5 last:border-0">
                  <button type="button" onClick={() => setLab(l)} className={cx('min-w-0 truncate text-left text-[0.93rem] hover:underline', l.attivo ? 'text-fg' : 'text-fg-3')}>
                    {l.nome}
                  </button>
                  {!l.attivo && <span className="shrink-0 rounded-full bg-surface-3 px-2 py-0.5 text-[0.75rem] text-fg-3">disattivato</span>}
                  <span className="flex-1 truncate text-[0.84rem] text-fg-3">{[l.telefono, l.email].filter(Boolean).join(' · ')}</span>
                  <PulsanteIcona etichetta={`Modifica: ${l.nome}`} className="size-7 shrink-0" onClick={() => setLab(l)}>
                    <Pencil />
                  </PulsanteIcona>
                </li>
              ))}
            </ul>
          </Scheda>
          <Suggerimento tono="blue" icona={<Info />}>
            Le etichette dei clienti (es. «Catena») si scrivono direttamente nella scheda del cliente e spariscono da sole quando nessuno le usa più.
          </Suggerimento>
        </div>
      )}
      {apri && c && <DialogoVoce apertura={apri} configurazione={c} onChiudi={() => setApri(null)} onSalvato={() => aggiornaTutto(r.ricarica)} />}
      {lab && <DialogoLaboratorioEsterno lab={lab === 'nuovo' ? null : lab} onChiudi={() => setLab(null)} />}
    </>
  )
}

/** Tipi di impegno e di attività: stanno nella sezione "Agenda e orari". */
export function TipiAgenda() {
  const r = useConfigurazione()
  const [apri, setApri] = useState<Apertura | null>(null)
  const c = r.dati
  if (!c) return <Caricamento errore={r.errore} />
  return (
    <>
      <div className="grid gap-5 lg:grid-cols-2">
        <ElencoVoci
          elenco="tipiImpegno"
          titolo="Tipi di appuntamento"
          voci={c.tipiImpegno}
          onModifica={(v) => setApri({ elenco: 'tipiImpegno', voce: v })}
          onNuova={() => setApri({ elenco: 'tipiImpegno', voce: null })}
          onRiordinato={() => aggiornaTutto(r.ricarica)}
        />
        <ElencoVoci
          elenco="tipiAttivita"
          titolo="Tipi di attività"
          voci={c.tipiAttivita}
          dettaglio={(v) => v.tappa && <span className="shrink-0 text-[0.82rem] text-fg-3">giro</span>}
          onModifica={(v) => setApri({ elenco: 'tipiAttivita', voce: v })}
          onNuova={() => setApri({ elenco: 'tipiAttivita', voce: null })}
          onRiordinato={() => aggiornaTutto(r.ricarica)}
        />
      </div>
      {apri && <DialogoVoce apertura={apri} configurazione={c} onChiudi={() => setApri(null)} onSalvato={() => aggiornaTutto(r.ricarica)} />}
    </>
  )
}

/* ------------------------------------------------------------------ Laboratorio esterno */

function DialogoLaboratorioEsterno({ lab, onChiudi }: { lab: LaboratorioEsternoApi | null; onChiudi: () => void }) {
  const avviso = useAvviso()
  const [dati, setDati] = useState({
    nome: lab?.nome ?? '',
    telefono: lab?.telefono ?? '',
    email: lab?.email ?? '',
    indirizzo: lab?.indirizzo ?? '',
    note: lab?.note ?? '',
    attivo: lab?.attivo ?? true,
  })
  const [errore, setErrore] = useState('')
  const [invio, setInvio] = useState(false)
  const cambia = <K extends keyof typeof dati>(k: K, v: (typeof dati)[K]) => {
    setDati((d) => ({ ...d, [k]: v }))
    setErrore('')
  }
  const salva = async (e: FormEvent) => {
    e.preventDefault()
    setInvio(true)
    try {
      await api.salvaLaboratorioEsterno(lab?.id ?? null, dati)
      await ricaricaElenchi()
      avviso({ tipo: 'successo', testo: lab ? 'Laboratorio esterno salvato' : `Laboratorio aggiunto: ${dati.nome.trim()}` })
      onChiudi()
    } catch (err) {
      setErrore(messaggioErrore(err))
    } finally {
      setInvio(false)
    }
  }
  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={lab ? 'Modifica laboratorio esterno' : 'Nuovo laboratorio esterno'}
      piede={
        <>
          <Pulsante variante="fantasma" onClick={onChiudi} disabled={invio}>Annulla</Pulsante>
          <Pulsante type="submit" form="dialogo-lab" variante="primario" disabled={invio || !dati.nome.trim()}>Salva</Pulsante>
        </>
      }
    >
      <form id="dialogo-lab" onSubmit={salva} className="grid gap-4 sm:grid-cols-2">
        <Campo etichetta="Nome" obbligatorio className="sm:col-span-2">
          <CampoTesto value={dati.nome} onChange={(e) => cambia('nome', e.target.value)} maxLength={80} />
        </Campo>
        <Campo etichetta="Telefono">
          <CampoTesto value={dati.telefono} onChange={(e) => cambia('telefono', e.target.value)} maxLength={25} />
        </Campo>
        <Campo etichetta="Email">
          <CampoTesto value={dati.email} onChange={(e) => cambia('email', e.target.value)} maxLength={100} />
        </Campo>
        <Campo etichetta="Indirizzo" className="sm:col-span-2">
          <CampoTesto value={dati.indirizzo} onChange={(e) => cambia('indirizzo', e.target.value)} maxLength={160} />
        </Campo>
        <Campo etichetta="Note" className="sm:col-span-2">
          <AreaTesto value={dati.note} onChange={(e) => cambia('note', e.target.value)} rows={2} maxLength={1000} />
        </Campo>
        {lab && (
          <label className="flex items-center gap-3 sm:col-span-2">
            <Interruttore attivo={dati.attivo} onCambia={(v) => cambia('attivo', v)} etichetta="Attivo" />
            <span className="text-fg">Attivo: proposto quando si affida un lavoro</span>
          </label>
        )}
        <div className="sm:col-span-2">
          <ErroreGenerale testo={errore} />
        </div>
      </form>
    </Dialogo>
  )
}
