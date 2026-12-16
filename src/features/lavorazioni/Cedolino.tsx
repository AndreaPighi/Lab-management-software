import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Printer } from 'lucide-react'
import type { Lavorazione } from '../../api/types'
import type { Stato } from '../../api/mock/store'
import { laboratorio } from '../../api/mock/dati-demo'
import { clienteDi, contattoDi, formattaElementi, nomeContatto, nomePaziente, tipologiaPerId, totaleLavorazione } from '../../api/selettori'
import { Dialogo } from '../../components/dialogo'
import { Interruttore, Pulsante } from '../../components/ui'
import { Logo } from '../../components/marchio'
import { dataBreve } from '../../lib/dates'
import { cx, prezzo } from '../../lib/format'
import { usePermesso } from '../../lib/sessione'

/**
 * Cedolino di consegna: accompagna il lavoro consegnato allo studio.
 * È sempre su "carta bianca", anche con il tema scuro, ed è pensato per il formato A5.
 */
export function Cedolino({ s, l, conPrezzi }: { s: Stato; l: Lavorazione; conPrezzi: boolean }) {
  const cliente = clienteDi(s, l.clienteId)
  const dentista = contattoDi(s, l.prescrittoreId)
  const recapito = [laboratorio.indirizzo, laboratorio.telefono, laboratorio.partitaIva && `P. IVA ${laboratorio.partitaIva}`].filter(Boolean).join(' · ')
  const dati: [string, string][] = [
    ['Studio', cliente?.nome ?? '—'],
    ['Dentista', nomeContatto(dentista) || '—'],
    ['Paziente', nomePaziente(s, l.pazienteId) || '—'],
    ['Ricevuta il', dataBreve(l.ricevutaIl)],
  ]
  return (
    <article className="carta cedolino mx-auto flex w-full max-w-[560px] flex-col bg-white p-8 text-[#12161c] shadow-[0_1px_3px_rgb(0_0_0/0.08),0_12px_32px_-12px_rgb(0_0_0/0.25)]">
      <header className="flex items-start justify-between gap-4 border-b-2 border-[#0b4f55] pb-4">
        <div className="flex items-center gap-3">
          <Logo className="size-12" />
          <div className="leading-tight">
            <p className="text-[0.74rem] font-medium text-[#4f5866]">Laboratorio Odontotecnico</p>
            <p className="text-[1.35rem] font-bold tracking-[-0.02em] text-[#0b4f55]">{laboratorio.nomeBreve}</p>
            <p className="mt-0.5 text-[0.72rem] text-[#687180]">{recapito || 'Indirizzo e recapiti: da completare in Impostazioni → Dati del laboratorio'}</p>
          </div>
        </div>
        <div className="shrink-0 text-right whitespace-nowrap">
          <p className="text-[0.74rem] font-semibold text-[#4f5866]">Cedolino di consegna</p>
          <p className="tabular text-[1.15rem] font-bold">N. {l.codice}</p>
          <p className="tabular text-[0.8rem] text-[#4f5866]">Consegna {dataBreve(l.consegnaIl)}</p>
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 py-4 text-[0.84rem]">
        {dati.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-[0.72rem] text-[#687180]">{k}</dt>
            <dd className="truncate font-semibold">{v}</dd>
          </div>
        ))}
      </dl>

      <table className="w-full text-left text-[0.84rem]">
        <thead>
          <tr className="border-y border-[#d0d5dc] text-[0.72rem] text-[#4f5866]">
            <th className="py-1.5 pr-2 font-semibold">Lavorazione</th>
            <th className="py-1.5 pr-2 font-semibold">Elementi</th>
            <th className="py-1.5 pr-2 font-semibold">Materiale e colore</th>
            {conPrezzi && <th className="py-1.5 text-right font-semibold">Importo</th>}
          </tr>
        </thead>
        <tbody>
          {l.voci.map((v) => (
            <tr key={v.id} className="border-b border-[#e3e6eb] align-top">
              <td className="py-2 pr-2 font-medium">
                {tipologiaPerId(v.tipologiaId).nome}
                {v.quantita > 1 && <span className="text-[#687180]"> × {v.quantita}</span>}
              </td>
              <td className="tabular py-2 pr-2">{v.elementi.length ? formattaElementi(v.elementi) : v.arcata ? `Arcata ${v.arcata}` : '—'}</td>
              <td className="py-2 pr-2">{[v.materiale, v.colore].filter(Boolean).join(' · ') || '—'}</td>
              {conPrezzi && <td className="tabular py-2 text-right">{prezzo(v.prezzoCent)}</td>}
            </tr>
          ))}
        </tbody>
      </table>

      {conPrezzi && (
        <div className="mt-3 flex items-baseline justify-end gap-4">
          <span className="text-[0.8rem] text-[#4f5866]">Totale</span>
          <span className="tabular text-[1.3rem] font-bold text-[#0b4f55]">{prezzo(totaleLavorazione(l))}</span>
        </div>
      )}

      <footer className="mt-8 grid grid-cols-2 gap-8 text-[0.72rem] text-[#687180]">
        <p>{l.rifacimentoDi ? 'Rifacimento' : 'Grazie per la fiducia.'}</p>
        <p className="border-t border-[#d0d5dc] pt-1 text-center">Firma per ricevuta</p>
      </footer>
    </article>
  )
}

/** Anteprima di uno o più cedolini, con stampa (un cedolino per pagina A5). */
export function AnteprimaCedolini({ aperto, onChiudi, s, lavorazioni }: { aperto: boolean; onChiudi: () => void; s: Stato; lavorazioni: Lavorazione[] }) {
  const puoPrezzi = usePermesso('prezzi')
  const [conPrezzi, setConPrezzi] = useState(true)
  const prezziVisibili = puoPrezzi && conPrezzi
  const n = lavorazioni.length
  return (
    <>
      <Dialogo
        aperto={aperto}
        onChiudi={onChiudi}
        larghezza="max-w-[680px]"
        titolo={n === 1 ? `Cedolino ${lavorazioni[0].codice}` : `${n} cedolini di consegna`}
        descrizione="Anteprima di stampa · formato A5, un cedolino per pagina"
        piede={
          <>
            <label className={cx('mr-auto flex items-center gap-2.5 text-[0.9rem] text-fg', !puoPrezzi && 'opacity-50')}>
              <Interruttore attivo={prezziVisibili} onCambia={setConPrezzi} etichetta="Mostra i prezzi sul cedolino" />
              Mostra i prezzi
            </label>
            <Pulsante variante="fantasma" onClick={onChiudi}>Chiudi</Pulsante>
            <Pulsante variante="primario" icona={<Printer />} onClick={() => window.print()} disabled={!n}>
              Stampa
            </Pulsante>
          </>
        }
      >
        <div className="-mx-5 -my-4 flex flex-col gap-6 bg-surface-3 px-5 py-6">
          {lavorazioni.map((l) => (
            <Cedolino key={l.id} s={s} l={l} conPrezzi={prezziVisibili} />
          ))}
        </div>
      </Dialogo>
      {aperto &&
        createPortal(
          <div className="area-stampa">
            {lavorazioni.map((l) => (
              <Cedolino key={l.id} s={s} l={l} conPrezzi={prezziVisibili} />
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}
