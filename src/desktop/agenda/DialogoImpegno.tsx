/**
 * Appuntamento nuovo (tasto A, o selezionando una fascia dell'agenda) o da modificare.
 * Tutto il giorno: la fine è la mezzanotte dopo l'ultimo giorno, come la salva il programma.
 */
import { useEffect, useState, type FormEvent } from 'react'
import { addDays, addMinutes, format, parseISO, setMinutes, startOfHour } from 'date-fns'
import { Info } from 'lucide-react'
import {
  api,
  messaggioErrore,
  type ClienteInElenco,
  type DatiImpegno,
  type ImpegnoApi,
  type LavorazioneInElenco,
  type SchedaClienteApi,
} from '../../api/desktop'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { AreaTesto, Campo, CampoTesto, Interruttore, Pulsante, Puntino, Selezione, Suggerimento } from '../../components/ui'
import { aISO, dataConGiorno } from '../../lib/dates'
import { cx } from '../../lib/format'
import { attivitaCambiate, useElenchiAgenda } from '../attivita/elenchi'
import { PulsanteConferma } from '../clienti/dialoghi'
import { ErroreGenerale, smista, type Errori } from '../errori'
import { eAperta, nomeCompleto, persona } from '../lavorazioni/elenchi'

const CAMPI: Record<string, string> = {
  TITOLO: 'titolo', INIZIO: 'inizio', FINE: 'fine', CLIENTE: 'cliente', CONTATTO: 'contatto', LAVORAZIONE: 'lavorazione',
  LUOGO: 'luogo', DESCRIZIONE: 'descrizione',
}

export interface PrecompilaImpegno {
  /** "2026-12-18T09:00" oppure "2026-12-18". */
  inizio?: string
  fine?: string
  tuttoIlGiorno?: boolean
  clienteId?: string
}

/** La prossima mezz'ora; dopo le 19 si propone domattina alle 9. */
function orarioProposto(): { inizio: Date; fine: Date } {
  const adesso = new Date()
  let inizio = adesso.getMinutes() < 30 ? setMinutes(startOfHour(adesso), 30) : addMinutes(startOfHour(adesso), 60)
  if (inizio.getHours() >= 19 || inizio.getHours() < 7) {
    const domani = addDays(adesso, inizio.getHours() < 7 ? 0 : 1)
    inizio = parseISO(`${aISO(domani)}T09:00`)
  }
  return { inizio, fine: addMinutes(inizio, 30) }
}

/** Dai valori salvati (o proposti) ai campi della finestra. */
function campiIniziali(impegno?: ImpegnoApi, p?: PrecompilaImpegno) {
  const tutto = impegno?.tuttoIlGiorno ?? p?.tuttoIlGiorno ?? false
  const proposto = orarioProposto()
  const inizio = impegno?.inizio ?? p?.inizio ?? format(proposto.inizio, "yyyy-MM-dd'T'HH:mm")
  const fine = impegno?.fine ?? p?.fine ?? (p?.inizio ? format(addMinutes(parseISO(p.inizio), 30), "yyyy-MM-dd'T'HH:mm") : format(proposto.fine, "yyyy-MM-dd'T'HH:mm"))
  const i = parseISO(inizio)
  const f = parseISO(fine)
  return {
    tutto,
    giorno: aISO(i),
    oraInizio: tutto ? '09:00' : format(i, 'HH:mm'),
    // Tutto il giorno: la fine salvata è esclusa, il campo mostra l'ultimo giorno compreso.
    fineGiorno: tutto ? aISO(addDays(f, f.getHours() === 0 && f.getMinutes() === 0 && f > i ? -1 : 0)) : aISO(f),
    oraFine: tutto ? '09:30' : format(f, 'HH:mm'),
  }
}

export function DialogoImpegno({
  impegno,
  precompila,
  onChiudi,
  onSalvato,
}: {
  impegno?: ImpegnoApi
  precompila?: PrecompilaImpegno
  onChiudi: () => void
  onSalvato?: (i: ImpegnoApi) => void
}) {
  const ea = useElenchiAgenda()
  const avviso = useAvviso()
  const modifica = !!impegno
  const [iniziali] = useState(() => campiIniziali(impegno, precompila))
  const [tipoId, setTipoId] = useState(impegno?.tipoId ?? '')
  const [titolo, setTitolo] = useState(impegno?.titolo ?? '')
  const [tutto, setTutto] = useState(iniziali.tutto)
  const [giorno, setGiorno] = useState(iniziali.giorno)
  const [oraInizio, setOraInizio] = useState(iniziali.oraInizio)
  const [fineGiorno, setFineGiorno] = useState(iniziali.fineGiorno)
  const [oraFine, setOraFine] = useState(iniziali.oraFine)
  const [clienteId, setClienteId] = useState(impegno?.clienteId ?? precompila?.clienteId ?? '')
  const [contattoId, setContattoId] = useState(impegno?.contattoId ?? '')
  const [lavorazioneId, setLavorazioneId] = useState(impegno?.lavorazioneId ?? '')
  const [luogo, setLuogo] = useState(impegno?.luogo ?? '')
  const [descrizione, setDescrizione] = useState(impegno?.descrizione ?? '')
  const [clienti, setClienti] = useState<ClienteInElenco[]>([])
  const [scheda, setScheda] = useState<SchedaClienteApi | null>(null)
  const [lavorazioni, setLavorazioni] = useState<LavorazioneInElenco[]>([])
  const [tentato, setTentato] = useState(false)
  const [errori, setErrori] = useState<Errori>({})
  const [generale, setGenerale] = useState('')
  const [invio, setInvio] = useState(false)

  useEffect(() => {
    api.clienti().then(setClienti, () => setClienti([]))
  }, [])
  useEffect(() => {
    if (!clienteId) return
    let attivo = true
    Promise.all([api.schedaCliente(clienteId), api.lavorazioni({ clienteId })]).then(
      ([s, l]) => {
        if (!attivo) return
        setScheda(s)
        setLavorazioni(l)
      },
      () => attivo && setScheda(null),
    )
    return () => {
      attivo = false
    }
  }, [clienteId])

  if (!ea) return null
  const tipi = ea.tipiImpegno.filter((t) => t.attivo || t.id === tipoId)
  const tipoEffettivo = tipoId || tipi[0]?.id || ''
  const cliente = clienteId && scheda?.cliente.id === clienteId ? scheda : null
  const dentisti = cliente?.contatti.filter((k) => (k.ruolo === 'dentista' && k.attivo) || k.id === contattoId) ?? []
  const delCliente = cliente ? lavorazioni.filter((l) => eAperta(l.fase) || l.id === lavorazioneId) : []
  const piuGiorni = fineGiorno !== giorno

  const inizio = `${giorno}T${tutto ? '00:00' : oraInizio}`
  const fine = tutto ? `${aISO(addDays(parseISO(fineGiorno || giorno), 1))}T00:00` : `${fineGiorno || giorno}T${oraFine}`
  const locali: Errori = {
    titolo: !titolo.trim() ? 'Scrivi un titolo.' : undefined,
    inizio: !giorno || (!tutto && !oraInizio) ? 'Indica giorno e ora di inizio.' : undefined,
    fine: (!tutto && !oraFine) || fine <= inizio ? (tutto ? 'L’ultimo giorno non può precedere il primo.' : 'L’ora di fine deve seguire quella di inizio.') : undefined,
  }
  const errore = (k: string) => errori[k] ?? (tentato ? locali[k] : undefined)

  const cambiaGiorno = (g: string) => {
    // L'appuntamento si sposta tutto insieme: la fine segue l'inizio.
    if (g && giorno && fineGiorno) {
      const scarto = Math.round((parseISO(fineGiorno).getTime() - parseISO(giorno).getTime()) / 86_400_000)
      setFineGiorno(aISO(addDays(parseISO(g), Math.max(0, scarto))))
    }
    setGiorno(g)
  }

  const salva = async (ev: FormEvent) => {
    ev.preventDefault()
    setTentato(true)
    setErrori({})
    setGenerale('')
    if (Object.values(locali).some(Boolean)) return
    const dati: DatiImpegno = {
      tipoId: tipoEffettivo,
      titolo: titolo.trim(),
      inizio,
      fine,
      tuttoIlGiorno: tutto,
      clienteId: clienteId || null,
      contattoId: contattoId || null,
      lavorazioneId: lavorazioneId || null,
      luogo: luogo.trim(),
      descrizione,
    }
    setInvio(true)
    try {
      const i = await api.salvaImpegno(impegno?.id ?? null, dati)
      attivitaCambiate()
      const quando = `${dataConGiorno(giorno)}${tutto ? '' : ` alle ${oraInizio}`}`
      avviso({ tipo: 'successo', testo: modifica ? 'Appuntamento aggiornato' : `Appuntamento aggiunto: ${quando}` })
      onSalvato?.(i)
      onChiudi()
    } catch (err) {
      smista(err, CAMPI, setErrori, setGenerale)
      setInvio(false)
    }
  }

  const elimina = async () => {
    if (!impegno) return
    try {
      await api.eliminaImpegno(impegno.id)
      attivitaCambiate()
      avviso({ tipo: 'successo', testo: 'Appuntamento eliminato' })
      onChiudi()
    } catch (err) {
      setGenerale(messaggioErrore(err))
    }
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      larghezza="max-w-xl"
      titolo={modifica ? 'Modifica l’appuntamento' : 'Nuovo appuntamento'}
      piede={
        <>
          {modifica && (
            <span className="mr-auto">
              <PulsanteConferma onConferma={() => void elimina()}>Elimina</PulsanteConferma>
            </span>
          )}
          <Pulsante variante="fantasma" onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante type="submit" form="modulo-impegno" variante="primario" disabled={invio}>
            {modifica ? 'Salva' : 'Aggiungi'}
          </Pulsante>
        </>
      }
    >
      <form id="modulo-impegno" onSubmit={salva} className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tipo di appuntamento">
          {tipi.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={tipoEffettivo === t.id}
              onClick={() => setTipoId(t.id)}
              className={cx(
                'inline-flex h-8 items-center gap-2 rounded-full px-3 text-[0.86rem] font-medium ring-1 ring-inset',
                tipoEffettivo === t.id ? 'bg-surface-3 text-fg ring-fg-3' : 'text-fg-2 ring-line-strong hover:bg-surface-2',
              )}
            >
              <Puntino tono={t.tono} />
              {t.nome}
            </button>
          ))}
        </div>
        <Campo etichetta="Titolo" obbligatorio errore={errore('titolo')}>
          <CampoTesto value={titolo} onChange={(x) => setTitolo(x.target.value)} maxLength={200} placeholder="es. Dott. Verdi – scelta del colore" />
        </Campo>
        <div className="flex flex-wrap items-start gap-3">
          <Campo etichetta={piuGiorni || tutto ? 'Dal' : 'Giorno'} errore={errore('inizio')}>
            <CampoTesto type="date" value={giorno} onChange={(x) => cambiaGiorno(x.target.value)} className="w-40" />
          </Campo>
          {!tutto && (
            <Campo etichetta="Dalle">
              <CampoTesto type="time" step={900} value={oraInizio} onChange={(x) => setOraInizio(x.target.value)} className="w-28" />
            </Campo>
          )}
          {(tutto || piuGiorni) && (
            <Campo etichetta="Al" errore={tutto ? errore('fine') : undefined}>
              <CampoTesto type="date" value={fineGiorno} min={giorno} onChange={(x) => setFineGiorno(x.target.value)} className="w-40" />
            </Campo>
          )}
          {!tutto && (
            <Campo etichetta="Alle" errore={errore('fine')}>
              <CampoTesto type="time" step={900} value={oraFine} onChange={(x) => setOraFine(x.target.value)} className="w-28" />
            </Campo>
          )}
        </div>
        <label className="-mt-1 flex w-fit items-center gap-2 text-[0.88rem] text-fg-2">
          <Interruttore attivo={tutto} onCambia={setTutto} etichetta="Tutto il giorno" />
          Tutto il giorno
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Campo etichetta="Cliente" errore={errore('cliente')}>
            <Selezione
              value={clienteId}
              onChange={(x) => {
                setClienteId(x.target.value)
                setContattoId('')
                setLavorazioneId('')
              }}
            >
              <option value="">Nessuno</option>
              {clienti.filter((c) => !c.archiviato || c.id === clienteId).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Selezione>
          </Campo>
          <Campo etichetta="Dentista" errore={errore('contatto')}>
            <Selezione value={contattoId} onChange={(x) => setContattoId(x.target.value)} disabled={!cliente || dentisti.length === 0}>
              <option value="">—</option>
              {dentisti.map((k) => <option key={k.id} value={k.id}>{nomeCompleto(k)}</option>)}
            </Selezione>
          </Campo>
          <Campo etichetta="Lavorazione collegata" className="col-span-2" errore={errore('lavorazione')}>
            <Selezione value={lavorazioneId} onChange={(x) => setLavorazioneId(x.target.value)} disabled={!cliente}>
              <option value="">Nessuna</option>
              {delCliente.map((l) => <option key={l.id} value={l.id}>{l.codice} · {persona(l)}</option>)}
            </Selezione>
          </Campo>
        </div>
        {cliente?.cliente.daRicordare && (
          <Suggerimento icona={<Info />}>
            <span className="font-semibold">Da ricordare: </span>
            <span className="whitespace-pre-line">{cliente.cliente.daRicordare}</span>
          </Suggerimento>
        )}
        <Campo etichetta="Luogo" errore={errore('luogo')}>
          <CampoTesto value={luogo} onChange={(x) => setLuogo(x.target.value)} maxLength={120} placeholder="In laboratorio, presso lo studio…" />
        </Campo>
        <Campo etichetta="Note" errore={errore('descrizione')}>
          <AreaTesto value={descrizione} onChange={(x) => setDescrizione(x.target.value)} maxLength={1000} className="min-h-16" />
        </Campo>
        <ErroreGenerale testo={generale} />
      </form>
    </Dialogo>
  )
}
