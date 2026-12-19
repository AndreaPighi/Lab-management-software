import { NavLink, Outlet, useLocation } from 'react-router'
import {
  BarChart3,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  House,
  ListChecks,
  Monitor,
  Moon,
  PanelLeft,
  PanelLeftClose,
  Plus,
  Search,
  Settings,
  Sun,
  Truck,
  Users,
  CalendarPlus,
  ClipboardPlus,
  PackageOpen,
  Check,
  Lock,
  LogOut,
  UserRoundCog,
  KeyRound,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useArchivio } from '../../api/mock/store'
import { messaggioErrore } from '../../api/desktop'
import { DESKTOP } from '../../api/piattaforma'
import { azioniDesktop, leggiDesktop, useDesktop } from '../../api/sessione-desktop'
import { attivitaAperte, eAperta, eInRitardo, oggiISO, tappeDelGiorno } from '../../api/selettori'
import { useAvviso } from '../../components/avvisi'
import { Avatar, Kbd, Pulsante, PulsanteIcona } from '../../components/ui'
import { Menu, SeparatoreMenu, TitoloMenu, VoceMenu } from '../../components/dialogo'
import { useTema, type Tema } from '../../lib/tema'
import { cx } from '../../lib/format'
import { bloccaProgramma, esciDalProfilo, usePermesso, useUtente } from '../../lib/sessione'
import { Marchio } from '../../components/marchio'
import { useCreazione } from './creazione-contesto'
import { RicercaGlobale } from './RicercaGlobale'
import { DialogoPin } from '../../desktop/ImpostazioniDesktop'
import { useConteggiDesktop } from '../../desktop/conteggi'
import { RicercaDesktop } from '../../desktop/Ricerca'
import { BarraAssistenza } from '../../desktop/AccessoAssistenza'

function useConteggi() {
  return useArchivio((s) => {
    const oggi = oggiISO()
    return JSON.stringify({
      aperte: s.lavorazioni.filter(eAperta).length,
      ritardo: s.lavorazioni.filter((l) => eInRitardo(l)).length,
      giro: tappeDelGiorno(s, oggi).filter((t) => !t.completata).length,
      attivita: attivitaAperte(s).filter((a) => a.scadenza && a.scadenza <= oggi).length,
    })
  })
}

/** Nel programma desktop, le sezioni già costruite. Le altre si vedono nel menu ma non si aprono ancora. */
const SEZIONI_PRONTE = ['/', '/lavorazioni', '/giro', '/agenda', '/attivita', '/clienti', '/riepiloghi', '/impostazioni']

function VoceNavigazione({
  a,
  icona,
  children,
  conteggio,
  allarme,
  ridotto,
}: {
  a: string
  icona: ReactNode
  children: string
  conteggio?: number
  allarme?: boolean
  ridotto: boolean
}) {
  if (DESKTOP && !SEZIONI_PRONTE.includes(a)) {
    return (
      <span
        title={`${children}: in costruzione, arriva con i prossimi aggiornamenti`}
        aria-disabled="true"
        className={cx(
          'flex h-10 cursor-default items-center gap-3 rounded-xl px-3 text-[0.93rem] font-medium text-[var(--side-fg-3)] opacity-60 [&_svg]:size-[18px]',
          ridotto && 'justify-center px-0',
        )}
      >
        {icona}
        {!ridotto && (
          <>
            <span className="flex-1 truncate">{children}</span>
            <span className="rounded-full border border-white/15 px-1.5 text-[0.66rem] font-semibold tracking-wide uppercase">presto</span>
          </>
        )}
      </span>
    )
  }
  return (
    <NavLink
      to={a}
      end={a === '/'}
      title={ridotto ? children : undefined}
      className={({ isActive }) =>
        cx(
          'group relative flex h-10 items-center gap-3 rounded-xl px-3 text-[0.93rem] font-medium transition-colors [&_svg]:size-[18px]',
          isActive
            ? 'bg-[var(--side-active)] text-[var(--side-fg)] shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]'
            : 'text-[var(--side-fg-2)] hover:bg-[var(--side-hover)] hover:text-[var(--side-fg)]',
          ridotto && 'justify-center px-0',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-teal-300" aria-hidden="true" />}
          <span className={isActive ? 'text-teal-300' : 'text-[var(--side-fg-3)] group-hover:text-[var(--side-fg-2)]'}>{icona}</span>
          {!ridotto && <span className="flex-1 truncate">{children}</span>}
          {!!conteggio && (
            <span
              className={cx(
                'tabular inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[0.74rem] font-semibold',
                allarme ? 'bg-red-500 text-white shadow-[0_0_0_2px_var(--side-bg)]' : 'bg-white/12 text-white/85',
                ridotto && 'absolute -top-1 -right-1 h-4 min-w-4 px-1 text-[0.65rem]',
              )}
            >
              {conteggio}
            </span>
          )}
        </>
      )}
    </NavLink>
  )
}

function SceltaTema() {
  const [tema, setTema] = useTema()
  const icone: Record<Tema, ReactNode> = { chiaro: <Sun />, scuro: <Moon />, sistema: <Monitor /> }
  const nomi: Record<Tema, string> = { chiaro: 'Tema chiaro', scuro: 'Tema scuro', sistema: 'Come Windows' }
  return (
    <Menu innesco={<PulsanteIcona etichetta={`Aspetto: ${nomi[tema]}`}>{icone[tema]}</PulsanteIcona>}>
      <TitoloMenu>Aspetto</TitoloMenu>
      {(Object.keys(nomi) as Tema[]).map((t) => (
        <VoceMenu key={t} icona={icone[t]} onSeleziona={() => setTema(t)}>
          <span className="flex items-center justify-between gap-4">
            {nomi[t]}
            {tema === t && <Check className="size-4 text-accent" />}
          </span>
        </VoceMenu>
      ))}
    </Menu>
  )
}

function MenuProfilo({ ridotto }: { ridotto: boolean }) {
  const utente = useUtente()
  const altriProfili = useDesktop((s) => (s.avvio?.profili.length ?? 0) > 1)
  const [cambioPin, setCambioPin] = useState(false)
  const assistenza = utente.ruolo === 'assistenza'
  const senzaPin = !!utente.senzaPin
  const chi = (
    <>
      <Avatar nome={utente.nome} tono={utente.tono} taglia="sm" />
      {!ridotto && (
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[0.9rem] font-semibold text-white">{utente.nome}</span>
          <span className="block truncate text-[0.74rem] text-[var(--side-fg-3)]">{utente.qualifica}</span>
        </span>
      )}
    </>
  )
  // Senza PIN e da solo: non c'è niente da bloccare né da cambiare.
  if (senzaPin && !altriProfili) {
    return <div className={cx('flex w-full items-center gap-2.5 rounded-xl p-1.5', ridotto && 'justify-center')}>{chi}</div>
  }
  return (
    <>
      <Menu
        allinea="start"
        innesco={
          <button
            type="button"
            className={cx(
              'flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left transition-colors hover:bg-[var(--side-hover)]',
              ridotto && 'justify-center',
            )}
            aria-label={`Profilo attivo: ${utente.nome}. Apri il menu del profilo`}
          >
            {chi}
            {!ridotto && <ChevronDown className="size-4 text-[var(--side-fg-3)]" />}
          </button>
        }
      >
        <TitoloMenu>{utente.nome}</TitoloMenu>
        {assistenza ? (
          <>
            <VoceMenu icona={<LogOut />} scorciatoia="Ctrl L" onSeleziona={esciDalProfilo}>Esci dall’assistenza</VoceMenu>
            <VoceMenu icona={<KeyRound />} onSeleziona={() => setCambioPin(true)}>Cambia la mia password</VoceMenu>
          </>
        ) : senzaPin ? (
          <VoceMenu icona={<UserRoundCog />} onSeleziona={esciDalProfilo}>Cambia profilo</VoceMenu>
        ) : (
          <>
            <VoceMenu icona={<Lock />} scorciatoia="Ctrl L" onSeleziona={bloccaProgramma}>Blocca il programma</VoceMenu>
            <VoceMenu icona={<UserRoundCog />} onSeleziona={esciDalProfilo}>Cambia profilo</VoceMenu>
            {DESKTOP && <VoceMenu icona={<KeyRound />} onSeleziona={() => setCambioPin(true)}>Cambia il mio PIN</VoceMenu>}
            <SeparatoreMenu />
            <VoceMenu icona={<LogOut />} onSeleziona={esciDalProfilo}>Esci</VoceMenu>
          </>
        )}
      </Menu>
      {cambioPin && <DialogoPin profilo={utente} sonoIo onChiudi={() => setCambioPin(false)} />}
    </>
  )
}

/** Sempre visibile nella modalità dimostrativa: si deve capire subito che i dati non sono quelli veri. */
function BarraDimostrativa() {
  const attiva = useDesktop((s) => !!s.avvio?.dimostrativo)
  const avviso = useAvviso()
  if (!attiva) return null
  return (
    <div className="flex h-9 shrink-0 items-center justify-center gap-3 border-b border-line bg-accent-soft px-3 text-[0.84rem] text-accent-soft-fg">
      <span><strong className="font-semibold">Modalità dimostrativa</strong> · dati inventati, i tuoi non vengono toccati</span>
      <button
        type="button"
        className="rounded-md px-2 py-0.5 font-semibold underline underline-offset-2 hover:no-underline"
        onClick={() => void azioniDesktop.esciDaDimostrazione().catch((e) => avviso({ tipo: 'errore', testo: messaggioErrore(e) }))}
      >
        Torna ai dati veri
      </button>
    </div>
  )
}

export function Struttura() {
  // DESKTOP non cambia mai durante l'esecuzione: l'ordine degli hook resta stabile.
  const conteggi = DESKTOP ? useConteggiDesktop() : (JSON.parse(useConteggi()) as Record<string, number>)
  const crea = useCreazione()
  const luogo = useLocation()
  const vedeRiepiloghi = usePermesso('riepiloghi')
  const [ricerca, setRicerca] = useState(false)
  const [ridotto, setRidotto] = useState(() => localStorage.getItem('gl-menu') === 'ridotto')

  useEffect(() => {
    localStorage.setItem('gl-menu', ridotto ? 'ridotto' : 'esteso')
  }, [ridotto])

  useEffect(() => {
    const tasto = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setRicerca(true)
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault()
        if (DESKTOP && leggiDesktop().sessione?.utente.ruolo === 'assistenza') esciDalProfilo()
        else bloccaProgramma()
      }
    }
    window.addEventListener('keydown', tasto)
    return () => window.removeEventListener('keydown', tasto)
  }, [])

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {!DESKTOP && (
        <div className="flex h-6 shrink-0 items-center justify-center gap-2 bg-amber-200/90 px-3 text-[0.76rem] font-medium text-amber-950 dark:bg-amber-400/20 dark:text-amber-100">
          Prototipo · dati di esempio inventati · le modifiche non vengono salvate
        </div>
      )}
      {DESKTOP && <BarraDimostrativa />}
      {DESKTOP && <BarraAssistenza />}
      <div className="flex min-h-0 flex-1">
        {/* Menu laterale */}
        <aside
          className={cx(
            'menu-laterale flex shrink-0 flex-col px-3 pt-4 pb-3 transition-[width] duration-200',
            ridotto ? 'w-[72px]' : 'w-[244px]',
          )}
        >
          <div className={cx('mb-6 px-1.5', ridotto && 'flex justify-center px-0')}>
            <Marchio compatto={ridotto} chiaro />
          </div>

          <nav className="flex flex-1 flex-col gap-1" aria-label="Sezioni">
            <VoceNavigazione a="/" icona={<House />} ridotto={ridotto}>Oggi</VoceNavigazione>
            <VoceNavigazione a="/lavorazioni" icona={<ClipboardList />} conteggio={conteggi.ritardo || conteggi.aperte} allarme={conteggi.ritardo > 0} ridotto={ridotto}>
              Lavorazioni
            </VoceNavigazione>
            <VoceNavigazione a="/agenda" icona={<CalendarDays />} ridotto={ridotto}>Agenda</VoceNavigazione>
            <VoceNavigazione a="/giro" icona={<Truck />} conteggio={conteggi.giro} ridotto={ridotto}>Giro</VoceNavigazione>
            <VoceNavigazione a="/attivita" icona={<ListChecks />} conteggio={conteggi.attivita} ridotto={ridotto}>Attività</VoceNavigazione>
            <VoceNavigazione a="/clienti" icona={<Users />} ridotto={ridotto}>Clienti</VoceNavigazione>
            {vedeRiepiloghi && <VoceNavigazione a="/riepiloghi" icona={<BarChart3 />} ridotto={ridotto}>Riepiloghi</VoceNavigazione>}
            <div className="flex-1" />
            <VoceNavigazione a="/impostazioni" icona={<Settings />} ridotto={ridotto}>Impostazioni</VoceNavigazione>
          </nav>

          <div className="mt-2 border-t border-[var(--side-line)] pt-2">
            <MenuProfilo ridotto={ridotto} />
          </div>
        </aside>

        {/* Area principale */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
            <PulsanteIcona etichetta={ridotto ? 'Espandi il menu' : 'Riduci il menu'} onClick={() => setRidotto((r) => !r)}>
              {ridotto ? <PanelLeft /> : <PanelLeftClose />}
            </PulsanteIcona>
            <button
              type="button"
              onClick={() => setRicerca(true)}
              className="flex h-9 w-full max-w-[460px] items-center gap-2.5 rounded-lg border border-line bg-surface-2 px-3 text-left text-[0.92rem] text-fg-3 transition-colors hover:border-line-strong hover:text-fg-2"
            >
              <Search className="size-4" aria-hidden="true" />
              <span className="flex-1 truncate">Cerca clienti, lavorazioni, pazienti…</span>
              <span className="hidden items-center gap-1 sm:flex">
                <Kbd>Ctrl</Kbd>
                <Kbd>K</Kbd>
              </span>
            </button>
            <div className="flex-1" />
            <Menu
              innesco={
                <Pulsante variante="primario" icona={<Plus />}>
                  Nuovo
                </Pulsante>
              }
            >
              <VoceMenu icona={<ClipboardPlus />} scorciatoia="N" onSeleziona={() => crea.lavorazione()}>Lavorazione</VoceMenu>
              <VoceMenu icona={<PackageOpen />} scorciatoia="R" onSeleziona={() => crea.ritiro()}>Ritiro da fare</VoceMenu>
              <VoceMenu icona={<CalendarPlus />} scorciatoia="A" onSeleziona={() => crea.impegno()}>Appuntamento</VoceMenu>
              <VoceMenu icona={<ListChecks />} scorciatoia="T" onSeleziona={() => crea.attivita()}>Attività</VoceMenu>
              {!DESKTOP && <SeparatoreMenu />}
              {!DESKTOP && <VoceMenu icona={<Users />}>Cliente</VoceMenu>}
            </Menu>
            <SceltaTema />
          </header>
          <main className="min-h-0 flex-1 overflow-y-auto">
            <div key={luogo.pathname} className="anim-pagina h-full">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
      {DESKTOP ? (
        <RicercaDesktop aperta={ricerca} onChiudi={() => setRicerca(false)} />
      ) : (
        <RicercaGlobale aperta={ricerca} onChiudi={() => setRicerca(false)} />
      )}
    </div>
  )
}
