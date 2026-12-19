/**
 * Impostazioni → Copie di sicurezza (docs §9.4): copia automatica e a mano, ripristino guidato.
 * L'elenco con il ripristino compare anche quando il programma non riesce ad aprire i dati.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, FilePlus2, FolderOpen, HardDrive, History, Info, Loader2, ShieldCheck } from 'lucide-react'
import { api, messaggioErrore, type ConfrontoCopia, type ContenutoDati, type Copia } from '../../api/desktop'
import { azioniDesktop, ricomincia, useDesktop } from '../../api/sessione-desktop'
import { useAvviso } from '../../components/avvisi'
import { usePermesso } from '../../lib/sessione'
import { Dialogo } from '../../components/dialogo'
import { Interruttore, Pulsante, Scheda, Suggerimento } from '../../components/ui'
import { cx } from '../../lib/format'
import { dimensione, NOMI_TIPO_COPIA, quandoCopia } from '../formati'

export function CopieDesktop() {
  const avviso = useAvviso()
  // Ripristinare sostituisce tutti i dati: lo fa chi gestisce il sistema.
  const sistema = usePermesso('sistema')
  const preferenze = useDesktop((s) => s.avvio?.preferenze)
  const { copie, carica } = useCopie()
  const [inCorso, setInCorso] = useState(false)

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

  const cambiaAutomatiche = async (attive: boolean) => {
    if (!preferenze) return
    try {
      azioniDesktop.impostaPreferenze(await api.salvaPreferenze({ ...preferenze, copieAutomatiche: attive }))
    } catch (e) {
      avviso({ tipo: 'errore', testo: messaggioErrore(e) })
    }
  }

  const ultima = copie?.[0]
  return (
    <>
      <div className="mb-5">
        <h2 className="text-[1.2rem] font-semibold text-fg">Copie di sicurezza</h2>
        <p className="mt-1 max-w-2xl text-fg-2">
          Una copia automatica dei dati al giorno, salvata in una cartella di questo PC. Nessuna chiavetta, nessun servizio su Internet, nessun account: non bisogna fare niente.
        </p>
      </div>
      <div className="flex flex-col gap-5">
        {ultima ? (
          <div className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4 shadow-card">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-accent" />
            <div>
              <p className="font-semibold text-fg">Ultima copia: {quandoCopia(ultima).toLowerCase()}</p>
              <p className="mt-0.5 text-[0.88rem] text-fg-3">Verificata subito dopo la creazione · {dimensione(ultima.dimensione)}</p>
            </div>
          </div>
        ) : (
          copie && <Suggerimento icona={<Info />}>Non c’è ancora nessuna copia. Creane una ora, oppure attendi quella automatica.</Suggerimento>
        )}

        <Scheda>
          <label className="flex items-start gap-3">
            <Interruttore attivo={preferenze?.copieAutomatiche ?? true} onCambia={cambiaAutomatiche} etichetta="Copie automatiche" />
            <span>
              <span className="block text-fg">Fai una copia automatica ogni giorno</span>
              <span className="block text-[0.84rem] text-fg-3">Serve se un errore danneggia i dati: si torna alla copia del giorno prima. Occupa pochi megabyte.</span>
            </span>
          </label>
        </Scheda>

        <div className="flex flex-wrap gap-2">
          <Pulsante icona={inCorso ? <Loader2 className="animate-spin" /> : <HardDrive />} onClick={creaOra} disabled={inCorso}>
            {inCorso ? 'Copia in corso…' : 'Crea una copia ora'}
          </Pulsante>
          <Pulsante variante="fantasma" icona={<FolderOpen />} onClick={() => api.apriCartella('copie').catch((e) => avviso({ tipo: 'errore', testo: messaggioErrore(e) }))}>
            Apri la cartella
          </Pulsante>
        </div>

        {copie && <ElencoCopie copie={copie} onCambiate={carica} ripristino={sistema} />}

        <Suggerimento tono="blue" icona={<Info />}>
          Le copie automatiche e quelle di sicurezza si tengono per 14 giorni, poi si cancellano da sole; quelle fatte a mano restano. Le copie sono su questo PC: se il disco si guasta, si perdono insieme ai dati.
        </Suggerimento>
      </div>
    </>
  )
}

export function useCopie() {
  const avviso = useAvviso()
  const [copie, setCopie] = useState<Copia[] | null>(null)
  const carica = useCallback(() => {
    api.copie().then((r) => setCopie(r.copie), (e) => avviso({ tipo: 'errore', testo: messaggioErrore(e) }))
  }, [avviso])
  useEffect(carica, [carica])
  return { copie, carica }
}

/** Le copie presenti: da ognuna si può ripristinare. Si può aggiungere una copia portata da un altro PC. */
export function ElencoCopie({ copie, onCambiate, ripristino = true }: { copie: Copia[]; onCambiate: () => void; ripristino?: boolean }) {
  const avviso = useAvviso()
  const scelta = useRef<HTMLInputElement>(null)
  const [daRipristinare, setDaRipristinare] = useState<Copia | null>(null)
  const [aggiunta, setAggiunta] = useState(false)

  const aggiungi = async (file: File | undefined) => {
    if (!file) return
    setAggiunta(true)
    try {
      const copia = await api.importaCopia(file)
      onCambiate()
      setDaRipristinare(copia)
    } catch (e) {
      avviso({ tipo: 'errore', testo: messaggioErrore(e) })
    } finally {
      setAggiunta(false)
    }
  }

  return (
    <>
      <Scheda
        titolo="Copie presenti"
        sottotitolo={copie.length === 1 ? '1 copia' : `${copie.length} copie`}
        corpo="p-0"
        azioni={
          ripristino && <Pulsante
            variante="fantasma"
            taglia="sm"
            icona={aggiunta ? <Loader2 className="animate-spin" /> : <FilePlus2 />}
            disabled={aggiunta}
            onClick={() => scelta.current?.click()}
          >
            Aggiungi da un file
          </Pulsante>
        }
      >
        <input
          ref={scelta}
          type="file"
          accept=".labbackup"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            void aggiungi(file)
          }}
        />
        {copie.length === 0 ? (
          <p className="px-4 py-4 text-[0.9rem] text-fg-3">Nessuna copia. Se ne hai una in un’altra cartella, aggiungila da un file.</p>
        ) : (
          <div className="max-h-[360px] overflow-y-auto">
            {copie.map((c) => (
              <div key={c.nomeFile} className="flex items-center gap-3 border-b border-line py-1.5 pr-2 pl-4 text-[0.9rem] last:border-0" title={c.nomeFile}>
                <CheckCircle2 className="size-4 shrink-0 text-accent" />
                <span className="flex-1 text-fg">{quandoCopia(c)}</span>
                <span className="text-fg-3">{NOMI_TIPO_COPIA[c.tipo]}</span>
                <span className="tabular w-20 text-right text-fg-3">{dimensione(c.dimensione)}</span>
                {ripristino && (
                  <Pulsante variante="fantasma" taglia="sm" icona={<History />} onClick={() => setDaRipristinare(c)} aria-label={`Ripristina la copia: ${quandoCopia(c)}`}>
                    Ripristina
                  </Pulsante>
                )}
              </div>
            ))}
          </div>
        )}
      </Scheda>
      {daRipristinare && <DialogoRipristino copia={daRipristinare} onChiudi={() => setDaRipristinare(null)} />}
    </>
  )
}

/** Prima si guarda cosa c'è nella copia, poi si conferma. Alla fine il programma riparte dal PIN. */
function DialogoRipristino({ copia, onChiudi }: { copia: Copia; onChiudi: () => void }) {
  const [esame, setEsame] = useState<ConfrontoCopia | null>(null)
  const [errore, setErrore] = useState('')
  const [fase, setFase] = useState<'conferma' | 'in_corso' | 'fatto'>('conferma')

  useEffect(() => {
    let valido = true
    api.esaminaCopia(copia.nomeFile).then(
      (r) => valido && setEsame(r),
      (e) => valido && setErrore(messaggioErrore(e)),
    )
    return () => {
      valido = false
    }
  }, [copia.nomeFile])

  const ripristina = async () => {
    setFase('in_corso')
    setErrore('')
    try {
      await api.ripristinaCopia(copia.nomeFile)
      setFase('fatto')
    } catch (e) {
      setErrore(messaggioErrore(e))
      setFase('conferma')
    }
  }

  const quando = quandoCopia(copia).toLowerCase()
  if (fase === 'fatto') {
    return (
      <Dialogo aperto onChiudi={ricomincia} titolo="Copia ripristinata" piede={<Pulsante variante="primario" onClick={ricomincia}>Entra con il PIN</Pulsante>}>
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-accent" />
          <p className="text-fg-2">I dati sono tornati a quelli della copia: {quando}. Valgono i profili e i PIN di allora.</p>
        </div>
      </Dialogo>
    )
  }

  const inCorso = fase === 'in_corso'
  return (
    <Dialogo
      aperto
      onChiudi={() => !inCorso && onChiudi()}
      titolo="Ripristinare questa copia?"
      descrizione={`${quandoCopia(copia)} · ${NOMI_TIPO_COPIA[copia.tipo].toLowerCase()}`}
      piede={
        <>
          <Pulsante variante="fantasma" onClick={onChiudi} disabled={inCorso}>Annulla</Pulsante>
          <Pulsante variante="pericolo" onClick={() => void ripristina()} disabled={!esame || inCorso} icona={inCorso ? <Loader2 className="animate-spin" /> : <History />}>
            {inCorso ? 'Ripristino in corso…' : 'Ripristina'}
          </Pulsante>
        </>
      }
    >
      {!esame && !errore && (
        <p className="flex items-center gap-2 text-fg-3">
          <Loader2 className="size-4 animate-spin" /> Controllo della copia…
        </p>
      )}
      {esame && (
        <div className="flex flex-col gap-4">
          <Confronto copia={esame.contenuto} attuale={esame.attuale} />
          <ul className="list-disc space-y-1 pl-5 text-[0.92rem] text-fg-2">
            <li>Il programma torna a com’era in quel momento: ciò che è stato registrato dopo non ci sarà più.</li>
            <li>
              {esame.attuale
                ? 'Prima si salva una copia dei dati di adesso: se ci ripensi la trovi in questo elenco.'
                : 'I file che non si aprono vengono messi da parte, non cancellati.'}
            </li>
            <li>Anche profili e PIN tornano quelli della copia.</li>
          </ul>
        </div>
      )}
      {errore && <p className={cx('text-[0.92rem] font-medium text-danger', esame && 'mt-4')} role="alert">{errore}</p>}
    </Dialogo>
  )
}

function Confronto({ copia, attuale }: { copia: ContenutoDati; attuale: ContenutoDati | null }) {
  const righe: [string, (c: ContenutoDati) => string | number][] = [
    ['Lavorazioni', (c) => c.lavorazioni],
    ['Ultima lavorazione', (c) => c.ultimaLavorazione ?? 'nessuna'],
    ['Clienti', (c) => c.clienti],
    ['Pazienti', (c) => c.pazienti],
  ]
  return (
    <table className="w-full text-[0.92rem]">
      <thead>
        <tr className="border-b border-line text-left text-fg-3">
          <th className="py-1.5 font-medium"><span className="sr-only">Dato</span></th>
          <th className="py-1.5 text-right font-medium">Nella copia</th>
          <th className="py-1.5 text-right font-medium">Adesso</th>
        </tr>
      </thead>
      <tbody>
        {righe.map(([nome, valore]) => (
          <tr key={nome} className="border-b border-line last:border-0">
            <th className="py-1.5 text-left font-normal text-fg-2">{nome}</th>
            <td className="tabular py-1.5 text-right font-semibold text-fg">{valore(copia)}</td>
            <td className="tabular py-1.5 text-right text-fg-2">{attuale ? valore(attuale) : 'non si apre'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
