import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Modalità "prototipo": produce un unico file HTML autonomo (docs/prototipo),
// apribile con un doppio clic, senza installazione e senza Internet.
export default defineConfig(({ mode }) => {
  const prototipo = mode === 'prototipo'
  return {
    base: './',
    plugins: [react(), tailwindcss(), ...(prototipo ? [viteSingleFile()] : [])],
    build: prototipo
      ? { outDir: 'docs/prototipo', emptyOutDir: true, assetsInlineLimit: 100_000_000 }
      : { outDir: 'dist' },
    server: { port: 1420, strictPort: true },
  }
})
