import { HashRouter, Route, Routes } from 'react-router'
import { FornitoreAvvisi } from './components/avvisi'
import { FornitoreCreazione } from './features/layout/creazione'
import { Struttura } from './features/layout/Struttura'
import { Oggi } from './features/oggi/Oggi'
import { Lavorazioni } from './features/lavorazioni/Lavorazioni'
import { SchedaLavorazione } from './features/lavorazioni/SchedaLavorazione'
import { Agenda } from './features/agenda/Agenda'
import { Giro } from './features/giro/Giro'
import { Attivita } from './features/attivita/Attivita'
import { Clienti } from './features/clienti/Clienti'
import { SchedaCliente } from './features/clienti/SchedaCliente'
import { Riepiloghi } from './features/riepiloghi/Riepiloghi'
import { Impostazioni } from './features/impostazioni/Impostazioni'
import { Accesso } from './features/accesso/Accesso'
import { useArchivio } from './api/mock/store'

/**
 * Navigazione con HashRouter: funziona sia nel programma desktop (Tauri)
 * sia aprendo il prototipo come file locale, senza server.
 */
/** Il prototipo: dati di esempio in memoria, tutte le sezioni navigabili. */
export function AppPrototipo() {
  const connesso = useArchivio((s) => s.connesso)
  if (!connesso) return <Accesso />
  return (
    <HashRouter>
      <FornitoreAvvisi>
        <FornitoreCreazione>
          <Routes>
            <Route element={<Struttura />}>
              <Route index element={<Oggi />} />
              <Route path="lavorazioni" element={<Lavorazioni />} />
              <Route path="lavorazioni/:id" element={<SchedaLavorazione />} />
              <Route path="agenda" element={<Agenda />} />
              <Route path="giro" element={<Giro />} />
              <Route path="attivita" element={<Attivita />} />
              <Route path="clienti" element={<Clienti />} />
              <Route path="clienti/:id" element={<SchedaCliente />} />
              <Route path="riepiloghi" element={<Riepiloghi />} />
              <Route path="impostazioni" element={<Impostazioni />} />
              <Route path="impostazioni/:sezione" element={<Impostazioni />} />
              <Route path="*" element={<Oggi />} />
            </Route>
          </Routes>
        </FornitoreCreazione>
      </FornitoreAvvisi>
    </HashRouter>
  )
}
