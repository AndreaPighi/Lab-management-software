import { useEffect, useState } from 'react'
import { addDays } from 'date-fns'
import { azioni, useStato } from '../../api/mock/store'
import { priorita, tipiAttivita, utenti } from '../../api/mock/dati-demo'
import { nomePaziente } from '../../api/selettori'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { AreaTesto, Campo, CampoTesto, Pulsante, Segmenti, Selezione } from '../../components/ui'
import { aISO, oggi } from '../../lib/dates'

export function NuovaAttivita({
  aperto,
  dati,
  onChiudi,
}: {
  aperto: boolean
  dati?: { clienteId?: string; lavorazioneId?: string }
  onChiudi: () => void
}) {
  const s = useStato()
  const avviso = useAvviso()
  const [titolo, setTitolo] = useState('')
  const [tipoId, setTipoId] = useState('ta-chiamata')
  const [scadenza, setScadenza] = useState('')
  const [ora, setOra] = useState('')
  const [prioritaId, setPrioritaId] = useState('p-normale')
  const [clienteId, setClienteId] = useState('')
  const [lavorazioneId, setLavorazioneId] = useState('')
  const [assegnataA, setAssegnataA] = useState('')
  const [promemoria, setPromemoria] = useState(false)
  const [note, setNote] = useState('')
  const [tentato, setTentato] = useState(false)

  useEffect(() => {
    if (!aperto) return
    setTitolo('')
    setTipoId('ta-chiamata')
    setScadenza(aISO(oggi()))
    setOra('')
    setPrioritaId('p-normale')
    const lav = s.lavorazioni.find((l) => l.id === dati?.lavorazioneId)
    setClienteId(dati?.clienteId ?? lav?.clienteId ?? '')
    setLavorazioneId(dati?.lavorazioneId ?? '')
    setAssegnataA(s.utenteId)
    setPromemoria(false)
    setNote('')
    setTentato(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aperto, dati])

  const salva = () => {
    setTentato(true)
    if (!titolo.trim()) return
    azioni.aggiungiAttivita({
      tipoId,
      titolo: titolo.trim(),
      scadenza: scadenza || undefined,
      ora: ora || undefined,
      prioritaId,
      clienteId: clienteId || undefined,
      lavorazioneId: lavorazioneId || undefined,
      assegnataA: assegnataA || undefined,
      stato: 'da_fare',
      note: note || undefined,
    })
    onChiudi()
    avviso({ tipo: 'successo', testo: promemoria ? 'Attività aggiunta con promemoria' : 'Attività aggiunta' })
  }

  return (
    <Dialogo
      aperto={aperto}
      onChiudi={onChiudi}
      titolo="Nuova attività"
      larghezza="max-w-xl"
      piede={
        <>
          <Pulsante onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante variante="primario" onClick={salva}>Aggiungi</Pulsante>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Campo etichetta="Cosa c'è da fare" obbligatorio errore={tentato && !titolo.trim() ? 'Scrivi cosa c’è da fare.' : undefined} htmlFor="na-titolo">
          <CampoTesto id="na-titolo" value={titolo} onChange={(e) => setTitolo(e.target.value)} autoFocus placeholder="es. Chiamare il Dott. Ferri per il colore" />
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo etichetta="Tipo" htmlFor="na-tipo">
            <Selezione id="na-tipo" value={tipoId} onChange={(e) => setTipoId(e.target.value)}>
              {tipiAttivita.filter((t) => !t.tappa).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </Selezione>
          </Campo>
          <Campo etichetta="Assegnata a" htmlFor="na-utente">
            <Selezione id="na-utente" value={assegnataA} onChange={(e) => setAssegnataA(e.target.value)}>
              {utenti.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </Selezione>
          </Campo>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Campo etichetta="Scadenza" htmlFor="na-scadenza">
            <CampoTesto id="na-scadenza" type="date" value={scadenza} onChange={(e) => setScadenza(e.target.value)} />
          </Campo>
          <Campo etichetta="Ora" htmlFor="na-ora">
            <CampoTesto id="na-ora" type="time" value={ora} onChange={(e) => setOra(e.target.value)} className="w-28" />
          </Campo>
          <div className="mb-0.5 flex gap-1">
            <button type="button" className="rounded-md bg-surface-3 px-2 py-1 text-[0.8rem] font-medium text-fg-2 hover:bg-accent-soft hover:text-accent-soft-fg" onClick={() => setScadenza(aISO(oggi()))}>Oggi</button>
            <button type="button" className="rounded-md bg-surface-3 px-2 py-1 text-[0.8rem] font-medium text-fg-2 hover:bg-accent-soft hover:text-accent-soft-fg" onClick={() => setScadenza(aISO(addDays(oggi(), 1)))}>Domani</button>
            <button type="button" className="rounded-md bg-surface-3 px-2 py-1 text-[0.8rem] font-medium text-fg-2 hover:bg-accent-soft hover:text-accent-soft-fg" onClick={() => setScadenza('')}>Senza data</button>
          </div>
        </div>
        <Campo etichetta="Priorità">
          <Segmenti nome="Priorità" valore={prioritaId} onCambia={setPrioritaId} opzioni={priorita.map((p) => ({ valore: p.id, etichetta: p.nome }))} taglia="sm" />
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo etichetta="Cliente" htmlFor="na-cliente">
            <Selezione id="na-cliente" value={clienteId} onChange={(e) => { setClienteId(e.target.value); setLavorazioneId('') }}>
              <option value="">Nessuno</option>
              {s.clienti.filter((c) => c.stato === 'attivo').map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Selezione>
          </Campo>
          <Campo etichetta="Lavorazione" htmlFor="na-lav">
            <Selezione id="na-lav" value={lavorazioneId} onChange={(e) => setLavorazioneId(e.target.value)} disabled={!clienteId}>
              <option value="">Nessuna</option>
              {s.lavorazioni.filter((l) => l.clienteId === clienteId).map((l) => <option key={l.id} value={l.id}>{l.codice} · {nomePaziente(s, l.pazienteId)}</option>)}
            </Selezione>
          </Campo>
        </div>
        <label className="flex items-center gap-2 text-[0.9rem] text-fg-2">
          <input type="checkbox" checked={promemoria} onChange={(e) => setPromemoria(e.target.checked)} className="size-4 accent-[var(--accent)]" />
          Avvisami con una notifica di Windows alla scadenza
        </label>
        <Campo etichetta="Note" htmlFor="na-note">
          <AreaTesto id="na-note" value={note} onChange={(e) => setNote(e.target.value)} className="min-h-16" />
        </Campo>
      </div>
    </Dialogo>
  )
}
