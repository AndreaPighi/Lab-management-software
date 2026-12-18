import { useState, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, HardDrive, Loader2, UserRound } from 'lucide-react'
import { api, messaggioErrore } from '../api/desktop'
import { azioniDesktop } from '../api/sessione-desktop'
import { Avatar, Campo, CampoTesto, Pulsante } from '../components/ui'
import { CorniceAccesso, Tastierino } from '../features/accesso/Accesso'
import { cx } from '../lib/format'
import { PulsanteDimostrazione } from './impostazioni/Programma'

type Passo = 'benvenuto' | 'pin-titolare' | 'segretario' | 'pin-segretario' | 'fine'

/**
 * Prima apertura del programma: nome del laboratorio, profilo del titolare con il suo PIN,
 * profilo del segretario (si può aggiungere anche dopo). Poi il programma è pronto.
 */
export function PrimoAvvio() {
  const [passo, setPasso] = useState<Passo>('benvenuto')
  const [laboratorio, setLaboratorio] = useState('Laboratorio Odontotecnico Christian')
  const [titolare, setTitolare] = useState('Christian')
  const [pinTitolare, setPinTitolare] = useState('')
  const [segretario, setSegretario] = useState('Segretario')
  const [pinSegretario, setPinSegretario] = useState<string | null>(null)
  const [invio, setInvio] = useState(false)
  const [errore, setErrore] = useState('')

  const numero = { benvenuto: 1, 'pin-titolare': 2, segretario: 3, 'pin-segretario': 3, fine: 4 }[passo]

  const configura = async () => {
    setInvio(true)
    setErrore('')
    try {
      const sessione = await api.configuraPrimoAvvio({
        laboratorio,
        titolare: { nome: titolare, pin: pinTitolare },
        segretario: pinSegretario ? { nome: segretario, pin: pinSegretario } : null,
      })
      azioniDesktop.entra(sessione)
      await azioniDesktop.carica()
    } catch (e) {
      setErrore(messaggioErrore(e))
      setInvio(false)
    }
  }

  return (
    <CorniceAccesso nomeLaboratorio={laboratorio.trim() || 'Laboratorio odontotecnico'}>
      <div className="mb-6 flex items-center gap-2" aria-label={`Passo ${numero} di 4`}>
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={cx('h-1.5 flex-1 rounded-full transition-colors', n <= numero ? 'bg-accent' : 'bg-surface-3')} />
        ))}
      </div>

      {passo === 'benvenuto' && (
        <Modulo
          titolo="Benvenuto"
          testo="Prepariamo il programma: bastano un paio di minuti. Tutto si potrà cambiare in seguito dalle Impostazioni."
          onAvanti={() => setPasso('pin-titolare')}
          pronto={!!laboratorio.trim() && !!titolare.trim()}
          altro={<PulsanteDimostrazione etichetta="Prova con dati inventati" />}
        >
          <Campo etichetta="Nome del laboratorio">
            <CampoTesto value={laboratorio} onChange={(e) => setLaboratorio(e.target.value)} maxLength={80} autoFocus />
          </Campo>
          <Campo etichetta="Il tuo nome" aiuto="Titolare e odontotecnico: vede tutto e decide cosa possono fare gli altri profili.">
            <CampoTesto value={titolare} onChange={(e) => setTitolare(e.target.value)} maxLength={40} />
          </Campo>
        </Modulo>
      )}

      {passo === 'pin-titolare' && (
        <SceltaPin
          nome={titolare}
          tono="teal"
          onIndietro={() => setPasso('benvenuto')}
          onScelto={(pin) => {
            setPinTitolare(pin)
            setPasso('segretario')
          }}
        />
      )}

      {passo === 'segretario' && (
        <Modulo
          titolo="Il profilo del segretario"
          testo="Entra con il suo PIN e lavora su lavorazioni, agenda, giro e clienti. Le impostazioni restano a te."
          onIndietro={() => setPasso('pin-titolare')}
          onAvanti={() => setPasso('pin-segretario')}
          etichettaAvanti="Scegli il suo PIN"
          pronto={!!segretario.trim()}
          altro={
            <Pulsante
              variante="fantasma"
              onClick={() => {
                setPinSegretario(null)
                setPasso('fine')
              }}
            >
              Più tardi
            </Pulsante>
          }
        >
          <Campo etichetta="Nome" aiuto="Puoi lasciare «Segretario» e scrivere il nome vero più avanti.">
            <CampoTesto value={segretario} onChange={(e) => setSegretario(e.target.value)} maxLength={40} autoFocus />
          </Campo>
        </Modulo>
      )}

      {passo === 'pin-segretario' && (
        <SceltaPin
          nome={segretario}
          tono="amber"
          onIndietro={() => setPasso('segretario')}
          onScelto={(pin) => {
            setPinSegretario(pin)
            setPasso('fine')
          }}
        />
      )}

      {passo === 'fine' && (
        <div className="anim-comparsa">
          <h1 className="text-[1.75rem] leading-tight font-bold tracking-[-0.02em] text-fg">Tutto pronto</h1>
          <p className="mt-1.5 text-fg-2">Controlla e inizia.</p>
          <ul className="mt-6 flex flex-col gap-3 text-[0.93rem]">
            <Riepilogo icona={<CheckCircle2 />}>{laboratorio.trim()}</Riepilogo>
            <Riepilogo icona={<UserRound />}>
              {titolare.trim()} · titolare, con PIN
            </Riepilogo>
            <Riepilogo icona={<UserRound />}>
              {pinSegretario ? `${segretario.trim()} · segreteria, con PIN` : 'Profilo del segretario: da aggiungere più avanti'}
            </Riepilogo>
            <Riepilogo icona={<HardDrive />}>Una copia di sicurezza ogni giorno, in automatico, su questo PC</Riepilogo>
          </ul>
          {errore && <p className="mt-5 text-[0.9rem] font-medium text-danger" role="alert">{errore}</p>}
          <div className="mt-8 flex items-center gap-2">
            <Pulsante variante="fantasma" icona={<ArrowLeft />} onClick={() => setPasso('segretario')} disabled={invio}>
              Indietro
            </Pulsante>
            <span className="flex-1" />
            <Pulsante variante="primario" onClick={configura} disabled={invio} icona={invio ? <Loader2 className="animate-spin" /> : undefined}>
              {invio ? 'Preparazione…' : 'Inizia a usare il programma'}
            </Pulsante>
          </div>
        </div>
      )}
    </CorniceAccesso>
  )
}

function Modulo({
  titolo,
  testo,
  children,
  onAvanti,
  onIndietro,
  pronto,
  etichettaAvanti = 'Avanti',
  altro,
}: {
  titolo: string
  testo: string
  children: ReactNode
  onAvanti: () => void
  onIndietro?: () => void
  pronto: boolean
  etichettaAvanti?: string
  altro?: ReactNode
}) {
  const invia = (e: FormEvent) => {
    e.preventDefault()
    if (pronto) onAvanti()
  }
  return (
    <form className="anim-comparsa" onSubmit={invia}>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-[-0.02em] text-fg">{titolo}</h1>
      <p className="mt-1.5 text-fg-2">{testo}</p>
      <div className="mt-6 flex flex-col gap-4">{children}</div>
      <div className="mt-8 flex items-center gap-2">
        {onIndietro && (
          <Pulsante variante="fantasma" icona={<ArrowLeft />} onClick={onIndietro}>
            Indietro
          </Pulsante>
        )}
        <span className="flex-1" />
        {altro}
        <Pulsante type="submit" variante="primario" disabled={!pronto}>
          {etichettaAvanti} <ArrowRight />
        </Pulsante>
      </div>
    </form>
  )
}

function Riepilogo({ icona, children }: { icona: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3 rounded-xl border border-line bg-surface-2 px-3.5 py-3 text-fg">
      <span className="mt-0.5 text-accent [&_svg]:size-[18px]">{icona}</span>
      <span>{children}</span>
    </li>
  )
}

/** Scelta del PIN: si inserisce due volte, per non sbagliare. */
function SceltaPin({ nome, tono, onScelto, onIndietro }: { nome: string; tono: 'teal' | 'amber'; onScelto: (pin: string) => void; onIndietro: () => void }) {
  const [primo, setPrimo] = useState<string | null>(null)
  const [errore, setErrore] = useState(false)
  const [azzera, setAzzera] = useState(0)

  const completo = (pin: string) => {
    if (primo === null) {
      setPrimo(pin)
      setErrore(false)
      setAzzera((n) => n + 1)
    } else if (pin === primo) {
      onScelto(pin)
    } else {
      setPrimo(null)
      setErrore(true)
      setAzzera((n) => n + 1)
    }
  }

  return (
    <div className="anim-comparsa flex flex-col items-center text-center">
      <button
        type="button"
        onClick={primo === null ? onIndietro : () => setPrimo(null)}
        className="mb-6 inline-flex items-center gap-1.5 self-start rounded-lg px-2 py-1 text-[0.9rem] font-medium text-fg-2 hover:bg-surface-3 hover:text-fg"
      >
        <ArrowLeft className="size-4" /> Indietro
      </button>
      <Avatar nome={nome.trim() || '?'} tono={tono} taglia="xl" />
      <h1 className="mt-4 text-[1.5rem] leading-tight font-bold tracking-[-0.02em] text-fg">
        {primo === null ? `Scegli il PIN di ${nome.trim()}` : 'Ripeti il PIN'}
      </h1>
      <p className="mt-1 text-fg-2">{primo === null ? '4 cifre, facili da ricordare ma non ovvie.' : 'Per essere sicuri che sia quello giusto.'}</p>
      <Tastierino
        className="mt-7"
        stato={errore ? 'errore' : 'attesa'}
        messaggio={errore ? 'I due PIN non coincidono: ricomincia' : primo === null ? 'Nuovo PIN' : 'Conferma'}
        azzera={azzera}
        onCompleto={completo}
        onDigita={() => setErrore(false)}
      />
    </div>
  )
}
