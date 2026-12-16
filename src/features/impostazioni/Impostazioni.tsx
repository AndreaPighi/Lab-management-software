import { useState, type ReactNode } from 'react'
import { NavLink, useParams } from 'react-router'
import {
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
} from 'lucide-react'
import { categorie, coloriVita, materiali, motiviRifacimento, priorita, stati, tipiAttivita, tipiImpegno, tipologie, utenti, vociMaterialeRicevuto } from '../../api/mock/dati-demo'
import type { Fase } from '../../api/types'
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
  { id: 'stati', nome: 'Stati delle lavorazioni', icona: <ClipboardList />, gruppo: 'Lavorazioni' },
  { id: 'tipologie', nome: 'Tipologie e materiali', icona: <Tags />, gruppo: 'Lavorazioni' },
  { id: 'campi', nome: 'Campi personalizzati', icona: <SlidersHorizontal />, gruppo: 'Lavorazioni' },
  { id: 'agenda', nome: 'Agenda e orari', icona: <CalendarClock />, gruppo: 'Organizzazione' },
  { id: 'dashboard', nome: 'Pagina Oggi', icona: <LayoutDashboard />, gruppo: 'Organizzazione' },
  { id: 'backup', nome: 'Backup e ripristino', icona: <HardDrive />, gruppo: 'Dati e sicurezza' },
  { id: 'privacy', nome: 'Privacy', icona: <Shield />, gruppo: 'Dati e sicurezza' },
  { id: 'dati', nome: 'Posizione dei dati', icona: <Database />, gruppo: 'Dati e sicurezza' },
]

export function Impostazioni() {
  const { sezione = 'stati' } = useParams()
  const gruppi = [...new Set(SEZIONI.map((x) => x.gruppo))]
  return (
    <div className="mx-auto flex max-w-[1180px] gap-8 px-6 py-6">
      <nav className="w-56 shrink-0" aria-label="Sezioni delle impostazioni">
        <h1 className="mb-4 text-[1.55rem] leading-tight font-semibold tracking-[-0.01em] text-fg">Impostazioni</h1>
        {gruppi.map((g) => (
          <div key={g} className="mb-4">
            <p className="mb-1 px-2.5 text-[0.75rem] font-semibold tracking-wide text-fg-3 uppercase">{g}</p>
            {SEZIONI.filter((x) => x.gruppo === g).map((x) => (
              <NavLink
                key={x.id}
                to={`/impostazioni/${x.id}`}
                className={({ isActive }) =>
                  cx(
                    'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[0.9rem] font-medium [&_svg]:size-4',
                    isActive || (x.id === 'stati' && sezione === 'stati') ? 'bg-surface text-fg shadow-sm ring-1 ring-line' : 'text-fg-2 hover:bg-surface-3 hover:text-fg',
                  )
                }
              >
                <span className="text-fg-3">{x.icona}</span>
                {x.nome}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="min-w-0 flex-1 pt-1">
        {sezione === 'stati' && <SezioneStati />}
        {sezione === 'backup' && <SezioneBackup />}
        {sezione === 'aspetto' && <SezioneAspetto />}
        {sezione === 'tipologie' && <SezioneTipologie />}
        {sezione === 'agenda' && <SezioneAgenda />}
        {sezione === 'profili' && <SezioneProfili />}
        {sezione === 'privacy' && <SezionePrivacy />}
        {sezione === 'dati' && <SezioneDati />}
        {['laboratorio', 'campi', 'dashboard'].includes(sezione) && <SezioneInArrivo nome={SEZIONI.find((x) => x.id === sezione)!.nome} />}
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

function SezioneProfili() {
  return (
    <>
      <Titolo titolo="Profili" testo="Ogni modifica registra chi l'ha fatta. Il PIN è facoltativo: senza PIN il programma si apre direttamente." />
      <Scheda corpo="p-0">
        {utenti.map((u) => (
          <div key={u.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
            <Avatar nome={u.nome} tono={u.tono} />
            <div className="flex-1">
              <p className="font-medium text-fg">{u.nome}</p>
              <p className="text-[0.84rem] text-fg-3">{u.ruolo === 'amministratore' ? 'Amministratore: può fare tutto' : 'Collaboratore: tutto tranne eliminazioni definitive, ripristino dei backup e sicurezza'}</p>
            </div>
            <Pulsante taglia="sm" icona={<Lock />}>Imposta PIN</Pulsante>
          </div>
        ))}
      </Scheda>
    </>
  )
}

/* ------------------------------------------------------------------ Backup */

function SezioneBackup() {
  const avviso = useAvviso()
  const [esterna, setEsterna] = useState(true)
  const [cifrati, setCifrati] = useState(false)
  const recenti = [0, 1, 2, 3, 4].map((g) => {
    const d = new Date(oggi())
    d.setDate(d.getDate() - g)
    return d
  })
  return (
    <>
      <Titolo titolo="Backup e ripristino" testo="Il backup automatico parte all'apertura del programma se l'ultimo ha più di 24 ore, e prima di ogni aggiornamento. Ogni backup viene verificato subito dopo la creazione." />
      <div className="flex flex-col gap-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-green-200 bg-green-50/70 p-4 dark:border-green-400/25 dark:bg-green-400/[0.06]">
            <p className="flex items-center gap-2 font-semibold text-green-800 dark:text-green-300"><CheckCircle2 className="size-5" />Ultimo backup: oggi alle 08:02</p>
            <p className="mt-1 text-[0.88rem] text-green-900/80 dark:text-green-200/80">Verificato · 2,4 MB · database e allegati</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-400/25 dark:bg-amber-400/[0.06]">
            <p className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-300"><HardDrive className="size-5" />Copia esterna: 9 giorni fa</p>
            <p className="mt-1 text-[0.88rem] text-amber-900/80 dark:text-amber-200/80">Collega la chiavetta “BACKUP-LAB” per aggiornarla</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Pulsante variante="primario" icona={<Download />} onClick={() => avviso({ tipo: 'successo', testo: 'Backup creato e verificato (simulazione)' })}>Crea backup ora</Pulsante>
          <Pulsante icona={<Upload />}>Ripristina da un backup…</Pulsante>
          <Pulsante icona={<FolderOpen />}>Apri cartella dei backup</Pulsante>
        </div>
        <Scheda titolo="Copia esterna">
          <div className="flex flex-col gap-4">
            <label className="flex items-center gap-3"><Interruttore attivo={esterna} onCambia={setEsterna} etichetta="Copia esterna automatica" /><span className="text-fg">Copia automaticamente il backup quando la destinazione è collegata</span></label>
            <Campo etichetta="Destinazione" aiuto="Una chiavetta o un disco USB, da tenere possibilmente fuori dal laboratorio.">
              <div className="flex gap-2"><CampoTesto readOnly value="E:\BACKUP-LAB\Gestionale" className="max-w-md" /><Pulsante>Cambia…</Pulsante></div>
            </Campo>
            <Campo etichetta="Ricordami di fare la copia esterna dopo">
              <Selezione defaultValue="7" className="w-48"><option value="3">3 giorni</option><option value="7">7 giorni</option><option value="14">14 giorni</option></Selezione>
            </Campo>
            <label className="flex items-start gap-3"><Interruttore attivo={cifrati} onCambia={setCifrati} etichetta="Cifra i backup esterni" /><span><span className="block text-fg">Proteggi i backup esterni con una password</span><span className="block text-[0.84rem] text-fg-3">Consigliato se la copia finisce in una cartella sincronizzata nel cloud. Senza la password il backup non si può recuperare.</span></span></label>
          </div>
        </Scheda>
        <Scheda titolo="Backup recenti" corpo="p-0">
          {recenti.map((d, i) => (
            <div key={i} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-[0.9rem] last:border-0">
              <CheckCircle2 className="size-4 text-green-600 dark:text-green-400" />
              <span className="flex-1 text-fg">{maiuscolaIniziale(dataConGiorno(d))} · 08:0{i}</span>
              <span className="text-fg-3">{i === 2 ? 'Prima dell’aggiornamento' : 'Automatico'}</span>
              <span className="tabular w-16 text-right text-fg-3">2,{4 - (i % 2)} MB</span>
            </div>
          ))}
        </Scheda>
        <Suggerimento tono="blue" icona={<Info />}>
          Conservazione: ultimi 14 backup giornalieri, 8 settimanali e 12 mensili. I backup non vengono mai inviati su Internet.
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
