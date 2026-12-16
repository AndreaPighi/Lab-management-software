import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { addMonths, differenceInCalendarDays, isSameMonth, parseISO, startOfMonth } from 'date-fns'
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, FileText, Clock, PackageCheck, RotateCcw, Euro, Lock } from 'lucide-react'
import { useStato, type Stato } from '../../api/mock/store'
import { categorie } from '../../api/mock/dati-demo'
import {
  clienteDi,
  contattoDi,
  faseDi,
  nomeContatto,
  nomePaziente,
  riassuntoLavorazione,
  tipologiaPerId,
  totaleLavorazione,
} from '../../api/selettori'
import type { Lavorazione } from '../../api/types'
import { useAvviso } from '../../components/avvisi'
import { BarreOrizzontali, Indicatore } from '../../components/grafici'
import { IntestazionePagina, Pulsante, PulsanteIcona, Scheda, Segmenti, Vuoto } from '../../components/ui'
import { dataBreve, fmt, maiuscolaIniziale, oggi } from '../../lib/dates'
import { percentuale, plurale, prezzo, prezzoArrotondato } from '../../lib/format'
import { usePermesso } from '../../lib/sessione'

export function Riepiloghi() {
  const [vista, setVista] = useState<'mensile' | 'statistiche'>('mensile')
  const permesso = usePermesso('riepiloghi')
  if (!permesso) {
    return (
      <div className="p-10">
        <Vuoto icona={<Lock />} titolo="Riepiloghi riservati" testo="Il titolare non ha dato a questo profilo l'accesso a riepiloghi e statistiche." />
      </div>
    )
  }
  return (
    <div className="mx-auto max-w-[1180px] px-6 py-6">
      <IntestazionePagina
        titolo="Riepiloghi"
        sottotitolo="Chiusura del mese per dentista e andamento del laboratorio"
        azioni={
          <Segmenti nome="Riepiloghi" valore={vista} onCambia={setVista} opzioni={[{ valore: 'mensile', etichetta: 'Riepilogo mensile' }, { valore: 'statistiche', etichetta: 'Statistiche' }]} />
        }
      />
      {vista === 'mensile' ? <RiepilogoMensile /> : <Statistiche />}
    </div>
  )
}

const consegnateNelMese = (s: Stato, mese: Date) =>
  s.lavorazioni.filter((l) => faseDi(l) === 'consegnata' && l.consegnataIl && isSameMonth(parseISO(l.consegnataIl), mese))

/* ------------------------------------------------------------------ Riepilogo mensile (§4.5) */

function RiepilogoMensile() {
  const s = useStato()
  const avviso = useAvviso()
  const [mese, setMese] = useState(startOfMonth(oggi()))

  const gruppi = useMemo(() => {
    const mappa = new Map<string, { chiave: string; titolo: string; sottotitolo: string; lavori: Lavorazione[] }>()
    consegnateNelMese(s, mese).forEach((l) => {
      const dentista = contattoDi(s, l.prescrittoreId)
      const cliente = clienteDi(s, l.clienteId)!
      const chiave = dentista?.id ?? cliente.id
      if (!mappa.has(chiave)) {
        mappa.set(chiave, {
          chiave,
          titolo: dentista ? nomeContatto(dentista) : cliente.nome,
          sottotitolo: dentista ? cliente.nome : 'Cliente privato',
          lavori: [],
        })
      }
      mappa.get(chiave)!.lavori.push(l)
    })
    return [...mappa.values()]
      .map((g) => ({ ...g, lavori: g.lavori.sort((a, b) => a.consegnataIl!.localeCompare(b.consegnataIl!)), totale: g.lavori.reduce((t, l) => t + totaleLavorazione(l), 0) }))
      .sort((a, b) => b.totale - a.totale)
  }, [s, mese])

  const totale = gruppi.reduce((t, g) => t + g.totale, 0)
  const nLavori = gruppi.reduce((t, g) => t + g.lavori.length, 0)

  /** Esportazione CSV (si apre in Excel): separatore ";" e virgola decimale, come si aspetta Excel in italiano. */
  const esportaCsv = () => {
    const righe = [['Dentista', 'Studio', 'Data consegna', 'Codice', 'Paziente', 'Lavoro', 'Prezzo']]
    gruppi.forEach((g) =>
      g.lavori.forEach((l) =>
        righe.push([g.titolo, g.sottotitolo, dataBreve(l.consegnataIl!), l.codice, nomePaziente(s, l.pazienteId), riassuntoLavorazione(l), (totaleLavorazione(l) / 100).toFixed(2).replace('.', ',')]),
      ),
    )
    const csv = '﻿' + righe.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `riepilogo-${fmt(mese, 'yyyy-MM')}.csv`
    a.click()
    URL.revokeObjectURL(url)
    avviso({ tipo: 'successo', testo: 'Riepilogo esportato' })
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3 shadow-card">
        <div className="flex items-center gap-1">
          <PulsanteIcona etichetta="Mese precedente" className="size-8" onClick={() => setMese((m) => addMonths(m, -1))}><ChevronLeft /></PulsanteIcona>
          <p className="min-w-40 text-center text-[1.05rem] font-semibold text-fg">{maiuscolaIniziale(fmt(mese, 'MMMM yyyy'))}</p>
          <PulsanteIcona etichetta="Mese successivo" className="size-8" onClick={() => setMese((m) => addMonths(m, 1))} disabled={isSameMonth(mese, oggi())}><ChevronRight /></PulsanteIcona>
        </div>
        <div className="h-8 w-px bg-line" />
        <p className="text-fg-2">
          <span className="font-semibold text-fg">{plurale(nLavori, 'lavorazione consegnata', 'lavorazioni consegnate')}</span> · {plurale(gruppi.length, 'dentista', 'dentisti')} · totale{' '}
          <span className="tabular font-semibold text-fg">{prezzo(totale)}</span>
        </p>
        <div className="flex-1" />
        <Pulsante icona={<FileText />} onClick={() => avviso({ tipo: 'info', testo: 'Il PDF viene creato con la stampa di Windows: attivo nel programma completo' })}>PDF</Pulsante>
        <Pulsante icona={<FileSpreadsheet />} onClick={esportaCsv} disabled={!nLavori}>Excel</Pulsante>
      </div>

      {gruppi.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface"><Vuoto icona={<Download />} titolo="Nessuna lavorazione consegnata in questo mese" /></div>
      ) : (
        gruppi.map((g) => (
          <Scheda
            key={g.chiave}
            titolo={g.titolo}
            sottotitolo={`${g.sottotitolo} · ${plurale(g.lavori.length, 'lavorazione', 'lavorazioni')}`}
            azioni={<span className="tabular pr-1 text-[1.05rem] font-semibold text-fg">{prezzo(g.totale)}</span>}
            corpo="p-0"
          >
            <table className="w-full text-left text-[0.9rem]">
              <thead className="border-b border-line bg-surface-2 text-[0.8rem] text-fg-3">
                <tr>
                  <th className="px-4 py-2 font-medium">Consegnata</th>
                  <th className="px-4 py-2 font-medium">Codice</th>
                  <th className="px-4 py-2 font-medium">Paziente</th>
                  <th className="px-4 py-2 font-medium">Lavoro</th>
                  <th className="px-4 py-2 text-right font-medium">Prezzo</th>
                </tr>
              </thead>
              <tbody>
                {g.lavori.map((l) => (
                  <tr key={l.id} className="border-b border-line last:border-0">
                    <td className="tabular px-4 py-2 text-fg-2">{dataBreve(l.consegnataIl!)}</td>
                    <td className="px-4 py-2"><Link to={`/lavorazioni/${l.id}`} className="tabular font-medium text-fg hover:text-accent-soft-fg">{l.codice}</Link></td>
                    <td className="px-4 py-2 text-fg">{nomePaziente(s, l.pazienteId)}</td>
                    <td className="max-w-[320px] truncate px-4 py-2 text-fg-2">{riassuntoLavorazione(l)}{l.rifacimentoDi && ' (rifacimento)'}</td>
                    <td className="tabular px-4 py-2 text-right text-fg">{prezzo(totaleLavorazione(l))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Scheda>
        ))
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ Statistiche */

function Statistiche() {
  const s = useStato()
  const [periodo, setPeriodo] = useState<'mese' | 'tre' | 'anno'>('mese')

  const d = useMemo(() => {
    const da = periodo === 'mese' ? startOfMonth(oggi()) : periodo === 'tre' ? startOfMonth(addMonths(oggi(), -2)) : new Date(oggi().getFullYear(), 0, 1)
    const consegnate = s.lavorazioni.filter((l) => faseDi(l) === 'consegnata' && l.consegnataIl && parseISO(l.consegnataIl) >= da)
    const ricevute = s.lavorazioni.filter((l) => parseISO(l.ricevutaIl) >= da)
    const puntuali = consegnate.filter((l) => l.consegnataIl!.slice(0, 10) <= l.consegnaIl)
    const giorni = consegnate.map((l) => differenceInCalendarDays(parseISO(l.consegnataIl!), parseISO(l.ricevutaIl)))
    const rifacimenti = ricevute.filter((l) => l.rifacimentoDi)

    const perCategoria = categorie
      .map((c) => ({
        etichetta: c.nome,
        valore: ricevute.filter((l) => l.voci.some((v) => tipologiaPerId(v.tipologiaId).categoriaId === c.id)).length,
      }))
      .filter((x) => x.valore > 0)
      .sort((a, b) => b.valore - a.valore)

    const perStudio = s.clienti
      .map((c) => {
        const v = consegnate.filter((l) => l.clienteId === c.id).reduce((t, l) => t + totaleLavorazione(l), 0)
        return { etichetta: c.nome, valore: v, testoValore: prezzoArrotondato(v) }
      })
      .filter((x) => x.valore > 0)
      .sort((a, b) => b.valore - a.valore)

    return {
      consegnate,
      ricevute,
      puntualita: consegnate.length ? puntuali.length / consegnate.length : 1,
      tempoMedio: giorni.length ? giorni.reduce((a, b) => a + b, 0) / giorni.length : 0,
      rifacimenti,
      valore: consegnate.reduce((t, l) => t + totaleLavorazione(l), 0),
      perCategoria,
      perStudio,
    }
  }, [s, periodo])

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <Segmenti nome="Periodo" valore={periodo} onCambia={setPeriodo} opzioni={[{ valore: 'mese', etichetta: 'Questo mese' }, { valore: 'tre', etichetta: 'Ultimi 3 mesi' }, { valore: 'anno', etichetta: "Quest'anno" }]} />
        <p className="text-[0.84rem] text-fg-3">I dati di esempio coprono solo le ultime settimane.</p>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Indicatore icona={<PackageCheck />} etichetta="Consegnate" valore={d.consegnate.length} nota={`${d.ricevute.length} ricevute nello stesso periodo`} />
        <Indicatore icona={<Clock />} etichetta="Puntualità" valore={percentuale(d.puntualita)} nota="Consegnate entro la data prevista" />
        <Indicatore icona={<Clock />} etichetta="Tempo medio" valore={`${d.tempoMedio.toLocaleString('it-IT', { maximumFractionDigits: 1 })} gg`} nota="Dalla ricezione alla consegna" />
        <Indicatore icona={<RotateCcw />} etichetta="Rifacimenti" valore={d.rifacimenti.length} nota={d.rifacimenti.map((l) => l.motivoRifacimento).join(', ') || 'Nessuno'} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Scheda titolo="Lavorazioni ricevute per categoria" sottotitolo="Una lavorazione con voci diverse conta in ogni categoria">
          {d.perCategoria.length ? <BarreOrizzontali voci={d.perCategoria} /> : <Vuoto titolo="Nessun dato" />}
        </Scheda>
        <Scheda titolo="Valore consegnato per cliente" sottotitolo={`Totale ${prezzo(d.valore)}`} icona={<Euro />}>
          {d.perStudio.length ? <BarreOrizzontali voci={d.perStudio} /> : <Vuoto titolo="Nessun dato" />}
        </Scheda>
      </div>
    </div>
  )
}
