import { ErroreApi, messaggioErrore } from '../api/desktop'

/** Errori dei campi di un modulo: nome del campo → messaggio. */
export type Errori = Record<string, string | undefined>

/** Se l'errore riguarda un campo (per codice), va sotto quel campo; altrimenti in fondo alla finestra. */
export function smista(e: unknown, campi: Record<string, string>, setErrori: (e: Errori) => void, setGenerale: (m: string) => void) {
  const campo = e instanceof ErroreApi ? campi[e.codice] : undefined
  if (campo) setErrori({ [campo]: messaggioErrore(e) })
  else setGenerale(messaggioErrore(e))
}

export function ErroreGenerale({ testo }: { testo: string }) {
  return testo ? <p className="text-[0.9rem] font-medium text-danger" role="alert">{testo}</p> : null
}
