/**
 * Impostazioni → Pannello di controllo (docs §9.3): lo stato del programma per l'assistenza.
 * Dati integri, copie, errori, allegati, uso del programma e registro delle operazioni, in una pagina.
 * Solo lettura: per intervenire si usano le altre pagine delle Impostazioni.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { differenceInCalendarDays, parseISO } from 'date-fns'
import { Activity, CheckCircle2, CircleAlert, FolderOpen, Loader2, RefreshCw, ScrollText, TriangleAlert, Wrench } from 'lucide-react'
import { api, messaggioErrore, type Pannello, type RigaErrore, type VoceRegistro } from '../../api/desktop'
import type { Profilo } from '../../api/types'
import { useDesktop } from '../../api/sessione-desktop'
import { useAvviso } from '../../components/avvisi'
import { Pulsante, Scheda, Selezione, Suggerimento } from '../../components/ui'
import { cx } from '../../lib/format'
import { dataConGiorno, fmt, maiuscolaIniziale } from '../../lib/dates'
import { dimensione, quandoCopia } from '../formati'

/** "oggi alle 09:12", "ieri alle 18:30", "lun 14 dic alle 08:01". */
function quando(iso: string, adesso = new Date()) {
  const d = parseISO(iso)
  const giorni = differenceInCalendarDays(adesso, d)
  const giorno = giorni === 0 ? 'oggi' : giorni === 1 ? 'ieri' : dataConGiorno(d)
  return `${giorno} alle ${fmt(d, 'HH:mm')}`
}

const numero = new Intl.NumberFormat('it-IT')

export function PannelloControllo() {
  const avviso = useAvviso()
  const [p, setP] = useState<Pannello | null>(null)
  const [inCorso, setInCorso] = useState(false)

  const carica = useCallback(async () => {
    setInCorso(true)
    try {
      setP(await api.pannelloControllo())
    } catch (e) {
      avviso({ tipo: 'errore', testo: messaggioErrore(e) })
    } finally {
      setInCorso(false)
    }
  }, [avviso])
  useEffect(() => void carica(), [carica])

  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[1.2rem] font-semibold text-fg">Pannello di controllo</h2>
          <p className="mt-1 max-w-2xl text-fg-2">Lo stato del programma a colpo d’occhio, per l’assistenza. Qui si guarda soltanto: non si cambia niente.</p>
        </div>
        <Pulsante variante="fantasma" icona={inCorso ? <Loader2 className="animate-spin" /> : <RefreshCw />} onClick={() => void carica()} disabled={inCorso}>
          Aggiorna
        </Pulsante>
      </div>
      {!p ? (
        <div className="flex items-center gap-2 text-fg-3">
          <Loader2 className="size-4 animate-spin" /> Controllo in corso…
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <Riquadri p={p} />
          {(!p.dati.integro || p.dati.riferimentiRotti > 0) && (
            <Suggerimento tono="red" icona={<CircleAlert />}>
              <p className="font-semibold">Il controllo dei dati ha trovato dei problemi.</p>
              {p.dati.problemi.map((r) => (
                <p key={r} className="font-mono text-[0.8rem]">{r}</p>
              ))}
              {p.dati.riferimentiRotti > 0 && <p>Collegamenti tra i dati non validi: {p.dati.riferimentiRotti}.</p>}
              <p className="mt-1">Se il programma si comporta in modo strano, ripristina l’ultima copia buona da Copie di sicurezza.</p>
            </Suggerimento>
          )}
          <Uso p={p} />
          <Errori errori={p.errori} />
          <Registro />
        </div>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ Riquadri in alto */

type Esito = 'bene' | 'attenzione' | 'problema'

const ICONE_ESITO: Record<Esito, ReactNode> = {
  bene: <CheckCircle2 className="size-5 text-accent" aria-hidden="true" />,
  attenzione: <TriangleAlert className="size-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />,
  problema: <CircleAlert className="size-5 text-red-600 dark:text-red-400" aria-hidden="true" />,
}

function Riquadro({ titolo, valore, nota, esito }: { titolo: string; valore: string; nota: string; esito: Esito }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4 shadow-card">
      <span className="mt-0.5 shrink-0">{ICONE_ESITO[esito]}</span>
      <div className="min-w-0">
        <p className="text-[0.8rem] text-fg-3">{titolo}</p>
        <p className={cx('font-semibold', esito === 'problema' ? 'text-red-700 dark:text-red-300' : 'text-fg')}>{valore}</p>
        <p className="mt-0.5 text-[0.82rem] text-fg-3">{nota}</p>
      </div>
    </div>
  )
}

function Riquadri({ p }: { p: Pannello }) {
  const datiOk = p.dati.integro && p.dati.riferimentiRotti === 0
  const ultima = p.copie.ultima
  const giorniCopia = ultima ? differenceInCalendarDays(new Date(), parseISO(ultima.creataIl)) : null
  const conErrori = p.errori.some((r) => r.livello === 'ERROR')
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Riquadro
        titolo="Dati"
        valore={datiOk ? 'Integri' : 'Da controllare'}
        nota={`Versione ${p.dati.versioneSchema} · ${dimensione(p.dati.dimensione)}`}
        esito={datiOk ? 'bene' : 'problema'}
      />
      <Riquadro
        titolo="Ultima copia di sicurezza"
        valore={ultima ? quandoCopia(ultima) : 'Nessuna copia'}
        nota={p.copie.numero ? `${p.copie.numero} ${p.copie.numero === 1 ? 'copia' : 'copie'} · ${dimensione(p.copie.spazio)}` : 'la prima si crea all’avvio del programma'}
        esito={giorniCopia === null ? 'problema' : giorniCopia >= 2 ? 'attenzione' : 'bene'}
      />
      <Riquadro
        titolo="Errori del programma"
        valore={p.erroriRecenti === 0 ? 'Nessuno' : `${p.erroriRecenti} da guardare`}
        nota="negli ultimi 30 giorni"
        esito={p.erroriRecenti === 0 ? 'bene' : conErrori ? 'problema' : 'attenzione'}
      />
      <Riquadro
        titolo="Allegati"
        valore={`${numero.format(p.allegati.file)} file`}
        nota={p.allegati.file ? dimensione(p.allegati.spazio) : 'nessuna scansione o foto'}
        esito="bene"
      />
    </div>
  )
}

/* ------------------------------------------------------------------ Uso del programma */

function Riga({ nome, children }: { nome: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4">
      <dt className="w-56 shrink-0 text-fg-3">{nome}</dt>
      <dd className="min-w-0 text-fg">{children}</dd>
    </div>
  )
}

function Uso({ p }: { p: Pannello }) {
  const avvio = useDesktop((s) => s.avvio)
  const u = p.uso
  return (
    <Scheda titolo="Uso del programma" icona={<Activity />}>
      <dl className="divide-y divide-line text-[0.92rem]">
        <Riga nome="Ultimo accesso">
          {u.ultimiAccessi.length
            ? u.ultimiAccessi.map((a) => (
                <span key={a.nome} className="mr-4 inline-block">
                  {a.nome} · {quando(a.quando)}
                </span>
              ))
            : 'Ancora nessuno'}
        </Riga>
        <Riga nome="Lavorazioni">
          {numero.format(u.lavorazioniAperte)} aperte · {numero.format(u.lavorazioni)} in tutto
        </Riga>
        <Riga nome="Clienti e pazienti">
          {numero.format(u.clienti)} clienti · {numero.format(u.pazienti)} pazienti
        </Riga>
        <Riga nome="PIN o password sbagliati">
          <span className={cx(u.tentativiErrati >= 10 && 'font-semibold text-amber-700 dark:text-amber-300')}>{numero.format(u.tentativiErrati)}</span>
          <span className="text-fg-3"> negli ultimi 30 giorni</span>
        </Riga>
        <Riga nome="Programma">
          Versione {avvio?.versione}
          {avvio?.portatile && ' · portatile'}
          {avvio?.dimostrativo && ' · modalità dimostrativa'}
        </Riga>
        <Riga nome="Cartella dei dati">
          <span className="break-all font-mono text-[0.82rem]">{avvio?.cartellaDati}</span>
        </Riga>
      </dl>
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Errori */

function Errori({ errori }: { errori: RigaErrore[] }) {
  const avviso = useAvviso()
  const [tutti, setTutti] = useState(false)
  const visibili = tutti ? errori : errori.slice(0, 8)
  return (
    <Scheda
      titolo="Errori e avvisi del programma"
      icona={<TriangleAlert />}
      sottotitolo="Dal registro tecnico, senza dati dei pazienti"
      azioni={
        <Pulsante taglia="sm" variante="fantasma" icona={<FolderOpen />} onClick={() => api.apriCartellaLog().catch((e) => avviso({ tipo: 'errore', testo: messaggioErrore(e) }))}>
          Apri la cartella
        </Pulsante>
      }
      corpo="p-0"
    >
      {errori.length === 0 ? (
        <p className="flex items-center gap-2 p-4 text-fg-2">
          <CheckCircle2 className="size-4 text-accent" aria-hidden="true" /> Nessun errore registrato: il programma sta lavorando bene.
        </p>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {visibili.map((r, i) => (
              <li key={i} className="flex gap-3 px-4 py-2.5">
                <span
                  className={cx(
                    'mt-0.5 h-fit shrink-0 rounded px-1.5 py-0.5 text-[0.72rem] font-semibold',
                    r.livello === 'ERROR' ? 'bg-red-50 text-red-700 dark:bg-red-400/10 dark:text-red-300' : 'bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-300',
                  )}
                >
                  {r.livello === 'ERROR' ? 'Errore' : 'Avviso'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap break-words font-mono text-[0.8rem] text-fg">{r.testo}</p>
                  {r.quando && <p className="mt-0.5 text-[0.78rem] text-fg-3">{maiuscolaIniziale(quando(r.quando))}</p>}
                </div>
              </li>
            ))}
          </ul>
          {errori.length > visibili.length && (
            <div className="border-t border-line px-4 py-2">
              <Pulsante taglia="sm" variante="fantasma" onClick={() => setTutti(true)}>
                Mostra tutti ({errori.length})
              </Pulsante>
            </div>
          )}
        </>
      )}
    </Scheda>
  )
}

/* ------------------------------------------------------------------ Registro delle operazioni */

const AZIONI: Record<string, string> = {
  accesso: 'Entrato nel programma',
  pin_errato: 'PIN o password sbagliati',
  profilo_creato: 'Profilo creato',
  profilo_modificato: 'Profilo modificato',
  pin_cambiato: 'PIN o password cambiati',
  permesso_cambiato: 'Permesso cambiato',
  cliente_creato: 'Cliente aggiunto',
  cliente_modificato: 'Cliente modificato',
  cliente_eliminato: 'Cliente eliminato',
  cliente_archiviato: 'Cliente archiviato',
  cliente_ripristinato: 'Cliente tolto dall’archivio',
  contatto_creato: 'Contatto aggiunto',
  contatto_modificato: 'Contatto modificato',
  contatto_eliminato: 'Contatto eliminato',
  comunicazione_registrata: 'Comunicazione annotata',
  comunicazione_eliminata: 'Comunicazione eliminata',
  prezzo_concordato: 'Prezzo concordato',
  prezzo_concordato_tolto: 'Prezzo concordato tolto',
  paziente_creato: 'Paziente aggiunto',
  paziente_modificato: 'Paziente modificato',
  paziente_eliminato: 'Paziente eliminato',
  pazienti_anonimizzati: 'Pazienti anonimizzati',
  lavorazione_creata: 'Lavorazione registrata',
  lavorazione_modificata: 'Lavorazione modificata',
  lavorazione_eliminata: 'Lavorazione eliminata',
  stato_cambiato: 'Stato cambiato',
  consegna_spostata: 'Consegna spostata',
  rifacimento_creato: 'Rifacimento registrato',
  materiale_restituito: 'Materiale restituito',
  allegato_aggiunto: 'Allegato aggiunto',
  allegato_tolto: 'Allegato tolto',
  impegno_creato: 'Appuntamento creato',
  impegno_modificato: 'Appuntamento modificato',
  impegno_spostato: 'Appuntamento spostato',
  impegno_eliminato: 'Appuntamento eliminato',
  attivita_creata: 'Attività creata',
  attivita_modificata: 'Attività modificata',
  attivita_completata: 'Attività fatta',
  attivita_riaperta: 'Attività riaperta',
  attivita_eliminata: 'Attività eliminata',
  elenco_voce_creata: 'Voce aggiunta',
  elenco_voce_modificata: 'Voce modificata',
  elenco_voce_eliminata: 'Voce eliminata',
  elenco_riordinato: 'Elenco riordinato',
  campo_creato: 'Campo personalizzato creato',
  campo_modificato: 'Campo personalizzato modificato',
  campo_eliminato: 'Campo personalizzato eliminato',
  laboratorio_esterno_creato: 'Laboratorio esterno aggiunto',
  laboratorio_esterno_modificato: 'Laboratorio esterno modificato',
  impostazioni_salvate: 'Impostazioni salvate',
  esportazione: 'Esportazione in Excel',
  copia_ripristinata: 'Copia di sicurezza ripristinata',
}

/** In quale elenco, per le voci delle Impostazioni. */
const ELENCHI: Record<string, string> = {
  job_statuses: 'stati',
  priorities: 'priorità',
  job_categories: 'categorie',
  job_types: 'tipologie',
  lookup_values: 'elenchi',
  activity_types: 'tipi di attività',
  event_types: 'tipi di impegno',
}

const RUOLI: Record<string, string> = { owner: 'Titolare', secretary: 'Segreteria', support: 'Assistenza' }
const PERMESSI: Record<string, string> = { prices: 'prezzi', reports: 'riepiloghi', settings: 'impostazioni', deletions: 'eliminazioni', system: 'sistema' }
const ALLEGATI: Record<string, string> = { image: 'immagine', pdf: 'PDF', scan: 'scansione', other: 'file' }

/** I dettagli del registro in parole: "secretary.prices = true" → "Segreteria: prezzi sì". */
function dettagli(v: VoceRegistro) {
  const d = v.dettagli
  if (!d || d === v.riferimento) return null
  if (v.azione === 'permesso_cambiato') {
    const m = /^(\w+)\.(\w+) = (true|false)$/.exec(d)
    if (m) return `${RUOLI[m[1]] ?? m[1]}: ${PERMESSI[m[2]] ?? m[2]} ${m[3] === 'true' ? 'sì' : 'no'}`
  }
  if (v.azione === 'allegato_aggiunto') return ALLEGATI[d] ?? d
  if (v.azione === 'rifacimento_creato') return `rifacimento di ${d}`
  return d
}

const nomeAzione = (a: string) => AZIONI[a] ?? maiuscolaIniziale(a.replace(/_/g, ' '))

function riferimento(v: VoceRegistro) {
  if (v.riferimento) return v.riferimento
  if (v.azione.startsWith('elenco_') && v.entita && ELENCHI[v.entita]) return ELENCHI[v.entita]
  return null
}

const PAGINA = 50

function Registro() {
  const avviso = useAvviso()
  const [profili, setProfili] = useState<Profilo[]>([])
  const [profilo, setProfilo] = useState('')
  const [voci, setVoci] = useState<VoceRegistro[] | null>(null)
  const [altre, setAltre] = useState(false)

  useEffect(() => {
    api.profili().then(setProfili, () => {})
  }, [])

  const leggi = useCallback(
    async (salta: number) => {
      try {
        const nuove = await api.registroOperazioni(PAGINA, salta, profilo || null)
        setVoci((prima) => (salta ? [...(prima ?? []), ...nuove] : nuove))
        setAltre(nuove.length === PAGINA)
      } catch (e) {
        avviso({ tipo: 'errore', testo: messaggioErrore(e) })
      }
    },
    [profilo, avviso],
  )
  useEffect(() => void leggi(0), [leggi])

  return (
    <Scheda
      titolo="Registro delle operazioni"
      icona={<ScrollText />}
      sottotitolo="Chi ha fatto cosa e quando, senza nomi dei pazienti"
      azioni={
        <Selezione aria-label="Di chi" value={profilo} onChange={(e) => setProfilo(e.target.value)} className="h-8 w-44 text-[0.86rem]">
          <option value="">Tutti</option>
          {profili.map((x) => (
            <option key={x.id} value={x.id}>
              {x.nome}
            </option>
          ))}
        </Selezione>
      }
      corpo="p-0"
    >
      {!voci ? (
        <p className="p-4 text-fg-3">Lettura del registro…</p>
      ) : voci.length === 0 ? (
        <p className="p-4 text-fg-3">Nessuna operazione registrata.</p>
      ) : (
        <>
          <table className="w-full text-[0.88rem]">
            <thead>
              <tr className="border-b border-line text-left text-[0.78rem] text-fg-3">
                <th className="px-4 py-2 font-medium">Quando</th>
                <th className="px-2 py-2 font-medium">Chi</th>
                <th className="px-2 py-2 font-medium">Cosa</th>
                <th className="px-4 py-2 font-medium">Su cosa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {voci.map((v) => (
                <tr key={v.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-2 text-fg-2">{maiuscolaIniziale(quando(v.quando))}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-fg">
                    {v.chi ?? '—'}
                    {v.assistenza && <Wrench className="ml-1.5 inline size-3.5 text-fg-3" aria-label="assistenza" />}
                  </td>
                  <td className={cx('px-2 py-2', v.azione === 'pin_errato' ? 'text-amber-700 dark:text-amber-300' : 'text-fg')}>{nomeAzione(v.azione)}</td>
                  <td className="px-4 py-2 text-fg-2">
                    {riferimento(v)}
                    {dettagli(v) && <span className={cx('text-[0.8rem] text-fg-3', riferimento(v) && 'ml-1.5')}>{dettagli(v)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {altre && (
            <div className="border-t border-line px-4 py-2">
              <Pulsante taglia="sm" variante="fantasma" onClick={() => void leggi(voci.length)}>
                Mostra le precedenti
              </Pulsante>
            </div>
          )}
        </>
      )}
    </Scheda>
  )
}
