# Gestionale Laboratorio Odontotecnico

Applicazione desktop per Windows per gestire, in un unico posto, il lavoro quotidiano di un laboratorio odontotecnico:
clienti (studi dentistici e dentisti), lavorazioni, consegne e ritiri, agenda, attività e promemoria.

Funziona completamente in locale: nessun abbonamento, nessun servizio cloud obbligatorio, nessuna telemetria.

## Stato del progetto

| Fase | Contenuto | Stato |
|---|---|---|
| Analisi dei requisiti | Domande e risposte sul funzionamento del laboratorio | Completata (primo giro) |
| Fase 1 – Analisi e progettazione | [`docs/01-analisi-e-progettazione.md`](docs/01-analisi-e-progettazione.md) | In revisione |
| Fase 2 – Progettazione dell'interfaccia | Prototipo navigabile delle schermate principali | In corso |
| Fase 3 – Sviluppo | Moduli sviluppati e verificati uno alla volta | Da iniziare |
| Fase 4 – Test e controllo qualità | | Da iniziare |
| Fase 5 – Consegna | Installer `.exe`, versione portatile, manuali | Da iniziare |

## Regola importante sui dati

Questa repository contiene **solo il codice** del programma.
I dati del laboratorio (database, allegati, backup) restano esclusivamente sul PC del laboratorio
e non devono mai essere copiati qui: contengono dati personali e sanitari dei pazienti.
Il file `.gitignore` blocca già i formati di database e di backup.
