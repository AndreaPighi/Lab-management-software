import { useEffect, useState } from 'react'
import { addDays } from 'date-fns'
import { Info } from 'lucide-react'
import { azioni, useStato } from '../../api/mock/store'
import { nomeContatto } from '../../api/selettori'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { AreaTesto, Campo, CampoTesto, Pulsante, Segmenti, Selezione, Suggerimento } from '../../components/ui'
import { aISO, dataConGiorno, oggi } from '../../lib/dates'

/**
 * "Ritiro da fare" (§4.1): quando il dentista chiama, bastano studio, dentista e giorno.
 * Il ritiro compare nel giro di quel giorno.
 */
export function NuovoRitiro({ aperto, dati, onChiudi }: { aperto: boolean; dati?: { clienteId?: string }; onChiudi: () => void }) {
  const s = useStato()
  const avviso = useAvviso()
  const [clienteId, setClienteId] = useState('')
  const [contattoId, setContattoId] = useState('')
  const [quando, setQuando] = useState<'oggi' | 'domani' | 'altro'>('oggi')
  const [giorno, setGiorno] = useState(aISO(oggi()))
  const [ora, setOra] = useState('')
  const [note, setNote] = useState('')
  const [tentato, setTentato] = useState(false)

  useEffect(() => {
    if (!aperto) return
    setClienteId(dati?.clienteId ?? '')
    setContattoId('')
    setQuando('oggi')
    setGiorno(aISO(oggi()))
    setOra('')
    setNote('')
    setTentato(false)
  }, [aperto, dati])

  const cliente = s.clienti.find((c) => c.id === clienteId)
  const contatti = s.contatti.filter((k) => k.clienteId === clienteId)
  const data = quando === 'oggi' ? aISO(oggi()) : quando === 'domani' ? aISO(addDays(oggi(), 1)) : giorno

  const salva = () => {
    setTentato(true)
    if (!clienteId || !data) return
    azioni.aggiungiAttivita({
      tipoId: 'ta-ritiro',
      titolo: 'Ritiro nuovo lavoro',
      scadenza: data,
      ora: ora || undefined,
      clienteId,
      contattoId: contattoId || undefined,
      prioritaId: 'p-normale',
      stato: 'da_fare',
      note: note || undefined,
      ordineGiro: 99,
    })
    onChiudi()
    avviso({ tipo: 'successo', testo: `Ritiro aggiunto al giro di ${dataConGiorno(data)}` })
  }

  return (
    <Dialogo
      aperto={aperto}
      onChiudi={onChiudi}
      titolo="Ritiro da fare"
      descrizione="Per quando il dentista chiama o scrive: il ritiro comparirà nel giro del giorno scelto."
      piede={
        <>
          <Pulsante onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante variante="primario" onClick={salva}>Aggiungi al giro</Pulsante>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Campo etichetta="Studio" obbligatorio errore={tentato && !clienteId ? 'Scegli lo studio.' : undefined} htmlFor="nr-cliente">
          <Selezione id="nr-cliente" value={clienteId} onChange={(e) => { setClienteId(e.target.value); setContattoId('') }} autoFocus>
            <option value="">Scegli…</option>
            {s.clienti.filter((c) => c.stato === 'attivo').map((c) => (
              <option key={c.id} value={c.id}>{c.nome} – {c.citta}</option>
            ))}
          </Selezione>
        </Campo>
        {cliente?.daRicordare && (
          <Suggerimento icona={<Info />}><span className="font-semibold">Da ricordare: </span>{cliente.daRicordare}</Suggerimento>
        )}
        {contatti.length > 0 && (
          <Campo etichetta="Chi ha chiamato" htmlFor="nr-contatto">
            <Selezione id="nr-contatto" value={contattoId} onChange={(e) => setContattoId(e.target.value)}>
              <option value="">—</option>
              {contatti.map((k) => (
                <option key={k.id} value={k.id}>{k.ruolo === 'dentista' ? nomeContatto(k) : `${k.nome} ${k.cognome} (segreteria)`}</option>
              ))}
            </Selezione>
          </Campo>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <Campo etichetta="Quando">
            <Segmenti nome="Quando" valore={quando} onCambia={setQuando} opzioni={[{ valore: 'oggi', etichetta: 'Oggi' }, { valore: 'domani', etichetta: 'Domani' }, { valore: 'altro', etichetta: 'Altro giorno' }]} />
          </Campo>
          {quando === 'altro' && (
            <Campo etichetta="Giorno" htmlFor="nr-giorno">
              <CampoTesto id="nr-giorno" type="date" value={giorno} onChange={(e) => setGiorno(e.target.value)} />
            </Campo>
          )}
          <Campo etichetta="Entro le ore" htmlFor="nr-ora">
            <CampoTesto id="nr-ora" type="time" value={ora} onChange={(e) => setOra(e.target.value)} className="w-32" />
          </Campo>
        </div>
        <Campo etichetta="Note" htmlFor="nr-note">
          <AreaTesto id="nr-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="es. corona su impianto, impronta in segreteria" className="min-h-16" />
        </Campo>
      </div>
    </Dialogo>
  )
}
