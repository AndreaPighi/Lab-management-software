import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { setDefaultOptions } from 'date-fns'
import { it } from 'date-fns/locale'
import './index.css'
import { App } from './App'

// Tutte le date in italiano, settimana da lunedì.
setDefaultOptions({ locale: it, weekStartsOn: 1 })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
