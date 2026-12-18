import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Printer } from 'lucide-react'
import type { ClienteApi, ContattoApi, ElenchiApi, Laboratorio, LavorazioneApi, PazienteApi } from '../../api/desktop'
import { Dialogo } from '../../components/dialogo'
import { Logo } from '../../components/marchio'
import { Interruttore, Pulsante } from '../../components/ui'
import { dataBreve } from '../../lib/dates'
import { cx, prezzo } from '../../lib/format'
import { usePermesso } from '../../lib/sessione'
import { doveVoce, nomeCompleto, nomeTipologia } from './elenchi'

export interface DatiCedolino {
  lab: Laboratorio
  e: ElenchiApi
  l: LavorazioneApi
  cliente: ClienteApi
  dentista: ContattoApi | null
  paziente: PazienteApi | null
  /** Codice della lavorazione originale, se è un rifacimento. */
  originale: string | null
}

/** "Laboratorio Odontotecnico Christian" → la prima parte in piccolo, il nome in grande. */
function nomeLab(nome: string) {
  const m = /^(laboratorio odontotecnico)\s+(.+)$/i.exec(nome.trim())
  return m ? { sopra: m[1], nome: m[2] } : { sopra: '', nome: nome.trim() }
}

/**
 * Cedolino di consegna: accompagna il lavoro consegnato allo studio.
 * È sempre su "carta bianca", anche con il tema scuro. Le note interne non compaiono mai.
 */
export function Cedolino({ d, conPrezzi }: { d: DatiCedolino; conPrezzi: boolean }) {
  const { lab, e, l, cliente, dentista, paziente, originale } = d
  const intestazione = nomeLab(lab.nome)
  const recapito = [lab.indirizzo, lab.telefono, lab.email, lab.partitaIva && `P. IVA ${lab.partitaIva}`].filter(Boolean).join(' · ')
  const privato = cliente.tipo === 'privato'
  const dati: [string, string][] = [
    [privato ? 'Cliente' : 'Studio', cliente.nome],
    ['Dentista', dentista ? nomeCompleto(dentista) : '—'],
    ['Paziente', paziente ? nomeCompleto(paziente) : privato ? cliente.nome : '—'],
    ['Ricevuta il', dataBreve(l.ricevutaIl)],
  ]
  const daRestituire = l.materiale.filter((m) => m.daRestituire).map((m) => m.nome)
  const consegna = l.consegnataIl ?? l.consegnaIl
  const totale = l.totaleCent ?? 0

  return (
    <article className="carta cedolino mx-auto flex w-full max-w-[560px] flex-col bg-white p-8 text-[#12161c] shadow-[0_1px_3px_rgb(0_0_0/0.08),0_12px_32px_-12px_rgb(0_0_0/0.25)]">
      <header className="flex items-start justify-between gap-4 border-b-2 border-[#0b4f55] pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <Logo className="size-12 shrink-0" />
          <div className="min-w-0 leading-tight">
            {intestazione.sopra && <p className="text-[0.74rem] font-medium text-[#4f5866]">{intestazione.sopra}</p>}
            <p className="text-[1.35rem] font-bold tracking-[-0.02em] text-[#0b4f55]">{intestazione.nome}</p>
            {recapito && <p className="mt-0.5 text-[0.72rem] text-[#687180]">{recapito}</p>}
          </div>
        </div>
        <div className="shrink-0 text-right whitespace-nowrap">
          <p className="text-[0.74rem] font-semibold text-[#4f5866]">Cedolino di consegna</p>
          <p className="tabular text-[1.15rem] font-bold">N. {l.codice}</p>
          <p className="tabular text-[0.8rem] text-[#4f5866]">Consegna {dataBreve(consegna)}</p>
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
                {nomeTipologia(e, v.tipologiaId)}
                {v.quantita > 1 && <span className="text-[#687180]"> × {v.quantita}</span>}
                {v.note && <span className="block text-[0.76rem] font-normal text-[#4f5866]">{v.note}</span>}
              </td>
              <td className="tabular py-2 pr-2">{doveVoce(v) || '—'}</td>
              <td className="py-2 pr-2">{[v.materiale, v.colore].filter(Boolean).join(' · ') || '—'}</td>
              {conPrezzi && <td className="tabular py-2 text-right whitespace-nowrap">{v.prezzoCent === null ? '—' : prezzo(v.prezzoCent)}</td>}
            </tr>
          ))}
        </tbody>
      </table>

      {conPrezzi && (
        <div className="mt-3 flex items-baseline justify-end gap-4">
          <span className="text-[0.8rem] text-[#4f5866]">Totale</span>
          <span className="tabular text-[1.3rem] font-bold text-[#0b4f55]">{prezzo(totale)}</span>
        </div>
      )}

      {(l.descrizione || daRestituire.length > 0) && (
        <div className="mt-4 flex flex-col gap-2 text-[0.8rem]">
          {l.descrizione && (
            <div>
              <p className="text-[0.72rem] text-[#687180]">Indicazioni</p>
              <p className="whitespace-pre-line">{l.descrizione}</p>
            </div>
          )}
          {daRestituire.length > 0 && (
            <p>
              <span className="text-[#687180]">Materiale dello studio: </span>
              {daRestituire.join(', ')}
            </p>
          )}
        </div>
      )}

      <footer className="mt-8 grid grid-cols-2 gap-8 text-[0.72rem] text-[#687180]">
        <div>
          {originale && <p className="font-semibold text-[#4f5866]">Rifacimento di {originale}</p>}
          {lab.cedolinoNota && <p>{lab.cedolinoNota}</p>}
        </div>
        <p className="self-end border-t border-[#d0d5dc] pt-1 text-center">Firma per ricevuta</p>
      </footer>
    </article>
  )
}

/** Anteprima del cedolino con stampa: formato e prezzi come in Impostazioni, i prezzi si possono togliere. */
export function AnteprimaCedolino({ d, onChiudi }: { d: DatiCedolino; onChiudi: () => void }) {
  return <AnteprimaCedolini elenco={[d]} titolo={`Cedolino ${d.l.codice}`} onChiudi={onChiudi} />
}

/** Più cedolini insieme (le consegne del giro): uno per foglio. */
export function AnteprimaCedolini({ elenco, titolo, onChiudi }: { elenco: DatiCedolino[]; titolo: string; onChiudi: () => void }) {
  const vedePrezzi = usePermesso('prezzi')
  const lab = elenco[0].lab
  const [conPrezzi, setConPrezzi] = useState(lab.cedolinoPrezzi)
  const prezziVisibili = vedePrezzi && conPrezzi
  const a4 = lab.cedolinoFormato === 'a4'

  // Il nome del file proposto da "Salva come PDF" è il titolo della pagina.
  useEffect(() => {
    const prima = document.title
    document.title = titolo
    return () => {
      document.title = prima
    }
  }, [titolo])

  return (
    <>
      <Dialogo
        aperto
        onChiudi={onChiudi}
        larghezza="max-w-[680px]"
        titolo={titolo}
        descrizione={`Anteprima di stampa · ${elenco.length > 1 ? `${elenco.length} cedolini, uno per foglio · ` : ''}formato ${a4 ? 'A4' : 'A5 (mezzo foglio)'}`}
        piede={
          <>
            <label className={cx('mr-auto flex items-center gap-2.5 text-[0.9rem] text-fg', !vedePrezzi && 'opacity-50')}>
              <Interruttore attivo={prezziVisibili} onCambia={(v) => vedePrezzi && setConPrezzi(v)} etichetta="Mostra i prezzi sul cedolino" />
              Mostra i prezzi
            </label>
            <Pulsante variante="fantasma" onClick={onChiudi}>Chiudi</Pulsante>
            <Pulsante variante="primario" icona={<Printer />} onClick={() => window.print()}>
              Stampa
            </Pulsante>
          </>
        }
      >
        <div className="-mx-5 -my-4 flex flex-col gap-6 bg-surface-3 px-5 py-6">
          {elenco.map((d) => (
            <Cedolino key={d.l.id} d={d} conPrezzi={prezziVisibili} />
          ))}
        </div>
      </Dialogo>
      {createPortal(
        <div className="area-stampa">
          {a4 && <style>{'@media print { @page { size: A4; margin: 0 } .area-stampa .cedolino { padding: 15mm } }'}</style>}
          {elenco.map((d) => (
            <Cedolino key={d.l.id} d={d} conPrezzi={prezziVisibili} />
          ))}
        </div>,
        document.body,
      )}
    </>
  )
}
