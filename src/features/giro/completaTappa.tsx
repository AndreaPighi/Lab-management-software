import { useState } from 'react'
import { ClipboardPlus } from 'lucide-react'
import { azioni, leggi } from '../../api/mock/store'
import type { Tappa } from '../../api/types'
import { clienteDi, codiceBreve, contattoDi, lavorazioneDi, nomeContatto } from '../../api/selettori'
import { useAvviso } from '../../components/avvisi'
import { Dialogo } from '../../components/dialogo'
import { Pulsante } from '../../components/ui'
import { useCreazione } from '../layout/creazione'

/**
 * Segna una tappa del giro come fatta (§4.1 e §4.4):
 * - consegna → la lavorazione passa a "Consegnata";
 * - ritiro di un nuovo lavoro → propone di registrare subito la lavorazione.
 */
export function useCompletaTappa() {
  const avviso = useAvviso()
  const crea = useCreazione()
  const [ritiro, setRitiro] = useState<Tappa | null>(null)

  const completa = (t: Tappa, fatto: boolean) => {
    const prima = leggi()
    if (t.tipo === 'consegna' && t.lavorazioneId) {
      const l = lavorazioneDi(prima, t.lavorazioneId)!
      if (fatto) {
        azioni.cambiaStato(l.id, 's-consegnata')
        avviso({ tipo: 'successo', testo: `Lavorazione ${codiceBreve(l.codice)} consegnata`, annulla: () => azioni.ripristina(prima) })
      } else {
        const precedente = [...l.storico].reverse().find((c) => c.aStatoId !== 's-consegnata')?.aStatoId ?? 's-pronta'
        azioni.cambiaStato(l.id, precedente, 'Consegna annullata')
      }
      return
    }
    if (t.attivitaId) {
      azioni.completaAttivita(t.attivitaId, fatto)
      if (fatto && t.tipo === 'ritiro' && !t.lavorazioneId) {
        setRitiro(t)
        return
      }
      if (fatto) avviso({ tipo: 'successo', testo: 'Tappa completata', annulla: () => azioni.ripristina(prima) })
    }
  }

  const s = leggi()
  const cliente = ritiro ? clienteDi(s, ritiro.clienteId) : undefined
  const contatto = ritiro ? contattoDi(s, ritiro.contattoId) : undefined

  const dialogo = (
    <Dialogo
      aperto={!!ritiro}
      onChiudi={() => setRitiro(null)}
      titolo="Ritiro fatto"
      descrizione={`${cliente?.nome ?? ''}${contatto ? ` · ${nomeContatto(contatto)}` : ''}`}
      piede={
        <>
          <Pulsante
            onClick={() => {
              // Il ritiro resta tra i "ritiri da registrare" finché la lavorazione non viene creata.
              setRitiro(null)
              avviso({ tipo: 'info', testo: 'Il ritiro resta in “Da registrare” nella pagina Oggi' })
            }}
          >
            Più tardi
          </Pulsante>
          <Pulsante
            variante="primario"
            icona={<ClipboardPlus />}
            onClick={() => {
              const t = ritiro!
              setRitiro(null)
              crea.lavorazione({ clienteId: t.clienteId, prescrittoreId: t.contattoId, daRitiroId: t.attivitaId })
            }}
          >
            Registra ora la lavorazione
          </Pulsante>
        </>
      }
    >
      <p className="text-fg-2">
        Vuoi registrare subito la lavorazione con i dati della comanda? Studio, dentista e data di ricezione sono già compilati.
      </p>
    </Dialogo>
  )

  return { completa, dialogo }
}
