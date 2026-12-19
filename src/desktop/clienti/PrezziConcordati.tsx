/** Prezzi concordati con un cliente: solo quelli diversi dal listino. Stanno accanto alle condizioni commerciali. */
import { useState, type FormEvent } from 'react'
import { Euro, Pencil, Plus } from 'lucide-react'
import { api, messaggioErrore, type PrezzoClienteApi } from '../../api/desktop'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { Campo, CampoTesto, Pulsante, PulsanteIcona, Scheda } from '../../components/ui'
import { prezzo } from '../../lib/format'
import { nomeTipologia, useElenchi } from '../lavorazioni/elenchi'
import { centesimi, testoImporto, unita } from '../lavorazioni/listino'
import { SceltaTipologia } from '../lavorazioni/SceltaTipologia'
import { PulsanteConferma } from './dialoghi'

const NESSUNO: PrezzoClienteApi[] = []

export function PrezziConcordati({ clienteId, prezzi, onCambiati }: { clienteId: string; prezzi: PrezzoClienteApi[]; onCambiati: () => void }) {
  const e = useElenchi()
  const [apri, setApri] = useState<PrezzoClienteApi | 'nuovo' | null>(null)
  if (!e) return null
  return (
    <Scheda
      titolo="Prezzi concordati"
      icona={<Euro />}
      corpo="p-0"
      azioni={
        <Pulsante taglia="sm" variante="fantasma" icona={<Plus />} onClick={() => setApri('nuovo')}>
          Aggiungi
        </Pulsante>
      }
    >
      {prezzi.length === 0 ? (
        <p className="px-4 py-3 text-[0.9rem] text-fg-3">Vale il listino. Aggiungi qui solo i prezzi diversi per questo cliente.</p>
      ) : (
        <ul>
          {prezzi.map((p) => {
            const t = e.tipologie.find((x) => x.id === p.tipologiaId)
            return (
              <li key={p.tipologiaId} className="flex min-h-11 items-center gap-3 border-b border-line px-4 py-1.5 last:border-0">
                <span className="min-w-0 flex-1">
                  <span className="block text-[0.93rem] text-fg">{nomeTipologia(e, p.tipologiaId)}</span>
                  <span className="tabular block text-[0.8rem] text-fg-3">{t?.prezzoCent != null ? `listino ${prezzo(t.prezzoCent)}` : 'non è a listino'}</span>
                </span>
                <span className="tabular font-medium text-fg">{prezzo(p.prezzoCent)}</span>
                <PulsanteIcona etichetta={`Modifica: ${nomeTipologia(e, p.tipologiaId)}`} className="size-7 shrink-0" onClick={() => setApri(p)}>
                  <Pencil />
                </PulsanteIcona>
              </li>
            )
          })}
        </ul>
      )}
      {apri && <DialogoPrezzo clienteId={clienteId} voce={apri === 'nuovo' ? null : apri} prezzi={prezzi} onChiudi={() => setApri(null)} onCambiati={onCambiati} />}
    </Scheda>
  )
}

function DialogoPrezzo({
  clienteId,
  voce,
  prezzi,
  onChiudi,
  onCambiati,
}: {
  clienteId: string
  voce: PrezzoClienteApi | null
  prezzi: PrezzoClienteApi[]
  onChiudi: () => void
  onCambiati: () => void
}) {
  const e = useElenchi()
  const avviso = useAvviso()
  const [tipologiaId, setTipologiaId] = useState(voce?.tipologiaId ?? '')
  const [testo, setTesto] = useState(voce ? testoImporto(voce.prezzoCent) : '')
  const [errore, setErrore] = useState('')
  const [invio, setInvio] = useState(false)
  if (!e) return null
  const t = e.tipologie.find((x) => x.id === tipologiaId)

  const esegui = async (prezzoCent: number | null, fatto: string) => {
    setInvio(true)
    try {
      await api.salvaPrezzoCliente(clienteId, tipologiaId, prezzoCent)
      avviso({ tipo: 'successo', testo: fatto })
      onCambiati()
      onChiudi()
    } catch (err) {
      setErrore(messaggioErrore(err))
      setInvio(false)
    }
  }
  const salva = (ev: FormEvent) => {
    ev.preventDefault()
    const c = testo.trim() ? centesimi(testo) : null
    if (c === null) return setErrore('Scrivi solo l’importo, es. 130,00.')
    void esegui(c, 'Prezzo concordato salvato')
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={voce ? 'Modifica il prezzo concordato' : 'Nuovo prezzo concordato'}
      piede={
        <>
          {voce && (
            <span className="mr-auto">
              <PulsanteConferma disabled={invio} onConferma={() => void esegui(null, 'Prezzo tolto: torna a valere il listino')}>
                Togli
              </PulsanteConferma>
            </span>
          )}
          <Pulsante variante="fantasma" onClick={onChiudi}>
            Annulla
          </Pulsante>
          <Pulsante type="submit" form="modulo-prezzo" variante="primario" disabled={invio || !tipologiaId || !testo.trim()}>
            Salva
          </Pulsante>
        </>
      }
    >
      <form id="modulo-prezzo" onSubmit={salva} className="flex flex-col gap-4">
        <Campo etichetta="Tipologia">
          {voce ? (
            <p className="text-fg">{t?.nome}</p>
          ) : (
            <SceltaTipologia e={e} valore={tipologiaId} onCambia={setTipologiaId} prezzi={NESSUNO} escluse={prezzi.map((p) => p.tipologiaId)} />
          )}
        </Campo>
        <Campo
          etichetta={`Prezzo (€)${t ? ` ${unita(t)}` : ''}`}
          errore={errore || undefined}
          aiuto={t?.prezzoCent != null ? `Da listino: ${prezzo(t.prezzoCent)}` : undefined}
        >
          <CampoTesto
            inputMode="decimal"
            value={testo}
            placeholder="0,00"
            onChange={(x) => {
              setTesto(x.target.value)
              setErrore('')
            }}
            className="tabular w-40"
          />
        </Campo>
        <p className="text-[0.84rem] text-fg-3">Vale per i prossimi lavori: quelli già registrati non cambiano.</p>
      </form>
    </Dialogo>
  )
}
