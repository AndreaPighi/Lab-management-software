const euro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' })
const euroIntero = new Intl.NumberFormat('it-IT', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
})

/** Gli importi sono sempre in centesimi (numeri interi). */
export const prezzo = (centesimi: number) => euro.format(centesimi / 100)
export const prezzoArrotondato = (centesimi: number) => euroIntero.format(centesimi / 100)

export const numero = (n: number) => new Intl.NumberFormat('it-IT').format(n)

export const percentuale = (n: number) =>
  new Intl.NumberFormat('it-IT', { style: 'percent', maximumFractionDigits: 0 }).format(n)

export const plurale = (n: number, uno: string, molti: string) => `${n} ${n === 1 ? uno : molti}`

/** Unisce classi CSS ignorando i valori vuoti. */
export const cx = (...classi: (string | false | null | undefined)[]) => classi.filter(Boolean).join(' ')

/** Confronto testuale che ignora maiuscole e accenti (usato dalla ricerca). */
export const normalizza = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

export const contiene = (testo: string | undefined, query: string) =>
  !!testo && normalizza(testo).includes(normalizza(query))

export const iniziali = (nome: string) =>
  nome
    .split(/\s+/)
    .filter((p) => p && !/^dott/i.test(p))
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')
