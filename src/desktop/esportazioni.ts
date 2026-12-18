import { useState } from 'react'
import { api, messaggioErrore, type EsportatoApi } from '../api/desktop'
import { useAvviso } from '../components/avvisi'

/** Il nome della cartella da mostrare: quella dei download di Windows in italiano si chiama "Download". */
function nomeCartella(percorso: string) {
  const ultima = percorso.split(/[\\/]/).filter(Boolean).pop() ?? percorso
  return ultima.toLowerCase() === 'downloads' ? 'Download' : ultima
}

/**
 * Esporta in Excel: il programma salva il file (senza mai sovrascriverne uno) e prova ad aprirlo;
 * l'avviso dice dove è finito e offre di aprire la cartella.
 */
export function useEsporta() {
  const avviso = useAvviso()
  const [inCorso, setInCorso] = useState(false)

  const esporta = async (fai: () => Promise<EsportatoApi>) => {
    if (inCorso) return
    setInCorso(true)
    try {
      const r = await fai()
      avviso({
        tipo: 'successo',
        testo: `${r.nome} ${r.aperto ? 'aperto in Excel e salvato' : 'salvato'} in ${nomeCartella(r.cartella)}`,
        azione: {
          etichetta: 'Apri cartella',
          fai: () => void api.mostraEsportazione(r.nome).catch((err) => avviso({ tipo: 'errore', testo: messaggioErrore(err) })),
        },
        durata: 10_000,
      })
    } catch (err) {
      avviso({ tipo: 'errore', testo: messaggioErrore(err) })
    } finally {
      setInCorso(false)
    }
  }

  return { esporta, inCorso }
}
