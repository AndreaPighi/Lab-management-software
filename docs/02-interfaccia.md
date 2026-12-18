# Fase 2 – Proposta di interfaccia

Questo documento accompagna il **prototipo navigabile** dell'interfaccia.
Serve a far vedere come funzionerà il programma *prima* di costruirne il motore (database, backup, installer).

## Come aprire il prototipo

Il prototipo è un unico file: [`docs/prototipo/index.html`](prototipo/index.html).

1. Aggiorna la cartella del progetto (`git pull`) oppure scarica il file da GitHub.
2. Fai doppio clic su `docs/prototipo/index.html`: si apre nel browser (Edge o Chrome).
3. Non serve installare nulla e non serve internet.

## Cosa è vero e cosa no

| | Nel prototipo | Nel programma finito |
|---|---|---|
| Dati | **Inventati**, con date calcolate rispetto a oggi | Solo i dati inseriti dal laboratorio |
| Salvataggio | Nessuno: ricaricando la pagina si riparte da capo | Database SQLite sul PC, con backup automatici |
| Clic, trascinamenti, moduli | Funzionano davvero sui dati di esempio | Uguali, ma salvati |
| Esportazione CSV del riepilogo mensile | Funziona | Funziona, più Excel e PDF |
| Stampa del cedolino di consegna | Funziona (anteprima e stampa A5) | Funziona |
| PDF, allegati, copie di sicurezza | Solo mostrati | Funzionanti (allegati e copie già nel programma desktop) |
| Impostazioni | Alcune sezioni mostrano solo la struttura | Complete |

La striscia gialla in alto ricorda sempre che si tratta di un prototipo.
Le date dei campi data seguono la lingua del browser: su Windows in italiano compaiono come gg/mm/aaaa.

## Accesso con profilo e PIN

All'apertura si sceglie chi sta lavorando e si inserisce il PIN. **Nel prototipo il PIN di tutti i profili è 1234.**

| Profilo | Cosa vede |
|---|---|
| **Christian** (titolare, odontotecnico) | Tutto |
| **Segretario** | Tutto tranne le impostazioni e le eliminazioni definitive |

I permessi si cambiano in **Impostazioni → Profili**, e valgono subito: prova a togliere al segretario il permesso sui prezzi, poi entra come Segretario: la colonna dei prezzi sparisce.
Dal menu del profilo, in basso a sinistra, si **blocca** il programma (anche con `Ctrl` + `L`) o si cambia profilo.

## Le schermate

| Schermata | A cosa serve | Cosa provare |
|---|---|---|
| **Oggi** | Il colpo d'occhio della giornata: saluto, avanzamento del giro, consegne dei prossimi giorni, ritardi e scadenze, appuntamenti, attività, cose da sistemare | Segna come fatta una tappa del giro e guarda l'anello avanzare; “Personalizza” per scegliere e ordinare i riquadri |
| **Lavorazioni** | Elenco di tutti i lavori con filtri rapidi (aperte, in ritardo, in consegna questa settimana, consegnate) | Ordina per consegna; passa a **Lavagna** e trascina una scheda in un'altra colonna (c'è “Annulla”) |
| **Scheda lavorazione** | Tutto su un lavoro: voci con lo schema dei denti disegnato, materiale ricevuto, allegati, comunicazioni, storico | “Cambia stato”, “Sposta” la consegna; dal menu “…”: “Stampa cedolino”, “Crea rifacimento”, “Affida a laboratorio esterno”, “Sospendi” |
| **Agenda** | Giorno, settimana, mese, elenco. Mostra appuntamenti, consegne, ritiri e attività, con le festività italiane | Trascina un appuntamento, allungalo, clicca su una fascia vuota per crearne uno |
| **Giro** | Ritiri e consegne del giorno in ordine di percorso | Riordina le tappe trascinandole; segna un ritiro come fatto: propone di registrare subito la lavorazione; “Cedolini” stampa i cedolini di tutte le consegne del giorno |
| **Attività** | Promemoria e cose da fare, raggruppate per scadenza | Aggiungine una dalla barra in alto |
| **Clienti** | Studi, catene e privati | Apri “Clinica Dentale Lumen”: dentisti, “Da ricordare sempre”, lavori aperti, comunicazioni |
| **Riepiloghi** | Chiusura del mese **per dentista** (base per la fattura mensile) e statistiche | Cambia mese; “Excel” scarica il CSV; “Statistiche” |
| **Impostazioni** | Dati del laboratorio e logo, profili e permessi, stati, tipologie e materiali, agenda e orari, aspetto, copie di sicurezza, privacy | “Profili”: accendi o spegni i permessi di ogni ruolo; “Aspetto”: tema chiaro/scuro e testo più grande |

### Scorciatoie da tastiera

| Tasti | Azione |
|---|---|
| `Ctrl` + `K` | Ricerca globale (clienti, lavorazioni, pazienti, appuntamenti, attività) |
| `Ctrl` + `L` | Blocca il programma (per rientrare serve il PIN) |
| `N` | Nuova lavorazione |
| `R` | Nuovo ritiro da fare |
| `A` | Nuovo appuntamento |
| `T` | Nuova attività |

## Scelte di interfaccia

- **Il marchio del laboratorio**: logo (un dente con la “C” di Christian), menu laterale color petrolio e cedolini con lo stesso stile.
- **Ognuno il suo accesso**: profilo e PIN, e ciascuno vede solo ciò che gli serve.
- **Poche persone al lavoro**: niente passaggi inutili; le azioni più frequenti (registrare un ritiro, segnare una consegna, spostare una data) sono a uno o due clic.
- **La consegna è il dato più importante**: ogni lavoro mostra sempre quanto manca, con colori riservati (rosso = in ritardo, ambra = oggi, grigio = più avanti) affiancati sempre da testo e icona, mai solo dal colore.
- **Giorni lavorativi**: le scorciatoie per la data di consegna (+3, +5, +7, +10 giorni) saltano sabato, domenica e festività.
- **Il giro nasce da sé**: i ritiri da fare e le consegne del giorno compongono automaticamente il giro, che si può riordinare.
- **Riepilogo per dentista**: base per la fattura mensile, che resta nel programma delle fatture già in uso.
- **Il colore solo quando conta**: rosso per i ritardi, ambra per le consegne di oggi, verde acqua per le azioni. Stati e tipi si riconoscono dal pallino, su etichette neutre.
- **Pagina Oggi essenziale**: in partenza mostra solo ciò che serve ogni giorno; grafici e riquadri in più si attivano da “Personalizza”.
- **Tema chiaro e scuro**, testo ingrandibile, interfaccia tutta in italiano.
- **Leggero**: tutto il prototipo pesa circa 1,2 MB, caratteri compresi, e funziona senza internet.

## Cosa serve sapere dal laboratorio

Le decisioni prese sono nel §14 del [documento di analisi](01-analisi-e-progettazione.md).
Ogni impressione sul prototipo (cosa manca, cosa è di troppo, cosa non è chiaro) aiuta a sistemarlo prima dello sviluppo.
