import { lazy, Suspense } from 'react'
import { DESKTOP } from './api/piattaforma'

/*
 * Due applicazioni con la stessa interfaccia:
 * - il programma desktop, collegato al database tramite la logica applicativa (Rust);
 * - il prototipo, con dati di esempio in memoria, apribile anche come file nel browser.
 * Ognuna carica solo il codice che le serve.
 */
const AppDesktop = lazy(() => import('./desktop/AppDesktop').then((m) => ({ default: m.AppDesktop })))
const AppPrototipo = lazy(() => import('./AppPrototipo').then((m) => ({ default: m.AppPrototipo })))

export function App() {
  return <Suspense fallback={null}>{DESKTOP ? <AppDesktop /> : <AppPrototipo />}</Suspense>
}
