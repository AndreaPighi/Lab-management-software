import { useEffect, useState } from 'react'
import { azioni, useStato } from '../../api/mock/store'
import { tipiImpegno } from '../../api/mock/dati-demo'
import { nomeContatto, nomePaziente } from '../../api/selettori'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { AreaTesto, Campo, CampoTesto, Interruttore, Pulsante, Puntino, Selezione } from '../../components/ui'
import { aISO, dataConGiorno, oggi } from '../../lib/dates'
import { cx } from '../../lib/format'

export function NuovoImpegno({
  aperto,
  dati,
  onChiudi,
}: {
  aperto: boolean
  dati?: { inizio?: string; fine?: string; tuttoIlGiorno?: boolean; clienteId?: string }
  onChiudi: () => void
}) {
  const s = useStato()
  const avviso = useAvviso()
  const [tipoId, setTipoId] = useState('ti-dentista')
  const [titolo, setTitolo] = useState('')
  const [giorno, setGiorno] = useState(aISO(oggi()))
  const [inizio, setInizio] = useState('09:00')
  const [fine, setFine] = useState('09:30')
  const [tuttoIlGiorno, setTuttoIlGiorno] = useState(false)
  const [clienteId, setClienteId] = useState('')
  const [contattoId, setContattoId] = useState('')
  const [lavorazioneId, setLavorazioneId] = useState('')
  const [luogo, setLuogo] = useState('')
  const [descrizione, setDescrizione] = useState('')
  const [tentato, setTentato] = useState(false)

  useEffect(() => {
    if (!aperto) return
    setTipoId('ti-dentista')
    setTitolo('')
    setGiorno(dati?.inizio?.slice(0, 10) ?? aISO(oggi()))
    setInizio(dati?.inizio && dati.inizio.length > 10 ? dati.inizio.slice(11, 16) : '09:00')
    setFine(dati?.fine && dati.fine.length > 10 ? dati.fine.slice(11, 16) : '09:30')
    setTuttoIlGiorno(!!dati?.tuttoIlGiorno)
    setClienteId(dati?.clienteId ?? '')
    setContattoId('')
    setLavorazioneId('')
    setLuogo('')
    setDescrizione('')
    setTentato(false)
  }, [aperto, dati])

  const lavorazioniCliente = s.lavorazioni.filter((l) => l.clienteId === clienteId)
  const errTitolo = !titolo.trim() ? 'Scrivi un titolo.' : undefined
  const errOrario = !tuttoIlGiorno && fine <= inizio ? "L'ora di fine deve seguire quella di inizio." : undefined

  const salva = () => {
    setTentato(true)
    if (errTitolo || errOrario) return
    azioni.aggiungiImpegno({
      tipoId,
      titolo: titolo.trim(),
      inizio: `${giorno}T${tuttoIlGiorno ? '00:00' : inizio}`,
      fine: `${giorno}T${tuttoIlGiorno ? '23:59' : fine}`,
      tuttoIlGiorno,
      clienteId: clienteId || undefined,
      contattoId: contattoId || undefined,
      lavorazioneId: lavorazioneId || undefined,
      luogo: luogo || undefined,
      descrizione: descrizione || undefined,
      stato: 'da_fare',
    })
    onChiudi()
    avviso({ tipo: 'successo', testo: `Impegno aggiunto: ${dataConGiorno(giorno)}${tuttoIlGiorno ? '' : ` alle ${inizio}`}` })
  }

  return (
    <Dialogo
      aperto={aperto}
      onChiudi={onChiudi}
      titolo="Nuovo impegno"
      larghezza="max-w-xl"
      piede={
        <>
          <Pulsante onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante variante="primario" onClick={salva}>Salva</Pulsante>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tipo di impegno">
          {tipiImpegno.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={tipoId === t.id}
              onClick={() => setTipoId(t.id)}
              className={cx(
                'inline-flex h-8 items-center gap-2 rounded-full px-3 text-[0.86rem] font-medium ring-1 ring-inset',
                tipoId === t.id ? 'bg-surface-3 text-fg ring-fg-3' : 'text-fg-2 ring-line-strong hover:bg-surface-2',
              )}
            >
              <Puntino tono={t.tono} />
              {t.nome}
            </button>
          ))}
        </div>
        <Campo etichetta="Titolo" obbligatorio errore={tentato ? errTitolo : undefined} htmlFor="ni-titolo">
          <CampoTesto id="ni-titolo" value={titolo} onChange={(e) => setTitolo(e.target.value)} autoFocus placeholder="es. Dott. Ferri – scelta colore" />
        </Campo>
        <div className="flex flex-wrap items-end gap-3">
          <Campo etichetta="Giorno" htmlFor="ni-giorno">
            <CampoTesto id="ni-giorno" type="date" value={giorno} onChange={(e) => setGiorno(e.target.value)} />
          </Campo>
          {!tuttoIlGiorno && (
            <>
              <Campo etichetta="Dalle" htmlFor="ni-inizio">
                <CampoTesto id="ni-inizio" type="time" step={900} value={inizio} onChange={(e) => setInizio(e.target.value)} className="w-28" />
              </Campo>
              <Campo etichetta="Alle" htmlFor="ni-fine" errore={tentato ? errOrario : undefined}>
                <CampoTesto id="ni-fine" type="time" step={900} value={fine} onChange={(e) => setFine(e.target.value)} className="w-28" />
              </Campo>
            </>
          )}
          <label className="mb-1.5 flex items-center gap-2 text-[0.88rem] text-fg-2">
            <Interruttore attivo={tuttoIlGiorno} onCambia={setTuttoIlGiorno} etichetta="Tutto il giorno" />
            Tutto il giorno
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Campo etichetta="Cliente" htmlFor="ni-cliente">
            <Selezione id="ni-cliente" value={clienteId} onChange={(e) => { setClienteId(e.target.value); setContattoId(''); setLavorazioneId('') }}>
              <option value="">Nessuno</option>
              {s.clienti.filter((c) => c.stato === 'attivo').map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Selezione>
          </Campo>
          <Campo etichetta="Dentista" htmlFor="ni-contatto">
            <Selezione id="ni-contatto" value={contattoId} onChange={(e) => setContattoId(e.target.value)} disabled={!clienteId}>
              <option value="">—</option>
              {s.contatti.filter((k) => k.clienteId === clienteId && k.ruolo === 'dentista').map((k) => <option key={k.id} value={k.id}>{nomeContatto(k)}</option>)}
            </Selezione>
          </Campo>
          <Campo etichetta="Lavorazione collegata" htmlFor="ni-lav" className="col-span-2">
            <Selezione id="ni-lav" value={lavorazioneId} onChange={(e) => setLavorazioneId(e.target.value)} disabled={!clienteId}>
              <option value="">Nessuna</option>
              {lavorazioniCliente.map((l) => <option key={l.id} value={l.id}>{l.codice} · {nomePaziente(s, l.pazienteId)}</option>)}
            </Selezione>
          </Campo>
          <Campo etichetta="Luogo" htmlFor="ni-luogo" className="col-span-2">
            <CampoTesto id="ni-luogo" value={luogo} onChange={(e) => setLuogo(e.target.value)} placeholder="In laboratorio, presso lo studio…" />
          </Campo>
        </div>
        <Campo etichetta="Descrizione" htmlFor="ni-descr">
          <AreaTesto id="ni-descr" value={descrizione} onChange={(e) => setDescrizione(e.target.value)} className="min-h-16" />
        </Campo>
      </div>
    </Dialogo>
  )
}
