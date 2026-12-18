/**
 * Riepiloghi (docs §3.1, §4.5): la chiusura del mese per dentista, da stampare (anche come PDF)
 * o da aprire in Excel per preparare le fatture nel loro programma, e le statistiche del laboratorio.
 * I prezzi compaiono solo a chi ha il permesso di vederli.
 */
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router'
import { addMonths, endOfYear, startOfMonth, startOfYear, subYears } from 'date-fns'
import { ChevronLeft, ChevronRight, Clock, Euro, FileSpreadsheet, Lock, PackageCheck, Printer, RotateCcw, Timer } from 'lucide-react'
import { api, type GruppoRiepilogoApi, type Laboratorio, type RiepilogoMensileApi } from '../../api/desktop'
import { useDesktop } from '../../api/sessione-desktop'
import { Dialogo } from '../../components/dialogo'
import { BarreOrizzontali, ColonneRaggruppate, Indicatore } from '../../components/grafici'
import { Logo } from '../../components/marchio'
import { IntestazionePagina, Interruttore, Pulsante, PulsanteIcona, Scheda, Segmenti, Selezione, Vuoto } from '../../components/ui'
import { aISO, dataBreve, fmt, maiuscolaIniziale, oggi } from '../../lib/dates'
import { cx, percentuale, plurale, prezzo, prezzoArrotondato } from '../../lib/format'
import { usePermesso } from '../../lib/sessione'
import { useEsporta } from '../esportazioni'
import { useRisorsa } from '../useRisorsa'

type Vista = 'mensile' | 'statistiche'

export function Riepiloghi() {
  const permesso = usePermesso('riepiloghi')
  const [parametri, setParametri] = useSearchParams()
  const vista: Vista = parametri.get('vista') === 'statistiche' ? 'statistiche' : 'mensile'
  // Il mese resta nell'indirizzo: tornando da una lavorazione si ritrova lo stesso.
  const scelto = /^\d{4}-\d{2}$/.test(parametri.get('mese') ?? '') ? new Date(`${parametri.get('mese')}-01T00:00`) : null
  const mese = scelto && scelto <= oggi() ? scelto : startOfMonth(oggi())

  const imposta = (chiave: string, valore: string | null) => {
    const p = new URLSearchParams(parametri)
    if (valore) p.set(chiave, valore)
    else p.delete(chiave)
    setParametri(p, { replace: true })
  }

  if (!permesso) {
    return (
      <div className="p-10">
        <Vuoto icona={<Lock />} titolo="Riepiloghi riservati" testo="Il titolare non ha dato a questo profilo l’accesso a riepiloghi e statistiche." />
      </div>
    )
  }
  return (
    <div className="mx-auto max-w-[1180px] px-6 py-6">
      <IntestazionePagina
        titolo="Riepiloghi"
        sottotitolo="Chiusura del mese per dentista e andamento del laboratorio"
        azioni={
          <Segmenti
            nome="Riepiloghi"
            valore={vista}
            onCambia={(v) => imposta('vista', v === 'mensile' ? null : v)}
            opzioni={[
              { valore: 'mensile', etichetta: 'Riepilogo mensile' },
              { valore: 'statistiche', etichetta: 'Statistiche' },
            ]}
          />
        }
      />
      {vista === 'mensile' ? (
        <RiepilogoMensile mese={mese} onMese={(d) => imposta('mese', aISO(d) === aISO(startOfMonth(oggi())) ? null : fmt(d, 'yyyy-MM'))} />
      ) : (
        <Statistiche />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ Riepilogo mensile (§4.5) */

const titoloGruppo = (g: GruppoRiepilogoApi) => g.dentista ?? g.cliente
const sottotitoloGruppo = (g: GruppoRiepilogoApi) => (g.dentista ? g.cliente : g.privato ? 'Cliente privato' : 'Senza dentista indicato')
const nomeMese = (anno: number, mese: number) => fmt(new Date(anno, mese - 1, 1), 'MMMM yyyy')
/** "× 3" solo se la voce non elenca già i denti ("Corona · 14–16" sono tre elementi). */
const perQuantita = (v: { descrizione: string; quantita: number }) => (v.quantita > 1 && !/·\s*\d/.test(v.descrizione) ? ` × ${v.quantita}` : '')

function RiepilogoMensile({ mese, onMese }: { mese: Date; onMese: (d: Date) => void }) {
  const { esporta, inCorso } = useEsporta()
  const anno = mese.getFullYear()
  const m = mese.getMonth() + 1
  const r = useRisorsa(() => api.riepilogoMensile(anno, m), [anno, m])
  const [stampa, setStampa] = useState<string | null>(null)
  // Durante il caricamento di un altro mese non si mostrano i dati del mese di prima.
  const dati = r.dati && r.dati.anno === anno && r.dati.mese === m ? r.dati : null
  const ultimo = aISO(mese) >= aISO(startOfMonth(oggi()))

  const gruppi = dati?.gruppi ?? []
  const dentisti = gruppi.filter((g) => g.dentista).length
  const privati = gruppi.filter((g) => !g.dentista && g.privato).length
  const altri = gruppi.length - dentisti - privati

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3 shadow-card">
        <div className="flex items-center gap-1">
          <PulsanteIcona etichetta="Mese precedente" className="size-8" onClick={() => onMese(addMonths(mese, -1))}>
            <ChevronLeft />
          </PulsanteIcona>
          <p className="min-w-40 text-center text-[1.05rem] font-semibold text-fg">{maiuscolaIniziale(fmt(mese, 'MMMM yyyy'))}</p>
          <PulsanteIcona etichetta="Mese successivo" className="size-8 disabled:opacity-30" disabled={ultimo} onClick={() => onMese(addMonths(mese, 1))}>
            <ChevronRight />
          </PulsanteIcona>
        </div>
        <div className="h-8 w-px bg-line" />
        <p className="text-fg-2">
          {r.errore && !dati ? (
            r.errore
          ) : !dati ? (
            'Caricamento…'
          ) : (
            <>
              <span className="font-semibold text-fg">{plurale(dati.quante, 'lavorazione consegnata', 'lavorazioni consegnate')}</span>
              {dentisti > 0 && ` · ${plurale(dentisti, 'dentista', 'dentisti')}`}
              {privati > 0 && ` · ${plurale(privati, 'cliente privato', 'clienti privati')}`}
              {altri > 0 && ` · ${plurale(altri, 'studio senza dentista indicato', 'studi senza dentista indicato')}`}
              {dati.totaleCent !== null && (
                <>
                  {' · totale '}
                  <span className="tabular font-semibold text-fg">{prezzo(dati.totaleCent)}</span>
                </>
              )}
            </>
          )}
        </p>
        <div className="flex-1" />
        <Pulsante icona={<Printer />} disabled={!dati?.quante} onClick={() => setStampa('')} title="Anteprima: si stampa o si salva come PDF">
          Stampa o PDF
        </Pulsante>
        <Pulsante icona={<FileSpreadsheet />} disabled={!dati?.quante || inCorso} onClick={() => void esporta(() => api.esportaRiepilogo(anno, m))}>
          {inCorso ? 'Esportazione…' : 'Excel'}
        </Pulsante>
      </div>

      {dati && dati.quante === 0 ? (
        <div className="rounded-xl border border-line bg-surface">
          <Vuoto
            icona={<PackageCheck />}
            titolo="Nessuna lavorazione consegnata in questo mese"
            testo="Il riepilogo raccoglie le lavorazioni segnate come consegnate, per dentista o cliente."
          />
        </div>
      ) : (
        dati?.gruppi.map((g) => (
          <Scheda
            key={g.chiave}
            titolo={titoloGruppo(g)}
            sottotitolo={`${sottotitoloGruppo(g)} · ${plurale(g.lavori.length, 'lavorazione', 'lavorazioni')}`}
            corpo="p-0"
            azioni={
              <>
                {g.totaleCent !== null && <span className="tabular pr-1 text-[1.05rem] font-semibold text-fg">{prezzo(g.totaleCent)}</span>}
                <PulsanteIcona etichetta={`Stampa il riepilogo di ${titoloGruppo(g)}`} className="size-8" onClick={() => setStampa(g.chiave)}>
                  <Printer />
                </PulsanteIcona>
              </>
            }
          >
            <table className="w-full table-fixed text-left text-[0.9rem]">
              <thead className="border-b border-line bg-surface-2 text-[0.8rem] text-fg-3">
                <tr>
                  <th className="w-32 px-4 py-2 font-medium">Consegnata</th>
                  <th className="w-32 px-4 py-2 font-medium">Codice</th>
                  <th className="w-56 px-4 py-2 font-medium">Paziente</th>
                  <th className="px-4 py-2 font-medium">Lavoro</th>
                  {g.totaleCent !== null && <th className="w-32 px-4 py-2 text-right font-medium">Prezzo</th>}
                </tr>
              </thead>
              <tbody>
                {g.lavori.map((l) => (
                  <tr key={l.id} className="border-b border-line align-top last:border-0">
                    <td className="tabular px-4 py-2 whitespace-nowrap text-fg-2">{dataBreve(l.consegnataIl)}</td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      <Link to={`/lavorazioni/${l.id}`} className="tabular font-medium text-fg hover:text-accent-soft-fg">
                        {l.codice}
                      </Link>
                    </td>
                    <td className="truncate px-4 py-2 text-fg">{l.paziente ?? <span className="text-fg-3">—</span>}</td>
                    <td className="px-4 py-2 text-fg-2">
                      {l.voci.map((v, i) => (
                        <p key={i}>
                          {v.descrizione}
                          <span className="text-fg-3">{perQuantita(v)}</span>
                        </p>
                      ))}
                      {l.rifacimento && <p className="text-[0.8rem] text-fg-3">Rifacimento</p>}
                    </td>
                    {g.totaleCent !== null && <td className="tabular px-4 py-2 text-right text-fg">{prezzo(l.totaleCent ?? 0)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </Scheda>
        ))
      )}

      {stampa !== null && dati && <AnteprimaRiepilogo r={dati} iniziale={stampa} onChiudi={() => setStampa(null)} />}
    </div>
  )
}

/* ------------------------------------------------------------------ Stampa */

/** Anteprima del riepilogo su A4: tutti i dentisti (ognuno su un foglio nuovo, se si vuole) o uno solo. */
function AnteprimaRiepilogo({ r, iniziale, onChiudi }: { r: RiepilogoMensileApi; iniziale: string; onChiudi: () => void }) {
  const lab = useDesktop((s) => s.avvio?.laboratorio)
  const vedePrezzi = r.totaleCent !== null
  const [chiave, setChiave] = useState(iniziale)
  const [conPrezzi, setConPrezzi] = useState(true)
  const [perFoglio, setPerFoglio] = useState(true)
  const gruppi = chiave ? r.gruppi.filter((g) => g.chiave === chiave) : r.gruppi
  const mese = nomeMese(r.anno, r.mese)
  const titolo = `Riepilogo ${mese}${chiave && gruppi[0] ? ` - ${titoloGruppo(gruppi[0])}` : ''}`

  // Il nome del file proposto da "Salva come PDF" è il titolo della pagina.
  useEffect(() => {
    const prima = document.title
    document.title = titolo
    return () => {
      document.title = prima
    }
  }, [titolo])

  if (!lab) return null
  const foglio = <FoglioRiepilogo lab={lab} mese={mese} gruppi={gruppi} conPrezzi={vedePrezzi && conPrezzi} perFoglio={!chiave && perFoglio} totale={!chiave} />

  return (
    <>
      <Dialogo
        aperto
        onChiudi={onChiudi}
        larghezza="max-w-[860px]"
        titolo={maiuscolaIniziale(titolo)}
        descrizione="Anteprima di stampa su foglio A4. Per un PDF scegli “Salva come PDF” nella finestra di stampa."
        piede={
          <>
            <Pulsante variante="fantasma" onClick={onChiudi}>
              Chiudi
            </Pulsante>
            <Pulsante variante="primario" icona={<Printer />} onClick={() => window.print()}>
              Stampa
            </Pulsante>
          </>
        }
      >
        <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Selezione value={chiave} onChange={(x) => setChiave(x.target.value)} className="w-72" aria-label="Di chi">
            <option value="">Tutti ({r.gruppi.length})</option>
            {r.gruppi.map((g) => (
              <option key={g.chiave} value={g.chiave}>
                {titoloGruppo(g)}
                {g.dentista ? ` · ${g.cliente}` : ''}
              </option>
            ))}
          </Selezione>
          {vedePrezzi && (
            <label className="flex items-center gap-2.5 text-[0.9rem] text-fg">
              <Interruttore attivo={conPrezzi} onCambia={setConPrezzi} etichetta="Mostra i prezzi" />
              Mostra i prezzi
            </label>
          )}
          {!chiave && r.gruppi.length > 1 && (
            <label className="flex items-center gap-2.5 text-[0.9rem] text-fg">
              <Interruttore attivo={perFoglio} onCambia={setPerFoglio} etichetta="Ognuno su un foglio nuovo" />
              Ognuno su un foglio nuovo
            </label>
          )}
        </div>
        <div className="-mx-5 -mb-4 max-h-[60vh] overflow-y-auto bg-surface-3 px-5 py-6">
          <div className="mx-auto max-w-[740px] bg-white shadow-[0_1px_3px_rgb(0_0_0/0.08),0_12px_32px_-12px_rgb(0_0_0/0.25)]">{foglio}</div>
        </div>
      </Dialogo>
      {createPortal(
        <div className="area-stampa">
          <style>{'@media print { @page { size: A4; margin: 0 } }'}</style>
          {foglio}
        </div>,
        document.body,
      )}
    </>
  )
}

/** "Laboratorio Odontotecnico Christian" → la prima parte in piccolo, il nome in grande (come sul cedolino). */
function nomeLab(nome: string) {
  const m = /^(laboratorio odontotecnico)\s+(.+)$/i.exec(nome.trim())
  return m ? { sopra: m[1], nome: m[2] } : { sopra: '', nome: nome.trim() }
}

/**
 * Il riepilogo su carta, sempre bianco anche con il tema scuro. Su più pagine, le righe vuote in cima
 * e in fondo alla tabella esterna si ripetono su ogni foglio e fanno da margine.
 */
function FoglioRiepilogo({
  lab,
  mese,
  gruppi,
  conPrezzi,
  perFoglio,
  totale,
}: {
  lab: Laboratorio
  mese: string
  gruppi: GruppoRiepilogoApi[]
  conPrezzi: boolean
  perFoglio: boolean
  totale: boolean
}) {
  const intestazione = nomeLab(lab.nome)
  const recapito = [lab.indirizzo, lab.telefono, lab.email, lab.partitaIva && `P. IVA ${lab.partitaIva}`].filter(Boolean).join(' · ')
  const quante = gruppi.reduce((t, g) => t + g.lavori.length, 0)
  const somma = gruppi.reduce((t, g) => t + (g.totaleCent ?? 0), 0)

  const testata = (
    <header className="flex items-start justify-between gap-4 border-b-2 border-[#0b4f55] pb-3">
      <div className="flex min-w-0 items-center gap-3">
        <Logo className="size-10 shrink-0" />
        <div className="min-w-0 leading-tight">
          {intestazione.sopra && <p className="text-[0.7rem] font-medium text-[#4f5866]">{intestazione.sopra}</p>}
          <p className="text-[1.2rem] font-bold tracking-[-0.02em] text-[#0b4f55]">{intestazione.nome}</p>
          {recapito && <p className="mt-0.5 text-[0.68rem] text-[#687180]">{recapito}</p>}
        </div>
      </div>
      <div className="shrink-0 text-right whitespace-nowrap">
        <p className="text-[0.72rem] font-semibold text-[#4f5866]">Riepilogo delle consegne</p>
        <p className="text-[1.05rem] font-bold">{maiuscolaIniziale(mese)}</p>
      </div>
    </header>
  )

  return (
    <div className="carta riepilogo-carta bg-white px-[14mm] text-[0.78rem] text-[#12161c]">
      <table className="w-full">
        <thead>
          <tr>
            <td className="h-[12mm]" />
          </tr>
        </thead>
        <tfoot>
          <tr>
            <td className="h-[12mm]" />
          </tr>
        </tfoot>
        <tbody>
          <tr>
            <td>
              {gruppi.map((g, i) => (
                <section key={g.chiave} className={cx(i > 0 && (perFoglio ? 'salto-pagina' : 'mt-6'))}>
                  {(i === 0 || perFoglio) && testata}
                  <div className="mt-4 mb-2 flex items-baseline justify-between gap-4">
                    <div>
                      <p className="text-[0.95rem] font-bold">{titoloGruppo(g)}</p>
                      <p className="text-[0.72rem] text-[#4f5866]">
                        {sottotitoloGruppo(g)} · {plurale(g.lavori.length, 'lavorazione consegnata', 'lavorazioni consegnate')}
                      </p>
                    </div>
                    {conPrezzi && <p className="tabular text-[0.95rem] font-bold text-[#0b4f55]">{prezzo(g.totaleCent ?? 0)}</p>}
                  </div>
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-y border-[#d0d5dc] text-[0.68rem] text-[#4f5866]">
                        <th className="w-[19mm] py-1 pr-2 font-semibold">Consegnata</th>
                        <th className="w-[20mm] py-1 pr-2 font-semibold">Codice</th>
                        <th className="w-[38mm] py-1 pr-2 font-semibold">Paziente</th>
                        <th className="py-1 pr-2 font-semibold">Lavoro</th>
                        {conPrezzi && <th className="w-[22mm] py-1 text-right font-semibold">Importo</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {g.lavori.map((l) => (
                        <tr key={l.id} className="riga-stampa border-b border-[#e3e6eb] align-top">
                          <td className="tabular py-1.5 pr-2">{dataBreve(l.consegnataIl)}</td>
                          <td className="tabular py-1.5 pr-2">{l.codice}</td>
                          <td className="py-1.5 pr-2">{l.paziente ?? '—'}</td>
                          <td className="py-1.5 pr-2">
                            {l.voci.map((v, n) => (
                              <span key={n} className="block">
                                {v.descrizione}
                                <span className="text-[#687180]">{perQuantita(v)}</span>
                              </span>
                            ))}
                            {l.rifacimento && <span className="block text-[0.7rem] text-[#687180]">Rifacimento</span>}
                          </td>
                          {conPrezzi && <td className="tabular py-1.5 text-right whitespace-nowrap">{prezzo(l.totaleCent ?? 0)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {conPrezzi && (
                    <div className="mt-2 flex items-baseline justify-end gap-4">
                      <span className="text-[0.72rem] text-[#4f5866]">Totale {titoloGruppo(g)}</span>
                      <span className="tabular text-[0.95rem] font-bold">{prezzo(g.totaleCent ?? 0)}</span>
                    </div>
                  )}
                </section>
              ))}
              {totale && gruppi.length > 1 && !perFoglio && (
                <div className="mt-5 flex items-baseline justify-between border-t-2 border-[#0b4f55] pt-2">
                  <span className="font-semibold">{plurale(quante, 'lavorazione consegnata', 'lavorazioni consegnate')} nel mese</span>
                  {conPrezzi && <span className="tabular text-[1.1rem] font-bold text-[#0b4f55]">Totale {prezzo(somma)}</span>}
                </div>
              )}
              <p className="mt-6 text-[0.66rem] text-[#687180]">Riepilogo delle lavorazioni consegnate: non costituisce fattura.</p>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

/* ------------------------------------------------------------------ Statistiche */

type Periodo = 'mese' | 'tre' | 'anno' | 'scorso'

function limiti(p: Periodo): { da: Date; a: Date } {
  const o = oggi()
  switch (p) {
    case 'mese':
      return { da: startOfMonth(o), a: o }
    case 'tre':
      return { da: startOfMonth(addMonths(o, -2)), a: o }
    case 'anno':
      return { da: startOfYear(o), a: o }
    case 'scorso':
      return { da: startOfYear(subYears(o, 1)), a: endOfYear(subYears(o, 1)) }
  }
}

function Statistiche() {
  const [periodo, setPeriodo] = useState<Periodo>('mese')
  const { da, a } = limiti(periodo)
  const r = useRisorsa(() => api.statistiche(aISO(da), aISO(a)), [periodo])
  const s = r.dati && r.dati.da === aISO(da) ? r.dati : null

  const voci = (elenco: { id: string; nome: string; dettaglio: string; quante: number; valoreCent: number | null }[], link: (id: string) => string | null) =>
    elenco.map((x) => {
      const vai = link(x.id)
      return {
        etichetta: vai ? (
          <Link to={vai} className="hover:text-fg hover:underline">
            {x.nome}
          </Link>
        ) : (
          x.nome
        ),
        valore: x.valoreCent ?? x.quante,
        testoValore: x.valoreCent !== null ? prezzoArrotondato(x.valoreCent) : String(x.quante),
        dettaglio: [x.nome, x.dettaglio, plurale(x.quante, 'consegnata', 'consegnate')].filter(Boolean).join(' · '),
      }
    })

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Segmenti
          nome="Periodo"
          valore={periodo}
          onCambia={setPeriodo}
          opzioni={[
            { valore: 'mese', etichetta: 'Questo mese' },
            { valore: 'tre', etichetta: 'Ultimi 3 mesi' },
            { valore: 'anno', etichetta: 'Quest’anno' },
            { valore: 'scorso', etichetta: 'Anno scorso' },
          ]}
        />
        <p className="text-[0.86rem] text-fg-3">
          Dal {dataBreve(da)} al {dataBreve(a)}
        </p>
      </div>

      {r.errore && !s ? (
        <Vuoto titolo="Statistiche non disponibili" testo={r.errore} />
      ) : !s ? (
        <p className="py-10 text-center text-fg-3">Caricamento…</p>
      ) : (
        <>
          <div className={cx('grid grid-cols-2 gap-4', s.valoreCent !== null ? 'lg:grid-cols-5' : 'lg:grid-cols-4')}>
            <Indicatore icona={<PackageCheck />} etichetta="Consegnate" valore={s.consegnate} nota={`${s.ricevute} ricevute nello stesso periodo`} />
            <Indicatore
              icona={<Clock />}
              etichetta="Puntualità"
              valore={s.consegnate ? percentuale(s.puntuali / s.consegnate) : '—'}
              nota="Consegnate entro il giorno previsto"
            />
            <Indicatore
              icona={<Timer />}
              etichetta="Tempo medio"
              valore={s.giorniMedi === null ? '—' : `${s.giorniMedi.toLocaleString('it-IT', { maximumFractionDigits: 1 })} gg`}
              nota="Dalla ricezione alla consegna"
            />
            <Indicatore
              icona={<RotateCcw />}
              etichetta="Rifacimenti"
              valore={s.rifacimenti}
              nota={s.motiviRifacimento.length ? s.motiviRifacimento.slice(0, 2).map((m) => m.nome.toLowerCase()).join(', ') : 'Nessuno'}
            />
            {s.valoreCent !== null && <Indicatore icona={<Euro />} etichetta="Valore consegnato" valore={prezzoArrotondato(s.valoreCent)} nota="Somma dei prezzi delle consegnate" />}
          </div>

          {s.perMese.length > 1 && (
            <Scheda titolo="Mese per mese" sottotitolo="Lavorazioni ricevute e consegnate">
              <ColonneRaggruppate
                gruppi={s.perMese.map((x) => ({ etichetta: maiuscolaIniziale(fmt(new Date(`${x.mese}-01T00:00`), 'MMM yy')), valori: [x.ricevute, x.consegnate] }))}
                serie={['Ricevute', 'Consegnate']}
              />
            </Scheda>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            <Scheda titolo="Lavorazioni ricevute per tipo" sottotitolo="Una lavorazione con voci diverse conta in ognuna">
              {s.perTipologia.length ? (
                <BarreOrizzontali voci={s.perTipologia.map((x) => ({ etichetta: x.nome, valore: x.quante, dettaglio: x.nome }))} />
              ) : (
                <Vuoto titolo="Nessuna lavorazione ricevuta" />
              )}
            </Scheda>
            <Scheda titolo="Consegnate per cliente" sottotitolo={s.valoreCent !== null ? 'Per valore' : 'Per numero di lavorazioni'}>
              {s.perCliente.length ? <BarreOrizzontali voci={voci(s.perCliente, (id) => `/clienti/${id}`)} /> : <Vuoto titolo="Nessuna consegna" />}
            </Scheda>
            <Scheda titolo="Consegnate per dentista" sottotitolo={s.valoreCent !== null ? 'Per valore' : 'Per numero di lavorazioni'}>
              {s.perDentista.length ? <BarreOrizzontali voci={voci(s.perDentista, () => null)} /> : <Vuoto titolo="Nessuna consegna" />}
            </Scheda>
            <Scheda titolo="Motivi dei rifacimenti" sottotitolo="Rifacimenti ricevuti nel periodo">
              {s.motiviRifacimento.length ? (
                <BarreOrizzontali voci={s.motiviRifacimento.map((x) => ({ etichetta: x.nome, valore: x.quante, dettaglio: x.nome }))} />
              ) : (
                <Vuoto titolo="Nessun rifacimento" />
              )}
            </Scheda>
          </div>
        </>
      )}
    </div>
  )
}
