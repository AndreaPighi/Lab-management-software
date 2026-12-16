import { useEffect, useState } from 'react'

export type Tema = 'chiaro' | 'scuro' | 'sistema'

const CHIAVE = 'gl-tema'

function applica(t: Tema) {
  const scuro = t === 'scuro' || (t === 'sistema' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', scuro)
}

/** Tema chiaro, scuro o "come il sistema" (segue l'impostazione di Windows). */
export function useTema() {
  const [tema, setTema] = useState<Tema>(() => (localStorage.getItem(CHIAVE) as Tema) || 'sistema')

  useEffect(() => {
    applica(tema)
    localStorage.setItem(CHIAVE, tema)
    if (tema !== 'sistema') return
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const cb = () => applica('sistema')
    mq.addEventListener('change', cb)
    return () => mq.removeEventListener('change', cb)
  }, [tema])

  return [tema, setTema] as const
}

export function useTestoGrande() {
  const [grande, setGrande] = useState(() => localStorage.getItem('gl-testo') === 'grande')
  useEffect(() => {
    document.documentElement.classList.toggle('testo-grande', grande)
    localStorage.setItem('gl-testo', grande ? 'grande' : 'normale')
  }, [grande])
  return [grande, setGrande] as const
}
