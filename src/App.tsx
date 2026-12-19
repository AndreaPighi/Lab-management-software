import { lazy, Suspense } from 'react'
import { DESKTOP, SCHERMO } from './api/piattaforma'

/*
 * Due applicazioni con la stessa interfaccia:
 * - il programma desktop, collegato al database tramite la logica applicativa (Rust);
 * - il prototipo, con dati di esempio in memoria, apribile anche come file nel browser.
 * Ognuna carica solo il codice che le serve. Il programma può aprire anche la schermata del laboratorio,
 * in una finestra sua.
 */
const AppDesktop = lazy(() => import('./desktop/AppDesktop').then((m) => ({ default: m.AppDesktop })))
const SchermoLaboratorio = lazy(() => import('./desktop/schermo/SchermoLaboratorio').then((m) => ({ default: m.SchermoLaboratorio })))
const AppPrototipo = lazy(() => import('./AppPrototipo').then((m) => ({ default: m.AppPrototipo })))

export function App() {
  return <Suspense fallback={null}>{SCHERMO ? <SchermoLaboratorio /> : DESKTOP ? <AppDesktop /> : <AppPrototipo />}</Suspense>
}
