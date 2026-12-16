import { NavLink, Outlet } from 'react-router'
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
  UserRound,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { azioni, useArchivio } from '../../api/mock/store'
import { utenti } from '../../api/mock/dati-demo'
import { attivitaAperte, eAperta, eInRitardo, oggiISO, tappeDelGiorno } from '../../api/selettori'
import { Avatar, Kbd, Pulsante, PulsanteIcona } from '../../components/ui'
import { Menu, SeparatoreMenu, TitoloMenu, VoceMenu } from '../../components/dialogo'
import { useTema, type Tema } from '../../lib/tema'
import { cx } from '../../lib/format'
import { useCreazione } from './creazione'
import { RicercaGlobale } from './RicercaGlobale'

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
  return (
    <NavLink
      to={a}
      end={a === '/'}
      title={ridotto ? children : undefined}
      className={({ isActive }) =>
        cx(
          'group relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-[0.93rem] font-medium transition-colors [&_svg]:size-[18px]',
          isActive ? 'bg-surface text-fg shadow-sm ring-1 ring-line' : 'text-fg-2 hover:bg-surface-3 hover:text-fg',
          ridotto && 'justify-center px-0',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span className={isActive ? 'text-accent' : 'text-fg-3 group-hover:text-fg-2'}>{icona}</span>
          {!ridotto && <span className="flex-1 truncate">{children}</span>}
          {!!conteggio && (
            <span
              className={cx(
                'tabular inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[0.74rem] font-semibold',
                allarme ? 'bg-red-500 text-white' : 'bg-surface-3 text-fg-2',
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

function SceltaProfilo({ ridotto }: { ridotto: boolean }) {
  const utenteId = useArchivio((s) => s.utenteId)
  const utente = utenti.find((u) => u.id === utenteId)!
  return (
    <Menu
      allinea="start"
      innesco={
        <button
          type="button"
          className={cx(
            'flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-surface-3',
            ridotto && 'justify-center',
          )}
          aria-label={`Profilo attivo: ${utente.nome}. Cambia profilo`}
        >
          <Avatar nome={utente.nome} tono={utente.tono} taglia="sm" />
          {!ridotto && (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.88rem] font-semibold text-fg">{utente.nome}</span>
                <span className="block truncate text-[0.76rem] text-fg-3">
                  {utente.ruolo === 'amministratore' ? 'Amministratore' : 'Collaboratore'}
                </span>
              </span>
              <ChevronDown className="size-4 text-fg-3" />
            </>
          )}
        </button>
      }
    >
      <TitoloMenu>Chi sta usando il gestionale?</TitoloMenu>
      {utenti.map((u) => (
        <VoceMenu key={u.id} icona={<UserRound />} onSeleziona={() => azioni.cambiaUtente(u.id)}>
          <span className="flex items-center justify-between gap-4">
            {u.nome}
            {u.id === utenteId && <Check className="size-4 text-accent" />}
          </span>
        </VoceMenu>
      ))}
    </Menu>
  )
}

export function Struttura() {
  const conteggi = JSON.parse(useConteggi()) as Record<string, number>
  const crea = useCreazione()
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
    }
    window.addEventListener('keydown', tasto)
    return () => window.removeEventListener('keydown', tasto)
  }, [])

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <div className="flex h-7 shrink-0 items-center justify-center gap-2 bg-amber-100 px-3 text-[0.8rem] font-medium text-amber-950 dark:bg-amber-400/15 dark:text-amber-100">
        Prototipo dell'interfaccia · dati di esempio inventati · le modifiche non vengono salvate
      </div>
      <div className="flex min-h-0 flex-1">
        {/* Menu laterale */}
        <aside
          className={cx(
            'flex shrink-0 flex-col border-r border-line bg-bg px-3 pt-3 pb-3 transition-[width] duration-200',
            ridotto ? 'w-[68px]' : 'w-[236px]',
          )}
        >
          <div className={cx('mb-4 flex items-center gap-2.5 px-1.5', ridotto && 'justify-center px-0')}>
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M7 3c-2.2 0-4 1.9-4 4.3 0 2.2.8 3.6 1.5 5.4.6 1.6.9 3.4 1.3 5.6.3 1.6.8 2.7 1.8 2.7 1.2 0 1.6-1.5 1.9-3.3.3-1.6.9-3 2.5-3s2.2 1.4 2.5 3c.3 1.8.7 3.3 1.9 3.3 1 0 1.5-1.1 1.8-2.7.4-2.2.7-4 1.3-5.6.7-1.8 1.5-3.2 1.5-5.4C21 4.9 19.2 3 17 3c-1.9 0-3 1.2-5 1.2S8.9 3 7 3Z" />
              </svg>
            </div>
            {!ridotto && (
              <div className="min-w-0">
                <p className="truncate text-[0.95rem] leading-tight font-semibold text-fg">Gestionale Lab</p>
                <p className="truncate text-[0.75rem] text-fg-3">Laboratorio odontotecnico</p>
              </div>
            )}
          </div>

          <nav className="flex flex-1 flex-col gap-0.5" aria-label="Sezioni">
            <VoceNavigazione a="/" icona={<House />} ridotto={ridotto}>Oggi</VoceNavigazione>
            <VoceNavigazione a="/lavorazioni" icona={<ClipboardList />} conteggio={conteggi.ritardo || conteggi.aperte} allarme={conteggi.ritardo > 0} ridotto={ridotto}>
              Lavorazioni
            </VoceNavigazione>
            <VoceNavigazione a="/agenda" icona={<CalendarDays />} ridotto={ridotto}>Agenda</VoceNavigazione>
            <VoceNavigazione a="/giro" icona={<Truck />} conteggio={conteggi.giro} ridotto={ridotto}>Giro</VoceNavigazione>
            <VoceNavigazione a="/attivita" icona={<ListChecks />} conteggio={conteggi.attivita} ridotto={ridotto}>Attività</VoceNavigazione>
            <VoceNavigazione a="/clienti" icona={<Users />} ridotto={ridotto}>Clienti</VoceNavigazione>
            <VoceNavigazione a="/riepiloghi" icona={<BarChart3 />} ridotto={ridotto}>Riepiloghi</VoceNavigazione>
            <div className="flex-1" />
            <VoceNavigazione a="/impostazioni" icona={<Settings />} ridotto={ridotto}>Impostazioni</VoceNavigazione>
          </nav>

          <div className="mt-2 border-t border-line pt-2">
            <SceltaProfilo ridotto={ridotto} />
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
              <SeparatoreMenu />
              <VoceMenu icona={<Users />}>Cliente</VoceMenu>
            </Menu>
            <SceltaTema />
          </header>
          <main className="min-h-0 flex-1 overflow-y-auto">
            <Outlet />
          </main>
        </div>
      </div>
      <RicercaGlobale aperta={ricerca} onChiudi={() => setRicerca(false)} />
    </div>
  )
}
