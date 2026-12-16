import { azioni, useArchivio } from '../api/mock/store'
import { utenti } from '../api/mock/dati-demo'
import { DESKTOP } from '../api/piattaforma'
import { azioniDesktop, useDesktop } from '../api/sessione-desktop'
import type { Permessi, Profilo } from '../api/types'

/*
 * Sessione del profilo che sta lavorando.
 * Nel programma desktop arriva dalla logica applicativa; nel prototipo dall'archivio in memoria.
 * DESKTOP non cambia mai durante l'esecuzione, quindi gli hook vengono chiamati sempre nello stesso ordine.
 */

/** Il profilo che sta usando il programma. */
export function useUtente(): Profilo {
  if (DESKTOP) {
    return useDesktop((s) => s.sessione!.utente)
  }
  const id = useArchivio((s) => s.utenteId)
  return utenti.find((u) => u.id === id)!
}

/** Vero se il profilo attivo ha il permesso indicato (es. vedere i prezzi). */
export function usePermesso(chiave: keyof Permessi): boolean {
  if (DESKTOP) {
    return useDesktop((s) => !!s.sessione?.permessi[chiave])
  }
  return useArchivio((s) => {
    const ruolo = utenti.find((u) => u.id === s.utenteId)!.ruolo
    return s.permessi[ruolo][chiave]
  })
}

/** Blocca il programma: per rientrare serve il PIN. */
export const bloccaProgramma = () => (DESKTOP ? void azioniDesktop.blocca() : azioni.blocca())

/** Esce dal profilo: all'accesso si sceglie di nuovo il profilo. */
export const esciDalProfilo = () => (DESKTOP ? void azioniDesktop.esci() : azioni.esci())
