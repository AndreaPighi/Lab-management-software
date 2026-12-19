/**
 * Vero quando l'interfaccia gira dentro il programma desktop (Tauri), falso nel prototipo aperto nel browser.
 * Il valore non cambia mai durante l'esecuzione: si può usare anche per scegliere quali hook chiamare.
 */
export const DESKTOP = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

/** La finestra della schermata del laboratorio, aperta dal programma accanto a quella principale. */
export const SCHERMO = DESKTOP && window.location.hash === '#/laboratorio'
