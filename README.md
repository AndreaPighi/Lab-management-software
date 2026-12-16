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
| Fase 3 – Sviluppo | Moduli sviluppati e verificati uno alla volta | Da iniziare |
| Fase 4 – Test e controllo qualità | | Da iniziare |
| Fase 5 – Consegna | Installer `.exe`, versione portatile, manuali | Da iniziare |

## Provare il prototipo

Apri `docs/prototipo/index.html` con un doppio clic: si apre nel browser e funziona senza internet.
I dati sono inventati e le modifiche non vengono salvate. Il PIN di prova di tutti i profili è `1234`. Dettagli in [`docs/02-interfaccia.md`](docs/02-interfaccia.md).

## Sviluppo

Serve [Node.js](https://nodejs.org) 22 o successivo.

```bash
npm install
npm run dev               # interfaccia in sviluppo su http://localhost:1420
npm run build:prototipo   # rigenera docs/prototipo/index.html
```

## Regola importante sui dati

Questa repository contiene **solo il codice** del programma.
I dati del laboratorio (database, allegati, backup) restano esclusivamente sul PC del laboratorio
e non devono mai essere copiati qui: contengono dati personali e sanitari dei pazienti.
Il file `.gitignore` blocca già i formati di database e di backup.
