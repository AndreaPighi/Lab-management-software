import { useRef, useState, type DragEvent, type ReactNode } from 'react'
import { Box, File as IconaFile, FileText, FolderOpen, Image, Loader2, Paperclip, Plus, Trash2, Upload } from 'lucide-react'
import { ALLEGATO_MASSIMO, api, messaggioErrore, type AllegatoApi, type TipoAllegato } from '../../api/desktop'
import { useAvviso } from '../../components/avvisi'
import { Pulsante, Scheda } from '../../components/ui'
import { fmt, maiuscolaIniziale } from '../../lib/dates'
import { cx } from '../../lib/format'
import { dimensione } from '../formati'

const ICONE: Record<TipoAllegato, ReactNode> = {
  immagine: <Image />,
  pdf: <FileText />,
  scansione: <Box />,
  altro: <IconaFile />,
}

const NOMI: Record<TipoAllegato, string> = {
  immagine: 'Foto',
  pdf: 'PDF',
  scansione: 'Scansione',
  altro: 'File',
}

/** Vero se si sta trascinando un file (non un testo o un elemento della pagina). */
const conFile = (e: DragEvent) => Array.from(e.dataTransfer.types).includes('Files')

/**
 * Foto, PDF e scansioni della lavorazione. Si aggiungono con il pulsante o trascinandoli sulla scheda;
 * un clic apre il file con il programma predefinito di Windows.
 */
export function Allegati({ lavorazioneId, elenco, onCambiati }: { lavorazioneId: string; elenco: AllegatoApi[]; onCambiati: () => void }) {
  const avviso = useAvviso()
  const scelta = useRef<HTMLInputElement>(null)
  const [inArrivo, setInArrivo] = useState<string[]>([])
  const [sopra, setSopra] = useState(false)
  const [daConfermare, setDaConfermare] = useState<string | null>(null)

  const carica = async (file: File[]) => {
    if (file.length === 0) return
    setInArrivo(file.map((f) => f.name))
    let aggiunti = 0
    // Uno alla volta: un file grande non blocca gli altri e gli errori si leggono uno per uno.
    for (const f of file) {
      try {
        if (f.size > ALLEGATO_MASSIMO) throw new Error(`«${f.name}» supera i 50 MB e non si può allegare.`)
        await api.aggiungiAllegato(lavorazioneId, f)
        aggiunti += 1
      } catch (e) {
        avviso({ tipo: 'errore', testo: messaggioErrore(e) })
      }
      setInArrivo((x) => x.slice(1))
    }
    if (aggiunti > 0) {
      avviso({ tipo: 'successo', testo: aggiunti === 1 ? 'File allegato' : `${aggiunti} file allegati` })
      onCambiati()
    }
  }

  const esegui = async (azione: () => Promise<void>) => {
    try {
      await azione()
    } catch (e) {
      avviso({ tipo: 'errore', testo: messaggioErrore(e) })
    }
  }

  const togli = (a: AllegatoApi) =>
    esegui(async () => {
      await api.togliAllegato(a.id)
      setDaConfermare(null)
      avviso({ tipo: 'successo', testo: `«${a.nome}» tolto dagli allegati` })
      onCambiati()
    })

  const occupato = inArrivo.length > 0

  return (
    <div
      onDragEnter={(e) => conFile(e) && setSopra(true)}
      onDragOver={(e) => {
        if (!conFile(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = occupato ? 'none' : 'copy'
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSopra(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setSopra(false)
        if (!occupato) void carica(Array.from(e.dataTransfer.files))
      }}
    >
      <Scheda
        titolo="Allegati"
        icona={<Paperclip />}
        corpo="p-2"
        className={cx('transition-shadow', sopra && 'ring-2 ring-accent')}
        azioni={
          <Pulsante taglia="sm" variante="fantasma" icona={<Plus />} onClick={() => scelta.current?.click()} disabled={occupato}>
            Aggiungi file
          </Pulsante>
        }
      >
        <input
          ref={scelta}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            const file = Array.from(e.target.files ?? [])
            e.target.value = ''
            void carica(file)
          }}
        />

        {elenco.length === 0 && !occupato ? (
          <button
            type="button"
            onClick={() => scelta.current?.click()}
            className={cx(
              'flex w-full flex-col items-center gap-1 rounded-lg border border-dashed px-4 py-6 text-center transition-colors',
              sopra ? 'border-accent bg-accent-soft' : 'border-line-strong hover:bg-surface-2',
            )}
          >
            <Upload className="size-5 text-fg-3" />
            <span className="text-[0.9rem] font-medium text-fg-2">Trascina qui foto, PDF o scansioni</span>
            <span className="text-[0.8rem] text-fg-3">oppure fai clic per sceglierli · fino a 50 MB ciascuno</span>
          </button>
        ) : (
          <ul>
            {elenco.map((a) => (
              <li
                key={a.id}
                className="group flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-surface-2"
                onMouseLeave={() => daConfermare === a.id && setDaConfermare(null)}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-fg-2 [&_svg]:size-4" title={NOMI[a.tipo]}>
                  {ICONE[a.tipo]}
                </span>
                <button
                  type="button"
                  onClick={() => void esegui(() => api.apriAllegato(a.id))}
                  className="min-w-0 flex-1 text-left"
                  title={`Apri ${a.nome}`}
                >
                  <span className="block truncate text-[0.92rem] font-medium text-fg group-hover:underline">{a.nome}</span>
                  <span className="block truncate text-[0.78rem] text-fg-3">
                    {[dimensione(a.dimensione), maiuscolaIniziale(fmt(a.aggiuntoIl, 'd MMM yyyy')), a.autore].filter(Boolean).join(' · ')}
                  </span>
                </button>
                <div className={cx('flex shrink-0 items-center gap-0.5 transition-opacity', daConfermare === a.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100')}>
                  {daConfermare !== a.id && (
                    <button
                      type="button"
                      onClick={() => void esegui(() => api.mostraAllegato(a.id))}
                      aria-label={`Mostra ${a.nome} nella cartella`}
                      title="Mostra nella cartella"
                      className="inline-flex size-7 items-center justify-center rounded-md text-fg-3 hover:bg-surface-3 hover:text-fg"
                    >
                      <FolderOpen className="size-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => (daConfermare === a.id ? void togli(a) : setDaConfermare(a.id))}
                    aria-label={`Togli ${a.nome}`}
                    title="Togli dagli allegati"
                    className={cx(
                      'inline-flex h-7 items-center justify-center rounded-md px-1.5 text-[0.8rem] font-medium',
                      daConfermare === a.id ? 'bg-danger text-white' : 'text-fg-3 hover:bg-surface-3 hover:text-fg',
                    )}
                  >
                    {daConfermare === a.id ? 'Togli' : <Trash2 className="size-4" />}
                  </button>
                </div>
              </li>
            ))}
            {inArrivo.map((nome, i) => (
              <li key={`${nome}-${i}`} className="flex items-center gap-3 rounded-lg px-2 py-1.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-fg-3">
                  {i === 0 ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
                </span>
                <span className="min-w-0 flex-1 truncate text-[0.92rem] text-fg-3">{nome}</span>
                <span className="text-[0.78rem] text-fg-3">{i === 0 ? 'Salvataggio…' : 'In attesa'}</span>
              </li>
            ))}
          </ul>
        )}
      </Scheda>
    </div>
  )
}
