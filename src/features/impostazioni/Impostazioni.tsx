import { useState, type ReactNode } from 'react'
import { NavLink, useParams } from 'react-router'
import {
  AppWindow,
  Building2,
  CalendarClock,
  ClipboardList,
  Database,
  FolderOpen,
  GripVertical,
  HardDrive,
  LayoutDashboard,
  Palette,
  Plus,
  Shield,
  SlidersHorizontal,
  Tags,
  Users,
  Info,
  CheckCircle2,
  Upload,
  Download,
  Lock,
  Euro,
  BarChart3,
  Settings,
  Trash2,
  Printer,
  Timer,
  ListChecks,
  Gauge,
} from 'lucide-react'
import { categorie, coloriVita, laboratorio, materiali, motiviRifacimento, NOMI_RUOLO, priorita, stati, tipiAttivita, tipiImpegno, tipologie, utenti, vociMaterialeRicevuto } from '../../api/mock/dati-demo'
import type { Fase, Permessi, Ruolo } from '../../api/types'
import { azioni, useArchivio } from '../../api/mock/store'
import { usePermesso } from '../../lib/sessione'
import { DESKTOP } from '../../api/piattaforma'
import { useDesktop } from '../../api/sessione-desktop'
import { DatiDesktop, LaboratorioDesktop, ProfiliDesktop } from '../../desktop/ImpostazioniDesktop'
import { CalendarioDesktop } from '../../desktop/impostazioni/Calendario'
import { CampiDesktop } from '../../desktop/impostazioni/Campi'
import { CopieDesktop } from '../../desktop/impostazioni/Copie'
import { ProgrammaDesktop } from '../../desktop/impostazioni/Programma'
import { PannelloControllo } from '../../desktop/impostazioni/Pannello'
import { PrivacyDesktop } from '../../desktop/impostazioni/Privacy'
import { AltriElenchiDesktop, StatiDesktop, TipologieDesktop } from '../../desktop/impostazioni/Elenchi'
import { Logo } from '../../components/marchio'
import { useAvviso } from '../../components/avvisi'
import { Avatar, Campo, CampoTesto, Interruttore, Pillola, Pulsante, Puntino, Scheda, Segmenti, Selezione, Suggerimento } from '../../components/ui'
import { useTema, useTestoGrande } from '../../lib/tema'
import { festivitaItaliane, oggi, dataConGiorno, maiuscolaIniziale } from '../../lib/dates'
import { cx } from '../../lib/format'

const NOMI_FASE: Record<Fase, string> = {
  da_iniziare: 'Da iniziare',
  in_corso: 'In corso',
  in_prova: 'In prova',
  esterna: 'Esterna',
  pronta: 'Pronta',
  consegnata: 'Consegnata',
  sospesa: 'Sospesa',
  annullata: 'Annullata',
}

const SEZIONI: { id: string; nome: string; icona: ReactNode; gruppo: string }[] = [
  { id: 'laboratorio', nome: 'Dati del laboratorio', icona: <Building2 />, gruppo: 'Generale' },
  { id: 'profili', nome: 'Profili', icona: <Users />, gruppo: 'Generale' },
  { id: 'aspetto', nome: 'Aspetto', icona: <Palette />, gruppo: 'Generale' },
  { id: 'stati', nome: 'Stati e priorità', icona: <ClipboardList />, gruppo: 'Lavorazioni' },
  { id: 'tipologie', nome: 'Tipologie e listino', icona: <Tags />, gruppo: 'Lavorazioni' },
  { id: 'elenchi', nome: 'Altri elenchi', icona: <ListChecks />, gruppo: 'Lavorazioni' },
  { id: 'campi', nome: 'Campi personalizzati', icona: <SlidersHorizontal />, gruppo: 'Lavorazioni' },
  { id: 'agenda', nome: 'Agenda e orari', icona: <CalendarClock />, gruppo: 'Organizzazione' },
  { id: 'dashboard', nome: 'Pagina Oggi', icona: <LayoutDashboard />, gruppo: 'Organizzazione' },
  { id: 'backup', nome: 'Copie di sicurezza', icona: <HardDrive />, gruppo: 'Dati e sicurezza' },
  { id: 'privacy', nome: 'Privacy', icona: <Shield />, gruppo: 'Dati e sicurezza' },
  { id: 'dati', nome: 'Posizione dei dati', icona: <Database />, gruppo: 'Dati e sicurezza' },
  { id: 'programma', nome: 'Programma', icona: <AppWindow />, gruppo: 'Dati e sicurezza' },
  { id: 'controllo', nome: 'Pannello di controllo', icona: <Gauge />, gruppo: 'Assistenza' },
]

/**
 * Chi apre ogni sezione. L'aspetto tutti; il lavoro di tutti i giorni (listino, elenchi, orari, copie) chi ha
 * «Impostazioni»; il sistema (profili, stati, campi, privacy, dati, programma) l'assistenza, o il titolare se non c'è.
 */
const PERMESSO_SEZIONE: Record<string, 'impostazioni' | 'sistema' | null> = {
  aspetto: null,
  laboratorio: 'impostazioni',
  tipologie: 'impostazioni',
  elenchi: 'impostazioni',
  agenda: 'impostazioni',
  dashboard: 'impostazioni',
  backup: 'impostazioni',
  profili: 'sistema',
  stati: 'sistema',
  campi: 'sistema',
  privacy: 'sistema',
  dati: 'sistema',
  programma: 'sistema',
  controllo: 'sistema',
}

/** Nel programma desktop, le sezioni già collegate ai dati veri. Le altre arrivano con i moduli successivi. */
const SEZIONI_DESKTOP = ['laboratorio', 'profili', 'aspetto', 'stati', 'tipologie', 'elenchi', 'campi', 'agenda', 'backup', 'privacy', 'dati', 'programma', 'controllo']

export function Impostazioni() {
  const completo = usePermesso('impostazioni')
  const sistema = usePermesso('sistema')
  const disponibili = DESKTOP ? SEZIONI.filter((x) => SEZIONI_DESKTOP.includes(x.id)) : SEZIONI.filter((x) => !['elenchi', 'programma', 'controllo'].includes(x.id))
  const visibili = disponibili.filter((x) => {
    const serve = PERMESSO_SEZIONE[x.id]
    return !serve || (serve === 'sistema' ? sistema : completo)
  })
  const { sezione: richiesta } = useParams()
  const sezione = richiesta && visibili.some((x) => x.id === richiesta) ? richiesta : visibili[0].id
  const gruppi = [...new Set(visibili.map((x) => x.gruppo))]
  return (
    <div className="mx-auto flex max-w-[1180px] gap-8 px-6 py-6">
      <nav className="w-56 shrink-0" aria-label="Sezioni delle impostazioni">
        <h1 className="mb-4 text-[1.55rem] leading-tight font-semibold tracking-[-0.01em] text-fg">Impostazioni</h1>
        {gruppi.map((g) => (
          <div key={g} className="mb-4">
            <p className="mb-1 px-2.5 text-[0.75rem] font-semibold tracking-wide text-fg-3 uppercase">{g}</p>
            {visibili.filter((x) => x.gruppo === g).map((x) => (
              <NavLink
                key={x.id}
                to={`/impostazioni/${x.id}`}
                className={({ isActive }) =>
                  cx(
                    'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[0.9rem] font-medium [&_svg]:size-4',
                    isActive || x.id === sezione ? 'bg-surface text-fg shadow-sm ring-1 ring-line' : 'text-fg-2 hover:bg-surface-3 hover:text-fg',
                  )
                }
              >
                <span className="text-fg-3">{x.icona}</span>
                {x.nome}
              </NavLink>
            ))}
          </div>
        ))}
        {DESKTOP && <InfoProgramma />}
      </nav>
      <div className="min-w-0 flex-1 pt-1">
        {!completo && (
          <div className="mb-5">
            <Suggerimento tono="blue" icona={<Lock />}>
              Con questo profilo puoi cambiare solo l'aspetto del programma. Le altre impostazioni sono riservate al titolare.
            </Suggerimento>
          </div>
        )}
        {sezione === 'aspetto' && <SezioneAspetto />}
        {DESKTOP ? (
          <>
            {sezione === 'laboratorio' && <LaboratorioDesktop />}
            {sezione === 'profili' && <ProfiliDesktop />}
            {sezione === 'stati' && <StatiDesktop />}
            {sezione === 'tipologie' && <TipologieDesktop />}
            {sezione === 'elenchi' && <AltriElenchiDesktop />}
            {sezione === 'campi' && <CampiDesktop />}
            {sezione === 'agenda' && <CalendarioDesktop />}
            {sezione === 'privacy' && <PrivacyDesktop />}
            {sezione === 'backup' && <CopieDesktop />}
            {sezione === 'dati' && <DatiDesktop />}
            {sezione === 'programma' && <ProgrammaDesktop />}
            {sezione === 'controllo' && <PannelloControllo />}
          </>
        ) : (
          <>
            {sezione === 'laboratorio' && <SezioneLaboratorio />}
            {sezione === 'stati' && <SezioneStati />}
            {sezione === 'backup' && <SezioneBackup />}
            {sezione === 'tipologie' && <SezioneTipologie />}
            {sezione === 'agenda' && <SezioneAgenda />}
            {sezione === 'profili' && <SezioneProfili />}
            {sezione === 'privacy' && <SezionePrivacy />}
            {sezione === 'dati' && <SezioneDati />}
          </>
        )}
        {!DESKTOP && ['campi', 'dashboard', 'controllo'].includes(sezione) && <SezioneInArrivo nome={SEZIONI.find((x) => x.id === sezione)!.nome} />}
      </div>
    </div>
  )
}

function Titolo({ titolo, testo }: { titolo: string; testo: string }) {
  return (
    <div className="mb-5">
      <h2 className="text-[1.2rem] font-semibold text-fg">{titolo}</h2>
      <p className="mt-1 max-w-2xl text-fg-2">{testo}</p>
    </div>
  )
}

/* ------------------------------------------------------------------ Stati */

function SezioneStati() {
  const avviso = useAvviso()
  return (
    <>
      <Titolo
        titolo="Stati delle lavorazioni"
        testo="Rinomina, aggiungi o riordina gli stati come lavora davvero il laboratorio. Ogni stato appartiene a un gruppo fisso: così la pagina Oggi sa sempre cosa è in corso, pronto o consegnato."
      />
      <Scheda corpo="p-0">
        <ul>
          {stati.map((st) => (
            <li key={st.id} className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-0">
              <GripVertical className="size-4 cursor-grab text-fg-3" aria-hidden="true" />
              <button type="button" aria-label={`Colore di ${st.nome}`} className="rounded-full p-1 hover:bg-surface-3"><Puntino tono={st.tono} className="size-3" /></button>
              <CampoTesto defaultValue={st.nome} aria-label="Nome dello stato" className="h-8 max-w-64" />
              <span className="text-[0.84rem] text-fg-3">Gruppo</span>
              <Selezione defaultValue={st.fase} aria-label="Gruppo" className="h-8 w-40">
                {(Object.keys(NOMI_FASE) as Fase[]).map((f) => <option key={f} value={f}>{NOMI_FASE[f]}</option>)}
              </Selezione>
              <span className="flex-1" />
              <Pillola tono={st.tono}>{st.nome}</Pillola>
            </li>
          ))}
        </ul>
        <div className="border-t border-line p-3">
          <Pulsante taglia="sm" icona={<Plus />} onClick={() => avviso({ tipo: 'info', testo: 'Nel prototipo questa funzione non è ancora attiva' })}>Aggiungi stato</Pulsante>
        </div>
      </Scheda>
      <div className="mt-4">
        <Suggerimento tono="blue" icona={<Info />}>
          Uno stato usato da qualche lavorazione non si può eliminare: si può disattivare, oppure spostare prima le sue lavorazioni su un altro stato.
        </Suggerimento>
      </div>
      <div className="mt-6">
        <h3 className="mb-2 font-semibold text-fg">Priorità</h3>
        <div className="flex flex-wrap gap-2">
          {priorita.map((p) => <Pillola key={p.id} tono={p.tono}>{p.nome}</Pillola>)}
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ Tipologie */

function SezioneTipologie() {
  const elenco = (titolo: string, voci: string[]) => (
    <Scheda titolo={titolo}>
      <div className="flex flex-wrap gap-1.5">
        {voci.map((v) => <span key={v} className="rounded-md bg-surface-3 px-2 py-1 text-[0.84rem] text-fg-2">{v}</span>)}
        <button type="button" className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[0.84rem] font-medium text-accent-soft-fg hover:bg-accent-soft"><Plus className="size-3.5" />Aggiungi</button>
      </div>
    </Scheda>
  )
  return (
    <>
      <Titolo titolo="Tipologie e materiali" testo="Elenchi iniziali da verificare: si possono modificare in qualsiasi momento senza toccare il programma." />
      <div className="grid gap-4 md:grid-cols-2">
        {categorie.map((c) => (
          <Scheda key={c.id} titolo={<span className="flex items-center gap-2"><Puntino tono={c.tono} />{c.nome}</span>}>
            <div className="flex flex-wrap gap-1.5">
              {tipologie.filter((t) => t.categoriaId === c.id).map((t) => <span key={t.id} className="rounded-md bg-surface-3 px-2 py-1 text-[0.84rem] text-fg-2">{t.nome}</span>)}
            </div>
          </Scheda>
        ))}
        {elenco('Materiali', materiali)}
        {elenco('Colori (scala VITA)', coloriVita)}
        {elenco('Materiale ricevuto', vociMaterialeRicevuto)}
        {elenco('Motivi di rifacimento', motiviRifacimento)}
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ Agenda */

function SezioneAgenda() {
  const giorni = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica']
  const anno = oggi().getFullYear()
  return (
    <>
      <Titolo titolo="Agenda e orari" testo="Giorni e orari di lavoro, chiusure e preferenze del calendario. Le festività nazionali sono calcolate in automatico." />
      <div className="flex flex-col gap-5">
        <Scheda titolo="Orari di lavoro" corpo="p-0">
          {giorni.map((g, i) => (
            <div key={g} className="flex items-center gap-4 border-b border-line px-4 py-2.5 last:border-0">
              <Interruttore attivo={i < 5} onCambia={() => {}} etichetta={`${g} lavorativo`} />
              <span className="w-28 font-medium text-fg">{g}</span>
              {i < 5 ? (
                <span className="flex items-center gap-2 text-fg-2">
                  <CampoTesto type="time" defaultValue="08:00" className="h-8 w-28" aria-label={`${g}: inizio`} /> –
                  <CampoTesto type="time" defaultValue="19:30" className="h-8 w-28" aria-label={`${g}: fine`} />
                </span>
              ) : (
                <span className="text-fg-3">Chiuso</span>
              )}
            </div>
          ))}
        </Scheda>
        <Scheda titolo="Consegne" >
          <Campo etichetta="Avvisa delle consegne in scadenza con" aiuto="Le lavorazioni entro questo margine vengono evidenziate.">
            <Selezione defaultValue="2" className="w-56"><option value="1">1 giorno lavorativo</option><option value="2">2 giorni lavorativi</option><option value="3">3 giorni lavorativi</option></Selezione>
          </Campo>
        </Scheda>
        <Scheda titolo={`Festività ${anno}`} sottotitolo="Calcolate in automatico, Pasqua compresa">
          <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {festivitaItaliane(anno).map((f) => (
              <li key={f.data} className="flex justify-between gap-3 text-[0.88rem]"><span className="text-fg">{f.nome}</span><span className="text-fg-3">{maiuscolaIniziale(dataConGiorno(f.data))}</span></li>
            ))}
          </ul>
          <Pulsante taglia="sm" icona={<Plus />} className="mt-4">Aggiungi chiusura (es. ferie di agosto)</Pulsante>
        </Scheda>
        <Scheda titolo="Tipi di impegno e di attività">
          <div className="flex flex-wrap gap-2">
            {tipiImpegno.map((t) => <Pillola key={t.id} tono={t.tono}>{t.nome}</Pillola>)}
            {tipiAttivita.map((t) => <Pillola key={t.id} tono={t.tono}>{t.nome}</Pillola>)}
          </div>
        </Scheda>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ Aspetto */

function SezioneAspetto() {
  const [tema, setTema] = useTema()
  const [grande, setGrande] = useTestoGrande()
  return (
    <>
      <Titolo titolo="Aspetto" testo="Tema e dimensione del testo. Le preferenze valgono per questo profilo." />
      <Scheda>
        <div className="flex flex-col gap-5">
          <Campo etichetta="Tema">
            <Segmenti nome="Tema" valore={tema} onCambia={setTema} opzioni={[{ valore: 'chiaro', etichetta: 'Chiaro' }, { valore: 'scuro', etichetta: 'Scuro' }, { valore: 'sistema', etichetta: 'Come Windows' }]} />
          </Campo>
          <Campo etichetta="Dimensione del testo">
            <Segmenti nome="Dimensione del testo" valore={grande ? 'grande' : 'normale'} onCambia={(v) => setGrande(v === 'grande')} opzioni={[{ valore: 'normale', etichetta: 'Normale' }, { valore: 'grande', etichetta: 'Grande' }]} />
          </Campo>
        </div>
      </Scheda>
    </>
  )
}

/* ------------------------------------------------------------------ Profili */

const VOCI_PERMESSI: { chiave: keyof Permessi; nome: string; icona: ReactNode }[] = [
  { chiave: 'prezzi', nome: 'Vede prezzi e importi', icona: <Euro /> },
  { chiave: 'riepiloghi', nome: 'Riepiloghi e statistiche', icona: <BarChart3 /> },
  { chiave: 'impostazioni', nome: 'Modifica le impostazioni', icona: <Settings /> },
  { chiave: 'eliminazioni', nome: 'Elimina definitivamente', icona: <Trash2 /> },
]

function SezioneProfili() {
  const avviso = useAvviso()
  const permessi = useArchivio((s) => s.permessi)
  const [blocco, setBlocco] = useState('15')
  const ruoli: Ruolo[] = ['titolare', 'segreteria']
  return (
    <>
      <Titolo
        titolo="Profili e accessi"
        testo="Ognuno entra con il suo profilo e il suo PIN. Ogni modifica registra chi l'ha fatta, e ogni profilo vede solo ciò che gli serve."
      />
      <div className="flex flex-col gap-5">
        <Scheda corpo="p-0">
          {utenti.map((u) => (
            <div key={u.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
              <Avatar nome={u.nome} tono={u.tono} />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-fg">{u.nome}</p>
                <p className="truncate text-[0.84rem] text-fg-3">{u.qualifica}</p>
              </div>
              <Pillola tono={u.tono} puntino={false}>{NOMI_RUOLO[u.ruolo]}</Pillola>
              <Pulsante taglia="sm" icona={<Lock />} onClick={() => avviso({ tipo: 'info', testo: 'Nel prototipo il PIN di tutti i profili è 1234' })}>Cambia PIN</Pulsante>
            </div>
          ))}
          <div className="border-t border-line p-3">
            <Pulsante taglia="sm" icona={<Plus />} onClick={() => avviso({ tipo: 'info', testo: 'Nel prototipo questa funzione non è ancora attiva' })}>Aggiungi profilo</Pulsante>
          </div>
        </Scheda>

        <Scheda titolo="Cosa può fare ogni ruolo" sottotitolo="Le modifiche valgono subito: prova a entrare come Segretario" corpo="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-[0.9rem]">
              <thead>
                <tr className="border-b border-line text-[0.8rem] text-fg-3">
                  <th className="px-4 py-2.5 text-left font-medium">Permesso</th>
                  {ruoli.map((r) => <th key={r} className="px-4 py-2.5 text-center font-medium">{NOMI_RUOLO[r]}</th>)}
                </tr>
              </thead>
              <tbody>
                {VOCI_PERMESSI.map((v) => (
                  <tr key={v.chiave} className="border-b border-line last:border-0">
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-2.5 text-fg [&_svg]:size-4"><span className="text-fg-3">{v.icona}</span>{v.nome}</span>
                    </td>
                    {ruoli.map((r) => (
                      <td key={r} className="px-4 py-3 text-center">
                        <span className="inline-flex">
                          {r === 'titolare' ? (
                            <span className="inline-flex items-center gap-1 text-[0.82rem] font-medium text-fg-3"><CheckCircle2 className="size-4 text-accent" />Sempre</span>
                          ) : (
                            <Interruttore attivo={permessi[r][v.chiave]} onCambia={(x) => azioni.impostaPermesso(r, v.chiave, x)} etichetta={`${NOMI_RUOLO[r]}: ${v.nome}`} />
                          )}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Scheda>

        <Scheda titolo="Blocco automatico" icona={<Timer />}>
          <Campo etichetta="Se nessuno usa il programma, bloccalo dopo" aiuto="Per rientrare serve il PIN. Si può bloccare in ogni momento con Ctrl+L.">
            <Selezione value={blocco} onChange={(e) => setBlocco(e.target.value)} className="w-56">
              <option value="5">5 minuti</option>
              <option value="15">15 minuti</option>
              <option value="30">30 minuti</option>
              <option value="0">Mai</option>
            </Selezione>
          </Campo>
        </Scheda>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ Laboratorio */

function SezioneLaboratorio() {
  return (
    <>
      <Titolo titolo="Dati del laboratorio" testo="Compaiono nella schermata di accesso, nel menu e sui cedolini di consegna." />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Scheda>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etichetta="Nome del laboratorio" className="sm:col-span-2"><CampoTesto defaultValue={laboratorio.nome} /></Campo>
            <Campo etichetta="Indirizzo" className="sm:col-span-2"><CampoTesto placeholder="Via, numero civico, CAP, città" /></Campo>
            <Campo etichetta="Telefono"><CampoTesto placeholder="Numero del laboratorio" /></Campo>
            <Campo etichetta="Email"><CampoTesto placeholder="Indirizzo email" /></Campo>
            <Campo etichetta="Partita IVA"><CampoTesto placeholder="11 cifre" /></Campo>
            <Campo etichetta="Codice fiscale"><CampoTesto /></Campo>
          </div>
        </Scheda>
        <Scheda titolo="Logo">
          <div className="flex flex-col items-center gap-4 py-2 text-center">
            <Logo className="size-24 drop-shadow-lg" />
            <p className="text-[0.86rem] text-fg-3">Dente con la “C” di Christian, nei colori del laboratorio.</p>
            <Pulsante taglia="sm" icona={<Upload />}>Usa un altro logo…</Pulsante>
          </div>
        </Scheda>
        <Scheda titolo="Cedolino di consegna" icona={<Printer />} className="xl:col-span-2">
          <div className="flex flex-col gap-4">
            <label className="flex items-center gap-3"><Interruttore attivo onCambia={() => {}} etichetta="Prezzi sul cedolino" /><span className="text-fg">Mostra i prezzi sul cedolino</span></label>
            <Campo etichetta="Formato"><Selezione defaultValue="a5" className="w-56"><option value="a5">A5 (mezzo foglio)</option><option value="a4">A4</option></Selezione></Campo>
            <Campo etichetta="Testo in fondo al cedolino"><CampoTesto defaultValue="Grazie per la fiducia." /></Campo>
          </div>
        </Scheda>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ Backup */

function SezioneBackup() {
  const avviso = useAvviso()
  const [attive, setAttive] = useState(true)
  const recenti = [0, 1, 2, 3, 4].map((g) => {
    const d = new Date(oggi())
    d.setDate(d.getDate() - g)
    return d
  })
  return (
    <>
      <Titolo
        titolo="Copie di sicurezza"
        testo="Una copia automatica dei dati al giorno, salvata in una cartella di questo PC. Nessuna chiavetta, nessun servizio su Internet, nessun account: non bisogna fare niente."
      />
      <div className="flex flex-col gap-5">
        <div className="rounded-xl border border-green-200 bg-green-50/70 p-4 dark:border-green-400/25 dark:bg-green-400/[0.06]">
          <p className="flex items-center gap-2 font-semibold text-green-800 dark:text-green-300"><CheckCircle2 className="size-5" />Ultima copia: oggi alle 08:02</p>
          <p className="mt-1 text-[0.88rem] text-green-900/80 dark:text-green-200/80">Verificata · 2,4 MB · database e allegati</p>
        </div>
        <Scheda>
          <label className="flex items-start gap-3">
            <Interruttore attivo={attive} onCambia={setAttive} etichetta="Copie automatiche" />
            <span>
              <span className="block text-fg">Fai una copia automatica ogni giorno e prima di ogni aggiornamento</span>
              <span className="block text-[0.84rem] text-fg-3">Serve se un errore o un aggiornamento danneggia i dati: si torna alla copia del giorno prima. Occupa pochi megabyte.</span>
            </span>
          </label>
        </Scheda>
        <div className="flex flex-wrap gap-2">
          <Pulsante icona={<Download />} onClick={() => avviso({ tipo: 'successo', testo: 'Copia creata e verificata (simulazione)' })}>Crea una copia ora</Pulsante>
          <Pulsante icona={<Upload />}>Ripristina una copia…</Pulsante>
          <Pulsante variante="fantasma" icona={<FolderOpen />}>Apri la cartella</Pulsante>
        </div>
        <Scheda titolo="Copie recenti" corpo="p-0">
          {recenti.map((d, i) => (
            <div key={i} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-[0.9rem] last:border-0">
              <CheckCircle2 className="size-4 text-green-600 dark:text-green-400" />
              <span className="flex-1 text-fg">{maiuscolaIniziale(dataConGiorno(d))} · 08:0{i}</span>
              <span className="text-fg-3">{i === 2 ? 'Prima dell’aggiornamento' : 'Automatica'}</span>
              <span className="tabular w-16 text-right text-fg-3">2,{4 - (i % 2)} MB</span>
            </div>
          ))}
        </Scheda>
        <Suggerimento tono="blue" icona={<Info />}>
          Si tengono le copie degli ultimi 14 giorni; le più vecchie si cancellano da sole. Le copie restano su questo PC: se il disco si guasta, si perdono insieme ai dati.
        </Suggerimento>
      </div>
    </>
  )
}

function SezionePrivacy() {
  const [anon, setAnon] = useState(false)
  return (
    <>
      <Titolo titolo="Privacy" testo="Il programma non si collega a Internet e non invia dati a nessuno. Del paziente si registrano solo nome, cognome, sesso ed età." />
      <Scheda>
        <label className="flex items-start gap-3">
          <Interruttore attivo={anon} onCambia={setAnon} etichetta="Anonimizzazione automatica" />
          <span>
            <span className="block text-fg">Sostituisci nome e cognome dei pazienti con le iniziali nelle lavorazioni consegnate da più di</span>
            <Selezione defaultValue="12" className="mt-2 w-40" disabled={!anon}><option value="6">6 mesi</option><option value="12">12 mesi</option><option value="24">24 mesi</option></Selezione>
            <span className="mt-2 block text-[0.84rem] text-fg-3">Le statistiche e i riepiloghi restano invariati.</span>
          </span>
        </label>
      </Scheda>
    </>
  )
}

function SezioneDati() {
  return (
    <>
      <Titolo titolo="Posizione dei dati" testo="I dati sono separati dal programma: aggiornare o disinstallare il programma non li cancella." />
      <Scheda>
        <Campo etichetta="Cartella dei dati">
          <div className="flex gap-2"><CampoTesto readOnly value="C:\Users\Laboratorio\AppData\Local\GestionaleLab" className="max-w-lg" /><Pulsante icona={<FolderOpen />}>Apri cartella dati</Pulsante></div>
        </Campo>
        <p className="mt-3 text-[0.88rem] text-fg-3">Contiene il database (gestionale.db), gli allegati, i backup automatici e il registro tecnico degli errori.</p>
      </Scheda>
    </>
  )
}

function SezioneInArrivo({ nome }: { nome: string }) {
  return (
    <>
      <Titolo titolo={nome} testo="Questa sezione è prevista nel programma completo (vedi documento di progettazione, §3.1)." />
      <Scheda><p className="text-fg-3">Non mostrata nel prototipo.</p></Scheda>
    </>
  )
}

/** Versione e, se c'è, chi fa l'assistenza tecnica: a lui vanno chiesti profili, aggiornamenti e ripristini. */
function InfoProgramma() {
  const versione = useDesktop((s) => s.avvio?.versione)
  const assistenza = useDesktop((s) => s.avvio?.assistenza)
  return (
    <p className="mt-6 border-t border-line px-2.5 pt-4 text-[0.8rem] leading-relaxed text-fg-3">
      Versione {versione}
      {assistenza && (
        <>
          <br />
          Assistenza tecnica: {assistenza}
        </>
      )}
    </p>
  )
}
