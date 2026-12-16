/**
 * Collegamenti verso altri programmi: WhatsApp, email, telefono, mappe.
 * Si aprono solo quando l'utente li clicca (docs §9.2: il programma da solo non si collega a Internet).
 */
import { openUrl } from '@tauri-apps/plugin-opener'

/** Numero nel formato internazionale senza "+", es. "393331234567". Prefisso italiano se manca. */
export function numeroInternazionale(numero: string): string | null {
  let n = numero.replace(/[^\d+]/g, '')
  if (n.startsWith('+')) n = n.slice(1)
  else if (n.startsWith('00')) n = n.slice(2)
  else if (/^[03]\d{5,10}$/.test(n)) n = `39${n}`
  return n.length >= 8 ? n : null
}

/** Numero da usare per WhatsApp: quello WhatsApp, altrimenti il telefono se è un cellulare. */
export function numeroWhatsapp(whatsapp: string, telefono: string): string | null {
  if (whatsapp.trim()) return numeroInternazionale(whatsapp)
  const t = telefono.replace(/[^\d+]/g, '').replace(/^(\+39|0039)/, '')
  return t.startsWith('3') ? numeroInternazionale(t) : null
}

export const linkWhatsapp = (numero: string) => `https://wa.me/${numero}`
export const linkEmail = (email: string) => `mailto:${email}`
export const linkTelefono = (telefono: string) => `tel:${telefono.replace(/[^\d+]/g, '')}`
export const linkMappa = (indirizzo: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(indirizzo)}`

export function apri(url: string) {
  void openUrl(url).catch((e) => console.error('collegamento non aperto', e))
}

/** "Via Roma 1, 40100 Bologna (BO)" */
export function indirizzoCompleto(c: { via: string; cap: string; citta: string; provincia: string }) {
  const citta = [c.cap, c.citta].filter(Boolean).join(' ') + (c.provincia ? ` (${c.provincia})` : '')
  return [c.via, citta.trim()].filter(Boolean).join(', ')
}
