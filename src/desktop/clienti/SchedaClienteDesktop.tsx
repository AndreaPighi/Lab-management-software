import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ClipboardList,
  Info,
  Mail,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  PackageOpen,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  UserRound,
  Users,
} from 'lucide-react'
import { api, messaggioErrore, type Canale, type ComunicazioneApi, type ContattoApi, type LavorazioneInElenco, type PazienteApi, type RuoloContatto } from '../../api/desktop'
import { useAvviso } from '../../components/avvisi'
import { Menu, SeparatoreMenu, VoceMenu } from '../../components/dialogo'
import { Avatar, CampoTesto, Monogramma, Pulsante, PulsanteIcona, Scheda, Suggerimento, Vuoto } from '../../components/ui'
import { fmt, maiuscolaIniziale } from '../../lib/dates'
import { contiene, cx, plurale } from '../../lib/format'
import { usePermesso } from '../../lib/sessione'
import { apri, indirizzoCompleto, linkEmail, linkMappa, linkWhatsapp, numeroWhatsapp } from '../collegamenti'
import { useCreazione } from '../../features/layout/creazione-contesto'
import { SchedaAttivita } from '../attivita/componenti'
import { useAttivitaCambiate } from '../attivita/elenchi'
import { RigaLavorazione } from '../lavorazioni/componenti'
import { eAperta, useElenchi } from '../lavorazioni/elenchi'
import { useRisorsa } from '../useRisorsa'
import { CampiScheda } from '../campi'
import { Andamento } from './Andamento'
import { PrezziConcordati } from './PrezziConcordati'
import {
  DialogoCliente,
  DialogoComunicazione,
  DialogoContatto,
  DialogoEliminaCliente,
  DialogoPaziente,
  NOMI_CANALE,
  NOMI_RUOLO_CONTATTO,
} from './dialoghi'

type Linguetta = 'panoramica' | 'pazienti' | 'comunicazioni' | 'note'

type Finestra =
  | { tipo: 'modifica' }
  | { tipo: 'elimina' }
  | { tipo: 'contatto'; contatto: ContattoApi | null; ruolo?: RuoloContatto }
  | { tipo: 'paziente'; paziente: PazienteApi | null }
  | { tipo: 'comunicazione'; contattoId?: string; canale?: Canale }

const nomeCompleto = (k: { titolo: string; nome: string; cognome: string }) => [k.titolo, k.nome, k.cognome].filter(Boolean).join(' ')

export function SchedaClienteDesktop() {
  const { id = '' } = useParams()
  const naviga = useNavigate()
  const avviso = useAvviso()
  const puoEliminare = usePermesso('eliminazioni')
  const vedePrezzi = usePermesso('prezzi')
  const vedeRiepiloghi = usePermesso('riepiloghi')
  const { dati, errore, ricarica } = useRisorsa(() => api.schedaCliente(id), [id])
  const lavori = useRisorsa(() => api.lavorazioni({ clienteId: id }), [id])
  const [linguetta, setLinguetta] = useState<Linguetta>('panoramica')
  const [finestra, setFinestra] = useState<Finestra | null>(null)
  const crea = useCreazione()
  useAttivitaCambiate(() => {
    void ricarica()
    void lavori.ricarica()
  })

  if (errore && !dati) {
    return (
      <div className="p-10">
        <Vuoto titolo="Cliente non trovato" testo={errore} azione={<Link to="/clienti" className="font-medium text-accent-soft-fg underline">Torna ai clienti</Link>} />
      </div>
    )
  }
  if (!dati) return null

  const { cliente: c, contatti, pazienti, comunicazioni } = dati
  const studio = c.tipo === 'studio'
  const wa = numeroWhatsapp(c.whatsapp, c.telefono)
  const indirizzo = indirizzoCompleto(c)
  const chiudi = () => setFinestra(null)

  const archivia = async (archiviato: boolean) => {
    try {
      await api.archiviaCliente(c.id, archiviato)
      avviso({ tipo: 'successo', testo: archiviato ? 'Cliente archiviato: non compare più negli elenchi' : 'Cliente ripristinato', annulla: () => void api.archiviaCliente(c.id, !archiviato).then(ricarica) })
      void ricarica()
    } catch (e) {
      avviso({ tipo: 'errore', testo: messaggioErrore(e) })
    }
  }

  const linguette: { id: Linguetta; nome: string; n?: number }[] = [
    { id: 'panoramica', nome: 'Panoramica' },
    ...(studio ? [{ id: 'pazienti' as const, nome: 'Pazienti', n: pazienti.length }] : []),
    { id: 'comunicazioni', nome: 'Comunicazioni', n: comunicazioni.length },
    { id: 'note', nome: 'Note e condizioni' },
  ]

  return (
    <div className="mx-auto max-w-[1280px] px-6 py-6">
      <Link to="/clienti" className="mb-3 inline-flex items-center gap-1.5 text-[0.88rem] font-medium text-fg-3 hover:text-fg">
        <ArrowLeft className="size-4" /> Clienti
      </Link>

      <div className="mb-5 flex flex-wrap items-start gap-4">
        <Monogramma nome={c.nome} taglia="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[1.55rem] leading-tight font-semibold tracking-[-0.01em] text-fg">{c.nome}</h1>
            {!studio && <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[0.8rem] font-medium text-fg-2 ring-1 ring-line ring-inset">Privato</span>}
            {c.archiviatoIl && <span className="rounded-full bg-surface-3 px-2.5 py-0.5 text-[0.8rem] font-medium text-fg-2">Archiviato</span>}
            {c.etichette.map((e) => <span key={e} className="rounded-md bg-surface-3 px-2 py-0.5 text-[0.8rem] text-fg-2">{e}</span>)}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[0.9rem] text-fg-2">
            {indirizzo && (
              <button type="button" onClick={() => apri(linkMappa(indirizzo))} title="Apri nelle mappe" className="inline-flex items-center gap-1.5 hover:text-fg hover:underline">
                <MapPin className="size-4 text-fg-3" />{indirizzo}
              </button>
            )}
            {c.telefono && <span className="tabular inline-flex items-center gap-1.5 select-all"><Phone className="size-4 text-fg-3" />{c.telefono}</span>}
            {c.email && (
              <button type="button" onClick={() => apri(linkEmail(c.email))} className="inline-flex items-center gap-1.5 hover:text-fg hover:underline">
                <Mail className="size-4 text-fg-3" />{c.email}
              </button>
            )}
            {!indirizzo && !c.telefono && !c.email && (
              <button type="button" onClick={() => setFinestra({ tipo: 'modifica' })} className="text-fg-3 underline-offset-2 hover:text-fg hover:underline">Aggiungi indirizzo e recapiti</button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {wa && (
            <Pulsante icona={<MessageCircle className="text-green-600 dark:text-green-400" />} onClick={() => apri(linkWhatsapp(wa))}>WhatsApp</Pulsante>
          )}
          {studio && !c.archiviatoIl && (
            <Pulsante icona={<PackageOpen />} onClick={() => crea.ritiro({ clienteId: c.id })}>Ritiro da fare</Pulsante>
          )}
          <Pulsante icona={<Phone />} onClick={() => setFinestra({ tipo: 'comunicazione' })}>Registra comunicazione</Pulsante>
          <Pulsante icona={<Pencil />} onClick={() => setFinestra({ tipo: 'modifica' })}>Modifica</Pulsante>
          <Menu innesco={<PulsanteIcona etichetta="Altre azioni" variante="secondario"><MoreHorizontal /></PulsanteIcona>}>
            {c.archiviatoIl ? (
              <VoceMenu icona={<ArchiveRestore />} onSeleziona={() => void archivia(false)}>Ripristina tra i clienti attivi</VoceMenu>
            ) : (
              <VoceMenu icona={<Archive />} onSeleziona={() => void archivia(true)}>Archivia</VoceMenu>
            )}
            {puoEliminare && (
              <>
                <SeparatoreMenu />
                <VoceMenu icona={<Trash2 />} onSeleziona={() => setFinestra({ tipo: 'elimina' })}>Elimina definitivamente…</VoceMenu>
              </>
            )}
          </Menu>
        </div>
      </div>

      {c.archiviatoIl && (
        <div className="mb-4">
          <Suggerimento tono="blue" icona={<Archive />}>
            Cliente archiviato: non compare negli elenchi, ma i suoi dati restano.{' '}
            <button type="button" onClick={() => void archivia(false)} className="font-semibold underline underline-offset-2">Ripristina</button>
          </Suggerimento>
        </div>
      )}
      {c.daRicordare && (
        <div className="mb-5">
          <Suggerimento icona={<Info />}>
            <span className="font-semibold">Da ricordare sempre: </span>
            <span className="whitespace-pre-line">{c.daRicordare}</span>
          </Suggerimento>
        </div>
      )}

      <div className="mb-5 flex gap-1 border-b border-line" role="tablist">
        {linguette.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={linguetta === t.id}
            onClick={() => setLinguetta(t.id)}
            className={cx(
              '-mb-px inline-flex h-10 items-center gap-1.5 border-b-2 px-3 text-[0.92rem] font-medium transition-colors',
              linguetta === t.id ? 'border-accent text-fg' : 'border-transparent text-fg-3 hover:text-fg',
            )}
          >
            {t.nome}
            {t.n !== undefined && <span className="tabular rounded-full bg-surface-3 px-1.5 text-[0.75rem] text-fg-2">{t.n}</span>}
          </button>
        ))}
      </div>

      {linguetta === 'panoramica' && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="flex min-w-0 flex-col gap-5">
            <Contatti studio={studio} contatti={contatti} onApri={(k) => setFinestra({ tipo: 'contatto', contatto: k })} onNuovo={(ruolo) => setFinestra({ tipo: 'contatto', contatto: null, ruolo })} />
            <LavorazioniCliente clienteId={c.id} archiviato={!!c.archiviatoIl} elenco={lavori.dati} />
            {vedeRiepiloghi && <Andamento clienteId={c.id} contatti={contatti} aggiornamento={lavori.dati} />}
          </div>
          <div className="flex flex-col gap-5">
            <SchedaAttivita elenco={dati.attivita} clienteId={c.id} />
            <Comunicazioni
              elenco={comunicazioni.slice(0, 5)}
              totale={comunicazioni.length}
              contatti={contatti}
              onNuova={() => setFinestra({ tipo: 'comunicazione' })}
              onTutte={() => setLinguetta('comunicazioni')}
              onEliminata={ricarica}
            />
            {studio && (
              <Scheda titolo="Pazienti" icona={<UserRound />} corpo="p-4" azioni={<Pulsante taglia="sm" variante="fantasma" icona={<Plus />} onClick={() => setFinestra({ tipo: 'paziente', paziente: null })}>Nuovo</Pulsante>}>
                {pazienti.length ? (
                  <button type="button" onClick={() => setLinguetta('pazienti')} className="text-left text-[0.9rem] text-fg-2 hover:text-fg">
                    {plurale(pazienti.length, 'paziente registrato', 'pazienti registrati')} · <span className="font-medium underline underline-offset-2">vedi elenco</span>
                  </button>
                ) : (
                  <p className="text-[0.9rem] text-fg-3">Nessun paziente ancora. Si possono aggiungere anche al momento di registrare un lavoro.</p>
                )}
              </Scheda>
            )}
          </div>
        </div>
      )}

      {linguetta === 'pazienti' && (
        <ElencoPazienti pazienti={pazienti} onApri={(p) => setFinestra({ tipo: 'paziente', paziente: p })} onNuovo={() => setFinestra({ tipo: 'paziente', paziente: null })} />
      )}

      {linguetta === 'comunicazioni' && (
        <Comunicazioni elenco={comunicazioni} totale={comunicazioni.length} contatti={contatti} onNuova={() => setFinestra({ tipo: 'comunicazione' })} onEliminata={ricarica} />
      )}

      {linguetta === 'note' && (
        <div className="grid gap-5 md:grid-cols-2">
          <Scheda titolo="Condizioni commerciali" azioni={<Pulsante taglia="sm" variante="fantasma" icona={<Pencil />} onClick={() => setFinestra({ tipo: 'modifica' })}>Modifica</Pulsante>}>
            <p className="whitespace-pre-line text-fg-2">{c.condizioni || 'Nessuna condizione indicata.'}</p>
          </Scheda>
          {vedePrezzi && <PrezziConcordati clienteId={c.id} prezzi={dati.prezzi} onCambiati={ricarica} />}
          <Scheda titolo="Note" azioni={<Pulsante taglia="sm" variante="fantasma" icona={<Pencil />} onClick={() => setFinestra({ tipo: 'modifica' })}>Modifica</Pulsante>}>
            <p className="whitespace-pre-line text-fg-2">{c.note || 'Nessuna nota.'}</p>
          </Scheda>
          {Object.keys(c.campi).length > 0 && (
            <Scheda titolo="Altre informazioni" azioni={<Pulsante taglia="sm" variante="fantasma" icona={<Pencil />} onClick={() => setFinestra({ tipo: 'modifica' })}>Modifica</Pulsante>}>
              <CampiScheda entita="cliente" valori={c.campi} />
            </Scheda>
          )}
        </div>
      )}

      {finestra?.tipo === 'modifica' && <DialogoCliente cliente={c} onChiudi={chiudi} onSalvato={() => { chiudi(); void ricarica() }} />}
      {finestra?.tipo === 'elimina' && (
        <DialogoEliminaCliente
          cliente={c}
          onChiudi={chiudi}
          onEliminato={() => {
            avviso({ tipo: 'successo', testo: `«${c.nome}» eliminato. Prima è stata fatta una copia di sicurezza.` })
            naviga('/clienti')
          }}
        />
      )}
      {finestra?.tipo === 'contatto' && (
        <DialogoContatto clienteId={c.id} contatto={finestra.contatto} ruoloIniziale={finestra.ruolo} onChiudi={chiudi} onSalvato={ricarica} />
      )}
      {finestra?.tipo === 'paziente' && <DialogoPaziente clienteId={c.id} paziente={finestra.paziente} onChiudi={chiudi} onSalvato={ricarica} />}
      {finestra?.tipo === 'comunicazione' && (
        <DialogoComunicazione
          clienteId={c.id}
          contatti={contatti}
          contattoIniziale={finestra.contattoId}
          canaleIniziale={finestra.canale}
          onChiudi={chiudi}
          onSalvato={() => void ricarica()}
        />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ Lavorazioni del cliente */

function LavorazioniCliente({ clienteId, archiviato, elenco }: { clienteId: string; archiviato: boolean; elenco: LavorazioneInElenco[] | null }) {
  const e = useElenchi()
  const crea = useCreazione()
  if (!elenco || !e) return null
  const aperte = elenco.filter((l) => eAperta(l.fase) || l.fase === 'sospesa')
  const ultime = elenco
    .filter((l) => l.fase === 'consegnata')
    .sort((a, b) => (b.consegnataIl ?? '').localeCompare(a.consegnataIl ?? ''))
    .slice(0, 5)
  return (
    <Scheda
      titolo="Lavorazioni"
      icona={<ClipboardList />}
      corpo="p-2"
      azioni={!archiviato && <Pulsante taglia="sm" variante="fantasma" icona={<Plus />} onClick={() => crea.lavorazione({ clienteId })}>Nuova</Pulsante>}
    >
      {elenco.length === 0 ? (
        <p className="p-2 text-[0.88rem] text-fg-3">Nessuna lavorazione ancora per questo cliente.</p>
      ) : (
        <>
          {aperte.length === 0 && <p className="p-2 text-[0.88rem] text-fg-3">Nessun lavoro in corso.</p>}
          {aperte.map((l) => <RigaLavorazione key={l.id} e={e} l={l} mostraCliente={false} />)}
          {ultime.length > 0 && (
            <>
              <p className="px-2.5 pt-3 pb-1 text-[0.78rem] font-semibold tracking-wide text-fg-3 uppercase">Consegnate di recente</p>
              {ultime.map((l) => <RigaLavorazione key={l.id} e={e} l={l} mostraCliente={false} />)}
            </>
          )}
          <Link to={`/lavorazioni?cliente=${clienteId}&vista=tutte`} className="m-2 inline-block text-[0.86rem] font-medium text-fg-2 underline-offset-2 hover:text-fg hover:underline">
            Vedi tutte ({elenco.length})
          </Link>
        </>
      )}
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Dentisti e contatti */

function Contatti({
  studio,
  contatti,
  onApri,
  onNuovo,
}: {
  studio: boolean
  contatti: ContattoApi[]
  onApri: (k: ContattoApi) => void
  onNuovo: (ruolo: RuoloContatto) => void
}) {
  const dentisti = contatti.filter((k) => k.ruolo === 'dentista')
  const altri = contatti.filter((k) => k.ruolo !== 'dentista')
  return (
    <Scheda
      titolo={studio ? 'Dentisti e contatti' : 'Contatti'}
      icona={<Users />}
      corpo="p-2"
      azioni={
        <>
          {studio && <Pulsante taglia="sm" variante="fantasma" icona={<Plus />} onClick={() => onNuovo('dentista')}>Dentista</Pulsante>}
          <Pulsante taglia="sm" variante="fantasma" icona={<Plus />} onClick={() => onNuovo('segreteria')}>Contatto</Pulsante>
        </>
      }
    >
      {contatti.length === 0 ? (
        studio ? (
          <Vuoto
            titolo="Nessun dentista inserito"
            testo="Ogni lavorazione indicherà il dentista che l'ha prescritta: aggiungi quelli dello studio."
            azione={<Pulsante taglia="sm" variante="primario" icona={<Plus />} onClick={() => onNuovo('dentista')}>Aggiungi un dentista</Pulsante>}
          />
        ) : (
          <p className="p-2 text-[0.88rem] text-fg-3">Cliente privato: i recapiti sono quelli in alto. Aggiungi un contatto solo se serve (es. un familiare).</p>
        )
      ) : (
        <>
          {dentisti.map((k) => <RigaContatto key={k.id} k={k} onApri={onApri} />)}
          {altri.length > 0 && dentisti.length > 0 && <div className="mx-2 my-1 border-t border-line" />}
          {altri.map((k) => <RigaContatto key={k.id} k={k} onApri={onApri} />)}
        </>
      )}
    </Scheda>
  )
}

function RigaContatto({ k, onApri }: { k: ContattoApi; onApri: (k: ContattoApi) => void }) {
  const wa = numeroWhatsapp(k.whatsapp, k.telefono)
  const nome = nomeCompleto(k)
  return (
    <div className={cx('group flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-surface-2', !k.attivo && 'opacity-60')}>
      <button type="button" onClick={() => onApri(k)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <Avatar nome={`${k.nome} ${k.cognome}`} tono={k.ruolo === 'dentista' ? 'slate' : 'gray'} taglia={k.ruolo === 'dentista' ? 'md' : 'sm'} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-fg">{nome}</span>
          <span className="block truncate text-[0.8rem] text-fg-3">
            {[k.ruolo !== 'dentista' && NOMI_RUOLO_CONTATTO[k.ruolo], k.telefono, k.email, !k.attivo && 'non più attivo'].filter(Boolean).join(' · ') || 'Nessun recapito'}
          </span>
        </span>
      </button>
      {wa && k.attivo && (
        <PulsanteIcona etichetta={`WhatsApp a ${nome}`} variante="secondario" onClick={() => apri(linkWhatsapp(wa))}>
          <MessageCircle className="text-green-600 dark:text-green-400" />
        </PulsanteIcona>
      )}
      <PulsanteIcona etichetta={`Modifica ${nome}`} onClick={() => onApri(k)} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100">
        <Pencil />
      </PulsanteIcona>
    </div>
  )
}

/* ------------------------------------------------------------------ Pazienti */

function ElencoPazienti({ pazienti, onApri, onNuovo }: { pazienti: PazienteApi[]; onApri: (p: PazienteApi) => void; onNuovo: () => void }) {
  const [testo, setTesto] = useState('')
  const elenco = useMemo(() => pazienti.filter((p) => !testo || contiene(`${p.nome} ${p.cognome}`, testo) || contiene(`${p.cognome} ${p.nome}`, testo)), [pazienti, testo])
  return (
    <Scheda
      titolo={
        <span className="relative block max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-3" aria-hidden="true" />
          <CampoTesto value={testo} onChange={(e) => setTesto(e.target.value)} placeholder="Cerca paziente…" className="h-8 pl-8 text-[0.88rem]" aria-label="Cerca paziente" />
        </span>
      }
      azioni={<Pulsante taglia="sm" variante="primario" icona={<Plus />} onClick={onNuovo}>Nuovo paziente</Pulsante>}
      corpo="p-2"
    >
      {elenco.length === 0 ? (
        <Vuoto titolo={pazienti.length ? 'Nessun paziente trovato' : 'Nessun paziente ancora'} testo={pazienti.length ? undefined : 'Si aggiungono qui o al momento di registrare un lavoro.'} />
      ) : (
        <ul className="grid gap-x-4 sm:grid-cols-2 xl:grid-cols-3">
          {elenco.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onApri(p)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-surface-2">
                <Avatar nome={`${p.nome} ${p.cognome}`} tono="gray" taglia="sm" />
                <span className="min-w-0 flex-1 truncate text-fg">
                  <span className="font-medium">{p.cognome}</span> {p.nome}
                </span>
                {p.sesso && <span className="text-[0.8rem] text-fg-3">{p.sesso}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Comunicazioni */

const ICONE_CANALE: Record<Canale, ReactNode> = {
  telefono: <Phone />,
  whatsapp: <MessageCircle />,
  email: <Mail />,
  persona: <UserRound />,
}

/** Comunicazioni di un cliente o di una lavorazione (in quel caso senza il codice del lavoro accanto). */
export function Comunicazioni({
  elenco,
  totale,
  contatti,
  onNuova,
  onTutte,
  onEliminata,
  conLavorazione = true,
}: {
  elenco: ComunicazioneApi[]
  totale: number
  contatti: ContattoApi[]
  onNuova: () => void
  onTutte?: () => void
  onEliminata: () => void
  conLavorazione?: boolean
}) {
  const avviso = useAvviso()
  const [daConfermare, setDaConfermare] = useState<string | null>(null)

  const elimina = async (id: string) => {
    try {
      await api.eliminaComunicazione(id)
      avviso({ tipo: 'successo', testo: 'Comunicazione eliminata' })
      onEliminata()
    } catch (e) {
      avviso({ tipo: 'errore', testo: messaggioErrore(e) })
    }
  }

  return (
    <Scheda titolo="Comunicazioni" icona={<MessageCircle />} corpo="p-2" azioni={<Pulsante taglia="sm" variante="fantasma" icona={<Plus />} onClick={onNuova}>Registra</Pulsante>}>
      {elenco.length === 0 ? (
        <p className="p-2 text-[0.88rem] text-fg-3">Nessuna comunicazione registrata. Annota qui telefonate e messaggi importanti.</p>
      ) : (
        <ul>
          {elenco.map((m) => {
            const k = contatti.find((x) => x.id === m.contattoId)
            return (
              <li key={m.id} className="group flex gap-3 rounded-lg px-2 py-2.5" onMouseLeave={() => daConfermare === m.id && setDaConfermare(null)}>
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-3 text-fg-2 [&_svg]:size-4">{ICONE_CANALE[m.canale]}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[0.92rem] whitespace-pre-line text-fg">{m.testo}</p>
                  <p className="text-[0.78rem] text-fg-3">
                    {[NOMI_CANALE[m.canale], k ? nomeCompleto(k) : null, maiuscolaIniziale(fmt(m.quando, "EEE d MMM yyyy 'alle' HH:mm")), m.autore && `registrata da ${m.autore}`]
                      .filter(Boolean)
                      .join(' · ')}
                    {conLavorazione && m.lavorazioneId && m.lavorazione && (
                      <>
                        {' · '}
                        <Link to={`/lavorazioni/${m.lavorazioneId}`} className="tabular font-medium text-fg-2 hover:text-fg hover:underline">{m.lavorazione}</Link>
                      </>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => (daConfermare === m.id ? void elimina(m.id) : setDaConfermare(m.id))}
                  aria-label="Elimina comunicazione"
                  className={cx(
                    'h-7 shrink-0 self-center rounded-md px-1.5 text-[0.8rem] font-medium transition-opacity',
                    daConfermare === m.id ? 'bg-danger text-white' : 'text-fg-3 opacity-0 group-hover:opacity-100 hover:bg-surface-3 hover:text-fg focus-visible:opacity-100',
                  )}
                >
                  {daConfermare === m.id ? 'Elimina' : <Trash2 className="size-4" />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {onTutte && totale > elenco.length && (
        <button type="button" onClick={onTutte} className="m-2 text-[0.86rem] font-medium text-fg-2 underline-offset-2 hover:text-fg hover:underline">
          Vedi tutte ({totale})
        </button>
      )}
    </Scheda>
  )
}
