import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, CheckCircle2, Circle, HardDrive, Loader2, ShieldCheck } from 'lucide-react'
import { api, messaggioErrore, type Copia } from '../api/desktop'
import { useDesktop } from '../api/sessione-desktop'
import { useAvviso } from '../components/avvisi'
import { Arcata } from '../components/marchio'
import { Pulsante, Scheda, Suggerimento } from '../components/ui'
import { dataEstesa, maiuscolaIniziale, oggi, saluto } from '../lib/dates'
import { cx } from '../lib/format'
import { usePermesso, useUtente } from '../lib/sessione'
import { quandoCopia } from './formati'

/** Le tappe del programma (docs §12): cosa c'è già e cosa arriva. */
const TAPPE = [
  { nome: 'Accesso, profili, impostazioni e copie di sicurezza', pronta: true },
  { nome: 'Clienti: studi, dentisti e pazienti', pronta: true },
  { nome: 'Lavorazioni, schema dell’arcata e cedolino', pronta: true },
  { nome: 'Giro delle consegne e dei ritiri, attività', pronta: true },
  { nome: 'Agenda e promemoria', pronta: false },
  { nome: 'Pagina Oggi, ricerca e riepiloghi', pronta: false },
]

/**
 * Pagina iniziale del programma desktop finché le sezioni di lavoro non sono pronte:
 * saluto, stato delle copie di sicurezza e tappe dello sviluppo.
 */
export function Benvenuto() {
  const utente = useUtente()
  const impostazioni = usePermesso('impostazioni')
  const laboratorio = useDesktop((s) => s.avvio?.laboratorio)
  const daCompletare = impostazioni && laboratorio && !(laboratorio.indirizzo && laboratorio.telefono && laboratorio.partitaIva)

  return (
    <div className="mx-auto max-w-[1100px] px-6 py-6">
      <section className="intestazione-oggi relative mb-5 overflow-hidden rounded-2xl border border-line shadow-card">
        <Arcata className="pointer-events-none absolute -top-12 right-[-70px] w-[360px] text-accent opacity-[0.06] dark:opacity-[0.08]" />
        <div className="relative px-6 pt-6 pb-6">
          <p className="text-[0.9rem] font-medium text-fg-3">{maiuscolaIniziale(dataEstesa(oggi()))}</p>
          <h1 className="mt-1 text-[1.9rem] leading-[1.1] font-bold tracking-[-0.02em] text-fg">
            {saluto()}
            {utente.persona && <>, {utente.nome}</>}
          </h1>
          <p className="mt-1.5 max-w-2xl text-[1.02rem] text-fg-2">
            Il programma è installato e i dati sono al sicuro su questo computer. Le sezioni di lavoro arrivano una alla volta, con i prossimi aggiornamenti.
          </p>
        </div>
      </section>

      {daCompletare && (
        <div className="mb-5">
          <Suggerimento tono="blue">
            Completa i dati del laboratorio (indirizzo, telefono, partita IVA): compariranno sui cedolini di consegna.{' '}
            <Link to="/impostazioni/laboratorio" className="font-semibold underline underline-offset-2">Completa ora</Link>
          </Suggerimento>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <RiquadroCopie gestione={impostazioni} />
        <Scheda titolo="Il programma, passo dopo passo" corpo="p-2">
          <ol>
            {TAPPE.map((t) => (
              <li key={t.nome} className="flex items-center gap-3 rounded-lg px-2.5 py-2.5">
                {t.pronta ? (
                  <CheckCircle2 className="size-[18px] shrink-0 text-accent" aria-label="Pronto" />
                ) : (
                  <Circle className="size-[18px] shrink-0 text-line-strong" aria-label="In arrivo" />
                )}
                <span className={cx('flex-1', t.pronta ? 'font-medium text-fg' : 'text-fg-2')}>{t.nome}</span>
                <span className="text-[0.8rem] text-fg-3">{t.pronta ? 'Pronto' : 'In arrivo'}</span>
              </li>
            ))}
          </ol>
        </Scheda>
      </div>
    </div>
  )
}

function RiquadroCopie({ gestione }: { gestione: boolean }) {
  const avviso = useAvviso()
  const [copie, setCopie] = useState<Copia[] | null>(null)
  const [inCorso, setInCorso] = useState(false)

  const carica = useCallback(() => {
    api.copie().then((r) => setCopie(r.copie), () => setCopie([]))
  }, [])

  useEffect(() => {
    carica()
    // La copia automatica del giorno parte all'avvio: dopo qualche secondo la si vede qui.
    const t = setTimeout(carica, 4000)
    return () => clearTimeout(t)
  }, [carica])

  const creaOra = async () => {
    setInCorso(true)
    try {
      await api.creaCopia()
      avviso({ tipo: 'successo', testo: 'Copia creata e verificata' })
      carica()
    } catch (e) {
      avviso({ tipo: 'errore', testo: messaggioErrore(e) })
    } finally {
      setInCorso(false)
    }
  }

  const ultima = copie?.[0]
  return (
    <Scheda
      titolo="Copie di sicurezza"
      icona={<HardDrive />}
      azioni={
        gestione && (
          <Link to="/impostazioni/backup" className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[0.86rem] font-medium text-fg-2 hover:bg-surface-3 hover:text-fg">
            Dettagli <ArrowRight className="size-3.5" />
          </Link>
        )
      }
    >
      {copie === null ? (
        <p className="py-3 text-fg-3">Controllo delle copie…</p>
      ) : ultima ? (
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-accent" />
          <div>
            <p className="font-semibold text-fg">Ultima copia: {quandoCopia(ultima).toLowerCase()}</p>
            <p className="mt-0.5 text-[0.88rem] text-fg-3">
              Verificata · {copie.length === 1 ? '1 copia' : `${copie.length} copie`} su questo PC · una nuova ogni giorno, da sola
            </p>
          </div>
        </div>
      ) : (
        <p className="py-1 text-fg-2">Nessuna copia ancora: la prima si crea in automatico tra pochi secondi.</p>
      )}
      <Pulsante className="mt-4" taglia="sm" onClick={creaOra} disabled={inCorso} icona={inCorso ? <Loader2 className="animate-spin" /> : <HardDrive />}>
        {inCorso ? 'Copia in corso…' : 'Crea una copia ora'}
      </Pulsante>
    </Scheda>
  )
}
