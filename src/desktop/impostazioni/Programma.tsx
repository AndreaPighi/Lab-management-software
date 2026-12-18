/** Impostazioni → Programma: versione, aggiornamenti su richiesta (docs §11) e modalità dimostrativa (docs §3.1). */
import { useState } from 'react'
import { CheckCircle2, Download, ExternalLink, FlaskConical, Loader2, LogOut, RefreshCw } from 'lucide-react'
import { api, messaggioErrore, type NuovaVersione } from '../../api/desktop'
import { azioniDesktop, useDesktop } from '../../api/sessione-desktop'
import { useAvviso } from '../../components/avvisi'
import { Logo } from '../../components/marchio'
import { Pulsante, Scheda } from '../../components/ui'
import { apri } from '../collegamenti'
import { dimensione } from '../formati'

export function ProgrammaDesktop() {
  const avvio = useDesktop((s) => s.avvio)
  return (
    <>
      <div className="mb-5">
        <h2 className="text-[1.2rem] font-semibold text-fg">Programma</h2>
        <p className="mt-1 max-w-2xl text-fg-2">Versione, aggiornamenti e modalità dimostrativa.</p>
      </div>
      <div className="flex flex-col gap-5">
        <Scheda>
          <div className="flex items-center gap-3.5">
            <Logo className="size-10" />
            <div>
              <p className="font-semibold text-fg">Gestionale del laboratorio</p>
              <p className="text-[0.88rem] text-fg-3">
                Versione {avvio?.versione}
                {avvio?.portatile && ' · portatile'}
              </p>
            </div>
          </div>
          <Aggiornamenti />
        </Scheda>
        <Scheda titolo="Modalità dimostrativa" icona={<FlaskConical />}>
          <p className="text-fg-2">
            Apre il programma con clienti, pazienti e lavorazioni inventati. Serve per fare pratica o per mostrarlo a qualcuno: puoi cambiare e cancellare tutto, i tuoi dati restano chiusi e non vengono toccati. Uscendo, i dati inventati si cancellano.
          </p>
          <div className="mt-4">
            <PulsanteDimostrazione />
          </div>
        </Scheda>
      </div>
    </>
  )
}

const PAGINA_VERSIONI = 'https://github.com/AndreaPighi/Lab-management-software/releases/latest'

function Aggiornamenti() {
  const portatile = useDesktop((s) => !!s.avvio?.portatile)
  const dimostrativo = useDesktop((s) => !!s.avvio?.dimostrativo)
  const [fase, setFase] = useState<'fermo' | 'controllo' | 'installazione'>('fermo')
  // undefined: non ancora controllato; null: nessuna novità.
  const [nuova, setNuova] = useState<NuovaVersione | null | undefined>(undefined)
  const [errore, setErrore] = useState('')

  const esegui = async (cosa: 'controllo' | 'installazione') => {
    setFase(cosa)
    setErrore('')
    try {
      if (cosa === 'controllo') {
        setNuova(undefined)
        setNuova(await api.controllaAggiornamenti())
      } else {
        // Se riesce, il programma si chiude qui.
        await api.installaAggiornamento()
        return
      }
    } catch (e) {
      setErrore(messaggioErrore(e))
    }
    setFase('fermo')
  }

  return (
    <div className="mt-4 border-t border-line pt-4">
      {nuova ? (
        <>
          <p className="font-semibold text-fg">È disponibile la versione {nuova.versione}</p>
          <p className="mt-1 max-w-2xl text-[0.92rem] text-fg-2">
            {portatile
              ? 'Scarica il nuovo archivio e sostituisci il programma. Tieni la cartella «dati» che hai adesso: lì ci sono i tuoi dati.'
              : nuova.dimensione === null
                ? 'L’installer non è ancora pronto: riprova tra qualche minuto.'
                : 'I tuoi dati restano dove sono e prima si fa una copia di sicurezza. Il programma si chiude, si aggiorna e si riapre da solo: basta un minuto.'}
          </p>
        </>
      ) : nuova === null ? (
        <p className="flex items-center gap-2 text-fg">
          <CheckCircle2 className="size-[18px] text-accent" /> Stai usando l’ultima versione.
        </p>
      ) : (
        <p className="max-w-2xl text-[0.92rem] text-fg-2">
          Il programma non si collega mai a Internet da solo. Con questo pulsante chiede a GitHub, il sito da cui si scarica, se c’è una versione più recente. Non invia nessun dato.
        </p>
      )}
      {errore && <p className="mt-3 text-[0.92rem] font-medium text-danger" role="alert">{errore}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {nuova && !portatile && nuova.dimensione !== null && (
          <Pulsante
            variante="primario"
            icona={fase === 'installazione' ? <Loader2 className="animate-spin" /> : <Download />}
            disabled={fase !== 'fermo'}
            onClick={() => void esegui('installazione')}
          >
            {fase === 'installazione' ? 'Scaricamento…' : `Scarica e installa (${dimensione(nuova.dimensione)})`}
          </Pulsante>
        )}
        {nuova && (
          <Pulsante variante={portatile ? 'primario' : 'fantasma'} icona={<ExternalLink />} onClick={() => apri(PAGINA_VERSIONI)}>
            {portatile ? 'Apri la pagina per scaricarla' : 'Cosa cambia'}
          </Pulsante>
        )}
        {(!nuova || nuova.dimensione === null) && (
          <Pulsante
            icona={fase === 'controllo' ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            disabled={fase !== 'fermo' || dimostrativo}
            title={dimostrativo ? 'Torna ai dati veri per aggiornare il programma' : undefined}
            onClick={() => void esegui('controllo')}
          >
            {fase === 'controllo' ? 'Controllo…' : 'Controlla aggiornamenti'}
          </Pulsante>
        )}
      </div>
    </div>
  )
}

/** Entra nella modalità dimostrativa o, se è già aperta, torna ai dati veri. */
export function PulsanteDimostrazione({ etichetta = 'Apri la modalità dimostrativa' }: { etichetta?: string }) {
  const avviso = useAvviso()
  const dentro = useDesktop((s) => !!s.avvio?.dimostrativo)
  const [attesa, setAttesa] = useState(false)
  const cambia = async () => {
    setAttesa(true)
    try {
      await (dentro ? azioniDesktop.esciDaDimostrazione() : azioniDesktop.entraInDimostrazione())
    } catch (e) {
      avviso({ tipo: 'errore', testo: messaggioErrore(e) })
      setAttesa(false)
    }
  }
  return (
    <Pulsante icona={attesa ? <Loader2 className="animate-spin" /> : dentro ? <LogOut /> : <FlaskConical />} onClick={() => void cambia()} disabled={attesa}>
      {attesa ? (dentro ? 'Chiusura…' : 'Preparazione dei dati…') : dentro ? 'Torna ai dati veri' : etichetta}
    </Pulsante>
  )
}
