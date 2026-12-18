/**
 * Impostazioni → Campi personalizzati: informazioni in più da annotare sulle lavorazioni o sui clienti.
 * Un campo con dei valori non si elimina e non cambia tipo: si disattiva.
 */
import { useEffect, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, Info, Loader2, Pencil, Plus } from 'lucide-react'
import { api, messaggioErrore, type CampoApi, type DatiCampo, type EntitaCampo, type TipoCampo } from '../../api/desktop'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { AreaTesto, Campo, CampoTesto, Interruttore, Pulsante, PulsanteIcona, Scheda, Selezione, Suggerimento } from '../../components/ui'
import { cx, plurale } from '../../lib/format'
import { ricaricaCampi, useCampi } from '../campi'
import { PulsanteConferma } from '../clienti/dialoghi'
import { ErroreGenerale } from '../errori'
import { useElenchi } from '../lavorazioni/elenchi'

const NOMI_TIPO: Record<TipoCampo, string> = {
  testo: 'Testo',
  numero: 'Numero',
  data: 'Data',
  siNo: 'Sì o no',
  scelta: 'Scelta da un elenco',
}

export function CampiDesktop() {
  const campi = useCampi()
  const [apri, setApri] = useState<{ entita: EntitaCampo; campo: CampoApi | null } | null>(null)
  // «Usato» cambia quando si compilano lavorazioni e clienti: all'apertura si ricarica.
  useEffect(() => {
    void ricaricaCampi()
  }, [])
  return (
    <>
      <div className="mb-5">
        <h2 className="text-[1.2rem] font-semibold text-fg">Campi personalizzati</h2>
        <p className="mt-1 max-w-2xl text-fg-2">
          Informazioni in più che il laboratorio vuole annotare, per esempio il numero d’ordine dello studio o il tipo di ritenzione di una corona su impianto. Compaiono nelle finestre di modifica e nelle schede.
        </p>
      </div>
      {!campi ? (
        <p className="py-6 text-fg-3">Caricamento…</p>
      ) : (
        <div className="flex flex-col gap-5">
          <ElencoCampi entita="lavorazione" titolo="Lavorazioni" campi={campi} onApri={(campo) => setApri({ entita: 'lavorazione', campo })} />
          <ElencoCampi entita="cliente" titolo="Clienti" campi={campi} onApri={(campo) => setApri({ entita: 'cliente', campo })} />
          <Suggerimento tono="blue" icona={<Info />}>
            Un campo che ha già dei valori non si elimina e non cambia tipo: si disattiva, e i valori restano visibili nelle schede.
          </Suggerimento>
        </div>
      )}
      {apri && <DialogoCampo entita={apri.entita} campo={apri.campo} onChiudi={() => setApri(null)} />}
    </>
  )
}

function ElencoCampi({ entita, titolo, campi, onApri }: { entita: EntitaCampo; titolo: string; campi: CampoApi[]; onApri: (c: CampoApi | null) => void }) {
  const avviso = useAvviso()
  const e = useElenchi()
  const voci = campi.filter((c) => c.entita === entita)
  const [spostando, setSpostando] = useState(false)

  const sposta = async (i: number, verso: -1 | 1) => {
    const ids = voci.map((c) => c.id)
    ;[ids[i], ids[i + verso]] = [ids[i + verso], ids[i]]
    setSpostando(true)
    try {
      await api.riordinaCampi(ids)
      await ricaricaCampi()
    } catch (err) {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
    } finally {
      setSpostando(false)
    }
  }

  const categorie = (c: CampoApi) =>
    c.categorie.length === 0 ? '' : `solo ${c.categorie.map((id) => e?.categorie.find((x) => x.id === id)?.nome ?? '?').join(', ')}`

  return (
    <Scheda titolo={titolo} corpo="p-0" azioni={<Pulsante taglia="sm" variante="fantasma" icona={<Plus />} onClick={() => onApri(null)}>Aggiungi campo</Pulsante>}>
      {voci.length === 0 && <p className="px-4 py-3 text-[0.9rem] text-fg-3">Nessun campo.</p>}
      <ul>
        {voci.map((c, i) => (
          <li key={c.id} className="group flex min-h-11 items-center gap-3 border-b border-line px-4 py-1.5 last:border-0">
            <button type="button" onClick={() => onApri(c)} className={cx('min-w-0 truncate text-left text-[0.93rem] hover:underline', c.attivo ? 'text-fg' : 'text-fg-3')}>
              {c.nome}
            </button>
            {!c.attivo && <span className="shrink-0 rounded-full bg-surface-3 px-2 py-0.5 text-[0.75rem] text-fg-3">disattivato</span>}
            <span className="min-w-0 truncate text-[0.82rem] text-fg-3">
              {[NOMI_TIPO[c.tipo], categorie(c)].filter(Boolean).join(' · ')}
            </span>
            <span className="flex-1" />
            {c.usato > 0 && (
              <span className="shrink-0 text-[0.82rem] text-fg-3 tabular">
                {entita === 'lavorazione' ? plurale(c.usato, 'lavorazione', 'lavorazioni') : plurale(c.usato, 'cliente', 'clienti')}
              </span>
            )}
            <span className="flex shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
              <PulsanteIcona etichetta={`Sposta su: ${c.nome}`} className="size-7 disabled:opacity-30" disabled={i === 0 || spostando} onClick={() => sposta(i, -1)}>
                <ArrowUp />
              </PulsanteIcona>
              <PulsanteIcona etichetta={`Sposta giù: ${c.nome}`} className="size-7 disabled:opacity-30" disabled={i === voci.length - 1 || spostando} onClick={() => sposta(i, 1)}>
                <ArrowDown />
              </PulsanteIcona>
            </span>
            <PulsanteIcona etichetta={`Modifica: ${c.nome}`} className="size-7 shrink-0" onClick={() => onApri(c)}>
              <Pencil />
            </PulsanteIcona>
          </li>
        ))}
      </ul>
    </Scheda>
  )
}

function DialogoCampo({ entita, campo, onChiudi }: { entita: EntitaCampo; campo: CampoApi | null; onChiudi: () => void }) {
  const avviso = useAvviso()
  const e = useElenchi()
  const [dati, setDati] = useState<DatiCampo>({
    entita,
    nome: campo?.nome ?? '',
    tipo: campo?.tipo ?? 'testo',
    opzioni: campo?.opzioni ?? [],
    categorie: campo?.categorie ?? [],
    attivo: campo?.attivo ?? true,
  })
  const [scelte, setScelte] = useState((campo?.opzioni ?? []).join('\n'))
  const [errore, setErrore] = useState('')
  const [invio, setInvio] = useState(false)
  const usato = (campo?.usato ?? 0) > 0
  const cambia = <K extends keyof DatiCampo>(k: K, v: DatiCampo[K]) => {
    setDati((d) => ({ ...d, [k]: v }))
    setErrore('')
  }

  const salva = async (ev: FormEvent) => {
    ev.preventDefault()
    setInvio(true)
    try {
      await api.salvaCampo(campo?.id ?? null, { ...dati, opzioni: scelte.split('\n') })
      await ricaricaCampi()
      avviso({ tipo: 'successo', testo: campo ? 'Campo salvato' : `Campo aggiunto: ${dati.nome.trim()}` })
      onChiudi()
    } catch (err) {
      setErrore(messaggioErrore(err))
    } finally {
      setInvio(false)
    }
  }

  const elimina = async () => {
    if (!campo) return
    setInvio(true)
    try {
      await api.eliminaCampo(campo.id)
      await ricaricaCampi()
      avviso({ tipo: 'successo', testo: `Campo eliminato: ${campo.nome}` })
      onChiudi()
    } catch (err) {
      setErrore(messaggioErrore(err))
      setInvio(false)
    }
  }

  const categorieAttive = e?.categorie ?? []
  const perCategoria = (id: string, aggiungi: boolean) =>
    cambia('categorie', aggiungi ? [...dati.categorie, id] : dati.categorie.filter((x) => x !== id))

  return (
    <Dialogo
      aperto
      onChiudi={onChiudi}
      titolo={campo ? 'Modifica il campo' : entita === 'lavorazione' ? 'Nuovo campo delle lavorazioni' : 'Nuovo campo dei clienti'}
      piede={
        <div className="flex w-full items-center gap-2">
          {campo && !usato && <PulsanteConferma onConferma={elimina} disabled={invio}>Elimina</PulsanteConferma>}
          <span className="flex-1" />
          <Pulsante variante="fantasma" onClick={onChiudi} disabled={invio}>Annulla</Pulsante>
          <Pulsante type="submit" form="dialogo-campo" variante="primario" disabled={invio || !dati.nome.trim()} icona={invio ? <Loader2 className="animate-spin" /> : undefined}>
            Salva
          </Pulsante>
        </div>
      }
    >
      <form id="dialogo-campo" onSubmit={salva} className="flex flex-col gap-4">
        <Campo etichetta="Nome" obbligatorio>
          <CampoTesto value={dati.nome} onChange={(x) => cambia('nome', x.target.value)} maxLength={40} placeholder={entita === 'lavorazione' ? 'es. Numero d’ordine dello studio' : 'es. Codice destinatario'} />
        </Campo>
        <Campo etichetta="Tipo" aiuto={usato ? 'Il campo ha già dei valori: il tipo non cambia più.' : undefined}>
          <Selezione value={dati.tipo} disabled={usato} onChange={(x) => cambia('tipo', x.target.value as TipoCampo)}>
            {(Object.keys(NOMI_TIPO) as TipoCampo[]).map((t) => <option key={t} value={t}>{NOMI_TIPO[t]}</option>)}
          </Selezione>
        </Campo>
        {dati.tipo === 'scelta' && (
          <Campo etichetta="Scelte" aiuto="Una per riga, almeno due.">
            <AreaTesto value={scelte} onChange={(x) => { setScelte(x.target.value); setErrore('') }} rows={4} placeholder={'Avvitata\nCementata'} />
          </Campo>
        )}
        {entita === 'lavorazione' && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-[0.84rem] font-medium text-fg-2">Per quali lavorazioni</legend>
            <label className="flex items-center gap-3">
              <Interruttore attivo={dati.categorie.length === 0} onCambia={(v) => cambia('categorie', v ? [] : categorieAttive.slice(0, 1).map((c) => c.id))} etichetta="Tutte le lavorazioni" />
              <span className="text-fg">Tutte le lavorazioni</span>
            </label>
            {dati.categorie.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pl-1">
                {categorieAttive.map((c) => {
                  const scelta = dati.categorie.includes(c.id)
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={scelta}
                      onClick={() => perCategoria(c.id, !scelta)}
                      className={cx(
                        'rounded-full px-3 py-1 text-[0.86rem] ring-1 transition-colors ring-inset',
                        scelta ? 'bg-accent-soft font-medium text-accent-soft-fg ring-accent/40' : 'text-fg-2 ring-line hover:bg-surface-3',
                      )}
                    >
                      {c.nome}
                    </button>
                  )
                })}
              </div>
            )}
          </fieldset>
        )}
        {campo && (
          <div className="flex flex-col gap-1">
            <label className="flex items-center gap-3">
              <Interruttore attivo={dati.attivo} onCambia={(v) => cambia('attivo', v)} etichetta="Attivo" />
              <span className="text-fg">Attivo</span>
            </label>
            <p className="text-[0.8rem] text-fg-3">Un campo disattivato non si compila più, ma i valori già inseriti restano visibili.</p>
          </div>
        )}
        {campo && usato && (
          <p className="flex items-start gap-2 text-[0.84rem] text-fg-3">
            <Info className="mt-0.5 size-4 shrink-0" />
            Ha già dei valori: non si può eliminare, ma si può disattivare.
          </p>
        )}
        <ErroreGenerale testo={errore} />
      </form>
    </Dialogo>
  )
}
