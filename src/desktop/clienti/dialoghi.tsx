/**
 * Finestre del modulo Clienti: cliente, dentista o contatto, paziente, comunicazione, eliminazione definitiva.
 * La logica applicativa valida sempre i dati: qui gli errori tornano accanto al campo giusto.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { AlertTriangle, Trash2, X } from 'lucide-react'
import { format } from 'date-fns'
import {
  api,
  messaggioErrore,
  type Canale,
  type ClienteApi,
  type ClienteSimile,
  type ComunicazioneApi,
  type ContattoApi,
  type DatiCliente,
  type DatiContatto,
  type DatiPaziente,
  type PazienteApi,
  type RuoloContatto,
} from '../../api/desktop'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { AreaTesto, Campo, CampoTesto, Interruttore, Pulsante, Segmenti, Selezione } from '../../components/ui'
import { cx } from '../../lib/format'
import { usePermesso } from '../../lib/sessione'
import { CampiModulo, useCampi, valoriCambiati } from '../campi'
import { ErroreGenerale, smista, type Errori } from '../errori'


/** Primo clic: chiede conferma. Secondo clic (entro qualche secondo): esegue. */
export function PulsanteConferma({ children, onConferma, disabled }: { children: ReactNode; onConferma: () => void; disabled?: boolean }) {
  const [chiede, setChiede] = useState(false)
  useEffect(() => {
    if (!chiede) return
    const t = setTimeout(() => setChiede(false), 4000)
    return () => clearTimeout(t)
  }, [chiede])
  return (
    <Pulsante
      variante={chiede ? 'pericolo' : 'fantasma'}
      icona={<Trash2 />}
      disabled={disabled}
      onClick={() => (chiede ? onConferma() : setChiede(true))}
    >
      {chiede ? 'Clic di nuovo per confermare' : children}
    </Pulsante>
  )
}

/* ------------------------------------------------------------------ Etichette */

function CampoEtichette({ valore, onCambia, suggerimenti }: { valore: string[]; onCambia: (v: string[]) => void; suggerimenti: string[] }) {
  const [testo, setTesto] = useState('')
  const aggiungi = (t: string) => {
    const e = t.trim().replace(/\s+/g, ' ')
    if (e && !valore.some((x) => x.toLowerCase() === e.toLowerCase())) onCambia([...valore, e])
    setTesto('')
  }
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2 py-1 focus-within:border-accent focus-within:ring-2 focus-within:ring-[var(--ring)]">
      {valore.map((e) => (
        <span key={e} className="inline-flex items-center gap-1 rounded-md bg-surface-3 py-0.5 pr-1 pl-2 text-[0.84rem] text-fg-2">
          {e}
          <button type="button" aria-label={`Togli ${e}`} onClick={() => onCambia(valore.filter((x) => x !== e))} className="rounded p-0.5 hover:bg-surface hover:text-fg">
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        list="etichette-esistenti"
        value={testo}
        onChange={(e) => setTesto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault()
            aggiungi(testo)
          } else if (e.key === 'Backspace' && !testo && valore.length) onCambia(valore.slice(0, -1))
        }}
        onBlur={() => testo && aggiungi(testo)}
        maxLength={30}
        placeholder={valore.length ? '' : 'es. Catena, Implantologia… (Invio per aggiungere)'}
        aria-label="Aggiungi etichetta"
        className="h-7 min-w-40 flex-1 bg-transparent text-[0.93rem] text-fg outline-none placeholder:text-fg-3"
      />
      <datalist id="etichette-esistenti">
        {suggerimenti.filter((s) => !valore.includes(s)).map((s) => <option key={s} value={s} />)}
      </datalist>
    </div>
  )
}

/* ------------------------------------------------------------------ Cliente */

const VUOTO: DatiCliente = {
  tipo: 'studio', nome: '', via: '', cap: '', citta: '', provincia: '', telefono: '', whatsapp: '', email: '',
  daRicordare: '', condizioni: '', note: '', etichette: [],
}

const CAMPI_CLIENTE: Record<string, string> = {
  NOME_CLIENTE: 'nome', VIA: 'via', CAP: 'cap', CITTA: 'citta', PROVINCIA: 'provincia', TELEFONO: 'telefono',
  WHATSAPP: 'whatsapp', EMAIL: 'email', DA_RICORDARE: 'daRicordare', CONDIZIONI: 'condizioni', NOTE: 'note', ETICHETTA: 'etichette',
  CAMPO: 'campi', CAMPO_NON_TROVATO: 'campi',
}

export function DialogoCliente({ cliente, onChiudi, onSalvato }: { cliente: ClienteApi | null; onChiudi: () => void; onSalvato: (c: ClienteApi) => void }) {
  const avviso = useAvviso()
  const [dati, setDati] = useState<DatiCliente>(() => (cliente ? { ...VUOTO, ...cliente } : VUOTO))
  const [errori, setErrori] = useState<Errori>({})
  const [generale, setGenerale] = useState('')
  const [invio, setInvio] = useState(false)
  const [simili, setSimili] = useState<ClienteSimile[]>([])
  const [suggerimenti, setSuggerimenti] = useState<string[]>([])
  const [campi, setCampi] = useState<Record<string, string>>(() => ({ ...(cliente?.campi ?? {}) }))
  const definizioni = useCampi()
  const privato = dati.tipo === 'privato'

  useEffect(() => {
    api.etichette().then(setSuggerimenti, () => {})
  }, [])

  // Avviso dei doppioni mentre si scrive il nome (solo se il nome è cambiato).
  useEffect(() => {
    if (cliente && dati.nome.trim() === cliente.nome) return setSimili([])
    const t = setTimeout(() => {
      api.clientiSimili(dati.nome, cliente?.id).then(setSimili, () => setSimili([]))
    }, 300)
    return () => clearTimeout(t)
  }, [dati.nome, cliente])

  const cambia = <K extends keyof DatiCliente>(k: K, v: DatiCliente[K]) => {
    setDati((d) => ({ ...d, [k]: v }))
    setErrori((e) => ({ ...e, [k]: undefined }))
  }

  const salva = async (e: FormEvent) => {
    e.preventDefault()
    setInvio(true)
    setGenerale('')
    try {
      const c = await api.salvaCliente(cliente?.id ?? null, { ...dati, campi: valoriCambiati(definizioni, cliente?.campi ?? {}, campi) })
      avviso({ tipo: 'successo', testo: cliente ? 'Cliente aggiornato' : `«${c.nome}» aggiunto ai clienti` })
      onSalvato(c)
    } catch (err) {
      smista(err, CAMPI_CLIENTE, setErrori, setGenerale)
      setInvio(false)
    }
  }

  const campo = (k: keyof DatiCliente, etichetta: string, extra: { className?: string; placeholder?: string; maxLength?: number; inputMode?: 'tel' | 'email' | 'numeric' } = {}) => (
    <Campo etichetta={etichetta} errore={errori[k]} className={extra.className}>
      <CampoTesto value={dati[k] as string} onChange={(e) => cambia(k, e.target.value)} placeholder={extra.placeholder} maxLength={extra.maxLength} inputMode={extra.inputMode} aria-invalid={!!errori[k]} />
    </Campo>
  )

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={cliente ? `Modifica ${cliente.nome}` : 'Nuovo cliente'}
      larghezza="max-w-2xl"
      piede={
        <>
          <Pulsante variante="fantasma" onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante type="submit" form="modulo-cliente" variante="primario" disabled={invio || !dati.nome.trim()}>
            {cliente ? 'Salva' : 'Aggiungi cliente'}
          </Pulsante>
        </>
      }
    >
      <form id="modulo-cliente" onSubmit={salva} className="flex flex-col gap-5">
        <Segmenti
          nome="Tipo di cliente"
          valore={dati.tipo}
          onCambia={(v) => cambia('tipo', v)}
          opzioni={[{ valore: 'studio', etichetta: 'Studio dentistico' }, { valore: 'privato', etichetta: 'Privato' }]}
        />
        <div>
          {campo('nome', privato ? 'Nome e cognome' : 'Nome dello studio', { maxLength: 120, placeholder: privato ? 'es. Mario Rossi' : 'es. Studio Dentistico Rossi' })}
          {simili.length > 0 && (
            <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2.5 text-[0.88rem] text-amber-900 ring-1 ring-amber-200 ring-inset dark:bg-amber-400/10 dark:text-amber-200 dark:ring-amber-400/20">
              <p className="flex items-center gap-1.5 font-medium"><AlertTriangle className="size-4" />Forse esiste già:</p>
              <ul className="mt-1">
                {simili.map((s) => (
                  <li key={s.id}>
                    <Link to={`/clienti/${s.id}`} onClick={onChiudi} className="font-semibold underline underline-offset-2">{s.nome}</Link>
                    {s.citta && ` · ${s.citta}`}
                    {s.archiviato && ' · archiviato'}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[0.82rem] opacity-80">Se è un cliente diverso, continua pure.</p>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          {campo('telefono', 'Telefono', { inputMode: 'tel', maxLength: 25 })}
          {campo('whatsapp', 'WhatsApp', { inputMode: 'tel', maxLength: 25, placeholder: 'Se diverso dal telefono' })}
          {campo('email', 'Email', { inputMode: 'email', maxLength: 100 })}
        </div>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_96px]">
          {campo('via', 'Indirizzo', { placeholder: 'Via e numero civico', maxLength: 120 })}
          {campo('cap', 'CAP', { inputMode: 'numeric', maxLength: 5 })}
        </div>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_96px]">
          {campo('citta', 'Città', { maxLength: 60 })}
          {campo('provincia', 'Provincia', { placeholder: 'BO', maxLength: 2 })}
        </div>

        <Campo etichetta="Etichette" errore={errori.etichette} aiuto="Per raggruppare i clienti, es. «Catena».">
          <CampoEtichette valore={dati.etichette} onCambia={(v) => cambia('etichette', v)} suggerimenti={suggerimenti} />
        </Campo>
        <Campo etichetta="Da ricordare sempre" errore={errori.daRicordare} aiuto="Compare in evidenza ogni volta che si registra un lavoro per questo cliente.">
          <AreaTesto value={dati.daRicordare} onChange={(e) => cambia('daRicordare', e.target.value)} maxLength={300} className="min-h-16" placeholder="es. Consegnare solo al mattino" />
        </Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etichetta="Condizioni commerciali" errore={errori.condizioni}>
            <AreaTesto value={dati.condizioni} onChange={(e) => cambia('condizioni', e.target.value)} maxLength={2000} />
          </Campo>
          <Campo etichetta="Note" errore={errori.note}>
            <AreaTesto value={dati.note} onChange={(e) => cambia('note', e.target.value)} maxLength={4000} />
          </Campo>
        </div>
        <CampiModulo
          entita="cliente"
          valori={campi}
          onCambia={(id, v) => {
            setCampi((x) => ({ ...x, [id]: v }))
            setErrori((e) => ({ ...e, campi: undefined }))
          }}
          errore={errori.campi}
        />
        <ErroreGenerale testo={generale} />
      </form>
    </Dialogo>
  )
}

/* ------------------------------------------------------------------ Dentista o contatto */

export const NOMI_RUOLO_CONTATTO: Record<RuoloContatto, string> = {
  dentista: 'Dentista',
  segreteria: 'Segreteria',
  amministrazione: 'Amministrazione',
  altro: 'Altro',
}

const CAMPI_CONTATTO: Record<string, string> = { TITOLO: 'titolo', NOME: 'nome', COGNOME: 'cognome', TELEFONO: 'telefono', WHATSAPP: 'whatsapp', EMAIL: 'email', NOTE: 'note' }

export function DialogoContatto({
  clienteId,
  contatto,
  ruoloIniziale = 'dentista',
  onChiudi,
  onSalvato,
}: {
  clienteId: string
  contatto: ContattoApi | null
  ruoloIniziale?: RuoloContatto
  onChiudi: () => void
  onSalvato: () => void
}) {
  const avviso = useAvviso()
  const [dati, setDati] = useState<DatiContatto>(() =>
    contatto ?? { ruolo: ruoloIniziale, titolo: ruoloIniziale === 'dentista' ? 'Dott.' : '', nome: '', cognome: '', telefono: '', whatsapp: '', email: '', note: '', attivo: true },
  )
  const [errori, setErrori] = useState<Errori>({})
  const [generale, setGenerale] = useState('')
  const [invio, setInvio] = useState(false)

  const cambia = <K extends keyof DatiContatto>(k: K, v: DatiContatto[K]) => {
    setDati((d) => ({ ...d, [k]: v }))
    setErrori((e) => ({ ...e, [k]: undefined }))
  }

  const esegui = async (azione: () => Promise<unknown>, messaggio: string) => {
    setInvio(true)
    setGenerale('')
    try {
      await azione()
      avviso({ tipo: 'successo', testo: messaggio })
      onSalvato()
      onChiudi()
    } catch (err) {
      smista(err, CAMPI_CONTATTO, setErrori, setGenerale)
      setInvio(false)
    }
  }

  const salva = (e: FormEvent) => {
    e.preventDefault()
    void esegui(() => api.salvaContatto(contatto?.id ?? null, clienteId, dati), contatto ? 'Contatto aggiornato' : 'Contatto aggiunto')
  }

  const dentista = dati.ruolo === 'dentista'
  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={contatto ? 'Modifica contatto' : dentista ? 'Nuovo dentista' : 'Nuovo contatto'}
      piede={
        <>
          {contatto && (
            <span className="mr-auto">
              <PulsanteConferma disabled={invio} onConferma={() => void esegui(() => api.eliminaContatto(contatto.id), 'Contatto eliminato')}>Elimina</PulsanteConferma>
            </span>
          )}
          <Pulsante variante="fantasma" onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante type="submit" form="modulo-contatto" variante="primario" disabled={invio || !(dati.nome.trim() || dati.cognome.trim())}>Salva</Pulsante>
        </>
      }
    >
      <form id="modulo-contatto" onSubmit={salva} className="flex flex-col gap-4">
        <Segmenti
          nome="Ruolo"
          taglia="sm"
          valore={dati.ruolo}
          onCambia={(v) => cambia('ruolo', v)}
          opzioni={(Object.keys(NOMI_RUOLO_CONTATTO) as RuoloContatto[]).map((r) => ({ valore: r, etichetta: NOMI_RUOLO_CONTATTO[r] }))}
        />
        <div className="grid gap-4 sm:grid-cols-[110px_minmax(0,1fr)_minmax(0,1fr)]">
          <Campo etichetta="Titolo" errore={errori.titolo}>
            <Selezione value={dati.titolo} onChange={(e) => cambia('titolo', e.target.value)}>
              <option value="">—</option>
              <option value="Dott.">Dott.</option>
              <option value="Dott.ssa">Dott.ssa</option>
              <option value="Sig.">Sig.</option>
              <option value="Sig.ra">Sig.ra</option>
            </Selezione>
          </Campo>
          <Campo etichetta="Nome" errore={errori.nome}>
            <CampoTesto value={dati.nome} onChange={(e) => cambia('nome', e.target.value)} maxLength={60} />
          </Campo>
          <Campo etichetta="Cognome" errore={errori.cognome}>
            <CampoTesto value={dati.cognome} onChange={(e) => cambia('cognome', e.target.value)} maxLength={60} />
          </Campo>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etichetta="Telefono" errore={errori.telefono}>
            <CampoTesto value={dati.telefono} onChange={(e) => cambia('telefono', e.target.value)} inputMode="tel" maxLength={25} />
          </Campo>
          <Campo etichetta="WhatsApp" errore={errori.whatsapp} aiuto="Se vuoto, si usa il telefono quando è un cellulare.">
            <CampoTesto value={dati.whatsapp} onChange={(e) => cambia('whatsapp', e.target.value)} inputMode="tel" maxLength={25} />
          </Campo>
        </div>
        <Campo etichetta="Email" errore={errori.email}>
          <CampoTesto value={dati.email} onChange={(e) => cambia('email', e.target.value)} inputMode="email" maxLength={100} />
        </Campo>
        <Campo etichetta="Note" errore={errori.note}>
          <AreaTesto value={dati.note} onChange={(e) => cambia('note', e.target.value)} maxLength={1000} className="min-h-16" placeholder={dentista ? 'es. preferisce essere chiamato dopo le 14' : undefined} />
        </Campo>
        {contatto && (
          <label className="flex items-start gap-3">
            <Interruttore attivo={dati.attivo} onCambia={(v) => cambia('attivo', v)} etichetta="Contatto attivo" />
            <span>
              <span className="block text-fg">Lavora ancora con lo studio</span>
              <span className="block text-[0.84rem] text-fg-3">Spegnilo se non c'è più: resta nello storico ma non si propone nei nuovi lavori.</span>
            </span>
          </label>
        )}
        <ErroreGenerale testo={generale} />
      </form>
    </Dialogo>
  )
}

/* ------------------------------------------------------------------ Paziente */

export function DialogoPaziente({
  clienteId,
  paziente,
  onChiudi,
  onSalvato,
}: {
  clienteId: string
  paziente: PazienteApi | null
  onChiudi: () => void
  onSalvato: () => void
}) {
  const avviso = useAvviso()
  const puoEliminare = usePermesso('eliminazioni')
  const [dati, setDati] = useState<DatiPaziente>(() => paziente ?? { nome: '', cognome: '', sesso: null })
  const [errori, setErrori] = useState<Errori>({})
  const [generale, setGenerale] = useState('')
  const [invio, setInvio] = useState(false)
  const [simili, setSimili] = useState<PazienteApi[]>([])

  useEffect(() => {
    if (!dati.cognome.trim() || !dati.nome.trim()) return setSimili([])
    const t = setTimeout(() => {
      api.pazientiSimili(clienteId, dati.nome, dati.cognome, paziente?.id).then(setSimili, () => setSimili([]))
    }, 300)
    return () => clearTimeout(t)
  }, [dati.nome, dati.cognome, clienteId, paziente])

  const esegui = async (azione: () => Promise<unknown>, messaggio: string) => {
    setInvio(true)
    setGenerale('')
    try {
      await azione()
      avviso({ tipo: 'successo', testo: messaggio })
      onSalvato()
      onChiudi()
    } catch (err) {
      smista(err, { NOME: 'nome', COGNOME: 'cognome' }, setErrori, setGenerale)
      setInvio(false)
    }
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={paziente ? 'Modifica paziente' : 'Nuovo paziente'}
      descrizione="Del paziente si registrano solo nome, cognome e sesso. L'età si indica su ogni lavorazione."
      larghezza="max-w-md"
      piede={
        <>
          {paziente && puoEliminare && (
            <span className="mr-auto">
              <PulsanteConferma disabled={invio} onConferma={() => void esegui(() => api.eliminaPaziente(paziente.id), 'Dati del paziente eliminati')}>Elimina</PulsanteConferma>
            </span>
          )}
          <Pulsante variante="fantasma" onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante type="submit" form="modulo-paziente" variante="primario" disabled={invio || !(dati.nome.trim() || dati.cognome.trim())}>Salva</Pulsante>
        </>
      }
    >
      <form
        id="modulo-paziente"
        onSubmit={(e) => {
          e.preventDefault()
          void esegui(() => api.salvaPaziente(paziente?.id ?? null, clienteId, dati), paziente ? 'Paziente aggiornato' : 'Paziente aggiunto')
        }}
        className="flex flex-col gap-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etichetta="Nome" errore={errori.nome}>
            <CampoTesto value={dati.nome} onChange={(e) => setDati({ ...dati, nome: e.target.value })} maxLength={60} />
          </Campo>
          <Campo etichetta="Cognome" errore={errori.cognome}>
            <CampoTesto value={dati.cognome} onChange={(e) => setDati({ ...dati, cognome: e.target.value })} maxLength={60} />
          </Campo>
        </div>
        {simili.length > 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-[0.88rem] text-amber-900 ring-1 ring-amber-200 ring-inset dark:bg-amber-400/10 dark:text-amber-200 dark:ring-amber-400/20">
            <AlertTriangle className="mr-1.5 inline size-4" />
            C'è già {simili.map((p) => `${p.nome} ${p.cognome}`).join(', ')} in questo studio. Se è la stessa persona, non serve aggiungerla di nuovo.
          </p>
        )}
        <Campo etichetta="Sesso">
          <Segmenti
            nome="Sesso"
            taglia="sm"
            valore={dati.sesso ?? ''}
            onCambia={(v) => setDati({ ...dati, sesso: v === '' ? null : v })}
            opzioni={[{ valore: '', etichetta: 'Non indicato' }, { valore: 'M', etichetta: 'Maschio' }, { valore: 'F', etichetta: 'Femmina' }]}
          />
        </Campo>
        <ErroreGenerale testo={generale} />
      </form>
    </Dialogo>
  )
}

/* ------------------------------------------------------------------ Comunicazione */

export const NOMI_CANALE: Record<Canale, string> = { telefono: 'Telefono', whatsapp: 'WhatsApp', email: 'Email', persona: 'Di persona' }

export function DialogoComunicazione({
  clienteId,
  contatti,
  contattoIniziale,
  canaleIniziale = 'telefono',
  lavorazione,
  onChiudi,
  onSalvato,
}: {
  clienteId: string
  contatti: ContattoApi[]
  contattoIniziale?: string
  canaleIniziale?: Canale
  /** La lavorazione a cui si riferisce, se la comunicazione si registra dalla sua scheda. */
  lavorazione?: { id: string; codice: string }
  onChiudi: () => void
  onSalvato: (c: ComunicazioneApi) => void
}) {
  const avviso = useAvviso()
  const [canale, setCanale] = useState<Canale>(canaleIniziale)
  const [chi, setChi] = useState(contattoIniziale ?? '')
  const [testo, setTesto] = useState('')
  const [altroMomento, setAltroMomento] = useState(false)
  const [quando, setQuando] = useState(() => format(new Date(), "yyyy-MM-dd'T'HH:mm"))
  const [generale, setGenerale] = useState('')
  const [invio, setInvio] = useState(false)

  const salva = async (e: FormEvent) => {
    e.preventDefault()
    setInvio(true)
    try {
      const c = await api.registraComunicazione(clienteId, { contattoId: chi || null, canale, quando: altroMomento ? quando : null, testo, lavorazioneId: lavorazione?.id ?? null })
      avviso({ tipo: 'successo', testo: 'Comunicazione registrata' })
      onSalvato(c)
      onChiudi()
    } catch (err) {
      setGenerale(messaggioErrore(err))
      setInvio(false)
    }
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo="Registra una comunicazione"
      descrizione={lavorazione ? `Una riga basta: resta nello storico del cliente e della lavorazione ${lavorazione.codice}.` : 'Una riga basta: resta nello storico del cliente.'}
      piede={
        <>
          <Pulsante variante="fantasma" onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante type="submit" form="modulo-comunicazione" variante="primario" disabled={invio || !testo.trim()}>Registra</Pulsante>
        </>
      }
    >
      <form id="modulo-comunicazione" onSubmit={salva} className="flex flex-col gap-4">
        <Segmenti nome="Canale" taglia="sm" valore={canale} onCambia={setCanale} opzioni={(Object.keys(NOMI_CANALE) as Canale[]).map((c) => ({ valore: c, etichetta: NOMI_CANALE[c] }))} />
        {contatti.length > 0 && (
          <Campo etichetta="Con chi">
            <Selezione value={chi} onChange={(e) => setChi(e.target.value)}>
              <option value="">Lo studio</option>
              {contatti.filter((k) => k.attivo || k.id === chi).map((k) => (
                <option key={k.id} value={k.id}>{[k.titolo, k.nome, k.cognome].filter(Boolean).join(' ')} · {NOMI_RUOLO_CONTATTO[k.ruolo]}</option>
              ))}
            </Selezione>
          </Campo>
        )}
        <Campo etichetta="Cosa è stato detto">
          <AreaTesto value={testo} onChange={(e) => setTesto(e.target.value)} autoFocus maxLength={500} placeholder="es. Chiede di anticipare la consegna a giovedì" />
        </Campo>
        {altroMomento ? (
          <Campo etichetta="Quando">
            <CampoTesto type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} className="w-60" />
          </Campo>
        ) : (
          <button type="button" onClick={() => setAltroMomento(true)} className={cx('self-start text-[0.86rem] font-medium text-fg-3 underline-offset-2 hover:text-fg hover:underline')}>
            È successo prima? Indica data e ora
          </button>
        )}
        <ErroreGenerale testo={generale} />
      </form>
    </Dialogo>
  )
}

/* ------------------------------------------------------------------ Eliminazione definitiva */

export function DialogoEliminaCliente({ cliente, onChiudi, onEliminato }: { cliente: ClienteApi; onChiudi: () => void; onEliminato: () => void }) {
  const [conferma, setConferma] = useState('')
  const [generale, setGenerale] = useState('')
  const [invio, setInvio] = useState(false)
  const uguale = conferma.trim().toLowerCase() === cliente.nome.toLowerCase()

  const elimina = async (e: FormEvent) => {
    e.preventDefault()
    setInvio(true)
    try {
      await api.eliminaCliente(cliente.id, conferma)
      onEliminato()
    } catch (err) {
      setGenerale(messaggioErrore(err))
      setInvio(false)
    }
  }

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo="Eliminare definitivamente?"
      larghezza="max-w-md"
      piede={
        <>
          <Pulsante variante="fantasma" onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante type="submit" form="modulo-elimina" variante="pericolo" icona={<Trash2 />} disabled={!uguale || invio}>Elimina per sempre</Pulsante>
        </>
      }
    >
      <form id="modulo-elimina" onSubmit={elimina} className="flex flex-col gap-4">
        <p className="text-fg-2">
          Si cancellano <strong className="text-fg">{cliente.nome}</strong> e tutto ciò che contiene: dentisti, contatti, pazienti e comunicazioni.
          Prima il programma fa una copia di sicurezza.
        </p>
        <p className="text-[0.9rem] text-fg-3">Se vuoi solo toglierlo dagli elenchi, usa <strong>Archivia</strong>: si può ripristinare quando vuoi.</p>
        <Campo etichetta="Per confermare, scrivi il nome del cliente">
          <CampoTesto value={conferma} onChange={(e) => setConferma(e.target.value)} placeholder={cliente.nome} autoComplete="off" />
        </Campo>
        <ErroreGenerale testo={generale} />
      </form>
    </Dialogo>
  )
}

