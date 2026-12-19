/**
 * Accesso di assistenza (docs §9.3): Ctrl+Maiusc+A, da qualsiasi schermata, chiede la password del profilo
 * di assistenza. Non c'è nessun pulsante: chi usa il programma ogni giorno non deve inciamparci.
 * Mentre l'assistenza è dentro, una barra in alto lo dice, e ogni modifica va nel registro con il suo nome.
 */
import { useEffect, useState, type FormEvent } from 'react'
import { Gauge, Wrench } from 'lucide-react'
import { Link } from 'react-router'
import { api, ErroreApi, messaggioErrore } from '../api/desktop'
import { azioniDesktop, leggiDesktop, useDesktop } from '../api/sessione-desktop'
import { Dialogo } from '../components/dialogo'
import { Campo, CampoTesto, Pulsante } from '../components/ui'

export function AccessoAssistenza() {
  const nome = useDesktop((s) => s.avvio?.assistenza)
  const [aperto, setAperto] = useState(false)

  useEffect(() => {
    if (!nome) return
    const tasto = (e: KeyboardEvent) => {
      if (!(e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a')) return
      e.preventDefault()
      if (leggiDesktop().sessione?.utente.ruolo !== 'assistenza') setAperto(true)
    }
    window.addEventListener('keydown', tasto)
    return () => window.removeEventListener('keydown', tasto)
  }, [nome])

  if (!aperto || !nome) return null
  return <DialogoAssistenza nome={nome} onChiudi={() => setAperto(false)} />
}

function DialogoAssistenza({ nome, onChiudi }: { nome: string; onChiudi: () => void }) {
  const [password, setPassword] = useState('')
  const [errore, setErrore] = useState('')
  const [invio, setInvio] = useState(false)

  const entra = async (e: FormEvent) => {
    e.preventDefault()
    setInvio(true)
    setErrore('')
    try {
      const s = await api.accediAssistenza(password)
      onChiudi()
      azioniDesktop.entra(s)
    } catch (err) {
      setErrore(err instanceof ErroreApi ? err.message : messaggioErrore(err))
      setPassword('')
      setInvio(false)
    }
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo="Accesso assistenza"
      descrizione={`Per la manutenzione del programma (${nome}).`}
      larghezza="max-w-md"
      piede={
        <>
          <Pulsante variante="fantasma" onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante type="submit" form="modulo-assistenza" variante="primario" icona={<Wrench />} disabled={invio || !password}>
            Entra
          </Pulsante>
        </>
      }
    >
      <form id="modulo-assistenza" onSubmit={entra}>
        <Campo etichetta="Password" errore={errore || undefined}>
          <CampoTesto type="password" autoComplete="off" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} maxLength={64} />
        </Campo>
      </form>
    </Dialogo>
  )
}

/** Sempre visibile mentre l'assistenza è dentro: si sa chi sta lavorando, e si esce con un clic. */
export function BarraAssistenza() {
  const utente = useDesktop((s) => (s.sessione?.utente.ruolo === 'assistenza' ? s.sessione.utente : null))
  if (!utente) return null
  return (
    <div className="flex h-9 shrink-0 items-center justify-center gap-3 border-b border-white/10 bg-[var(--side-bg)] px-3 text-[0.84rem] text-white/85">
      <Wrench className="size-4 text-teal-300" aria-hidden="true" />
      <span>
        <strong className="font-semibold text-white">Accesso assistenza · {utente.nome}</strong> · ogni modifica resta nel registro con questo nome
      </span>
      <Link to="/impostazioni/controllo" className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold text-white underline underline-offset-2 hover:no-underline">
        <Gauge className="size-3.5" aria-hidden="true" />
        Pannello di controllo
      </Link>
      <button
        type="button"
        className="rounded-md px-2 py-0.5 font-semibold text-white underline underline-offset-2 hover:no-underline"
        onClick={() => void azioniDesktop.esci()}
      >
        Esci
      </button>
    </div>
  )
}
