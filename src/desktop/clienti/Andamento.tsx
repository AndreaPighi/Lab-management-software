/**
 * Andamento di un cliente negli ultimi 12 mesi: lavori ricevuti mese per mese, puntualità, rifacimenti
 * e lavori più richiesti. Con più dentisti si può guardare un dentista alla volta.
 * Compare solo quando c'è qualcosa da vedere.
 */
import { useState, type ReactNode } from 'react'
import { addMonths, startOfMonth } from 'date-fns'
import { TrendingUp } from 'lucide-react'
import { api, type ContattoApi } from '../../api/desktop'
import { ColonneRaggruppate } from '../../components/grafici'
import { Scheda, Selezione } from '../../components/ui'
import { aISO, fmt, maiuscolaIniziale, oggi } from '../../lib/dates'
import { percentuale, prezzoArrotondato } from '../../lib/format'
import { nomeCompleto } from '../lavorazioni/elenchi'
import { useRisorsa } from '../useRisorsa'

/** Con meno lavori di così non c'è ancora un andamento. */
const MINIMO = 3

export function Andamento({ clienteId, contatti, aggiornamento }: { clienteId: string; contatti: ContattoApi[]; aggiornamento: unknown }) {
  const [dentistaId, setDentistaId] = useState('')
  const da = aISO(startOfMonth(addMonths(oggi(), -11)))
  const a = aISO(oggi())
  const tutto = useRisorsa(() => api.statistiche(da, a, { clienteId }), [clienteId, aggiornamento])
  const unDentista = useRisorsa(() => (dentistaId ? api.statistiche(da, a, { clienteId, dentistaId }) : Promise.resolve(null)), [clienteId, dentistaId, aggiornamento])

  if (!tutto.dati || tutto.dati.ricevute < MINIMO) return null
  const s = (dentistaId && unDentista.dati) || tutto.dati
  const dentisti = contatti.filter((k) => k.ruolo === 'dentista')

  return (
    <Scheda
      titolo="Andamento"
      sottotitolo="Ultimi 12 mesi"
      icona={<TrendingUp />}
      azioni={
        dentisti.length > 1 && (
          <Selezione value={dentistaId} onChange={(e) => setDentistaId(e.target.value)} aria-label="Dentista" className="h-8 w-52 text-[0.86rem]">
            <option value="">Tutti i dentisti</option>
            {dentisti.map((k) => (
              <option key={k.id} value={k.id}>
                {nomeCompleto(k)}
              </option>
            ))}
          </Selezione>
        )
      }
    >
      <dl className="mb-4 flex flex-wrap gap-x-8 gap-y-3">
        <Dato nome="Ricevute" valore={s.ricevute} />
        <Dato nome="Puntualità" valore={s.consegnate ? percentuale(s.puntuali / s.consegnate) : '—'} titolo="Consegnate entro il giorno previsto" />
        <Dato nome="Rifacimenti" valore={s.rifacimenti} titolo={s.motiviRifacimento.map((m) => `${m.nome}: ${m.quante}`).join(', ')} />
        {s.valoreCent !== null && <Dato nome="Valore consegnato" valore={prezzoArrotondato(s.valoreCent)} />}
      </dl>
      <ColonneRaggruppate
        gruppi={s.perMese.map((m) => ({ etichetta: maiuscolaIniziale(fmt(`${m.mese}-01`, 'MMM')), valori: [m.ricevute] }))}
        serie={['Lavori ricevuti']}
        altezza={110}
      />
      {s.perTipologia.length > 0 && (
        <p className="mt-4 text-[0.88rem] text-fg-2">
          <span className="text-fg-3">Più richiesti: </span>
          {s.perTipologia.slice(0, 4).map((t, i) => (
            <span key={t.nome}>
              {i > 0 && ' · '}
              {t.nome} <span className="tabular text-fg-3">{t.quante}</span>
            </span>
          ))}
        </p>
      )}
    </Scheda>
  )
}

function Dato({ nome, valore, titolo }: { nome: string; valore: ReactNode; titolo?: string }) {
  return (
    <div title={titolo || undefined}>
      <dt className="text-[0.8rem] text-fg-3">{nome}</dt>
      <dd className="tabular text-[1.25rem] leading-tight font-semibold text-fg">{valore}</dd>
    </div>
  )
}
