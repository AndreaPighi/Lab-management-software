import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { AlertCircle, Info, Plus, Trash2, UserCheck } from 'lucide-react'
import { addDays } from 'date-fns'
import { azioni, useStato } from '../../api/mock/store'
import { categorie, coloriVita, materiali, priorita, tipologie, vociMaterialeRicevuto } from '../../api/mock/dati-demo'
import { nomeContatto } from '../../api/selettori'
import type { MaterialeRicevuto, VoceLavorazione } from '../../api/types'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { AreaTesto, Campo, CampoTesto, Pulsante, PulsanteIcona, Segmenti, Selezione, Suggerimento } from '../../components/ui'
import { aISO, eLavorativo, oggi, traGiorni } from '../../lib/dates'
import { contiene, cx, prezzo } from '../../lib/format'
import { SchemaArcata } from './SchemaArcata'
import { usePermesso } from '../../lib/sessione'

export interface Precompilazione {
  clienteId?: string
  prescrittoreId?: string
  daRitiroId?: string
}

/** Le tipologie su arcata intera (protesi mobili, bite…) non richiedono la scelta degli elementi. */
export const usaElementi = (tipologiaId: string) => {
  const t = tipologie.find((x) => x.id === tipologiaId)
  if (!t) return true
  return ['cat-fissa', 'cat-impianti'].includes(t.categoriaId) && !['tp-toronto', 'tp-barra'].includes(t.id)
}

interface VoceBozza {
  chiave: number
  tipologiaId: string
  elementi: number[]
  arcata: 'superiore' | 'inferiore' | 'entrambe'
  materiale: string
  colore: string
  prezzo: string
}

let chiavi = 0
const voceVuota = (): VoceBozza => ({ chiave: ++chiavi, tipologiaId: '', elementi: [], arcata: 'superiore', materiale: '', colore: '', prezzo: '' })

const centesimi = (s: string) => {
  const n = Number(s.replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, ''))
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

function traGiorniLavorativi(n: number) {
  let d = oggi()
  let k = 0
  while (k < n) {
    d = addDays(d, 1)
    if (eLavorativo(d)) k++
  }
  return aISO(d)
}

export function NuovaLavorazione({ aperto, dati, onChiudi }: { aperto: boolean; dati?: Precompilazione; onChiudi: () => void }) {
  const vedePrezzi = usePermesso('prezzi')
  const s = useStato()
  const naviga = useNavigate()
  const avviso = useAvviso()

  const [clienteId, setClienteId] = useState('')
  const [prescrittoreId, setPrescrittoreId] = useState('')
  const [nome, setNome] = useState('')
  const [cognome, setCognome] = useState('')
  const [sesso, setSesso] = useState<'M' | 'F' | ''>('')
  const [eta, setEta] = useState('')
  const [pazienteEsistente, setPazienteEsistente] = useState<string | null>(null)
  const [ricevutaIl, setRicevutaIl] = useState(traGiorni(0))
  const [consegnaIl, setConsegnaIl] = useState('')
  const [consegnaOra, setConsegnaOra] = useState('')
  const [prioritaId, setPrioritaId] = useState('p-normale')
  const [voci, setVoci] = useState<VoceBozza[]>([voceVuota()])
  const [materiale, setMateriale] = useState<MaterialeRicevuto[]>([])
  const [descrizione, setDescrizione] = useState('')
  const [tentato, setTentato] = useState(false)

  useEffect(() => {
    if (!aperto) return
    setClienteId(dati?.clienteId ?? '')
    setPrescrittoreId(dati?.prescrittoreId ?? '')
    setNome('')
    setCognome('')
    setSesso('')
    setEta('')
    setPazienteEsistente(null)
    setRicevutaIl(traGiorni(0))
    setConsegnaIl('')
    setConsegnaOra('')
    setPrioritaId('p-normale')
    setVoci([voceVuota()])
    setMateriale([])
    setDescrizione('')
    setTentato(false)
  }, [aperto, dati])

  const cliente = s.clienti.find((c) => c.id === clienteId)
  const dentisti = s.contatti.filter((k) => k.clienteId === clienteId && k.ruolo === 'dentista')
  const prossimoCodice = `${oggi().getFullYear()}-${String(s.ultimoNumero + 1).padStart(4, '0')}`

  const omonimi = useMemo(() => {
    if (!clienteId || pazienteEsistente || (nome.trim().length < 2 && cognome.trim().length < 2)) return []
    return s.pazienti.filter(
      (p) =>
        p.clienteId === clienteId &&
        (!cognome.trim() || contiene(p.cognome, cognome)) &&
        (!nome.trim() || contiene(p.nome, nome)),
    )
  }, [s.pazienti, clienteId, nome, cognome, pazienteEsistente])

  const errori = {
    cliente: !clienteId ? 'Scegli il cliente.' : undefined,
    consegna: !consegnaIl ? 'Indica la data di consegna.' : consegnaIl < ricevutaIl ? 'La consegna non può precedere la ricezione.' : undefined,
    voci: voci.some((v) => !v.tipologiaId) ? 'Scegli la tipologia di ogni voce.' : undefined,
    eta: eta && (Number(eta) < 0 || Number(eta) > 120) ? 'Età non valida.' : undefined,
  }
  const valido = !Object.values(errori).some(Boolean)
  const totale = voci.reduce((t, v) => t + centesimi(v.prezzo), 0)

  const aggiornaVoce = (chiave: number, modifiche: Partial<VoceBozza>) =>
    setVoci((vs) => vs.map((v) => (v.chiave === chiave ? { ...v, ...modifiche } : v)))

  const salva = () => {
    setTentato(true)
    if (!valido) return
    let pazienteId = pazienteEsistente ?? undefined
    if (!pazienteId && (nome.trim() || cognome.trim())) {
      pazienteId = azioni.aggiungiPaziente({ clienteId, nome: nome.trim(), cognome: cognome.trim(), sesso: sesso || undefined }).id
    }
    const vociFinali: VoceLavorazione[] = voci.map((v, i) => ({
      id: `v-nuova-${Date.now()}-${i}`,
      tipologiaId: v.tipologiaId,
      elementi: usaElementi(v.tipologiaId) ? v.elementi : [],
      arcata: usaElementi(v.tipologiaId) ? undefined : v.arcata,
      materiale: v.materiale || undefined,
      colore: v.colore || undefined,
      quantita: usaElementi(v.tipologiaId) ? Math.max(1, v.elementi.length) : 1,
      prezzoCent: centesimi(v.prezzo),
    }))
    const nuova = azioni.aggiungiLavorazione({
      clienteId,
      prescrittoreId: prescrittoreId || undefined,
      pazienteId,
      etaPaziente: eta ? Number(eta) : undefined,
      ricevutaIl,
      consegnaIl,
      consegnaOra: consegnaOra || undefined,
      statoId: 's-ricevuta',
      prioritaId,
      descrizione: descrizione || undefined,
      voci: vociFinali,
      materiale,
      allegati: [],
    })
    if (dati?.daRitiroId) azioni.segnaRitiroRegistrato(dati.daRitiroId)
    onChiudi()
    avviso({ tipo: 'successo', testo: `Lavorazione ${nuova.codice} registrata` })
    naviga(`/lavorazioni/${nuova.id}`)
  }

  return (
    <Dialogo
      aperto={aperto}
      onChiudi={onChiudi}
      larghezza="max-w-[980px]"
      titolo="Nuova lavorazione"
      descrizione={`Verrà registrata con il codice ${prossimoCodice}`}
      piede={
        <>
          <span className="mr-auto text-[0.9rem] text-fg-2">
            {vedePrezzi && <>Totale <span className="tabular font-semibold text-fg">{prezzo(totale)}</span></>}
          </span>
          <Pulsante onClick={onChiudi}>Annulla</Pulsante>
          <Pulsante variante="primario" onClick={salva}>
            Registra lavorazione
          </Pulsante>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        {/* Colonna sinistra: chi e quando */}
        <div className="flex flex-col gap-5">
          <fieldset className="flex flex-col gap-3.5">
            <legend className="mb-2 text-[0.78rem] font-semibold tracking-wide text-fg-3 uppercase">Cliente e paziente</legend>
            <Campo etichetta="Cliente" obbligatorio errore={tentato ? errori.cliente : undefined} htmlFor="nl-cliente">
              <Selezione id="nl-cliente" value={clienteId} onChange={(e) => { setClienteId(e.target.value); setPrescrittoreId(''); setPazienteEsistente(null) }}>
                <option value="">Scegli lo studio o il privato…</option>
                {s.clienti.filter((c) => c.stato === 'attivo').map((c) => (
                  <option key={c.id} value={c.id}>{c.nome} – {c.citta}</option>
                ))}
              </Selezione>
            </Campo>
            {cliente?.daRicordare && (
              <Suggerimento icona={<Info />}>
                <span className="font-semibold">Da ricordare: </span>
                {cliente.daRicordare}
              </Suggerimento>
            )}
            {cliente?.tipo === 'studio' && (
              <Campo etichetta="Dentista che ha prescritto" htmlFor="nl-dentista" aiuto="Serve per il riepilogo mensile per dentista.">
                <Selezione id="nl-dentista" value={prescrittoreId} onChange={(e) => setPrescrittoreId(e.target.value)}>
                  <option value="">Scegli il dentista…</option>
                  {dentisti.map((k) => (
                    <option key={k.id} value={k.id}>{nomeContatto(k)}</option>
                  ))}
                </Selezione>
              </Campo>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Campo etichetta="Nome paziente" htmlFor="nl-nome">
                <CampoTesto id="nl-nome" value={nome} onChange={(e) => { setNome(e.target.value); setPazienteEsistente(null) }} autoComplete="off" />
              </Campo>
              <Campo etichetta="Cognome paziente" htmlFor="nl-cognome">
                <CampoTesto id="nl-cognome" value={cognome} onChange={(e) => { setCognome(e.target.value); setPazienteEsistente(null) }} autoComplete="off" />
              </Campo>
            </div>
            {omonimi.length > 0 && (
              <div className="rounded-lg border border-line bg-surface-2 p-2">
                <p className="px-1.5 pb-1 text-[0.8rem] text-fg-3">Paziente già presente in questo studio:</p>
                {omonimi.slice(0, 3).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => { setNome(p.nome); setCognome(p.cognome); setSesso(p.sesso ?? ''); setPazienteEsistente(p.id) }}
                    className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-[0.9rem] text-fg hover:bg-surface-3"
                  >
                    <UserCheck className="size-4 text-accent" />
                    {p.nome} {p.cognome}
                    <span className="ml-auto text-[0.8rem] text-fg-3">{s.lavorazioni.filter((l) => l.pazienteId === p.id).length} lavorazioni · Usa questo</span>
                  </button>
                ))}
              </div>
            )}
            {pazienteEsistente && (
              <p className="flex items-center gap-1.5 text-[0.84rem] text-accent-soft-fg"><UserCheck className="size-4" /> Collegata al paziente già esistente</p>
            )}
            <div className="grid grid-cols-[auto_1fr] items-end gap-3">
              <Campo etichetta="Sesso">
                <Segmenti nome="Sesso" valore={sesso} onCambia={setSesso} opzioni={[{ valore: 'M', etichetta: 'M' }, { valore: 'F', etichetta: 'F' }, { valore: '', etichetta: '—', titolo: 'Non indicato' }]} />
              </Campo>
              <Campo etichetta="Età" htmlFor="nl-eta" errore={tentato ? errori.eta : undefined}>
                <CampoTesto id="nl-eta" inputMode="numeric" value={eta} onChange={(e) => setEta(e.target.value.replace(/\D/g, '').slice(0, 3))} className="max-w-24" />
              </Campo>
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-3.5">
            <legend className="mb-2 text-[0.78rem] font-semibold tracking-wide text-fg-3 uppercase">Date e priorità</legend>
            <div className="grid grid-cols-2 gap-3">
              <Campo etichetta="Ricevuta il" htmlFor="nl-ricevuta">
                <CampoTesto id="nl-ricevuta" type="date" value={ricevutaIl} onChange={(e) => setRicevutaIl(e.target.value)} />
              </Campo>
              <Campo etichetta="Consegna entro il" obbligatorio htmlFor="nl-consegna" errore={tentato ? errori.consegna : undefined}>
                <CampoTesto id="nl-consegna" type="date" value={consegnaIl} min={ricevutaIl} onChange={(e) => setConsegnaIl(e.target.value)} />
              </Campo>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[0.8rem] text-fg-3">Rapido:</span>
              {[3, 5, 7, 10].map((n) => (
                <button key={n} type="button" onClick={() => setConsegnaIl(traGiorniLavorativi(n))} className="rounded-md bg-surface-3 px-2 py-1 text-[0.8rem] font-medium text-fg-2 hover:bg-accent-soft hover:text-accent-soft-fg">
                  +{n} gg lav.
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Campo etichetta="Entro le ore" htmlFor="nl-ora" aiuto="Facoltativo">
                <CampoTesto id="nl-ora" type="time" value={consegnaOra} onChange={(e) => setConsegnaOra(e.target.value)} />
              </Campo>
              <Campo etichetta="Priorità">
                <Segmenti nome="Priorità" valore={prioritaId} onCambia={setPrioritaId} opzioni={priorita.map((p) => ({ valore: p.id, etichetta: p.nome }))} taglia="sm" />
              </Campo>
            </div>
          </fieldset>
        </div>

        {/* Colonna destra: cosa */}
        <div className="flex flex-col gap-5">
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-[0.78rem] font-semibold tracking-wide text-fg-3 uppercase">Lavoro da eseguire</legend>
            {voci.map((v, i) => (
              <div key={v.chiave} className="rounded-xl border border-line p-3.5">
                <div className="mb-3 flex items-center gap-2">
                  <span className="text-[0.84rem] font-semibold text-fg">Voce {i + 1}</span>
                  <span className="flex-1" />
                  {voci.length > 1 && (
                    <PulsanteIcona etichetta={`Elimina voce ${i + 1}`} className="size-8" onClick={() => setVoci((vs) => vs.filter((x) => x.chiave !== v.chiave))}>
                      <Trash2 />
                    </PulsanteIcona>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Campo etichetta="Tipologia" obbligatorio className="col-span-2" htmlFor={`nl-tipo-${v.chiave}`}>
                    <Selezione
                      id={`nl-tipo-${v.chiave}`}
                      value={v.tipologiaId}
                      onChange={(e) => aggiornaVoce(v.chiave, { tipologiaId: e.target.value })}
                      className={cx(tentato && !v.tipologiaId && 'border-danger')}
                    >
                      <option value="">Scegli…</option>
                      {categorie.map((c) => (
                        <optgroup key={c.id} label={c.nome}>
                          {tipologie.filter((t) => t.categoriaId === c.id).map((t) => (
                            <option key={t.id} value={t.id}>{t.nome}</option>
                          ))}
                        </optgroup>
                      ))}
                    </Selezione>
                  </Campo>
                  {v.tipologiaId && usaElementi(v.tipologiaId) ? (
                    <div className="col-span-2">
                      <p className="mb-1.5 text-[0.84rem] font-medium text-fg-2">
                        Elementi {v.elementi.length > 0 && <span className="text-fg-3">· {v.elementi.length} selezionati</span>}
                      </p>
                      <SchemaArcata selezionati={v.elementi} onCambia={(el) => aggiornaVoce(v.chiave, { elementi: el })} />
                      <p className="mt-1.5 text-[0.78rem] text-fg-3">Maiusc + clic per selezionare più elementi consecutivi (ponti).</p>
                    </div>
                  ) : v.tipologiaId ? (
                    <Campo etichetta="Arcata" className="col-span-2">
                      <Segmenti nome="Arcata" valore={v.arcata} onCambia={(a) => aggiornaVoce(v.chiave, { arcata: a })} opzioni={[{ valore: 'superiore', etichetta: 'Superiore' }, { valore: 'inferiore', etichetta: 'Inferiore' }, { valore: 'entrambe', etichetta: 'Entrambe' }]} />
                    </Campo>
                  ) : null}
                  <Campo etichetta="Materiale" htmlFor={`nl-mat-${v.chiave}`}>
                    <Selezione id={`nl-mat-${v.chiave}`} value={v.materiale} onChange={(e) => aggiornaVoce(v.chiave, { materiale: e.target.value })}>
                      <option value="">—</option>
                      {materiali.map((m) => <option key={m}>{m}</option>)}
                    </Selezione>
                  </Campo>
                  <Campo etichetta="Colore" htmlFor={`nl-col-${v.chiave}`}>
                    <CampoTesto id={`nl-col-${v.chiave}`} list="colori-vita" value={v.colore} placeholder="es. A2" onChange={(e) => aggiornaVoce(v.chiave, { colore: e.target.value })} />
                  </Campo>
                  {vedePrezzi && (
                    <Campo etichetta="Prezzo (€)" htmlFor={`nl-prezzo-${v.chiave}`}>
                      <CampoTesto id={`nl-prezzo-${v.chiave}`} inputMode="decimal" value={v.prezzo} placeholder="0,00" onChange={(e) => aggiornaVoce(v.chiave, { prezzo: e.target.value })} className="tabular" />
                    </Campo>
                  )}
                </div>
              </div>
            ))}
            <datalist id="colori-vita">{coloriVita.map((c) => <option key={c} value={c} />)}</datalist>
            <Pulsante variante="fantasma" icona={<Plus />} onClick={() => setVoci((vs) => [...vs, voceVuota()])} className="self-start">
              Aggiungi voce
            </Pulsante>
            {tentato && errori.voci && <p className="flex items-center gap-1.5 text-[0.84rem] text-danger"><AlertCircle className="size-4" />{errori.voci}</p>}
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-[0.78rem] font-semibold tracking-wide text-fg-3 uppercase">Materiale ricevuto dallo studio</legend>
            <div className="flex flex-wrap gap-1.5">
              {vociMaterialeRicevuto.map((m) => {
                const sel = materiale.find((x) => x.voce === m)
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={!!sel}
                    onClick={() => setMateriale((ms) => (sel ? ms.filter((x) => x.voce !== m) : [...ms, { voce: m, daRestituire: m === 'Modello' || m === 'Protesi esistente' }]))}
                    className={cx(
                      'h-8 rounded-full px-3 text-[0.86rem] font-medium ring-1 transition-colors ring-inset',
                      sel ? 'bg-accent-soft text-accent-soft-fg ring-accent/50' : 'text-fg-2 ring-line-strong hover:bg-surface-2',
                    )}
                  >
                    {m}
                  </button>
                )
              })}
            </div>
            {materiale.length > 0 && (
              <div className="mt-2.5 flex flex-col gap-1">
                {materiale.map((m) => (
                  <label key={m.voce} className="flex items-center gap-2 text-[0.88rem] text-fg-2">
                    <input
                      type="checkbox"
                      checked={m.daRestituire}
                      onChange={(e) => setMateriale((ms) => ms.map((x) => (x.voce === m.voce ? { ...x, daRestituire: e.target.checked } : x)))}
                      className="size-4 accent-[var(--accent)]"
                    />
                    {m.voce}: da restituire allo studio
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <Campo etichetta="Descrizione e note" htmlFor="nl-descrizione">
            <AreaTesto id="nl-descrizione" value={descrizione} onChange={(e) => setDescrizione(e.target.value)} placeholder="Indicazioni della comanda, richieste particolari…" />
          </Campo>
        </div>
      </div>
    </Dialogo>
  )
}
