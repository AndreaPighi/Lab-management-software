/**
 * Finestre del modulo 3: ritiro o altra tappa del giro, attività, ritiro fatto.
 * La logica applicativa ricontrolla tutto: gli errori tornano accanto al campo giusto.
 */
import { useEffect, useState, type FormEvent } from 'react'
import { addDays } from 'date-fns'
import { ClipboardPlus, Info, Link2 } from 'lucide-react'
import {
  api,
  messaggioErrore,
  type AttivitaApi,
  type ClienteInElenco,
  type ContattoApi,
  type DatiAttivita,
  type LavorazioneInElenco,
  type SchedaClienteApi,
} from '../../api/desktop'
import { useDesktop } from '../../api/sessione-desktop'
import type { Id } from '../../api/types'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { AreaTesto, Campo, CampoTesto, Pulsante, Segmenti, Selezione, Suggerimento } from '../../components/ui'
import { useCreazione } from '../../features/layout/creazione-contesto'
import { aISO, oggi } from '../../lib/dates'
import { cx } from '../../lib/format'
import { useUtente } from '../../lib/sessione'
import { NOMI_RUOLO_CONTATTO, PulsanteConferma } from '../clienti/dialoghi'
import { ErroreGenerale, smista, type Errori } from '../errori'
import { eAperta, nomeCompleto, persona, useElenchi } from '../lavorazioni/elenchi'
import { attivitaCambiate, giornoRelativo, tipoAttivitaDi, tipoDellaTappa, useElenchiAgenda } from './elenchi'

const CAMPI: Record<string, string> = {
  TITOLO: 'titolo', SCADENZA: 'giorno', ORA: 'ora', CLIENTE: 'cliente', CONTATTO: 'contatto', LAVORAZIONE: 'lavorazione',
  ASSEGNATA: 'assegnata', PRIORITA: 'priorita', NOTE: 'note',
}

/** Clienti da scegliere e, per quello scelto, contatti e "da ricordare". */
function useCliente(clienteId: string) {
  const [clienti, setClienti] = useState<ClienteInElenco[]>([])
  const [scheda, setScheda] = useState<SchedaClienteApi | null>(null)
  useEffect(() => {
    api.clienti().then(setClienti, () => setClienti([]))
  }, [])
  useEffect(() => {
    if (!clienteId) return
    let attivo = true
    api.schedaCliente(clienteId).then(
      (s) => attivo && setScheda(s),
      () => attivo && setScheda(null),
    )
    return () => {
      attivo = false
    }
  }, [clienteId])
  return {
    clienti: clienti.filter((c) => !c.archiviato || c.id === clienteId),
    scheda: clienteId && scheda?.cliente.id === clienteId ? scheda : null,
  }
}

const nomeContatto = (k: ContattoApi) => (k.ruolo === 'dentista' ? nomeCompleto(k) : `${nomeCompleto(k)} (${NOMI_RUOLO_CONTATTO[k.ruolo].toLowerCase()})`)

function DaRicordare({ testo }: { testo: string }) {
  if (!testo) return null
  return (
    <Suggerimento icona={<Info />}>
      <span className="font-semibold">Da ricordare: </span>
      <span className="whitespace-pre-line">{testo}</span>
    </Suggerimento>
  )
}

/** Oggi, Domani o un altro giorno (con il calendario). */
function SceltaGiorno({ giorno, onCambia, errore }: { giorno: string; onCambia: (g: string) => void; errore?: string }) {
  const oggiISO = aISO(oggi())
  const domaniISO = aISO(addDays(oggi(), 1))
  const [altro, setAltro] = useState(giorno !== oggiISO && giorno !== domaniISO)
  const scelta = altro ? 'altro' : giorno === oggiISO ? 'oggi' : giorno === domaniISO ? 'domani' : 'altro'
  return (
    <>
      <Campo etichetta="Quando" errore={scelta === 'altro' ? undefined : errore}>
        <Segmenti
          nome="Quando"
          valore={scelta}
          onCambia={(v) => {
            setAltro(v === 'altro')
            if (v === 'oggi') onCambia(oggiISO)
            if (v === 'domani') onCambia(domaniISO)
          }}
          opzioni={[
            { valore: 'oggi', etichetta: 'Oggi' },
            { valore: 'domani', etichetta: 'Domani' },
            { valore: 'altro', etichetta: 'Altro giorno' },
          ]}
        />
      </Campo>
      {scelta === 'altro' && (
        <Campo etichetta="Giorno" errore={errore}>
          <CampoTesto type="date" value={giorno} onChange={(x) => onCambia(x.target.value)} className="w-40" />
        </Campo>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ Ritiro o altra tappa */

/**
 * "Ritiro da fare" (tasto R): quando il dentista chiama bastano studio, chi ha chiamato e giorno.
 * Il ritiro compare nel giro di quel giorno. "Altra tappa" è per il resto (fornitore, banca…).
 */
export function DialogoRitiro({
  attivita,
  clienteIniziale,
  giornoIniziale,
  onChiudi,
  onSalvata,
}: {
  /** Presente quando si modifica. */
  attivita?: AttivitaApi
  clienteIniziale?: string
  giornoIniziale?: string
  onChiudi: () => void
  onSalvata?: (a: AttivitaApi) => void
}) {
  const ea = useElenchiAgenda()
  const avviso = useAvviso()
  const modifica = !!attivita
  const [tipo, setTipo] = useState<'ritiro' | 'tappa'>(attivita?.tappa === 'tappa' ? 'tappa' : 'ritiro')
  const [clienteId, setClienteId] = useState(attivita?.clienteId ?? clienteIniziale ?? '')
  const [contattoId, setContattoId] = useState(attivita?.contattoId ?? '')
  const [giorno, setGiorno] = useState(attivita?.scadenza ?? giornoIniziale ?? aISO(oggi()))
  const [ora, setOra] = useState(attivita?.ora ?? '')
  const [titolo, setTitolo] = useState(attivita?.tappa === 'tappa' ? attivita.titolo : '')
  const [note, setNote] = useState(attivita?.note ?? '')
  const [tentato, setTentato] = useState(false)
  const [errori, setErrori] = useState<Errori>({})
  const [generale, setGenerale] = useState('')
  const [invio, setInvio] = useState(false)
  const { clienti, scheda } = useCliente(clienteId)

  if (!ea) return null
  const ritiro = tipo === 'ritiro'
  const contatti = scheda?.contatti.filter((k) => k.attivo || k.id === contattoId) ?? []
  const locali: Errori = {
    cliente: ritiro && !clienteId ? 'Scegli lo studio da cui ritirare.' : undefined,
    titolo: !ritiro && !titolo.trim() ? 'Scrivi dove andare o cosa fare.' : undefined,
    giorno: !giorno ? 'Scegli il giorno.' : undefined,
  }
  const errore = (k: string) => errori[k] ?? (tentato ? locali[k] : undefined)

  const salva = async (ev: FormEvent) => {
    ev.preventDefault()
    setTentato(true)
    setErrori({})
    setGenerale('')
    if (Object.values(locali).some(Boolean)) return
    const tipoId = attivita?.tipoId ?? tipoDellaTappa(ea, tipo)?.id
    if (!tipoId) return setGenerale('Il tipo di attività per il giro non è disponibile.')
    const dati: DatiAttivita = {
      tipoId,
      titolo: ritiro ? (attivita?.titolo ?? '') : titolo.trim(),
      scadenza: giorno,
      ora: ora || null,
      clienteId: clienteId || null,
      contattoId: contattoId || null,
      lavorazioneId: attivita?.lavorazioneId ?? null,
      assegnataA: attivita?.assegnataA ?? null,
      prioritaId: attivita?.prioritaId ?? null,
      promemoria: attivita?.promemoria ?? false,
      note,
    }
    setInvio(true)
    try {
      const a = await api.salvaAttivita(attivita?.id ?? null, dati)
      attivitaCambiate()
      const nome = ritiro ? 'Ritiro' : 'Tappa'
      avviso({
        tipo: 'successo',
        testo: modifica ? `${nome} aggiornat${ritiro ? 'o' : 'a'}` : `${nome} aggiunt${ritiro ? 'o' : 'a'} al giro di ${giornoRelativo(giorno).toLowerCase()}`,
      })
      onSalvata?.(a)
      onChiudi()
    } catch (err) {
      smista(err, CAMPI, setErrori, setGenerale)
      setInvio(false)
    }
  }

  const elimina = async () => {
    if (!attivita) return
    try {
      await api.eliminaAttivita(attivita.id)
      attivitaCambiate()
      avviso({ tipo: 'successo', testo: ritiro ? 'Ritiro eliminato' : 'Tappa eliminata' })
      onChiudi()
    } catch (err) {
      setGenerale(messaggioErrore(err))
    }
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={modifica ? (ritiro ? 'Modifica il ritiro' : 'Modifica la tappa') : ritiro ? 'Ritiro da fare' : 'Altra tappa del giro'}
      descrizione={modifica ? undefined : 'Comparirà nel giro del giorno scelto.'}
      piede={
        <>
          {modifica && (
            <span className="mr-auto">
              <PulsanteConferma onConferma={() => void elimina()}>Elimina</PulsanteConferma>
            </span>
          )}
          <Pulsante variante="fantasma" onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante type="submit" form="modulo-ritiro" variante="primario" disabled={invio}>
            {modifica ? 'Salva' : 'Aggiungi al giro'}
          </Pulsante>
        </>
      }
    >
      <form id="modulo-ritiro" onSubmit={salva} className="flex flex-col gap-4">
        {!modifica && (
          <Segmenti
            nome="Tipo di tappa"
            valore={tipo}
            onCambia={(v) => {
              setTipo(v)
              setErrori({})
            }}
            opzioni={[
              { valore: 'ritiro', etichetta: 'Ritiro da uno studio' },
              { valore: 'tappa', etichetta: 'Altra tappa' },
            ]}
            taglia="sm"
          />
        )}
        {!ritiro && (
          <Campo etichetta="Dove o cosa" obbligatorio errore={errore('titolo')}>
            <CampoTesto value={titolo} onChange={(x) => setTitolo(x.target.value)} maxLength={200} placeholder="es. Ritirare i dischi dal fornitore" />
          </Campo>
        )}
        <Campo etichetta={ritiro ? 'Studio' : 'Cliente'} obbligatorio={ritiro} errore={errore('cliente')} aiuto={ritiro ? undefined : 'Facoltativo.'}>
          <Selezione
            value={clienteId}
            onChange={(x) => {
              setClienteId(x.target.value)
              setContattoId('')
            }}
          >
            <option value="">{ritiro ? 'Scegli lo studio…' : 'Nessuno'}</option>
            {clienti.map((c) => (
              <option key={c.id} value={c.id}>{c.nome}{c.citta ? ` – ${c.citta}` : ''}</option>
            ))}
          </Selezione>
        </Campo>
        <DaRicordare testo={scheda?.cliente.daRicordare ?? ''} />
        {contatti.length > 0 && (
          <Campo etichetta={ritiro ? 'Chi ha chiamato' : 'Contatto'} errore={errore('contatto')}>
            <Selezione value={contattoId} onChange={(x) => setContattoId(x.target.value)}>
              <option value="">Non indicato</option>
              {contatti.map((k) => <option key={k.id} value={k.id}>{nomeContatto(k)}</option>)}
            </Selezione>
          </Campo>
        )}
        <div className="flex flex-wrap items-start gap-3">
          <SceltaGiorno giorno={giorno} onCambia={setGiorno} errore={errore('giorno')} />
          <Campo etichetta="Entro le" errore={errore('ora')} aiuto="Facoltativo.">
            <CampoTesto type="time" value={ora} onChange={(x) => setOra(x.target.value)} className="w-28" />
          </Campo>
        </div>
        <Campo etichetta="Note" errore={errore('note')}>
          <AreaTesto
            value={note}
            onChange={(x) => setNote(x.target.value)}
            maxLength={1000}
            className="min-h-16"
            placeholder={ritiro ? 'es. corona su impianto, impronta in segreteria' : undefined}
          />
        </Campo>
        <ErroreGenerale testo={generale} />
      </form>
    </Dialogo>
  )
}

/* ------------------------------------------------------------------ Attività */

/** Nuova attività (tasto T) o modifica. Ritiri e tappe hanno la loro finestra. */
export function DialogoAttivita({
  attivita,
  clienteIniziale,
  lavorazioneIniziale,
  onChiudi,
  onSalvata,
}: {
  attivita?: AttivitaApi
  clienteIniziale?: string
  lavorazioneIniziale?: string
  onChiudi: () => void
  onSalvata?: (a: AttivitaApi) => void
}) {
  const ea = useElenchiAgenda()
  const e = useElenchi()
  const io = useUtente()
  const profili = useDesktop((s) => s.avvio?.profili ?? [])
  const avviso = useAvviso()
  const modifica = !!attivita
  const automatica = !!attivita?.automatica
  const [titolo, setTitolo] = useState(attivita?.titolo ?? '')
  const [tipoId, setTipoId] = useState(attivita?.tipoId ?? '')
  const [giorno, setGiorno] = useState(attivita ? (attivita.scadenza ?? '') : aISO(oggi()))
  const [ora, setOra] = useState(attivita?.ora ?? '')
  const [prioritaId, setPrioritaId] = useState(attivita?.prioritaId ?? '')
  const [clienteId, setClienteId] = useState(attivita?.clienteId ?? clienteIniziale ?? '')
  const [contattoId, setContattoId] = useState(attivita?.contattoId ?? '')
  const [lavorazioneId, setLavorazioneId] = useState(attivita?.lavorazioneId ?? lavorazioneIniziale ?? '')
  const [assegnataA, setAssegnataA] = useState(attivita ? (attivita.assegnataA ?? '') : io.id)
  const [promemoria, setPromemoria] = useState(attivita?.promemoria ?? false)
  const [note, setNote] = useState(attivita?.note ?? '')
  const [lavorazioni, setLavorazioni] = useState<LavorazioneInElenco[]>([])
  const [tentato, setTentato] = useState(false)
  const [errori, setErrori] = useState<Errori>({})
  const [generale, setGenerale] = useState('')
  const [invio, setInvio] = useState(false)
  const { clienti, scheda } = useCliente(clienteId)

  useEffect(() => {
    if (!clienteId) return
    let attivo = true
    api.lavorazioni({ clienteId }).then(
      (v) => attivo && setLavorazioni(v),
      () => attivo && setLavorazioni([]),
    )
    return () => {
      attivo = false
    }
  }, [clienteId])

  if (!ea || !e) return null
  const tipi = ea.tipiAttivita.filter((t) => !t.tappa && (t.attivo || t.id === tipoId))
  const tipoEffettivo = tipoId || tipi[0]?.id || ''
  const prioritaEffettiva = prioritaId || e.priorita.find((p) => p.predefinita)?.id || ''
  const contatti = scheda?.contatti.filter((k) => k.attivo || k.id === contattoId) ?? []
  const delCliente = clienteId ? lavorazioni.filter((l) => l.clienteId === clienteId && (eAperta(l.fase) || l.id === lavorazioneId)) : []
  const persone = profili.filter((p) => p.attivo !== false || p.id === assegnataA)

  const locali: Errori = {
    titolo: !titolo.trim() ? 'Scrivi cosa c’è da fare.' : undefined,
    giorno: (automatica || promemoria) && !giorno ? (automatica ? 'Questa attività segue la lavorazione: serve una data.' : 'Per il promemoria serve una scadenza.') : undefined,
    ora: ora && !giorno ? 'Per indicare l’ora serve anche il giorno.' : undefined,
  }
  const errore = (k: string) => errori[k] ?? (tentato ? locali[k] : undefined)
  const tocca = (k: string) => setErrori((x) => (x[k] ? { ...x, [k]: undefined } : x))

  const salva = async (ev: FormEvent) => {
    ev.preventDefault()
    setTentato(true)
    setErrori({})
    setGenerale('')
    if (Object.values(locali).some(Boolean)) return
    const dati: DatiAttivita = {
      tipoId: tipoEffettivo,
      titolo: titolo.trim(),
      scadenza: giorno || null,
      ora: (giorno && ora) || null,
      clienteId: clienteId || null,
      contattoId: contattoId || null,
      lavorazioneId: lavorazioneId || null,
      assegnataA: assegnataA || null,
      prioritaId: prioritaEffettiva || null,
      promemoria: promemoria && !!giorno,
      note,
    }
    setInvio(true)
    try {
      const a = await api.salvaAttivita(attivita?.id ?? null, dati)
      attivitaCambiate()
      avviso({ tipo: 'successo', testo: modifica ? 'Attività aggiornata' : dati.promemoria ? 'Attività aggiunta con promemoria' : 'Attività aggiunta' })
      onSalvata?.(a)
      onChiudi()
    } catch (err) {
      smista(err, CAMPI, setErrori, setGenerale)
      setInvio(false)
    }
  }

  const elimina = async () => {
    if (!attivita) return
    try {
      await api.eliminaAttivita(attivita.id)
      attivitaCambiate()
      avviso({ tipo: 'successo', testo: 'Attività eliminata' })
      onChiudi()
    } catch (err) {
      setGenerale(messaggioErrore(err))
    }
  }

  const rapido = 'rounded-md bg-surface-3 px-2 py-1 text-[0.8rem] font-medium text-fg-2 hover:bg-accent-soft hover:text-accent-soft-fg'

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      larghezza="max-w-xl"
      titolo={modifica ? 'Modifica l’attività' : 'Nuova attività'}
      piede={
        <>
          {modifica && (
            <span className="mr-auto">
              <PulsanteConferma onConferma={() => void elimina()}>Elimina</PulsanteConferma>
            </span>
          )}
          <Pulsante variante="fantasma" onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante type="submit" form="modulo-attivita" variante="primario" disabled={invio}>
            {modifica ? 'Salva' : 'Aggiungi'}
          </Pulsante>
        </>
      }
    >
      <form id="modulo-attivita" onSubmit={salva} className="flex flex-col gap-4">
        {automatica && (
          <Suggerimento tono="blue" icona={<Link2 />}>
            Creata dalla lavorazione {attivita?.lavorazione}: spostando la data si sposta anche quella della lavorazione.
          </Suggerimento>
        )}
        <Campo etichetta="Cosa c’è da fare" obbligatorio errore={errore('titolo')}>
          <CampoTesto
            value={titolo}
            onChange={(x) => {
              setTitolo(x.target.value)
              tocca('titolo')
            }}
            maxLength={200}
            placeholder="es. Chiamare il dentista per il colore"
          />
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo etichetta="Tipo">
            <Selezione value={tipoEffettivo} onChange={(x) => setTipoId(x.target.value)} disabled={automatica}>
              {(automatica ? [tipoAttivitaDi(ea, tipoEffettivo)] : tipi).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </Selezione>
          </Campo>
          <Campo etichetta="Per chi" errore={errore('assegnata')}>
            <Selezione value={assegnataA} onChange={(x) => setAssegnataA(x.target.value)}>
              <option value="">Chiunque</option>
              {persone.map((p) => <option key={p.id} value={p.id}>{p.id === io.id ? `${p.nome} (io)` : p.nome}</option>)}
            </Selezione>
          </Campo>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Campo etichetta="Scadenza" errore={errore('giorno')}>
            <CampoTesto type="date" value={giorno} onChange={(x) => setGiorno(x.target.value)} className="w-40" />
          </Campo>
          <Campo etichetta="Ora" errore={errore('ora')}>
            <CampoTesto type="time" value={ora} onChange={(x) => setOra(x.target.value)} className="w-28" disabled={!giorno} />
          </Campo>
          <div className={cx('flex gap-1', (errore('giorno') || errore('ora')) ? 'mb-6' : 'mb-1')}>
            <button type="button" className={rapido} onClick={() => setGiorno(aISO(oggi()))}>Oggi</button>
            <button type="button" className={rapido} onClick={() => setGiorno(aISO(addDays(oggi(), 1)))}>Domani</button>
            {!automatica && (
              <button
                type="button"
                className={rapido}
                onClick={() => {
                  setGiorno('')
                  setOra('')
                  setPromemoria(false)
                }}
              >
                Senza data
              </button>
            )}
          </div>
        </div>
        <Campo etichetta="Priorità" errore={errore('priorita')}>
          <Segmenti
            nome="Priorità"
            valore={prioritaEffettiva}
            onCambia={setPrioritaId}
            opzioni={e.priorita.map((p) => ({ valore: p.id, etichetta: p.nome }))}
            taglia="sm"
          />
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo etichetta="Cliente" errore={errore('cliente')}>
            <Selezione
              value={clienteId}
              disabled={automatica}
              onChange={(x) => {
                setClienteId(x.target.value)
                setContattoId('')
                setLavorazioneId('')
                setLavorazioni([])
              }}
            >
              <option value="">Nessuno</option>
              {clienti.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Selezione>
          </Campo>
          <Campo etichetta="Lavorazione" errore={errore('lavorazione')}>
            <Selezione value={lavorazioneId} onChange={(x) => setLavorazioneId(x.target.value)} disabled={!clienteId || automatica}>
              <option value="">Nessuna</option>
              {delCliente.map((l) => <option key={l.id} value={l.id}>{l.codice} · {persona(l)}</option>)}
            </Selezione>
          </Campo>
        </div>
        {contatti.length > 0 && (
          <Campo etichetta="Contatto" errore={errore('contatto')}>
            <Selezione value={contattoId} onChange={(x) => setContattoId(x.target.value)}>
              <option value="">Non indicato</option>
              {contatti.map((k) => <option key={k.id} value={k.id}>{nomeContatto(k)}</option>)}
            </Selezione>
          </Campo>
        )}
        <label className={cx('flex items-start gap-2.5 text-[0.9rem] text-fg', !giorno && 'opacity-50')}>
          <input
            type="checkbox"
            checked={promemoria && !!giorno}
            disabled={!giorno}
            onChange={(x) => setPromemoria(x.target.checked)}
            className="mt-0.5 size-4 accent-[var(--accent)]"
          />
          <span>
            Avvisami con una notifica alla scadenza
            <span className="block text-[0.8rem] text-fg-3">{giorno ? `All’ora indicata${ora ? '' : ' (alle 9 se manca)'}, mentre il programma è aperto.` : 'Serve una scadenza.'}</span>
          </span>
        </label>
        <Campo etichetta="Note" errore={errore('note')}>
          <AreaTesto value={note} onChange={(x) => setNote(x.target.value)} maxLength={1000} className="min-h-16" />
        </Campo>
        <ErroreGenerale testo={generale} />
      </form>
    </Dialogo>
  )
}

/* ------------------------------------------------------------------ Ritiro fatto */

export interface RitiroFatto {
  attivitaId: Id
  clienteId: Id | null
  cliente: string | null
  contattoId: Id | null
  contatto: string | null
}

/**
 * Dopo un ritiro (§4.1): si registra subito la lavorazione con la comanda in mano,
 * oppure più tardi (resta tra i "ritiri da registrare"), oppure non serve (es. solo una riparazione al volo).
 */
export function DialogoRitiroFatto({ r, onChiudi }: { r: RitiroFatto; onChiudi: () => void }) {
  const crea = useCreazione()
  const avviso = useAvviso()
  const nonServe = async () => {
    try {
      await api.ritiroSenzaLavorazione(r.attivitaId)
      attivitaCambiate()
      onChiudi()
    } catch (err) {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
    }
  }
  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo="Ritiro fatto"
      descrizione={[r.cliente, r.contatto].filter(Boolean).join(' · ')}
      piede={
        <>
          <Pulsante variante="fantasma" className="mr-auto" onClick={() => void nonServe()} title="Il ritiro non diventa una lavorazione">
            Nessuna lavorazione
          </Pulsante>
          <Pulsante
            onClick={() => {
              onChiudi()
              avviso({ tipo: 'info', testo: 'Resta tra i ritiri da registrare, nella pagina Giro' })
            }}
          >
            Più tardi
          </Pulsante>
          <Pulsante
            variante="primario"
            icona={<ClipboardPlus />}
            onClick={() => {
              onChiudi()
              crea.lavorazione({ clienteId: r.clienteId ?? undefined, prescrittoreId: r.contattoId ?? undefined, daRitiroId: r.attivitaId })
            }}
          >
            Registra la lavorazione
          </Pulsante>
        </>
      }
    >
      <p className="text-fg-2">Vuoi registrare adesso la lavorazione con i dati della comanda? Studio e dentista sono già compilati.</p>
    </Dialogo>
  )
}
