# Gestionale – Laboratorio Odontotecnico Christian

Applicazione desktop per Windows per gestire, in un unico posto, il lavoro quotidiano di un laboratorio odontotecnico:
clienti (studi dentistici e dentisti), lavorazioni, consegne e ritiri, agenda, attività e promemoria.

Funziona completamente in locale: nessun abbonamento, nessun servizio cloud obbligatorio, nessuna telemetria.

## Stato del progetto

| Fase | Contenuto | Stato |
|---|---|---|
| Analisi dei requisiti | Domande e risposte sul funzionamento del laboratorio | Completata (primo giro) |
| Fase 1 – Analisi e progettazione | [`docs/01-analisi-e-progettazione.md`](docs/01-analisi-e-progettazione.md) | In revisione |
| Fase 2 – Progettazione dell'interfaccia | [`docs/02-interfaccia.md`](docs/02-interfaccia.md) e prototipo [`docs/prototipo/index.html`](docs/prototipo/index.html) | In revisione |
| Fase 3 – Sviluppo | Moduli sviluppati e verificati uno alla volta (§12 del documento di progettazione) | In corso: pronti i moduli 0 (fondamenta), 1 (clienti), 2 (lavorazioni), 3 (agenda, giro, attività), 4 (pagina Oggi, ricerca, riepiloghi) e 5 (impostazioni, ripristino, aggiornamenti); prossimo il 6 (collaudo, manuale, versione 1.0) |
| Fase 4 – Test e controllo qualità | | Da iniziare |
| Fase 5 – Consegna | Installer `.exe`, versione portatile, manuali | Da iniziare |

## Provare il prototipo

Apri `docs/prototipo/index.html` con un doppio clic: si apre nel browser e funziona senza internet.
I dati sono inventati e le modifiche non vengono salvate. Il PIN di prova di tutti i profili è `1234`. Dettagli in [`docs/02-interfaccia.md`](docs/02-interfaccia.md).

## Il programma desktop

Il programma vero è un'applicazione [Tauri](https://tauri.app): interfaccia React, logica in Rust, dati in un file SQLite.

- **Primo avvio:** chiede il nome del laboratorio, il PIN del titolare e (facoltativo) il profilo del segretario.
- **Dati:** `%LOCALAPPDATA%\GestionaleLab\` (database `gestionale.db`, cartelle `allegati`, `backup` e `log`).
  Le prove di sviluppo usano `%LOCALAPPDATA%\GestionaleLab-sviluppo\`, così non toccano mai i dati veri.
- **Copie di sicurezza:** una al giorno in automatico, verificata subito dopo la creazione; si tengono 14 giorni.
  Contengono il database; gli allegati restano nella loro cartella e quelli tolti passano 14 giorni nel cestino.
- **Sezioni già collegate ai dati:** accesso, profili e permessi, dati del laboratorio, copie di sicurezza,
  clienti (studi e privati, dentisti e contatti, pazienti, comunicazioni, etichette, archiviazione),
  lavorazioni (elenco e lavagna, scheda con schema dell'arcata, stati e storico, materiale ricevuto,
  allegati, laboratorio esterno, rifacimenti, sospensioni, cedolino di consegna da stampare),
  giro delle consegne e dei ritiri, attività, agenda (appuntamenti, consegne e attività da trascinare),
  promemoria con notifica di Windows, pagina Oggi, ricerca, riepiloghi ed esportazioni in Excel,
  campi personalizzati, privacy, ripristino guidato di una copia.
- **Modalità dimostrativa:** Impostazioni → Programma. Apre dati inventati in una cartella a parte, senza toccare quelli veri.
- **Aggiornamenti:** Impostazioni → Programma → «Controlla aggiornamenti». È l'unico momento in cui il programma si collega
  a Internet, e solo se lo si preme.
- **Installer e versione portatile:** GitHub li crea da solo a ogni modifica del programma (pagina *Actions* → ultima esecuzione →
  *Artifacts* → `installer-windows` e `versione-portatile`). Per una versione ufficiale: aggiornare il numero di versione in
  `src-tauri/tauri.conf.json` e pubblicare l'etichetta corrispondente (es. `v0.2.0`): i due file vengono allegati alla *Release*.

## Sviluppo

Servono [Node.js](https://nodejs.org) 22 o successivo e, per il programma desktop, Rust con gli strumenti di compilazione di Visual Studio (solo sul PC di chi sviluppa, non su quello del laboratorio).

```bash
npm install
npm run dev               # interfaccia (prototipo) su http://localhost:1420
npm run build:prototipo   # rigenera docs/prototipo/index.html
npx tauri dev             # programma desktop in sviluppo (cartella dati di prova)
                          # GESTIONALE_CARTELLA_PROVA=NomeCartella sceglie un'altra cartella dati (solo in sviluppo)
npx tauri build           # installer: src-tauri/target/release/bundle/nsis/*.exe
powershell -ExecutionPolicy Bypass -File scripts/portatile.ps1   # versione portatile, dopo tauri build
cd src-tauri && cargo test  # test automatici della logica (database, PIN, permessi, copie, clienti, lavorazioni, allegati)
```

## Regola importante sui dati

Questa repository contiene **solo il codice** del programma.
I dati del laboratorio (database, allegati, backup) restano esclusivamente sul PC del laboratorio
e non devono mai essere copiati qui: contengono dati personali e sanitari dei pazienti.
Il file `.gitignore` blocca già i formati di database e di backup.
