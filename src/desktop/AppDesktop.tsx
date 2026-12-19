import { useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router'
import { AlertTriangle, RotateCw } from 'lucide-react'
import { api, ErroreApi } from '../api/desktop'
import { azioniDesktop, leggiDesktop, useDesktop } from '../api/sessione-desktop'
import { FornitoreAvvisi, useAvviso } from '../components/avvisi'
import { Logo } from '../components/marchio'
import { Pulsante } from '../components/ui'
import { SchermataAccesso } from '../features/accesso/Accesso'
import { Impostazioni } from '../features/impostazioni/Impostazioni'
import { Struttura } from '../features/layout/Struttura'
import { Agenda } from './agenda/Agenda'
import { ElencoAttivita } from './attivita/ElencoAttivita'
import { AccessoAssistenza } from './AccessoAssistenza'
import { FornitoreCreazioneDesktop } from './CreazioneDesktop'
import { Oggi } from './oggi/Oggi'
import { ElencoLavorazioni } from './lavorazioni/ElencoLavorazioni'
import { SchedaLavorazioneDesktop } from './lavorazioni/SchedaLavorazioneDesktop'
import { ElencoClienti } from './clienti/ElencoClienti'
import { Giro } from './giro/Giro'
import { SchedaClienteDesktop } from './clienti/SchedaClienteDesktop'
import { ElencoCopie, useCopie } from './impostazioni/Copie'
import { PulsanteDimostrazione } from './impostazioni/Programma'
import { PrimoAvvio } from './PrimoAvvio'
import { Riepiloghi } from './riepiloghi/Riepiloghi'

/**
 * Il programma desktop: carica lo stato dalla logica applicativa e decide cosa mostrare
 * (primo avvio, accesso con PIN, programma).
 */
export function AppDesktop() {
  const avvio = useDesktop((s) => s.avvio)
  const erroreCaricamento = useDesktop((s) => s.erroreCaricamento)
  const sessione = useDesktop((s) => s.sessione)
  const ultimo = useDesktop((s) => (s.bloccato ? s.ultimoProfiloId : null))

  useEffect(() => {
    void azioniDesktop.carica()
  }, [])

  // Un file lasciato cadere fuori dalle zone che lo accettano non deve aprirsi al posto del programma.
  useEffect(() => {
    const conFile = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')
    const sopra = (e: DragEvent) => {
      if (!conFile(e) || e.defaultPrevented) return
      e.preventDefault()
      e.dataTransfer!.dropEffect = 'none'
    }
    const rilascio = (e: DragEvent) => conFile(e) && e.preventDefault()
    // Ctrl+P stampa solo un cedolino aperto: altrove uscirebbe una pagina bianca.
    const stampa = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p' && !document.querySelector('.area-stampa')) e.preventDefault()
    }
    window.addEventListener('dragover', sopra)
    window.addEventListener('drop', rilascio)
    window.addEventListener('keydown', stampa)
    return () => {
      window.removeEventListener('dragover', sopra)
      window.removeEventListener('drop', rilascio)
      window.removeEventListener('keydown', stampa)
    }
  }, [])

  const nomeLab = avvio?.laboratorio?.nome
  useEffect(() => {
    document.title = nomeLab ?? 'Gestionale del laboratorio'
  }, [nomeLab])

  // Chi usa il programma da solo entra senza PIN: niente schermata di accesso.
  const diretto =
    !sessione && avvio?.stato === 'pronto' && avvio.profili.length === 1 && avvio.profili[0].senzaPin
      ? avvio.profili[0].id
      : null
  const [direttoFallito, setDirettoFallito] = useState<string | null>(null)
  useEffect(() => {
    if (!diretto || direttoFallito === diretto) return
    api.accedi(diretto, '').then(azioniDesktop.entra, (e) => {
      console.warn('accesso diretto non riuscito', e)
      setDirettoFallito(diretto)
    })
  }, [diretto, direttoFallito])

  if (erroreCaricamento) return <SchermataProblema messaggio={erroreCaricamento} />
  if (!avvio) return <Caricamento />
  if (avvio.stato === 'errore') {
    return (
      <FornitoreAvvisi>
        <SchermataProblema messaggio={avvio.errore ?? ''} cartella={avvio.cartellaDati} ripristinabile={avvio.ripristinabile} />
      </FornitoreAvvisi>
    )
  }
  if (avvio.stato === 'primo_avvio') {
    return (
      <FornitoreAvvisi>
        <PrimoAvvio />
      </FornitoreAvvisi>
    )
  }

  const nomeLaboratorio = avvio.laboratorio?.nome ?? 'Laboratorio odontotecnico'
  if (diretto && direttoFallito !== diretto) return <Caricamento />
  if (!sessione) {
    return (
      <>
      <AccessoAssistenza />
      <SchermataAccesso
        key={ultimo ?? 'scelta'}
        profili={avvio.profili}
        propostoId={ultimo}
        nomeLaboratorio={nomeLaboratorio}
        avvisoProva={avvio.dimostrativo ? 'Modalità dimostrativa: il PIN è' : undefined}
        altro={
          avvio.dimostrativo && (
            <div className="mt-6 flex justify-center">
              <PulsanteDimostrazione />
            </div>
          )
        }
        verifica={async (p, pin) => {
          try {
            const s = await api.accedi(p.id, pin)
            return { ok: true, completa: () => azioniDesktop.entra(s) }
          } catch (e) {
            const errore = e instanceof ErroreApi ? e : null
            return { ok: false, messaggio: errore?.message ?? 'PIN non corretto, riprova', attesaSecondi: errore?.attesaSecondi }
          }
        }}
      />
      </>
    )
  }

  // Senza PIN non c'è niente da bloccare; l'assistenza invece si chiude sempre da sola se resta aperta.
  const bloccoMinuti = avvio.preferenze?.bloccoMinuti ?? 15
  const minutiBlocco = sessione.utente.senzaPin ? 0 : sessione.utente.ruolo === 'assistenza' ? bloccoMinuti || 15 : bloccoMinuti

  return (
    <HashRouter>
      <BloccoAutomatico minuti={minutiBlocco} />
      <AccessoAssistenza />
      <FornitoreAvvisi>
        <Promemoria />
        <FornitoreCreazioneDesktop>
          <Routes>
            <Route element={<Struttura />}>
              <Route index element={<Oggi />} />
              <Route path="lavorazioni" element={<ElencoLavorazioni />} />
              <Route path="lavorazioni/:id" element={<SchedaLavorazioneDesktop />} />
              <Route path="giro" element={<Giro />} />
              <Route path="agenda" element={<Agenda />} />
              <Route path="attivita" element={<ElencoAttivita />} />
              <Route path="clienti" element={<ElencoClienti />} />
              <Route path="clienti/:id" element={<SchedaClienteDesktop />} />
              <Route path="riepiloghi" element={<Riepiloghi />} />
              <Route path="impostazioni" element={<Impostazioni />} />
              <Route path="impostazioni/:sezione" element={<Impostazioni />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </FornitoreCreazioneDesktop>
      </FornitoreAvvisi>
    </HashRouter>
  )
}

/**
 * Promemoria delle attività: all'avvio e poi ogni minuto si chiede al programma quali sono arrivati
 * all'ora. Il programma mostra la notifica di Windows; qui compare anche l'avviso nella finestra.
 */
function Promemoria() {
  const avviso = useAvviso()
  useEffect(() => {
    let attivo = true
    const controlla = () =>
      api.promemoria().then(
        (v) => {
          if (!attivo) return
          for (const a of v) {
            const dettagli = [a.cliente, a.ora && `alle ${a.ora}`].filter(Boolean).join(' · ')
            avviso({ tipo: 'info', testo: `Promemoria: ${a.titolo}${dettagli ? ` (${dettagli})` : ''}`, durata: 30_000 })
          }
        },
        (err) => console.warn('promemoria non controllati', err),
      )
    void controlla()
    const t = setInterval(() => void controlla(), 60_000)
    return () => {
      attivo = false
      clearInterval(t)
    }
  }, [avviso])
  return null
}

/** Blocca il programma dopo un periodo senza uso (Impostazioni → Profili). */
function BloccoAutomatico({ minuti }: { minuti: number }) {
  useEffect(() => {
    if (!minuti) return
    let ultimaAttivita = Date.now()
    const attivita = () => {
      ultimaAttivita = Date.now()
    }
    const eventi = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const
    eventi.forEach((e) => window.addEventListener(e, attivita, { passive: true }))
    const controllo = setInterval(() => {
      if (Date.now() - ultimaAttivita >= minuti * 60_000 && leggiDesktop().sessione) void azioniDesktop.blocca()
    }, 10_000)
    return () => {
      eventi.forEach((e) => window.removeEventListener(e, attivita))
      clearInterval(controllo)
    }
  }, [minuti])
  return null
}

function Caricamento() {
  return (
    <div className="flex h-screen items-center justify-center bg-surface">
      <Logo className="size-14 animate-pulse" titolo="Avvio in corso" />
    </div>
  )
}

function SchermataProblema({ messaggio, cartella, ripristinabile }: { messaggio: string; cartella?: string; ripristinabile?: boolean }) {
  return (
    <div className="flex h-screen overflow-y-auto bg-surface-2 px-6 py-10">
      <div className="m-auto w-full max-w-xl rounded-2xl border border-line bg-surface p-7 shadow-card">
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-red-50 p-2.5 text-danger dark:bg-red-400/10">
            <AlertTriangle className="size-5" />
          </span>
          <h1 className="text-[1.25rem] font-semibold text-fg">Il programma non riesce ad aprire i dati</h1>
        </div>
        <p className="mt-4 leading-relaxed text-fg-2">{messaggio}</p>
        {cartella && (
          <p className="mt-3 text-[0.86rem] text-fg-3">
            Cartella dei dati: <span className="font-mono break-all">{cartella}</span>
          </p>
        )}
        <p className="mt-3 text-[0.86rem] text-fg-3">I dati e le copie di sicurezza non sono stati toccati.</p>
        {ripristinabile ? (
          <RipristinoDopoProblema />
        ) : cartella ? (
          <p className="mt-5 font-medium text-fg">Chiudi il programma e riaprilo. Se il messaggio torna, non cancellare niente e chiedi assistenza.</p>
        ) : (
          <Pulsante className="mt-6" variante="primario" icona={<RotateCw />} onClick={() => location.reload()}>
            Riprova
          </Pulsante>
        )}
      </div>
    </div>
  )
}

/** I dati non si aprono: si riprova oppure si torna a una copia di sicurezza. */
function RipristinoDopoProblema() {
  const { copie, carica } = useCopie()
  return (
    <div className="mt-5 flex flex-col gap-4">
      <p className="font-medium text-fg">
        Prima chiudi il programma e riaprilo. Se il messaggio torna, ripristina la copia più recente: la trovi qui sotto.
      </p>
      {copie && <ElencoCopie copie={copie} onCambiate={carica} />}
    </div>
  )
}
