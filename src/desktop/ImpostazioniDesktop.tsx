/**
 * Sezioni delle Impostazioni collegate alla logica applicativa (programma desktop).
 * Nel prototipo restano quelle dimostrative in features/impostazioni.
 */
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { BarChart3, CheckCircle2, Euro, FolderOpen, HardDrive, Info, KeyRound, Loader2, Pencil, Plus, Printer, Settings, ShieldCheck, Timer, Trash2 } from 'lucide-react'
import { api, ErroreApi, messaggioErrore, type Copia, type DatiProfilo, type Laboratorio, type PermessiRuoli } from '../api/desktop'
import { azioniDesktop, useDesktop } from '../api/sessione-desktop'
import type { Permessi, Profilo, Ruolo, Tono } from '../api/types'
import { useAvviso } from '../components/avvisi'
import { Dialogo } from '../components/dialogo'
import { Logo } from '../components/marchio'
import { Avatar, Campo, CampoTesto, Interruttore, Pulsante, Scheda, Selezione, Suggerimento } from '../components/ui'
import { cx } from '../lib/format'
import { useUtente } from '../lib/sessione'
import { dimensione, NOMI_TIPO_COPIA, quandoCopia } from './formati'

function Titolo({ titolo, testo }: { titolo: string; testo: string }) {
  return (
    <div className="mb-5">
      <h2 className="text-[1.2rem] font-semibold text-fg">{titolo}</h2>
      <p className="mt-1 max-w-2xl text-fg-2">{testo}</p>
    </div>
  )
}

const NOMI_RUOLO: Record<Ruolo, string> = { titolare: 'Titolare', segreteria: 'Segreteria' }

/* ------------------------------------------------------------------ Laboratorio */

/** Codice d'errore della logica applicativa → campo a cui si riferisce. */
const CAMPI_ERRORE: Record<string, keyof Laboratorio> = {
  NOME_LABORATORIO: 'nome',
  INDIRIZZO: 'indirizzo',
  TELEFONO: 'telefono',
  EMAIL: 'email',
  PARTITA_IVA: 'partitaIva',
  CODICE_FISCALE: 'codiceFiscale',
  NOTA_CEDOLINO: 'cedolinoNota',
}

export function LaboratorioDesktop() {
  const avviso = useAvviso()
  const salvato = useDesktop((s) => s.avvio?.laboratorio)
  const [dati, setDati] = useState<Laboratorio | null>(salvato ?? null)
  const [errori, setErrori] = useState<Partial<Record<keyof Laboratorio, string>>>({})
  const [invio, setInvio] = useState(false)
  if (!dati || !salvato) return null

  const cambia = <K extends keyof Laboratorio>(k: K, v: Laboratorio[K]) => {
    setDati({ ...dati, [k]: v })
    setErrori((e) => ({ ...e, [k]: undefined }))
  }
  const modificato = JSON.stringify(dati) !== JSON.stringify(salvato)

  const salva = async (e: FormEvent) => {
    e.preventDefault()
    setInvio(true)
    try {
      const nuovo = await api.salvaLaboratorio(dati)
      azioniDesktop.impostaLaboratorio(nuovo)
      setDati(nuovo)
      avviso({ tipo: 'successo', testo: 'Dati del laboratorio salvati' })
    } catch (err) {
      const campo = err instanceof ErroreApi ? CAMPI_ERRORE[err.codice] : undefined
      if (campo) setErrori({ [campo]: messaggioErrore(err) })
      else avviso({ tipo: 'errore', testo: messaggioErrore(err) })
    } finally {
      setInvio(false)
    }
  }

  const testo = (k: keyof Laboratorio, etichetta: string, extra: { placeholder?: string; className?: string; maxLength?: number; obbligatorio?: boolean } = {}) => (
    <Campo etichetta={etichetta} errore={errori[k]} className={extra.className} obbligatorio={extra.obbligatorio}>
      <CampoTesto value={dati[k] as string} onChange={(e) => cambia(k, e.target.value)} placeholder={extra.placeholder} maxLength={extra.maxLength} aria-invalid={!!errori[k]} />
    </Campo>
  )

  return (
    <form onSubmit={salva}>
      <Titolo titolo="Dati del laboratorio" testo="Compaiono nella schermata di accesso e sui cedolini di consegna." />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
        <Scheda>
          <div className="grid gap-4 sm:grid-cols-2">
            {testo('nome', 'Nome del laboratorio', { className: 'sm:col-span-2', maxLength: 80, obbligatorio: true })}
            {testo('indirizzo', 'Indirizzo', { className: 'sm:col-span-2', placeholder: 'Via, numero civico, CAP, città', maxLength: 160 })}
            {testo('telefono', 'Telefono', { maxLength: 30 })}
            {testo('email', 'Email', { maxLength: 100 })}
            {testo('partitaIva', 'Partita IVA', { placeholder: '11 cifre', maxLength: 16 })}
            {testo('codiceFiscale', 'Codice fiscale', { maxLength: 20 })}
          </div>
        </Scheda>
        <Scheda titolo="Logo">
          <div className="flex flex-col items-center gap-3 py-2 text-center">
            <Logo className="size-24 drop-shadow-lg" />
            <p className="text-[0.86rem] text-fg-3">Dente con la “C” di Christian, nei colori del laboratorio.</p>
          </div>
        </Scheda>
        <Scheda titolo="Cedolino di consegna" icona={<Printer />} className="xl:col-span-2">
          <div className="flex flex-col gap-4">
            <label className="flex items-center gap-3">
              <Interruttore attivo={dati.cedolinoPrezzi} onCambia={(v) => cambia('cedolinoPrezzi', v)} etichetta="Prezzi sul cedolino" />
              <span className="text-fg">Mostra i prezzi sul cedolino</span>
            </label>
            <Campo etichetta="Formato">
              <Selezione value={dati.cedolinoFormato} onChange={(e) => cambia('cedolinoFormato', e.target.value as 'a5' | 'a4')} className="w-56">
                <option value="a5">A5 (mezzo foglio)</option>
                <option value="a4">A4</option>
              </Selezione>
            </Campo>
            {testo('cedolinoNota', 'Testo in fondo al cedolino', { maxLength: 200 })}
          </div>
        </Scheda>
      </div>
      <BarraSalva visibile={modificato} invio={invio} onAnnulla={() => { setDati(salvato); setErrori({}) }} />
    </form>
  )
}

export function BarraSalva({ visibile, invio, onAnnulla }: { visibile: boolean; invio: boolean; onAnnulla: () => void }) {
  return (
    <div className={cx('sticky bottom-0 mt-5 flex items-center justify-end gap-2 border-t border-line bg-surface-2/90 py-3 backdrop-blur transition-opacity', visibile ? 'opacity-100' : 'pointer-events-none opacity-0')}>
      <span className="mr-auto text-[0.88rem] text-fg-3">Modifiche non salvate</span>
      <Pulsante variante="fantasma" onClick={onAnnulla} disabled={invio}>Annulla</Pulsante>
      <Pulsante type="submit" variante="primario" disabled={invio} icona={invio ? <Loader2 className="animate-spin" /> : undefined}>Salva</Pulsante>
    </div>
  )
}

/* ------------------------------------------------------------------ Profili */

const VOCI_PERMESSI: { chiave: keyof Permessi; nome: string; icona: ReactNode }[] = [
  { chiave: 'prezzi', nome: 'Vede prezzi e importi', icona: <Euro /> },
  { chiave: 'riepiloghi', nome: 'Riepiloghi e statistiche', icona: <BarChart3 /> },
  { chiave: 'impostazioni', nome: 'Modifica le impostazioni', icona: <Settings /> },
  { chiave: 'eliminazioni', nome: 'Elimina definitivamente', icona: <Trash2 /> },
]

export function ProfiliDesktop() {
  const avviso = useAvviso()
  const io = useUtente()
  const preferenze = useDesktop((s) => s.avvio?.preferenze)
  const [profili, setProfili] = useState<Profilo[] | null>(null)
  const [permessi, setPermessi] = useState<PermessiRuoli | null>(null)
  const [modifica, setModifica] = useState<Profilo | 'nuovo' | null>(null)
  const [pin, setPin] = useState<Profilo | null>(null)

  const carica = useCallback(() => {
    api.profili().then(setProfili, (e) => avviso({ tipo: 'errore', testo: messaggioErrore(e) }))
    api.permessi().then(setPermessi, () => {})
  }, [avviso])
  useEffect(carica, [carica])

  const cambiaPermesso = async (chiave: keyof Permessi, valore: boolean) => {
    try {
      setPermessi(await api.impostaPermesso('segreteria', chiave, valore))
    } catch (e) {
      avviso({ tipo: 'errore', testo: messaggioErrore(e) })
    }
  }

  const cambiaBlocco = async (minuti: number) => {
    if (!preferenze) return
    try {
      azioniDesktop.impostaPreferenze(await api.salvaPreferenze({ ...preferenze, bloccoMinuti: minuti }))
      avviso({ tipo: 'successo', testo: minuti ? `Blocco dopo ${minuti} minuti senza uso` : 'Blocco automatico disattivato' })
    } catch (e) {
      avviso({ tipo: 'errore', testo: messaggioErrore(e) })
    }
  }

  return (
    <>
      <Titolo titolo="Profili e accessi" testo="Ognuno entra con il suo profilo e il suo PIN. Ogni modifica registra chi l'ha fatta, e ogni profilo vede solo ciò che gli serve." />
      <div className="flex flex-col gap-5">
        <Scheda corpo="p-0">
          {profili === null && <p className="px-4 py-3 text-fg-3">Caricamento…</p>}
          {profili?.map((u) => (
            <div key={u.id} className={cx('flex items-center gap-3 border-b border-line px-4 py-3 last:border-0', u.attivo === false && 'opacity-60')}>
              <Avatar nome={u.nome} tono={u.tono} />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-fg">
                  {u.nome}
                  {u.id === io.id && <span className="ml-2 text-[0.8rem] font-normal text-fg-3">(sei tu)</span>}
                </p>
                <p className="truncate text-[0.84rem] text-fg-3">{u.attivo === false ? 'Disattivato: non compare all’accesso' : u.qualifica}</p>
              </div>
              <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[0.8rem] font-medium text-fg-2 ring-1 ring-line ring-inset">{NOMI_RUOLO[u.ruolo]}</span>
              <Pulsante taglia="sm" variante="fantasma" icona={<Pencil />} onClick={() => setModifica(u)}>Modifica</Pulsante>
              <Pulsante taglia="sm" icona={<KeyRound />} onClick={() => setPin(u)}>{u.id === io.id ? 'Cambia PIN' : 'Nuovo PIN'}</Pulsante>
            </div>
          ))}
          <div className="border-t border-line p-3">
            <Pulsante taglia="sm" icona={<Plus />} onClick={() => setModifica('nuovo')}>Aggiungi profilo</Pulsante>
          </div>
        </Scheda>

        <Scheda titolo="Cosa può fare ogni ruolo" sottotitolo="Le modifiche valgono dal prossimo accesso di quel profilo" corpo="p-0">
          <table className="w-full text-[0.9rem]">
            <thead>
              <tr className="border-b border-line text-[0.8rem] text-fg-3">
                <th className="px-4 py-2.5 text-left font-medium">Permesso</th>
                <th className="px-4 py-2.5 text-center font-medium">Titolare</th>
                <th className="px-4 py-2.5 text-center font-medium">Segreteria</th>
              </tr>
            </thead>
            <tbody>
              {VOCI_PERMESSI.map((v) => (
                <tr key={v.chiave} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-2.5 text-fg [&_svg]:size-4"><span className="text-fg-3">{v.icona}</span>{v.nome}</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="inline-flex items-center gap-1 text-[0.82rem] font-medium text-fg-3"><CheckCircle2 className="size-4 text-accent" />Sempre</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="inline-flex">
                      {permessi && <Interruttore attivo={permessi.segreteria[v.chiave]} onCambia={(x) => cambiaPermesso(v.chiave, x)} etichetta={`Segreteria: ${v.nome}`} />}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Scheda>

        <Scheda titolo="Blocco automatico" icona={<Timer />}>
          <Campo etichetta="Se nessuno usa il programma, bloccalo dopo" aiuto="Per rientrare serve il PIN. Si può bloccare in ogni momento con Ctrl+L.">
            <Selezione value={String(preferenze?.bloccoMinuti ?? 15)} onChange={(e) => cambiaBlocco(Number(e.target.value))} className="w-56">
              <option value="5">5 minuti</option>
              <option value="15">15 minuti</option>
              <option value="30">30 minuti</option>
              <option value="60">1 ora</option>
              <option value="0">Mai</option>
            </Selezione>
          </Campo>
        </Scheda>
      </div>

      {modifica && (
        <DialogoProfilo
          profilo={modifica === 'nuovo' ? null : modifica}
          sonoIo={modifica !== 'nuovo' && modifica.id === io.id}
          onChiudi={() => setModifica(null)}
          onSalvato={(p) => {
            azioniDesktop.aggiornaUtente(p)
            carica()
          }}
        />
      )}
      {pin && <DialogoPin profilo={pin} sonoIo={pin.id === io.id} onChiudi={() => setPin(null)} />}
    </>
  )
}

const TONI_PROFILO: Tono[] = ['teal', 'blue', 'violet', 'amber', 'pink', 'green', 'slate']

function DialogoProfilo({ profilo, sonoIo, onChiudi, onSalvato }: { profilo: Profilo | null; sonoIo: boolean; onChiudi: () => void; onSalvato: (p: Profilo) => void }) {
  const avviso = useAvviso()
  const [dati, setDati] = useState<DatiProfilo>(
    profilo
      ? { nome: profilo.nome, qualifica: profilo.qualifica, ruolo: profilo.ruolo, tono: profilo.tono, persona: profilo.persona, attivo: profilo.attivo !== false }
      : { nome: '', qualifica: 'Segreteria · accettazione, agenda e consegne', ruolo: 'segreteria', tono: 'violet', persona: true, attivo: true },
  )
  const [pin, setPin] = useState('')
  const [conferma, setConferma] = useState('')
  const [errore, setErrore] = useState('')
  const [invio, setInvio] = useState(false)
  const nuovo = !profilo
  const pinValido = /^\d{4}$/.test(pin) && pin === conferma

  const salva = async (e: FormEvent) => {
    e.preventDefault()
    setInvio(true)
    setErrore('')
    try {
      const p = nuovo ? await api.creaProfilo(dati, pin) : await api.modificaProfilo(profilo.id, dati)
      avviso({ tipo: 'successo', testo: nuovo ? `Profilo «${p.nome}» creato` : 'Profilo aggiornato' })
      onSalvato(p)
      onChiudi()
    } catch (err) {
      setErrore(messaggioErrore(err))
      setInvio(false)
    }
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={nuovo ? 'Nuovo profilo' : `Modifica ${profilo.nome}`}
      piede={
        <>
          <Pulsante variante="fantasma" onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante type="submit" form="modulo-profilo" variante="primario" disabled={invio || !dati.nome.trim() || (nuovo && !pinValido)}>
            {nuovo ? 'Crea profilo' : 'Salva'}
          </Pulsante>
        </>
      }
    >
      <form id="modulo-profilo" onSubmit={salva} className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Avatar nome={dati.nome.trim() || '?'} tono={dati.tono as Tono} taglia="lg" />
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Colore">
            {TONI_PROFILO.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={dati.tono === t}
                aria-label={t}
                onClick={() => setDati({ ...dati, tono: t })}
                className={cx('rounded-full p-0.5 ring-2 ring-offset-2 ring-offset-surface', dati.tono === t ? 'ring-accent' : 'ring-transparent')}
              >
                <Avatar nome=" " tono={t} taglia="sm" />
              </button>
            ))}
          </div>
        </div>
        <Campo etichetta="Nome" obbligatorio>
          <CampoTesto value={dati.nome} onChange={(e) => setDati({ ...dati, nome: e.target.value })} maxLength={40} />
        </Campo>
        <Campo etichetta="Descrizione" aiuto="Compare sotto il nome, es. «Segreteria · accettazione e consegne».">
          <CampoTesto value={dati.qualifica} onChange={(e) => setDati({ ...dati, qualifica: e.target.value })} maxLength={80} />
        </Campo>
        <Campo etichetta="Ruolo" aiuto={sonoIo ? 'Non puoi cambiare il ruolo del profilo che stai usando.' : 'Il titolare vede e può fare tutto.'}>
          <Selezione value={dati.ruolo} disabled={sonoIo} onChange={(e) => setDati({ ...dati, ruolo: e.target.value as Ruolo })} className="w-56">
            <option value="segreteria">Segreteria</option>
            <option value="titolare">Titolare</option>
          </Selezione>
        </Campo>
        <label className="flex items-start gap-3">
          <Interruttore attivo={dati.persona} onCambia={(v) => setDati({ ...dati, persona: v })} etichetta="Nome di una persona" />
          <span>
            <span className="block text-fg">È il nome di una persona</span>
            <span className="block text-[0.84rem] text-fg-3">Così il programma la saluta per nome. Lascialo spento per nomi generici come «Segretario».</span>
          </span>
        </label>
        {!nuovo && !sonoIo && (
          <label className="flex items-start gap-3">
            <Interruttore attivo={dati.attivo} onCambia={(v) => setDati({ ...dati, attivo: v })} etichetta="Profilo attivo" />
            <span>
              <span className="block text-fg">Profilo attivo</span>
              <span className="block text-[0.84rem] text-fg-3">Un profilo disattivato non compare all’accesso; il suo storico resta.</span>
            </span>
          </label>
        )}
        {nuovo && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etichetta="PIN (4 cifre)" obbligatorio>
              <CampoPin valore={pin} onCambia={setPin} />
            </Campo>
            <Campo etichetta="Ripeti il PIN" obbligatorio errore={conferma.length === 4 && pin !== conferma ? 'I due PIN non coincidono' : undefined}>
              <CampoPin valore={conferma} onCambia={setConferma} />
            </Campo>
          </div>
        )}
        {errore && <p className="text-[0.9rem] font-medium text-danger" role="alert">{errore}</p>}
      </form>
    </Dialogo>
  )
}

function CampoPin({ valore, onCambia, etichetta }: { valore: string; onCambia: (v: string) => void; etichetta?: string }) {
  return (
    <CampoTesto
      type="password"
      inputMode="numeric"
      autoComplete="off"
      maxLength={4}
      aria-label={etichetta}
      value={valore}
      onChange={(e) => onCambia(e.target.value.replace(/\D/g, '').slice(0, 4))}
      className="tabular w-36 tracking-[0.4em]"
    />
  )
}

/** Cambio del PIN: il proprio (serve quello attuale) o, per il titolare, quello degli altri profili. */
export function DialogoPin({ profilo, sonoIo, onChiudi }: { profilo: Profilo; sonoIo: boolean; onChiudi: () => void }) {
  const avviso = useAvviso()
  const [attuale, setAttuale] = useState('')
  const [nuovo, setNuovo] = useState('')
  const [conferma, setConferma] = useState('')
  const [errore, setErrore] = useState('')
  const [invio, setInvio] = useState(false)
  const valido = (!sonoIo || attuale.length === 4) && /^\d{4}$/.test(nuovo) && nuovo === conferma

  const salva = async (e: FormEvent) => {
    e.preventDefault()
    if (!valido) return
    setInvio(true)
    setErrore('')
    try {
      await api.cambiaPin(profilo.id, sonoIo ? attuale : null, nuovo)
      avviso({ tipo: 'successo', testo: sonoIo ? 'Il tuo PIN è cambiato' : `Nuovo PIN impostato per ${profilo.nome}` })
      onChiudi()
    } catch (err) {
      setErrore(messaggioErrore(err))
      setInvio(false)
    }
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={sonoIo ? 'Cambia il tuo PIN' : `Nuovo PIN per ${profilo.nome}`}
      descrizione={sonoIo ? undefined : 'Comunicalo a voce: il programma non lo mostra mai.'}
      larghezza="max-w-md"
      piede={
        <>
          <Pulsante variante="fantasma" onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante type="submit" form="modulo-pin" variante="primario" disabled={!valido || invio}>Salva il PIN</Pulsante>
        </>
      }
    >
      <form id="modulo-pin" onSubmit={salva} className="flex flex-col gap-4">
        {sonoIo && (
          <Campo etichetta="PIN attuale">
            <CampoPin valore={attuale} onCambia={setAttuale} />
          </Campo>
        )}
        <Campo etichetta="Nuovo PIN (4 cifre)">
          <CampoPin valore={nuovo} onCambia={setNuovo} />
        </Campo>
        <Campo etichetta="Ripeti il nuovo PIN" errore={conferma.length === 4 && nuovo !== conferma ? 'I due PIN non coincidono' : undefined}>
          <CampoPin valore={conferma} onCambia={setConferma} />
        </Campo>
        {errore && <p className="text-[0.9rem] font-medium text-danger" role="alert">{errore}</p>}
      </form>
    </Dialogo>
  )
}

/* ------------------------------------------------------------------ Copie di sicurezza */

export function CopieDesktop() {
  const avviso = useAvviso()
  const preferenze = useDesktop((s) => s.avvio?.preferenze)
  const [copie, setCopie] = useState<Copia[] | null>(null)
  const [inCorso, setInCorso] = useState(false)

  const carica = useCallback(() => {
    api.copie().then((r) => setCopie(r.copie), (e) => avviso({ tipo: 'errore', testo: messaggioErrore(e) }))
  }, [avviso])
  useEffect(carica, [carica])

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
      <Titolo
        titolo="Copie di sicurezza"
        testo="Una copia automatica dei dati al giorno, salvata in una cartella di questo PC. Nessuna chiavetta, nessun servizio su Internet, nessun account: non bisogna fare niente."
      />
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
              <span className="block text-fg">Fai una copia automatica ogni giorno e prima di ogni aggiornamento</span>
              <span className="block text-[0.84rem] text-fg-3">Serve se un errore o un aggiornamento danneggia i dati: si torna alla copia del giorno prima. Occupa pochi megabyte.</span>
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

        {!!copie?.length && (
          <Scheda titolo="Copie presenti" sottotitolo={copie.length === 1 ? '1 copia' : `${copie.length} copie`} corpo="p-0">
            <div className="max-h-[360px] overflow-y-auto">
              {copie.map((c) => (
                <div key={c.nomeFile} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-[0.9rem] last:border-0" title={c.nomeFile}>
                  <CheckCircle2 className="size-4 shrink-0 text-accent" />
                  <span className="flex-1 text-fg">{quandoCopia(c)}</span>
                  <span className="text-fg-3">{NOMI_TIPO_COPIA[c.tipo]}</span>
                  <span className="tabular w-20 text-right text-fg-3">{dimensione(c.dimensione)}</span>
                </div>
              ))}
            </div>
          </Scheda>
        )}

        <Suggerimento tono="blue" icona={<Info />}>
          Le copie automatiche si tengono per 14 giorni, poi si cancellano da sole; quelle fatte a mano restano. Le copie sono su questo PC: se il disco si guasta, si perdono insieme ai dati.
          Il ripristino guidato di una copia arriva con un prossimo aggiornamento.
        </Suggerimento>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ Posizione dei dati */

export function DatiDesktop() {
  const avviso = useAvviso()
  const avvio = useDesktop((s) => s.avvio)
  return (
    <>
      <Titolo titolo="Posizione dei dati" testo="I dati sono separati dal programma: aggiornare o disinstallare il programma non li cancella." />
      <Scheda>
        <Campo etichetta="Cartella dei dati">
          <div className="flex gap-2">
            <CampoTesto readOnly value={avvio?.cartellaDati ?? ''} className="max-w-lg font-mono text-[0.86rem]" />
            <Pulsante icona={<FolderOpen />} onClick={() => api.apriCartella('dati').catch((e) => avviso({ tipo: 'errore', testo: messaggioErrore(e) }))}>
              Apri cartella dati
            </Pulsante>
          </div>
        </Campo>
        <p className="mt-3 text-[0.88rem] text-fg-3">
          Contiene il database (gestionale.db), le copie di sicurezza (cartella backup) e il registro tecnico degli errori (cartella log). Non spostare né modificare questi file.
        </p>
        <p className="mt-4 text-[0.84rem] text-fg-3">Versione del programma: {avvio?.versione}</p>
      </Scheda>
    </>
  )
}
