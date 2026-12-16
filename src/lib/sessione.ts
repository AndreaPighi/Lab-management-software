import { useArchivio } from '../api/mock/store'
import { utenti } from '../api/mock/dati-demo'
import type { Permessi } from '../api/types'

/** Il profilo che sta usando il programma. */
export function useUtente() {
  const id = useArchivio((s) => s.utenteId)
  return utenti.find((u) => u.id === id)!
}

/** Vero se il profilo attivo ha il permesso indicato (es. vedere i prezzi). */
export function usePermesso(chiave: keyof Permessi) {
  return useArchivio((s) => {
    const ruolo = utenti.find((u) => u.id === s.utenteId)!.ruolo
    return s.permessi[ruolo][chiave]
  })
}
