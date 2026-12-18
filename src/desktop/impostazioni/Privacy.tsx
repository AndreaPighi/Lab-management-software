/**
 * Impostazioni → Privacy (docs §9.2): anonimizzazione facoltativa dei pazienti nei lavori vecchi.
 * Disattivata in partenza. Quando si attiva si applica subito, poi il programma la ripete da solo.
 */
import { useEffect, useState } from 'react'
import { Loader2, ShieldCheck } from 'lucide-react'
import { api, messaggioErrore, type Privacy } from '../../api/desktop'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { Campo, Interruttore, Pulsante, Scheda, Selezione } from '../../components/ui'
import { plurale } from '../../lib/format'
import { useRisorsa } from '../useRisorsa'

const PERIODI: { mesi: number; nome: string }[] = [
  { mesi: 12, nome: '1 anno' },
  { mesi: 24, nome: '2 anni' },
  { mesi: 36, nome: '3 anni' },
  { mesi: 60, nome: '5 anni' },
  { mesi: 120, nome: '10 anni' },
]

export function PrivacyDesktop() {
  const avviso = useAvviso()
  const salvata = useRisorsa(() => api.privacy(), [])
  const [scelta, setScelta] = useState<Privacy | null>(null)
  const [conteggio, setConteggio] = useState<number | null>(null)
  const [conferma, setConferma] = useState(false)
  const [invio, setInvio] = useState(false)

  useEffect(() => {
    if (salvata.dati && !scelta) setScelta(salvata.dati.impostazioni)
  }, [salvata.dati, scelta])

  // Quanti pazienti riguarderebbe oggi il periodo scelto.
  const mesi = scelta?.dopoMesi
  useEffect(() => {
    if (!mesi) return
    let valido = true
    api.privacy(mesi).then((r) => valido && setConteggio(r.daAnonimizzare), () => {})
    return () => {
      valido = false
    }
  }, [mesi])

  if (!scelta || !salvata.dati) return <p className="py-6 text-fg-3">{salvata.errore ?? 'Caricamento…'}</p>
  const prima = salvata.dati.impostazioni
  const modificata = scelta.anonimizza !== prima.anonimizza || (scelta.anonimizza && scelta.dopoMesi !== prima.dopoMesi)

  const salva = async () => {
    setInvio(true)
    try {
      const n = await api.salvaPrivacy(scelta)
      setConferma(false)
      await salvata.ricarica()
      setConteggio(0)
      avviso({
        tipo: 'successo',
        testo: !scelta.anonimizza ? 'Anonimizzazione disattivata' : n > 0 ? `${plurale(n, 'paziente anonimizzato', 'pazienti anonimizzati')}` : 'Anonimizzazione attivata',
      })
    } catch (e) {
      avviso({ tipo: 'errore', testo: messaggioErrore(e) })
    } finally {
      setInvio(false)
    }
  }

  const nomePeriodo = PERIODI.find((p) => p.mesi === scelta.dopoMesi)?.nome ?? `${scelta.dopoMesi} mesi`
  return (
    <>
      <div className="mb-5">
        <h2 className="text-[1.2rem] font-semibold text-fg">Privacy</h2>
        <p className="mt-1 max-w-2xl text-fg-2">
          Il programma non invia dati a nessuno. Si collega a Internet solo quando premi «Controlla aggiornamenti», per chiedere se c’è una nuova versione. Del paziente si registrano solo nome, cognome, sesso ed età; il registro delle modifiche non contiene mai i suoi dati.
        </p>
      </div>
      <Scheda titolo="Anonimizzazione dei pazienti" icona={<ShieldCheck />}>
        <div className="flex flex-col gap-4">
          <label className="flex items-start gap-3">
            <Interruttore attivo={scelta.anonimizza} onCambia={(v) => setScelta({ ...scelta, anonimizza: v })} etichetta="Anonimizza i pazienti dei lavori vecchi" />
            <span className="text-fg">
              Sostituisci nome e cognome dei pazienti con le iniziali (es. «M. R.») quando tutte le loro lavorazioni sono consegnate o annullate da più di un certo periodo.
            </span>
          </label>
          <Campo etichetta="Dopo">
            <Selezione value={String(scelta.dopoMesi)} onChange={(e) => setScelta({ ...scelta, dopoMesi: Number(e.target.value) })} className="w-40" disabled={!scelta.anonimizza}>
              {PERIODI.map((p) => <option key={p.mesi} value={p.mesi}>{p.nome}</option>)}
            </Selezione>
          </Campo>
          <ul className="list-disc pl-5 text-[0.88rem] text-fg-2">
            <li>Lavorazioni, prezzi, riepiloghi e statistiche restano come sono.</li>
            <li>Non si torna indietro. Le copie di sicurezza degli ultimi 14 giorni contengono ancora i nomi, poi si cancellano da sole.</li>
            <li>I nomi scritti a mano nelle note o negli allegati non vengono toccati.</li>
          </ul>
          {scelta.anonimizza && conteggio !== null && (
            <p className="text-[0.9rem] text-fg">
              {conteggio === 0
                ? `Oggi nessun paziente ha lavori chiusi da più di ${nomePeriodo}.`
                : `Oggi riguarderebbe ${plurale(conteggio, 'paziente', 'pazienti')}.`}
            </p>
          )}
          {modificata && (
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Pulsante variante="fantasma" onClick={() => setScelta(prima)} disabled={invio}>Annulla</Pulsante>
              <Pulsante
                variante="primario"
                disabled={invio}
                onClick={() => (scelta.anonimizza && (conteggio ?? 0) > 0 ? setConferma(true) : void salva())}
              >
                Salva
              </Pulsante>
            </div>
          )}
        </div>
      </Scheda>

      {conferma && (
        <Dialogo
          aperto
          onChiudi={() => setConferma(false)}
          titolo="Anonimizzare subito?"
          piede={
            <>
              <Pulsante variante="fantasma" onClick={() => setConferma(false)} disabled={invio}>Annulla</Pulsante>
              <Pulsante variante="pericolo" onClick={() => void salva()} disabled={invio} icona={invio ? <Loader2 className="animate-spin" /> : undefined}>
                Anonimizza {plurale(conteggio ?? 0, 'paziente', 'pazienti')}
              </Pulsante>
            </>
          }
        >
          <p className="text-fg-2">
            Nome e cognome di {plurale(conteggio ?? 0, 'paziente', 'pazienti')} diventano subito le iniziali. Non si torna indietro. In seguito il programma lo farà da solo per i lavori che superano {nomePeriodo}.
          </p>
        </Dialogo>
      )}
    </>
  )
}
