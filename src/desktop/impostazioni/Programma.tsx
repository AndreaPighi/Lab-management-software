/** Impostazioni → Versione e prova: versione installata e modalità dimostrativa (docs §3.1). */
import { useState } from 'react'
import { FlaskConical, Loader2, LogOut } from 'lucide-react'
import { messaggioErrore } from '../../api/desktop'
import { azioniDesktop, useDesktop } from '../../api/sessione-desktop'
import { useAvviso } from '../../components/avvisi'
import { Logo } from '../../components/marchio'
import { Pulsante, Scheda } from '../../components/ui'

export function ProgrammaDesktop() {
  const avvio = useDesktop((s) => s.avvio)
  return (
    <>
      <div className="mb-5">
        <h2 className="text-[1.2rem] font-semibold text-fg">Programma</h2>
        <p className="mt-1 max-w-2xl text-fg-2">La versione installata e la modalità dimostrativa, per provare senza toccare i dati veri.</p>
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
