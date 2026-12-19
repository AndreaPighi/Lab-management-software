/**
 * Finestre del modulo Lavorazioni: cambio di stato (con annulla), sospensione, laboratorio esterno,
 * spostamento della consegna, rifacimento, eliminazione definitiva.
 */
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Info, Trash2 } from 'lucide-react'
import { api, messaggioErrore } from '../../api/desktop'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { Campo, CampoTesto, Pulsante, Segmenti, Selezione, Suggerimento } from '../../components/ui'
import { dataBreve, traGiorni } from '../../lib/dates'
import { aggiornaConteggi } from '../conteggi'
import { ErroreGenerale, smista, type Errori } from '../errori'
import { CaricoConsegna } from './CaricoConsegna'
import { piuGiorniLavorativi, ricaricaElenchi, statoDellaFase, statoDi, useElenchi } from './elenchi'

/** Il minimo di una lavorazione che serve a queste finestre. */
interface Riferimento {
  id: string
  codice: string
  statoId: string
  ricevutaIl: string
  consegnaIl: string
  consegnaOra: string | null
}

/**
 * Cambia lo stato e mostra l'avviso con "Annulla". Non si annulla l'uscita da Sospesa o da Lab. esterno:
 * per tornarci servono di nuovo motivo o laboratorio.
 */
export function useCambiaStato() {
  const avviso = useAvviso()
  const e = useElenchi()
  return async (l: Pick<Riferimento, 'id' | 'codice' | 'statoId'>, statoId: string, dopo: () => void) => {
    if (!e) return
    const prima = statoDi(e, l.statoId)
    try {
      await api.cambiaStato(l.id, { statoId })
      void aggiornaConteggi()
      dopo()
      const annullabile = prima.fase !== 'sospesa' && prima.fase !== 'esterna'
      avviso({
        tipo: 'successo',
        testo: `${l.codice}: ${statoDi(e, statoId).nome}`,
        annulla: annullabile
          ? () =>
              void api.cambiaStato(l.id, { statoId: prima.id }).then(
                () => {
                  void aggiornaConteggi()
                  dopo()
                },
                (err) => avviso({ tipo: 'errore', testo: messaggioErrore(err) }),
              )
          : undefined,
      })
    } catch (err) {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
      // Chi aveva già mostrato il nuovo stato (la lavagna) torna ai dati veri.
      dopo()
    }
  }
}

function Annulla({ onChiudi }: { onChiudi: () => void }) {
  return <Pulsante variante="fantasma" onClick={onChiudi}>Annulla</Pulsante>
}

/* ------------------------------------------------------------------ Sospensione */

export function DialogoSospendi({ l, onChiudi, onFatto }: { l: Pick<Riferimento, 'id' | 'codice'>; onChiudi: () => void; onFatto: () => void }) {
  const e = useElenchi()
  const avviso = useAvviso()
  const [motivo, setMotivo] = useState('')
  const [data, setData] = useState(() => piuGiorniLavorativi(traGiorni(0), 2))
  const [errori, setErrori] = useState<Errori>({})
  const [generale, setGenerale] = useState('')
  const [invio, setInvio] = useState(false)
  const stato = e ? statoDellaFase(e, 'sospesa') : undefined

  const salva = async (ev: FormEvent) => {
    ev.preventDefault()
    if (!stato) return
    setInvio(true)
    setGenerale('')
    try {
      await api.cambiaStato(l.id, { statoId: stato.id, motivo, sollecitareIl: data || null })
      void aggiornaConteggi()
      avviso({ tipo: 'successo', testo: `${l.codice} sospesa` })
      onFatto()
      onChiudi()
    } catch (err) {
      smista(err, { MOTIVO: 'motivo', SOLLECITARE: 'data' }, setErrori, setGenerale)
      setInvio(false)
    }
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={`Sospendi ${l.codice}`}
      descrizione="Il lavoro resta in attesa, senza scadenza, fino a quando non riprende."
      larghezza="max-w-md"
      piede={
        <>
          <Annulla onChiudi={onChiudi} />
          <Pulsante type="submit" form="modulo-sospendi" variante="primario" disabled={invio || !motivo.trim()}>Sospendi</Pulsante>
        </>
      }
    >
      <form id="modulo-sospendi" onSubmit={salva} className="flex flex-col gap-4">
        <Campo etichetta="Motivo" obbligatorio errore={errori.motivo}>
          <CampoTesto value={motivo} onChange={(x) => setMotivo(x.target.value)} maxLength={200} placeholder="es. in attesa di nuova impronta" />
        </Campo>
        <Campo etichetta="Sollecitare il" errore={errori.data} aiuto="Il giorno in cui richiamare lo studio, se nel frattempo non si è fatto sentire.">
          <CampoTesto type="date" value={data} onChange={(x) => setData(x.target.value)} className="w-44" />
        </Campo>
        <ErroreGenerale testo={generale} />
      </form>
    </Dialogo>
  )
}

/* ------------------------------------------------------------------ Laboratorio esterno */

export function DialogoEsterno({ l, onChiudi, onFatto }: { l: Pick<Riferimento, 'id' | 'codice' | 'consegnaIl'>; onChiudi: () => void; onFatto: () => void }) {
  const e = useElenchi()
  const avviso = useAvviso()
  const laboratori = e?.laboratoriEsterni.filter((x) => x.attivo) ?? []
  const [labId, setLabId] = useState(() => laboratori[0]?.id ?? 'nuovo')
  const [nome, setNome] = useState('')
  const [telefono, setTelefono] = useState('')
  const [rientro, setRientro] = useState(() => piuGiorniLavorativi(traGiorni(0), 3))
  const [errori, setErrori] = useState<Errori>({})
  const [generale, setGenerale] = useState('')
  const [invio, setInvio] = useState(false)
  const stato = e ? statoDellaFase(e, 'esterna') : undefined
  const nuovo = labId === 'nuovo'
  const stretto = !!rientro && rientro >= l.consegnaIl

  const salva = async (ev: FormEvent) => {
    ev.preventDefault()
    if (!stato) return
    setInvio(true)
    setGenerale('')
    setErrori({})
    try {
      let id = labId
      if (nuovo) {
        const lab = await api.salvaLaboratorioEsterno(null, { nome, telefono, email: '', indirizzo: '', note: '', attivo: true })
        await ricaricaElenchi()
        // Se il passo dopo non va, riprovando si usa il laboratorio appena aggiunto.
        setLabId(lab.id)
        id = lab.id
      }
      await api.cambiaStato(l.id, { statoId: stato.id, laboratorioId: id, rientroPrevisto: rientro || null })
      void aggiornaConteggi()
      avviso({ tipo: 'successo', testo: `${l.codice} affidata al laboratorio esterno` })
      onFatto()
      onChiudi()
    } catch (err) {
      smista(err, { NOME: 'nome', TELEFONO: 'telefono', LABORATORIO: 'lab', RIENTRO: 'rientro' }, setErrori, setGenerale)
      setInvio(false)
    }
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={`Affida ${l.codice} a un laboratorio esterno`}
      larghezza="max-w-md"
      piede={
        <>
          <Annulla onChiudi={onChiudi} />
          <Pulsante type="submit" form="modulo-esterno" variante="primario" disabled={invio || (nuovo && !nome.trim()) || !rientro}>Conferma</Pulsante>
        </>
      }
    >
      <form id="modulo-esterno" onSubmit={salva} className="flex flex-col gap-4">
        <Campo etichetta="Laboratorio" errore={errori.lab}>
          <Selezione value={labId} onChange={(x) => setLabId(x.target.value)}>
            {laboratori.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
            <option value="nuovo">+ Nuovo laboratorio…</option>
          </Selezione>
        </Campo>
        {nuovo && (
          <div className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-2">
            <Campo etichetta="Nome del laboratorio" obbligatorio errore={errori.nome}>
              <CampoTesto value={nome} onChange={(x) => setNome(x.target.value)} maxLength={120} />
            </Campo>
            <Campo etichetta="Telefono" errore={errori.telefono}>
              <CampoTesto value={telefono} onChange={(x) => setTelefono(x.target.value)} inputMode="tel" maxLength={25} />
            </Campo>
          </div>
        )}
        <Campo etichetta="Rientro previsto" obbligatorio errore={errori.rientro}>
          <CampoTesto type="date" value={rientro} min={traGiorni(0)} onChange={(x) => setRientro(x.target.value)} className="w-44" />
        </Campo>
        {stretto && (
          <Suggerimento tono="red" icona={<Info />}>
            Il rientro previsto non lascia margine prima della consegna allo studio ({dataBreve(l.consegnaIl)}).
          </Suggerimento>
        )}
        <ErroreGenerale testo={generale} />
      </form>
    </Dialogo>
  )
}

/* ------------------------------------------------------------------ Consegna */

export function DialogoConsegna({ l, onChiudi, onFatto }: { l: Riferimento; onChiudi: () => void; onFatto: () => void }) {
  const avviso = useAvviso()
  const [data, setData] = useState(l.consegnaIl)
  const [ora, setOra] = useState(l.consegnaOra ?? '')
  const [motivo, setMotivo] = useState('')
  const [errori, setErrori] = useState<Errori>({})
  const [generale, setGenerale] = useState('')
  const [invio, setInvio] = useState(false)

  const salva = async (ev: FormEvent) => {
    ev.preventDefault()
    setInvio(true)
    setGenerale('')
    try {
      await api.spostaConsegna(l.id, data, ora || null, motivo)
      void aggiornaConteggi()
      avviso({ tipo: 'successo', testo: `Consegna spostata al ${dataBreve(data)}` })
      onFatto()
      onChiudi()
    } catch (err) {
      smista(err, { CONSEGNA: 'data', ORA: 'ora', MOTIVO: 'motivo' }, setErrori, setGenerale)
      setInvio(false)
    }
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo="Sposta la consegna"
      descrizione={`Ora: ${dataBreve(l.consegnaIl)}${l.consegnaOra ? ` entro le ${l.consegnaOra}` : ''}`}
      larghezza="max-w-md"
      piede={
        <>
          <Annulla onChiudi={onChiudi} />
          <Pulsante type="submit" form="modulo-consegna" variante="primario" disabled={invio || !data}>Sposta</Pulsante>
        </>
      }
    >
      <form id="modulo-consegna" onSubmit={salva} className="flex flex-col gap-4">
        <div className="flex gap-3">
          <Campo etichetta="Nuova data" errore={errori.data}>
            <CampoTesto type="date" value={data} min={l.ricevutaIl} onChange={(x) => setData(x.target.value)} />
          </Campo>
          <Campo etichetta="Entro le" errore={errori.ora}>
            <CampoTesto type="time" value={ora} onChange={(x) => setOra(x.target.value)} className="w-28" />
          </Campo>
        </div>
        <CaricoConsegna data={data} onCambia={setData} minimo={l.ricevutaIl} escludi={l.id} originale={l.consegnaIl} />
        <Campo etichetta="Motivo" aiuto="Facoltativo: resta nello storico della lavorazione." errore={errori.motivo}>
          <CampoTesto value={motivo} onChange={(x) => setMotivo(x.target.value)} maxLength={200} placeholder="es. richiesto dal dentista" />
        </Campo>
        <ErroreGenerale testo={generale} />
      </form>
    </Dialogo>
  )
}

/* ------------------------------------------------------------------ Rifacimento */

export function DialogoRifacimento({ l, onChiudi }: { l: Pick<Riferimento, 'id' | 'codice'>; onChiudi: () => void }) {
  const e = useElenchi()
  const avviso = useAvviso()
  const naviga = useNavigate()
  const [motivo, setMotivo] = useState(() => e?.motiviRifacimento[0] ?? '')
  const [gratuito, setGratuito] = useState<'si' | 'no'>('si')
  const [consegna, setConsegna] = useState(() => piuGiorniLavorativi(traGiorni(0), 5))
  const [errori, setErrori] = useState<Errori>({})
  const [generale, setGenerale] = useState('')
  const [invio, setInvio] = useState(false)

  const salva = async (ev: FormEvent) => {
    ev.preventDefault()
    setInvio(true)
    setGenerale('')
    try {
      const nuova = await api.creaRifacimento(l.id, motivo, gratuito === 'si', consegna)
      void aggiornaConteggi()
      avviso({ tipo: 'successo', testo: `Rifacimento ${nuova.codice} registrato` })
      onChiudi()
      naviga(`/lavorazioni/${nuova.id}`)
    } catch (err) {
      smista(err, { MOTIVO: 'motivo', CONSEGNA: 'consegna' }, setErrori, setGenerale)
      setInvio(false)
    }
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={`Rifacimento di ${l.codice}`}
      descrizione="Una nuova lavorazione collegata a questa, con lo stesso cliente, paziente e voci."
      larghezza="max-w-md"
      piede={
        <>
          <Annulla onChiudi={onChiudi} />
          <Pulsante type="submit" form="modulo-rifacimento" variante="primario" disabled={invio || !motivo || !consegna}>Crea rifacimento</Pulsante>
        </>
      }
    >
      <form id="modulo-rifacimento" onSubmit={salva} className="flex flex-col gap-4">
        <Campo etichetta="Motivo" errore={errori.motivo}>
          <Selezione value={motivo} onChange={(x) => setMotivo(x.target.value)}>
            {e?.motiviRifacimento.map((m) => <option key={m} value={m}>{m}</option>)}
          </Selezione>
        </Campo>
        <Campo etichetta="Prezzo">
          <Segmenti nome="Prezzo del rifacimento" taglia="sm" valore={gratuito} onCambia={setGratuito} opzioni={[{ valore: 'si', etichetta: 'Gratuito' }, { valore: 'no', etichetta: 'Come l’originale' }]} />
        </Campo>
        <Campo etichetta="Consegna entro il" errore={errori.consegna}>
          <CampoTesto type="date" value={consegna} min={traGiorni(0)} onChange={(x) => setConsegna(x.target.value)} className="w-44" />
        </Campo>
        <CaricoConsegna data={consegna} onCambia={setConsegna} />
        <ErroreGenerale testo={generale} />
      </form>
    </Dialogo>
  )
}

/* ------------------------------------------------------------------ Eliminazione definitiva */

export function DialogoEliminaLavorazione({ l, onChiudi, onEliminata }: { l: Pick<Riferimento, 'id' | 'codice'>; onChiudi: () => void; onEliminata: () => void }) {
  const [conferma, setConferma] = useState('')
  const [generale, setGenerale] = useState('')
  const [invio, setInvio] = useState(false)

  const elimina = async (ev: FormEvent) => {
    ev.preventDefault()
    setInvio(true)
    try {
      await api.eliminaLavorazione(l.id, conferma.trim())
      void aggiornaConteggi()
      onEliminata()
    } catch (err) {
      setGenerale(messaggioErrore(err))
      setInvio(false)
    }
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo="Eliminare definitivamente?"
      larghezza="max-w-md"
      piede={
        <>
          <Annulla onChiudi={onChiudi} />
          <Pulsante type="submit" form="modulo-elimina-lavorazione" variante="pericolo" icona={<Trash2 />} disabled={conferma.trim() !== l.codice || invio}>
            Elimina per sempre
          </Pulsante>
        </>
      }
    >
      <form id="modulo-elimina-lavorazione" onSubmit={elimina} className="flex flex-col gap-4">
        <p className="text-fg-2">
          Si cancellano la lavorazione <strong className="text-fg">{l.codice}</strong>, le sue voci, il materiale ricevuto e lo storico.
          Prima il programma fa una copia di sicurezza. Il codice non verrà riusato.
        </p>
        <p className="text-[0.9rem] text-fg-3">Se il lavoro non si fa più, di solito basta metterlo in <strong>Annullata</strong>: resta nello storico.</p>
        <Campo etichetta="Per confermare, scrivi il codice della lavorazione">
          <CampoTesto value={conferma} onChange={(x) => setConferma(x.target.value)} placeholder={l.codice} autoComplete="off" />
        </Campo>
        <ErroreGenerale testo={generale} />
      </form>
    </Dialogo>
  )
}
