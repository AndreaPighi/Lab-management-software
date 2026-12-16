import type { Tono } from '../api/types'

/** Classi per etichette e pillole colorate, leggibili sia nel tema chiaro che scuro. */
export const pillola: Record<Tono, string> = {
  slate: 'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-400/12 dark:text-slate-300 dark:ring-slate-400/20',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-400/12 dark:text-blue-300 dark:ring-blue-400/25',
  sky: 'bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-400/12 dark:text-sky-300 dark:ring-sky-400/25',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-400/12 dark:text-violet-300 dark:ring-violet-400/25',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-400/12 dark:text-amber-300 dark:ring-amber-400/25',
  orange: 'bg-orange-50 text-orange-800 ring-orange-200 dark:bg-orange-400/12 dark:text-orange-300 dark:ring-orange-400/25',
  teal: 'bg-teal-50 text-teal-800 ring-teal-200 dark:bg-teal-400/12 dark:text-teal-300 dark:ring-teal-400/25',
  green: 'bg-green-50 text-green-800 ring-green-200 dark:bg-green-400/12 dark:text-green-300 dark:ring-green-400/25',
  red: 'bg-red-50 text-red-700 ring-red-200 dark:bg-red-400/12 dark:text-red-300 dark:ring-red-400/25',
  pink: 'bg-pink-50 text-pink-700 ring-pink-200 dark:bg-pink-400/12 dark:text-pink-300 dark:ring-pink-400/25',
  gray: 'bg-gray-100 text-gray-700 ring-gray-200 dark:bg-gray-400/12 dark:text-gray-300 dark:ring-gray-400/20',
}

export const punto: Record<Tono, string> = {
  slate: 'bg-slate-400',
  blue: 'bg-blue-500',
  sky: 'bg-sky-500',
  violet: 'bg-violet-500',
  amber: 'bg-amber-500',
  orange: 'bg-orange-500',
  teal: 'bg-teal-500',
  green: 'bg-green-500',
  red: 'bg-red-500',
  pink: 'bg-pink-500',
  gray: 'bg-gray-400',
}

/** Colori pieni per eventi di calendario e barre dei grafici. */
export const pieno: Record<Tono, string> = {
  slate: 'bg-slate-100 text-slate-800 dark:bg-slate-500/25 dark:text-slate-100',
  blue: 'bg-blue-100 text-blue-900 dark:bg-blue-500/25 dark:text-blue-100',
  sky: 'bg-sky-100 text-sky-900 dark:bg-sky-500/25 dark:text-sky-100',
  violet: 'bg-violet-100 text-violet-900 dark:bg-violet-500/25 dark:text-violet-100',
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-500/25 dark:text-amber-100',
  orange: 'bg-orange-100 text-orange-900 dark:bg-orange-500/25 dark:text-orange-100',
  teal: 'bg-teal-100 text-teal-900 dark:bg-teal-500/25 dark:text-teal-100',
  green: 'bg-green-100 text-green-900 dark:bg-green-500/25 dark:text-green-100',
  red: 'bg-red-100 text-red-900 dark:bg-red-500/25 dark:text-red-100',
  pink: 'bg-pink-100 text-pink-900 dark:bg-pink-500/25 dark:text-pink-100',
  gray: 'bg-gray-100 text-gray-800 dark:bg-gray-500/25 dark:text-gray-100',
}

export const barra: Record<Tono, string> = {
  slate: 'bg-slate-500',
  blue: 'bg-blue-500',
  sky: 'bg-sky-500',
  violet: 'bg-violet-500',
  amber: 'bg-amber-500',
  orange: 'bg-orange-500',
  teal: 'bg-teal-600 dark:bg-teal-400',
  green: 'bg-green-600',
  red: 'bg-red-500',
  pink: 'bg-pink-500',
  gray: 'bg-gray-400',
}
