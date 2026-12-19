/**
 * Finestra per registrare una lavorazione nuova o modificarne una esistente.
 * A sinistra chi e quando (cliente, dentista, paziente, date, priorità), a destra cosa (voci, materiale ricevuto, descrizione).
 * La logica applicativa ricontrolla tutto: gli errori tornano accanto al campo giusto.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { AlertCircle, Info, Minus, Plus, Trash2, UserCheck, X } from 'lucide-react'
import {
  api,
  type Arcata,
  type ClienteInElenco,
  type DatiLavorazione,
  type LavorazioneApi,
  type PazienteApi,
  type SchedaClienteApi,
  type VoceApi,
} from '../../api/desktop'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { AreaTesto, Campo, CampoTesto, Pulsante, PulsanteIcona, Segmenti, Selezione, Suggerimento } from '../../components/ui'
import { SchemaArcata } from '../../features/lavorazioni/SchemaArcata'
import { traGiorni } from '../../lib/dates'
import { contiene, cx, prezzo } from '../../lib/format'
import { usePermesso } from '../../lib/sessione'
import { attivitaCambiate } from '../attivita/elenchi'
import { CampiModulo, useCampi, valoriCambiati } from '../campi'
import { ErroreGenerale, smista, type Errori } from '../errori'
import { nomeCompleto, piuGiorniLavorativi, useElenchi } from './elenchi'
import { centesimi, proposta, testoPrezzo, type Proposta } from './listino'
import { CaricoConsegna } from './CaricoConsegna'
import { SceltaTipologia } from './SceltaTipologia'

interface VoceBozza {
  chiave: number
  id: string | null
  tipologiaId: string
  elementi: number[]
  arcata: Arcata
  materiale: string
  colore: string
  /** Come l'ha scritto l'utente, es. "180,00". Vale solo se il prezzo non segue il listino. */
  prezzo: string
  /** Vero: scritto a mano. Falso: segue il listino. Null: voce già salvata, dipende da com'era. */
  manuale: boolean | null
  /** La voce com'era salvata: se il prezzo era quello di listino, continua a seguirlo. */
  salvata: VoceApi | null
  quantita: number | null
  note: string
}

let chiavi = 0
const voceVuota = (): VoceBozza => ({
  chiave: ++chiavi, id: null, tipologiaId: '', elementi: [], arcata: 'superiore', materiale: '', colore: '', prezzo: '', manuale: false, salvata: null,
  quantita: null, note: '',
})

const CAMPI: Record<string, string> = {
  CLIENTE: 'cliente', PRESCRITTORE: 'dentista', PAZIENTE: 'paziente', NOME: 'paziente', COGNOME: 'paziente', SESSO: 'paziente',
  RICEVUTA: 'ricevuta', CONSEGNA: 'consegna', ORA: 'ora', ETA: 'eta',
  VOCI: 'voci', TIPOLOGIA: 'voci', ELEMENTI: 'voci', QUANTITA: 'voci', PREZZO: 'voci', MATERIALE: 'voci', COLORE: 'voci', NOTE_VOCE: 'voci',
  MATERIALE_RICEVUTO: 'materiale', DESCRIZIONE: 'descrizione', NOTE: 'note', CAMPO: 'campi', CAMPO_NON_TROVATO: 'campi',
}

export function DialogoLavorazione({
  lavorazione,
  paziente,
  clienteIniziale,
  prescrittoreIniziale,
  daRitiroId,
  onChiudi,
  onSalvata,
}: {
  /** Presente quando si modifica una lavorazione esistente. */
  lavorazione?: LavorazioneApi
  paziente?: PazienteApi | null
  clienteIniziale?: string
  prescrittoreIniziale?: string
  /** Ritiro appena fatto da cui nasce la lavorazione: si collega a lei. */
  daRitiroId?: string
  onChiudi: () => void
  onSalvata?: (l: LavorazioneApi) => void
}) {
  const e = useElenchi()
  const vedePrezzi = usePermesso('prezzi')
  const naviga = useNavigate()
  const avviso = useAvviso()
  const modifica = !!lavorazione

  const [clienti, setClienti] = useState<ClienteInElenco[]>([])
  const [scheda, setScheda] = useState<SchedaClienteApi | null>(null)
  const [clienteId, setClienteId] = useState(lavorazione?.clienteId ?? clienteIniziale ?? '')
  const [prescrittoreId, setPrescrittoreId] = useState(lavorazione?.prescrittoreId ?? prescrittoreIniziale ?? '')
  const [pazienteScelto, setPazienteScelto] = useState<PazienteApi | null>(paziente ?? null)
  const [nome, setNome] = useState('')
  const [cognome, setCognome] = useState('')
  const [sesso, setSesso] = useState<'M' | 'F' | ''>('')
  const [eta, setEta] = useState(lavorazione?.etaPaziente?.toString() ?? '')
  const [ricevutaIl, setRicevutaIl] = useState(lavorazione?.ricevutaIl ?? traGiorni(0))
  const [consegnaIl, setConsegnaIl] = useState(lavorazione?.consegnaIl ?? '')
  const [consegnaOra, setConsegnaOra] = useState(lavorazione?.consegnaOra ?? '')
  const [prioritaId, setPrioritaId] = useState(lavorazione?.prioritaId ?? '')
  const [voci, setVoci] = useState<VoceBozza[]>(() =>
    lavorazione
      ? lavorazione.voci.map((v) => ({
          chiave: ++chiavi, id: v.id, tipologiaId: v.tipologiaId, elementi: v.elementi, arcata: v.arcata ?? 'superiore',
          materiale: v.materiale, colore: v.colore, prezzo: testoPrezzo(v.prezzoCent), manuale: null, salvata: v,
          quantita: v.quantita, note: v.note,
        }))
      : [voceVuota()],
  )
  const [materiale, setMateriale] = useState(() => lavorazione?.materiale.map((m) => ({ id: m.id as string | null, nome: m.nome, daRestituire: m.daRestituire })) ?? [])
  const [altroMateriale, setAltroMateriale] = useState('')
  const [descrizione, setDescrizione] = useState(lavorazione?.descrizione ?? '')
  const [note, setNote] = useState(lavorazione?.note ?? '')
  const [conNote, setConNote] = useState(!!lavorazione?.note)
  const [campi, setCampi] = useState<Record<string, string>>(() => ({ ...(lavorazione?.campi ?? {}) }))
  const definizioni = useCampi()
  const [codice, setCodice] = useState(lavorazione?.codice ?? '')
  const [tentato, setTentato] = useState(false)
  const [errori, setErrori] = useState<Errori>({})
  const [generale, setGenerale] = useState('')
  const [invio, setInvio] = useState(false)

  useEffect(() => {
    api.clienti().then(setClienti, () => setClienti([]))
  }, [])

  // Dentisti, pazienti e "da ricordare" del cliente scelto.
  useEffect(() => {
    if (!clienteId) return setScheda(null)
    let attivo = true
    api.schedaCliente(clienteId).then(
      (s) => {
        if (!attivo) return
        setScheda(s)
        const dentisti = s.contatti.filter((k) => k.ruolo === 'dentista' && k.attivo)
        // Dal ritiro può arrivare chi ha chiamato: vale solo se è un dentista dello studio.
        if (!modifica) setPrescrittoreId((p) => (dentisti.some((k) => k.id === p) ? p : dentisti.length === 1 ? dentisti[0].id : ''))
      },
      () => attivo && setScheda(null),
    )
    return () => {
      attivo = false
    }
  }, [clienteId, modifica])

  // Il codice dipende dall'anno di ricezione: si mostra solo, si assegna al salvataggio.
  useEffect(() => {
    if (modifica || !/^\d{4}-\d{2}-\d{2}$/.test(ricevutaIl)) return
    const t = setTimeout(() => api.prossimoCodice(ricevutaIl).then(setCodice, () => {}), 150)
    return () => clearTimeout(t)
  }, [ricevutaIl, modifica])

  const omonimi = useMemo(() => {
    if (!scheda || pazienteScelto || (nome.trim().length < 2 && cognome.trim().length < 2)) return []
    return scheda.pazienti
      .filter((p) => (!cognome.trim() || contiene(p.cognome, cognome.trim())) && (!nome.trim() || contiene(p.nome, nome.trim())))
      .slice(0, 4)
  }, [scheda, nome, cognome, pazienteScelto])

  if (!e) return null

  const cliente = scheda?.cliente.id === clienteId ? scheda.cliente : null
  const dentisti = scheda?.contatti.filter((k) => k.ruolo === 'dentista' && (k.attivo || k.id === prescrittoreId)) ?? []
  const prioritaEffettiva = prioritaId || e.priorita.find((p) => p.predefinita)?.id || ''
  const tipologia = (id: string) => e.tipologie.find((t) => t.id === id)
  const perElementi = (id: string) => tipologia(id)?.perElementi ?? true
  const prezzi = cliente ? scheda!.prezzi : []
  const listino = (v: VoceBozza) => (vedePrezzi ? proposta(e, prezzi, { ...v, quantita: tipologia(v.tipologiaId)?.aPezzi ? v.quantita : null }) : null)
  /** Il prezzo segue il listino finché non lo si scrive a mano. */
  const automatico = (v: VoceBozza) => {
    if (!listino(v) || v.manuale) return false
    return v.manuale === false || (!!v.salvata && proposta(e, prezzi, v.salvata)?.totale === v.salvata.prezzoCent)
  }
  const prezzoDi = (v: VoceBozza) => (automatico(v) ? testoPrezzo(listino(v)!.totale) : v.prezzo)
  const elencoClienti = clienti.filter((c) => !c.archiviato || c.id === clienteId)

  const locali: Errori = {
    cliente: !clienteId ? 'Scegli il cliente.' : undefined,
    consegna: !consegnaIl ? 'Indica la data di consegna.' : consegnaIl < ricevutaIl ? 'La consegna non può precedere la ricezione.' : undefined,
    voci: voci.some((v) => !v.tipologiaId)
      ? 'Scegli la tipologia di ogni voce.'
      : vedePrezzi && voci.some((v) => centesimi(prezzoDi(v)) === null)
        ? 'Controlla i prezzi: scrivi solo l’importo, es. 180,00.'
        : undefined,
    eta: eta && Number(eta) > 120 ? 'Età non valida.' : undefined,
  }
  const errore = (k: string) => errori[k] ?? (tentato ? locali[k] : undefined)
  const totale = voci.reduce((t, v) => t + (centesimi(prezzoDi(v)) ?? 0), 0)

  const tocca = (k: string) => setErrori((x) => (x[k] ? { ...x, [k]: undefined } : x))
  const aggiornaVoce = (chiave: number, m: Partial<VoceBozza>) => {
    setVoci((vs) => vs.map((v) => (v.chiave === chiave ? { ...v, ...m } : v)))
    tocca('voci')
  }

  const cambiaCliente = (id: string) => {
    setClienteId(id)
    setPrescrittoreId('')
    setPazienteScelto(null)
    tocca('cliente')
  }

  const usaPaziente = (p: PazienteApi) => {
    setPazienteScelto(p)
    setNome('')
    setCognome('')
    tocca('paziente')
  }

  const nomiMateriale = [...new Set([...e.materialeRicevuto.map((m) => m.nome), ...materiale.map((m) => m.nome)])]
  const aggiungiMateriale = (n: string) => {
    const t = n.trim()
    if (t && !materiale.some((m) => m.nome.toLowerCase() === t.toLowerCase())) {
      const noto = e.materialeRicevuto.find((m) => m.nome.toLowerCase() === t.toLowerCase())
      setMateriale((ms) => [...ms, { id: null, nome: noto?.nome ?? t, daRestituire: noto?.daRestituire ?? false }])
    }
    setAltroMateriale('')
  }

  const salva = async (ev: FormEvent) => {
    ev.preventDefault()
    setTentato(true)
    setErrori({})
    setGenerale('')
    if (Object.values(locali).some(Boolean)) return
    const dati: DatiLavorazione = {
      clienteId,
      prescrittoreId: prescrittoreId || null,
      pazienteId: pazienteScelto?.id ?? null,
      nuovoPaziente: !pazienteScelto && (nome.trim() || cognome.trim()) ? { nome: nome.trim(), cognome: cognome.trim(), sesso: sesso || null } : null,
      etaPaziente: eta ? Number(eta) : null,
      ricevutaIl,
      consegnaIl,
      consegnaOra: consegnaOra || null,
      prioritaId: prioritaEffettiva || null,
      descrizione,
      note: conNote ? note : '',
      voci: voci.map((v) => {
        const elementi = perElementi(v.tipologiaId)
        const aPezzi = !!tipologia(v.tipologiaId)?.aPezzi
        return {
          id: v.id,
          tipologiaId: v.tipologiaId,
          elementi: elementi ? v.elementi : [],
          arcata: elementi || aPezzi ? null : v.arcata,
          materiale: v.materiale,
          colore: v.colore.trim(),
          quantita: v.quantita,
          prezzoCent: vedePrezzi ? centesimi(prezzoDi(v)) : null,
          note: v.note,
        }
      }),
      materiale,
      daRitiroId: modifica ? null : (daRitiroId ?? null),
      campi: valoriCambiati(definizioni, lavorazione?.campi ?? {}, campi),
    }
    setInvio(true)
    try {
      const l = await api.salvaLavorazione(lavorazione?.id ?? null, dati)
      attivitaCambiate()
      if (modifica) {
        avviso({ tipo: 'successo', testo: 'Lavorazione aggiornata' })
        onSalvata?.(l)
        onChiudi()
      } else {
        avviso({ tipo: 'successo', testo: `Lavorazione ${l.codice} registrata` })
        onChiudi()
        naviga(`/lavorazioni/${l.id}`)
      }
    } catch (err) {
      smista(err, CAMPI, setErrori, setGenerale)
      setInvio(false)
    }
  }

  const legenda = 'mb-2 text-[0.78rem] font-semibold tracking-wide text-fg-3 uppercase'

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      larghezza="max-w-[980px]"
      titolo={modifica ? `Modifica ${lavorazione.codice}` : 'Nuova lavorazione'}
      descrizione={modifica ? undefined : codice ? `Verrà registrata con il codice ${codice}` : undefined}
      piede={
        <>
          <span className="mr-auto text-[0.9rem] text-fg-2">
            {vedePrezzi && <>Totale <span className="tabular font-semibold text-fg">{prezzo(totale)}</span></>}
          </span>
          <Pulsante variante="fantasma" onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante type="submit" form="modulo-lavorazione" variante="primario" disabled={invio}>
            {modifica ? 'Salva modifiche' : 'Registra lavorazione'}
          </Pulsante>
        </>
      }
    >
      <form id="modulo-lavorazione" onSubmit={salva} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        {/* Colonna sinistra: chi e quando */}
        <div className="flex flex-col gap-5">
          <fieldset className="flex flex-col gap-3.5">
            <legend className={legenda}>Cliente e paziente</legend>
            <Campo etichetta="Cliente" obbligatorio errore={errore('cliente')}>
              <Selezione value={clienteId} onChange={(x) => cambiaCliente(x.target.value)} aria-invalid={!!errore('cliente')}>
                <option value="">Scegli lo studio o il privato…</option>
                {elencoClienti.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}{c.citta ? ` – ${c.citta}` : ''}</option>
                ))}
              </Selezione>
            </Campo>
            {cliente?.daRicordare && (
              <Suggerimento icona={<Info />}>
                <span className="font-semibold">Da ricordare: </span>
                <span className="whitespace-pre-line">{cliente.daRicordare}</span>
              </Suggerimento>
            )}
            {cliente?.tipo === 'studio' && (
              <Campo
                etichetta="Dentista che ha prescritto"
                errore={errore('dentista')}
                aiuto={dentisti.length === 0 ? 'Nessun dentista inserito per questo studio: si aggiunge dalla scheda del cliente.' : undefined}
              >
                <Selezione value={prescrittoreId} onChange={(x) => { setPrescrittoreId(x.target.value); tocca('dentista') }}>
                  <option value="">{dentisti.length ? 'Scegli il dentista…' : 'Non indicato'}</option>
                  {dentisti.map((k) => <option key={k.id} value={k.id}>{nomeCompleto(k)}</option>)}
                </Selezione>
              </Campo>
            )}

            {pazienteScelto ? (
              <div>
                <p className="mb-1.5 text-[0.88rem] font-medium text-fg-2">Paziente</p>
                <div className="flex h-9 items-center gap-2 rounded-lg border border-line-strong bg-surface-2 pr-1 pl-3">
                  <UserCheck className="size-4 text-accent" aria-hidden="true" />
                  <span className="flex-1 truncate text-fg">
                    {nomeCompleto(pazienteScelto)}
                    {pazienteScelto.sesso && <span className="text-fg-3"> · {pazienteScelto.sesso}</span>}
                  </span>
                  <PulsanteIcona etichetta="Cambia paziente" className="size-7" onClick={() => setPazienteScelto(null)}><X /></PulsanteIcona>
                </div>
                {errore('paziente') && <p className="mt-1 text-[0.84rem] text-danger">{errore('paziente')}</p>}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Campo etichetta="Nome paziente" errore={errore('paziente')}>
                    <CampoTesto value={nome} onChange={(x) => { setNome(x.target.value); tocca('paziente') }} maxLength={60} autoComplete="off" />
                  </Campo>
                  <Campo etichetta="Cognome paziente">
                    <CampoTesto value={cognome} onChange={(x) => { setCognome(x.target.value); tocca('paziente') }} maxLength={60} autoComplete="off" />
                  </Campo>
                </div>
                {omonimi.length > 0 && (
                  <div className="rounded-lg border border-line bg-surface-2 p-2">
                    <p className="px-1.5 pb-1 text-[0.8rem] text-fg-3">Già registrato per questo cliente:</p>
                    {omonimi.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => usaPaziente(p)}
                        className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-[0.9rem] text-fg hover:bg-surface-3"
                      >
                        <UserCheck className="size-4 text-accent" aria-hidden="true" />
                        {nomeCompleto(p)}
                        {p.sesso && <span className="text-fg-3">· {p.sesso}</span>}
                        <span className="ml-auto text-[0.8rem] font-medium text-accent-soft-fg">Usa questo</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
            <div className="grid grid-cols-[auto_1fr] items-end gap-3">
              {!pazienteScelto && (
                <Campo etichetta="Sesso">
                  <Segmenti nome="Sesso" taglia="sm" valore={sesso} onCambia={setSesso} opzioni={[{ valore: 'M', etichetta: 'M' }, { valore: 'F', etichetta: 'F' }, { valore: '', etichetta: '—', titolo: 'Non indicato' }]} />
                </Campo>
              )}
              <Campo etichetta="Età" errore={errore('eta')} className={pazienteScelto ? 'col-span-2' : undefined}>
                <CampoTesto inputMode="numeric" value={eta} onChange={(x) => { setEta(x.target.value.replace(/\D/g, '').slice(0, 3)); tocca('eta') }} className="max-w-24" />
              </Campo>
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-3.5">
            <legend className={legenda}>Date e priorità</legend>
            <div className="grid grid-cols-2 gap-3">
              <Campo etichetta="Ricevuta il" errore={errore('ricevuta')}>
                <CampoTesto type="date" value={ricevutaIl} onChange={(x) => { setRicevutaIl(x.target.value); tocca('ricevuta') }} />
              </Campo>
              <Campo etichetta="Consegna entro il" obbligatorio errore={errore('consegna')}>
                <CampoTesto type="date" value={consegnaIl} min={ricevutaIl} onChange={(x) => { setConsegnaIl(x.target.value); tocca('consegna') }} aria-invalid={!!errore('consegna')} />
              </Campo>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[0.8rem] text-fg-3">Dalla ricezione:</span>
              {[3, 5, 7, 10].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => { setConsegnaIl(piuGiorniLavorativi(ricevutaIl || traGiorni(0), n)); tocca('consegna') }}
                  className="rounded-md bg-surface-3 px-2 py-1 text-[0.8rem] font-medium text-fg-2 hover:bg-accent-soft hover:text-accent-soft-fg"
                >
                  +{n} gg lav.
                </button>
              ))}
            </div>
            <CaricoConsegna
              data={consegnaIl}
              onCambia={(g) => { setConsegnaIl(g); tocca('consegna') }}
              minimo={ricevutaIl}
              escludi={lavorazione?.id}
              originale={lavorazione?.consegnaIl}
            />
            <div className="grid grid-cols-2 gap-3">
              <Campo etichetta="Entro le ore" aiuto="Facoltativo" errore={errore('ora')}>
                <CampoTesto type="time" value={consegnaOra} onChange={(x) => { setConsegnaOra(x.target.value); tocca('ora') }} />
              </Campo>
              <Campo etichetta="Priorità">
                <Segmenti nome="Priorità" taglia="sm" valore={prioritaEffettiva} onCambia={setPrioritaId} opzioni={e.priorita.map((p) => ({ valore: p.id, etichetta: p.nome }))} />
              </Campo>
            </div>
          </fieldset>
        </div>

        {/* Colonna destra: cosa */}
        <div className="flex flex-col gap-5">
          <fieldset className="flex flex-col gap-3">
            <legend className={legenda}>Lavoro da eseguire</legend>
            {voci.map((v, i) => {
              const t = tipologia(v.tipologiaId)
              const materiali = v.materiale && !e.materiali.includes(v.materiale) ? [...e.materiali, v.materiale] : e.materiali
              return (
                <div key={v.chiave} className="rounded-xl border border-line p-3.5">
                  <div className="mb-3 flex items-center gap-2">
                    <span className="text-[0.84rem] font-semibold text-fg">Voce {i + 1}</span>
                    <span className="flex-1" />
                    {voci.length > 1 && (
                      <PulsanteIcona etichetta={`Togli la voce ${i + 1}`} className="size-8" onClick={() => setVoci((vs) => vs.filter((x) => x.chiave !== v.chiave))}>
                        <Trash2 />
                      </PulsanteIcona>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Campo etichetta="Tipologia" obbligatorio className="col-span-2">
                      <SceltaTipologia
                        e={e}
                        valore={v.tipologiaId}
                        onCambia={(id) => id !== v.tipologiaId && aggiornaVoce(v.chiave, { tipologiaId: id, quantita: null, manuale: false })}
                        prezzi={vedePrezzi ? prezzi : undefined}
                        errore={tentato && !v.tipologiaId}
                      />
                    </Campo>
                    {t?.perElementi ? (
                      <div className="col-span-2">
                        <p className="mb-1.5 text-[0.84rem] font-medium text-fg-2">
                          Elementi {v.elementi.length > 0 && <span className="text-fg-3">· {v.elementi.length} selezionati</span>}
                        </p>
                        <SchemaArcata selezionati={v.elementi} onCambia={(el) => aggiornaVoce(v.chiave, { elementi: el })} />
                        <p className="mt-1.5 text-[0.78rem] text-fg-3">Maiusc + clic per selezionare più elementi consecutivi (ponti).</p>
                      </div>
                    ) : t?.aPezzi ? (
                      <Campo etichetta="Quantità" className="col-span-2">
                        <Quantita valore={v.quantita ?? 1} onCambia={(q) => aggiornaVoce(v.chiave, { quantita: q })} />
                      </Campo>
                    ) : t ? (
                      <Campo etichetta="Arcata" className="col-span-2">
                        <Segmenti
                          nome="Arcata"
                          taglia="sm"
                          valore={v.arcata}
                          onCambia={(a) => aggiornaVoce(v.chiave, { arcata: a })}
                          opzioni={[{ valore: 'superiore', etichetta: 'Superiore' }, { valore: 'inferiore', etichetta: 'Inferiore' }, { valore: 'entrambe', etichetta: 'Entrambe' }]}
                        />
                      </Campo>
                    ) : null}
                    <Campo etichetta="Materiale">
                      <Selezione value={v.materiale} onChange={(x) => aggiornaVoce(v.chiave, { materiale: x.target.value })}>
                        <option value="">—</option>
                        {materiali.map((m) => <option key={m} value={m}>{m}</option>)}
                      </Selezione>
                    </Campo>
                    <Campo etichetta="Colore">
                      <CampoTesto list="colori-lavorazione" value={v.colore} maxLength={20} placeholder="es. A2" onChange={(x) => aggiornaVoce(v.chiave, { colore: x.target.value })} />
                    </Campo>
                    {vedePrezzi && (
                      <Campo
                        etichetta="Prezzo (€)"
                        className="col-span-2"
                        aiuto={<NotaListino p={listino(v)} automatico={automatico(v)} onUsa={() => aggiornaVoce(v.chiave, { manuale: false })} />}
                      >
                        <CampoTesto
                          inputMode="decimal"
                          value={prezzoDi(v)}
                          placeholder="0,00"
                          onChange={(x) => aggiornaVoce(v.chiave, { prezzo: x.target.value, manuale: true })}
                          onBlur={() => {
                            const c = centesimi(v.prezzo)
                            if (!automatico(v) && c !== null) aggiornaVoce(v.chiave, { prezzo: testoPrezzo(c) })
                          }}
                          aria-invalid={tentato && centesimi(prezzoDi(v)) === null}
                          className="tabular w-40"
                        />
                      </Campo>
                    )}
                  </div>
                </div>
              )
            })}
            <datalist id="colori-lavorazione">{e.colori.map((c) => <option key={c} value={c} />)}</datalist>
            {voci.length < 30 && (
              <Pulsante variante="fantasma" icona={<Plus />} onClick={() => setVoci((vs) => [...vs, voceVuota()])} className="self-start">
                Aggiungi voce
              </Pulsante>
            )}
            {errore('voci') && (
              <p className="flex items-center gap-1.5 text-[0.84rem] text-danger" role="alert"><AlertCircle className="size-4" />{errore('voci')}</p>
            )}
          </fieldset>

          <fieldset>
            <legend className={legenda}>Materiale ricevuto dallo studio</legend>
            <div className="flex flex-wrap gap-1.5">
              {nomiMateriale.map((n) => {
                const scelto = materiale.some((m) => m.nome === n)
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={scelto}
                    onClick={() => (scelto ? setMateriale((ms) => ms.filter((m) => m.nome !== n)) : aggiungiMateriale(n))}
                    className={cx(
                      'h-8 rounded-full px-3 text-[0.86rem] font-medium ring-1 transition-colors ring-inset',
                      scelto ? 'bg-accent-soft text-accent-soft-fg ring-accent/50' : 'text-fg-2 ring-line-strong hover:bg-surface-2',
                    )}
                  >
                    {n}
                  </button>
                )
              })}
              <input
                value={altroMateriale}
                onChange={(x) => setAltroMateriale(x.target.value)}
                onKeyDown={(x) => {
                  if (x.key === 'Enter') {
                    x.preventDefault()
                    aggiungiMateriale(altroMateriale)
                  }
                }}
                onBlur={() => altroMateriale && aggiungiMateriale(altroMateriale)}
                maxLength={60}
                placeholder="Altro…"
                aria-label="Altro materiale ricevuto"
                className="h-8 w-32 rounded-full bg-transparent px-3 text-[0.86rem] text-fg ring-1 ring-line ring-inset outline-none placeholder:text-fg-3 focus:ring-accent"
              />
            </div>
            {materiale.length > 0 && (
              <div className="mt-2.5 flex flex-col gap-1">
                {materiale.map((m) => (
                  <label key={m.nome} className="flex items-center gap-2 text-[0.88rem] text-fg-2">
                    <input
                      type="checkbox"
                      checked={m.daRestituire}
                      onChange={(x) => setMateriale((ms) => ms.map((y) => (y.nome === m.nome ? { ...y, daRestituire: x.target.checked } : y)))}
                      className="size-4 accent-[var(--accent)]"
                    />
                    {m.nome}: da restituire allo studio
                  </label>
                ))}
              </div>
            )}
            {errore('materiale') && <p className="mt-1 text-[0.84rem] text-danger">{errore('materiale')}</p>}
          </fieldset>

          <Campo etichetta="Descrizione e indicazioni" errore={errore('descrizione')}>
            <AreaTesto value={descrizione} onChange={(x) => { setDescrizione(x.target.value); tocca('descrizione') }} maxLength={2000} placeholder="Indicazioni della comanda, richieste particolari…" />
          </Campo>
          <CampiModulo
            entita="lavorazione"
            categorie={voci.flatMap((v) => e?.tipologie.find((t) => t.id === v.tipologiaId)?.categoriaId ?? [])}
            valori={campi}
            onCambia={(id, v) => {
              setCampi((c) => ({ ...c, [id]: v }))
              tocca('campi')
            }}
            errore={errore('campi')}
          />
          {conNote ? (
            <Campo etichetta="Note interne" aiuto="Restano in laboratorio: non si stampano sul cedolino." errore={errore('note')}>
              <AreaTesto value={note} onChange={(x) => { setNote(x.target.value); tocca('note') }} maxLength={4000} className="min-h-16" />
            </Campo>
          ) : (
            <button type="button" onClick={() => setConNote(true)} className="self-start text-[0.86rem] font-medium text-fg-3 underline-offset-2 hover:text-fg hover:underline">
              + Aggiungi una nota interna
            </button>
          )}
          <ErroreGenerale testo={generale} />
        </div>
      </form>
    </Dialogo>
  )
}

/** Da dove viene il prezzo: "Dal listino: 150,00 € × 3"; se è scritto a mano, si può tornare al listino. */
function NotaListino({ p, automatico, onUsa }: { p: Proposta | null; automatico: boolean; onUsa: () => void }) {
  if (!p) return null
  const conto = `${prezzo(p.unitario)}${p.volte > 1 ? ` × ${p.volte}` : ''}`
  if (automatico) return <>{p.concordato ? 'Prezzo concordato con il cliente' : 'Dal listino'}: <span className="tabular">{conto}</span></>
  return (
    <>
      {p.concordato ? 'Concordato' : 'Listino'}: <span className="tabular">{conto}</span> ·{' '}
      <button type="button" onClick={onUsa} className="font-medium text-accent-soft-fg underline-offset-2 hover:underline">usa questo</button>
    </>
  )
}

function Quantita({ id, valore, onCambia }: { id?: string; valore: number; onCambia: (n: number) => void }) {
  const imposta = (n: number) => onCambia(Math.max(1, Math.min(99, n)))
  return (
    <div className="flex items-center gap-1.5">
      <PulsanteIcona etichetta="Uno in meno" variante="secondario" disabled={valore <= 1} onClick={() => imposta(valore - 1)}><Minus /></PulsanteIcona>
      <CampoTesto
        id={id}
        inputMode="numeric"
        value={valore}
        onChange={(x) => imposta(Number(x.target.value.replace(/\D/g, '').slice(-2)) || 1)}
        onFocus={(x) => x.target.select()}
        className="tabular w-16 text-center"
      />
      <PulsanteIcona etichetta="Uno in più" variante="secondario" disabled={valore >= 99} onClick={() => imposta(valore + 1)}><Plus /></PulsanteIcona>
    </div>
  )
}
