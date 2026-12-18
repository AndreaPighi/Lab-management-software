/**
 * Campi personalizzati (Impostazioni → Campi personalizzati): le definizioni si caricano una volta
 * e si ricaricano quando cambiano. Qui anche i pezzi per compilarli nelle finestre e mostrarli nelle schede.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { api, type CampoApi, type EntitaCampo } from '../api/desktop'
import type { Id } from '../api/types'
import { Campo, CampoTesto, Segmenti, Selezione } from '../components/ui'
import { dataBreve } from '../lib/dates'

let valore: CampoApi[] | null = null
let inCorso: Promise<void> | null = null
const ascoltatori = new Set<() => void>()

export function ricaricaCampi() {
  inCorso = api
    .campiPersonalizzati()
    .then((v) => {
      valore = v
      ascoltatori.forEach((a) => a())
    })
    .catch((e) => {
      inCorso = null
      console.error('campi personalizzati non caricati', e)
    })
  return inCorso
}

/** Null finché le definizioni non sono arrivate. */
export function useCampi() {
  useEffect(() => {
    if (!valore && !inCorso) void ricaricaCampi()
  }, [])
  return useSyncExternalStore(
    (cb) => {
      ascoltatori.add(cb)
      return () => ascoltatori.delete(cb)
    },
    () => valore,
  )
}

/** I campi attivi da compilare: per le lavorazioni, quelli di tutte le categorie o di una delle categorie indicate. */
export function campiDaCompilare(campi: CampoApi[], entita: EntitaCampo, categorie: Id[] = []) {
  return campi.filter((c) => c.entita === entita && c.attivo && (c.categorie.length === 0 || c.categorie.some((x) => categorie.includes(x))))
}

const NUMERO = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 4 })

export function valoreLeggibile(c: CampoApi, v: string) {
  switch (c.tipo) {
    case 'data':
      return dataBreve(v)
    case 'siNo':
      return v === '1' ? 'Sì' : 'No'
    case 'numero':
      return Number.isFinite(Number(v)) ? NUMERO.format(Number(v)) : v
    default:
      return v
  }
}

/** I campi da compilare in una finestra di modifica. Non mostra niente se non ce ne sono. */
export function CampiModulo({
  entita,
  categorie,
  valori,
  onCambia,
  errore,
}: {
  entita: EntitaCampo
  categorie?: Id[]
  valori: Record<Id, string>
  onCambia: (id: Id, valore: string) => void
  errore?: string
}) {
  const campi = useCampi()
  const visibili = campiDaCompilare(campi ?? [], entita, categorie)
  if (visibili.length === 0) return null
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-[0.84rem] font-medium text-fg-2">Altre informazioni</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {visibili.map((c) => {
          const v = valori[c.id] ?? ''
          return (
            <Campo key={c.id} etichetta={c.nome}>
              {c.tipo === 'scelta' ? (
                <Selezione value={v} onChange={(e) => onCambia(c.id, e.target.value)}>
                  <option value="">—</option>
                  {[...c.opzioni, ...(v && !c.opzioni.includes(v) ? [v] : [])].map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </Selezione>
              ) : c.tipo === 'siNo' ? (
                <div>
                  <Segmenti
                    nome={c.nome}
                    taglia="sm"
                    valore={v === '1' ? 'si' : v === '0' ? 'no' : 'vuoto'}
                    onCambia={(x) => onCambia(c.id, x === 'si' ? '1' : x === 'no' ? '0' : '')}
                    opzioni={[
                      { valore: 'si', etichetta: 'Sì' },
                      { valore: 'no', etichetta: 'No' },
                      { valore: 'vuoto', etichetta: '—' },
                    ]}
                  />
                </div>
              ) : (
                <CampoTesto
                  type={c.tipo === 'data' ? 'date' : 'text'}
                  inputMode={c.tipo === 'numero' ? 'decimal' : undefined}
                  value={c.tipo === 'numero' ? v.replace('.', ',') : v}
                  onChange={(e) => onCambia(c.id, e.target.value)}
                  maxLength={c.tipo === 'testo' ? 500 : 30}
                />
              )}
            </Campo>
          )
        })}
      </div>
      {errore && <p className="text-[0.84rem] text-danger" role="alert">{errore}</p>}
    </fieldset>
  )
}

/** I valori compilati, da mostrare in una scheda (anche quelli dei campi disattivati). */
export function CampiScheda({ entita, valori, className }: { entita: EntitaCampo; valori: Record<Id, string>; className?: string }) {
  const campi = useCampi()
  const righe = (campi ?? []).filter((c) => c.entita === entita && valori[c.id])
  if (righe.length === 0) return null
  return (
    <dl className={className ?? 'grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[0.9rem]'}>
      {righe.map((c) => (
        <div key={c.id} className="contents">
          <dt className="text-fg-3">{c.nome}</dt>
          <dd className="text-fg">{valoreLeggibile(c, valori[c.id])}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Solo i valori cambiati rispetto a quelli salvati, da inviare con il salvataggio (i numeri con il punto). */
export function valoriCambiati(campi: CampoApi[] | null, prima: Record<Id, string>, dopo: Record<Id, string>) {
  const fuori: Record<Id, string> = {}
  for (const [id, v] of Object.entries(dopo)) {
    const c = campi?.find((x) => x.id === id)
    const normale = c?.tipo === 'numero' ? v.replace(/\s/g, '').replace(',', '.') : v
    if (normale.trim() !== (prima[id] ?? '')) fuori[id] = normale
  }
  return fuori
}
