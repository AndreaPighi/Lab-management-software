# Fase 1 – Analisi e progettazione

**Progetto:** Gestionale del **Laboratorio Odontotecnico Christian**
**Versione del documento:** 1.1 – aggiornata con le risposte del 16 dicembre 2026
**Data:** 16 dicembre 2026

Questo documento raccoglie quanto emerso dall'analisi dei requisiti e descrive come verrà costruito il gestionale.
Le parti 1–5 descrivono **cosa farà** il programma e sono pensate per essere lette da tutti.
Le parti 6–11 descrivono **come è costruito** e servono soprattutto a chi sviluppa e mantiene il software.
La parte 14 raccoglie le **decisioni prese** e quelle ancora aperte.

---

## Indice

1. [Obiettivi](#1-obiettivi)
2. [Il laboratorio in sintesi](#2-il-laboratorio-in-sintesi)
3. [Funzionalità concordate](#3-funzionalità-concordate)
4. [Flussi di lavoro](#4-flussi-di-lavoro)
5. [Struttura delle schermate](#5-struttura-delle-schermate)
6. [Architettura software](#6-architettura-software)
7. [Tecnologie scelte e motivazioni](#7-tecnologie-scelte-e-motivazioni)
8. [Schema del database](#8-schema-del-database)
9. [Backup, sicurezza e protezione dei dati](#9-backup-sicurezza-e-protezione-dei-dati)
10. [Qualità del software](#10-qualità-del-software)
11. [Installazione, aggiornamenti e versione portatile](#11-installazione-aggiornamenti-e-versione-portatile)
12. [Piano di sviluppo](#12-piano-di-sviluppo)
13. [Limiti tecnici e rischi](#13-limiti-tecnici-e-rischi)
14. [Decisioni](#14-decisioni)
15. [Appendice – Registro delle risposte](#15-appendice--registro-delle-risposte)

---

## 1. Obiettivi

Il gestionale deve diventare **l'unico punto di riferimento** del laboratorio per sapere, in ogni momento:

- **cosa** c'è da fare (lavorazioni aperte, ritiri, consegne, attività);
- **per chi** (studio, dentista che ha prescritto, paziente);
- **entro quando** (data e, se serve, ora di consegna);
- **a che punto** è ogni lavoro (stato e storico).

Obiettivi concreti, in ordine di importanza:

1. **Non dimenticare nulla.** Sostituire lavagna, post-it e appunti sul telefono con un elenco affidabile di lavori, scadenze, ritiri e consegne.
2. **Organizzare la giornata.** Vedere subito cosa consegnare e ritirare oggi, dove andare ed entro che ora.
3. **Tenere traccia di tutto.** Storico di ogni lavoro, di ogni cliente e delle comunicazioni importanti.
4. **Chiudere il mese senza fatica.** Avere a fine mese, per ogni dentista, l'elenco dei lavori consegnati con i prezzi, da cui preparare la fattura.
5. **Essere leggero e semplice.** Il programma deve girare senza appesantire il PC e richiedere il minor numero possibile di clic per le operazioni quotidiane.

Cosa il gestionale **non** deve fare (per scelta, almeno nella prima versione):
seguire le fasi manuali della produzione (modellazione, fresaggio, ceramica…), emettere fatture elettroniche, gestire il magazzino, fare marketing o acquisizione clienti.

---

## 2. Il laboratorio in sintesi

| Aspetto | Situazione attuale |
|---|---|
| Persone | Una sola persona: il titolare, che è anche l'odontotecnico. |
| Utenti del gestionale | Due: Christian, titolare e odontotecnico, e il segretario. Ognuno con il proprio accesso. |
| Computer | Un PC recente con Windows 11. Si parte da un solo computer. |
| Clienti | Pochi studi dentistici (circa 5–6, da confermare), qualche catena. Ogni studio ha più dentisti. |
| Clienti privati | Occasionalmente pazienti privati che trovano il laboratorio su Google. |
| Partner | Altri laboratori a cui vengono affidati lavori che richiedono attrezzature non disponibili (soprattutto scheletrati). |
| Arrivo dei lavori | Il dentista chiama o scrive (telefono, WhatsApp); il laboratorio va a ritirare il lavoro di persona, con la comanda (prescrizione) e l'impronta. |
| Consegne e ritiri | Fatti personalmente, in auto o in moto. |
| Tipi di lavoro | Tutti: protesi fissa, mobile, implantologia, ortodonzia, bite, riparazioni e ribasature. |
| Organizzazione attuale | Nessun metodo strutturato: telefono, lavagna, post-it su ogni lavoro con la data di consegna. |
| Fatturazione | Mensile, per singolo dentista. Ogni lavoro viene consegnato con un cedolino con il prezzo; a fine mese si sommano i cedolini e si emette la fattura (con un programma separato). |
| Orari | Indicativamente dal lunedì al venerdì, dalle 8:00 alle 19:30, senza orari rigidi. |
| Software in uso | Exocad (CAD), occasionalmente. Un programma separato per le fatture. |

---

## 3. Funzionalità concordate

Le funzionalità sono divise in tre gruppi: **Versione 1** (la prima versione da usare ogni giorno),
**Versioni successive** (utili, ma rimandate di comune accordo) ed **Escluse**.

### 3.1 Versione 1

#### Dashboard ("Oggi")
- Schermata iniziale con la situazione della giornata.
- Riquadri predefiniti:
  - giro di oggi (ritiri e consegne);
  - lavorazioni in ritardo;
  - consegne dei prossimi giorni;
  - lavorazioni aperte per stato;
  - appuntamenti di oggi;
  - attività scadute e di oggi;
  - lavori sospesi da sollecitare;
  - ritiri da registrare.
- Indicatori: lavorazioni aperte, da consegnare questa settimana, consegnate nel mese, valore del mese, puntualità delle consegne.
- Grafico delle consegne delle ultime settimane.
- **Personalizzabile:** ogni utente sceglie quali riquadri vedere e in che ordine.
- Nel programma: visibili in partenza giro di oggi, ritardi e scadenze, appuntamenti, attività e "Da sistemare" (ritiri da registrare, lavorazioni sospese o presso laboratori esterni); da accendere, se servono, consegne dei prossimi giorni, lavorazioni per stato, ricevute e consegnate, copie di sicurezza. La pagina si aggiorna da sola dopo ogni modifica, ogni due minuti e a mezzanotte. Un avviso compare solo quando serve: dati del laboratorio da completare, copie di sicurezza ferme da più di tre giorni.
- **Schermo laboratorio** (pulsante nella pagina Oggi): una finestra a parte, a schermo intero, da tenere accesa al banco o su un secondo monitor.
  - Mostra in grande i ritardi e le consegne dei prossimi giorni di lavoro: lavoro, studio, stato, orario e codice. Le lavorazioni pronte sono in fondo e più chiare.
  - Si aggiorna da sola. Se in un giorno i lavori non ci stanno tutti, li mostra a turno.
  - Non contiene pazienti né prezzi (un privato compare come «Privato»): per questo si apre solo dopo il PIN, ma resta accesa anche con il programma bloccato.
  - Esc la chiude, F11 la riduce a finestra. Si chiude anche con il programma e quando si cambiano tutti i dati.

#### Clienti
- Tipi di cliente: **studio dentistico** (anche cliniche e catene) e **privato**.
- Scheda dello studio:
  - nome, indirizzo, telefono, numero WhatsApp, email;
  - etichette libere (per esempio "Catena");
  - stato (attivo o inattivo);
  - condizioni commerciali (note);
  - note generali;
  - un campo **"Da ricordare sempre"**, mostrato in evidenza ogni volta che si crea un lavoro per quello studio (per esempio "consegnare solo al mattino").
- **Dentisti dello studio**: nome, telefono, email. Ogni lavorazione indica il dentista che l'ha prescritta. La fatturazione mensile è per dentista.
- **Altri contatti dello studio** (segreteria, amministrazione).
- Nella scheda:
  - lavorazioni (in corso, consegnate, tutte) con filtri;
  - prossime consegne;
  - appuntamenti;
  - attività;
  - registro delle comunicazioni;
  - note;
  - allegati;
  - **andamento** degli ultimi 12 mesi, anche per singolo dentista: lavorazioni ricevute, puntualità, rifacimenti, valore, lavori più richiesti;
  - **prezzi concordati** con quello studio, quando sono diversi dal listino.
- **Pulsante WhatsApp**: apre la chat con lo studio o con il dentista.
- **Registro comunicazioni**: con un clic si annota una telefonata o un messaggio importante (canale, data e ora, una riga di testo), eventualmente collegato a una lavorazione.
- Ricerca rapida, filtri, archiviazione. L'eliminazione è possibile solo con una conferma esplicita.

#### Pazienti
- Nome, cognome, sesso; età registrata **sulla lavorazione** (età al momento del lavoro).
- Ogni paziente appartiene a uno studio. Quando un paziente torna, si ritrovano i suoi lavori precedenti.
- Nessun altro dato sanitario o clinico.

#### Lavorazioni
- **Codice automatico** progressivo per anno (per esempio `2026-0001`).
- Dati principali:
  - cliente, dentista prescrittore, paziente con età;
  - data di ricezione;
  - data di consegna con **ora facoltativa** ("entro le 12:00");
  - priorità, stato, descrizione, note.
- **Voci della lavorazione.** Una prescrizione corrisponde a una lavorazione, che può contenere più voci (per esempio due corone). Ogni voce ha:
  - tipologia;
  - elementi dentali, scelti cliccando su uno **schema dell'arcata** (numerazione FDI 11–48);
  - materiale e colore;
  - quantità e prezzo.

  Il prezzo totale è la somma delle voci.
- **Prezzo dal listino**: ogni tipologia può avere un prezzo per elemento, per arcata o a pezzo. Scegliendola, il prezzo della voce si compila da solo; si può sempre scrivere a mano e tornare al listino con un clic. Se lo studio ha un prezzo concordato, vale quello.
- **Giornate piene**: scegliendo la consegna si vede quante ce ne sono già quel giorno. Se la giornata è piena o il laboratorio è chiuso, il programma propone il giorno libero più vicino, prima e dopo. È un consiglio: si può confermare lo stesso.
- **Materiale ricevuto** dallo studio (impronta, modello, registrazione occlusale, componenti…), con l'indicazione di cosa va restituito.
- **Allegati** (foto, PDF, scansioni). Il gestionale ne conserva una copia nella propria cartella, in una sottocartella con il codice della lavorazione (fino a 50 MB per file). Le copie di sicurezza giornaliere contengono solo il database: vedi §9.4.
- **Stati personalizzabili**, con **storico** di ogni cambio (data, ora, chi l'ha fatto, nota facoltativa).
- **Prove dal dentista**: stato "In prova" per i lavori usciti per una prova e in attesa di rientro.
- **Rifacimenti**: un rifacimento è una nuova lavorazione collegata all'originale, con il motivo, per tenere traccia e fare statistiche.
- **Sospensioni**: motivo e data per sollecitare; alla data indicata compare un promemoria.
- **Lavori affidati a un laboratorio esterno**: laboratorio, data di invio, rientro previsto e rientro effettivo.
- **Campi personalizzati** configurabili dalle Impostazioni, anche solo per alcune categorie di lavoro.
- Due modi di vedere le lavorazioni:
  - **elenco** con filtri e ordinamento;
  - **lavagna**, a colonne per stato, con le schede trascinabili da una colonna all'altra: sostituisce la lavagna e i post-it.

#### Giro: ritiri e consegne
- **"Ritiro da fare"**: quando il dentista chiama, in pochi secondi si registra studio, dentista, giorno ed eventuale orario. Il ritiro compare nel giro di quel giorno.
- Le **consegne compaiono da sole** nel giro del giorno di consegna della lavorazione. Si possono spostare a un altro giorno.
- **Vista del giro** per giorno: elenco delle tappe con indirizzo, orario ("entro le…"), cosa ritirare o consegnare, ordine modificabile, pulsante per aprire il percorso nelle mappe.
- Quando si segna un ritiro come fatto, il programma propone di **registrare subito la lavorazione**, con i dati già compilati.
- Quando si segna una consegna come fatta, la lavorazione passa a "Consegnata" con data e ora.

#### Agenda
- Viste **giorno, settimana, mese ed elenco**, in italiano, con la settimana da lunedì.
- Un clic su un giorno o su una fascia oraria crea un impegno.
- Gli impegni si spostano **trascinandoli** e si allungano o accorciano tirandone il bordo.
- Tipi di impegno, con colori personalizzabili:
  - appuntamento con un dentista;
  - appuntamento con un paziente privato;
  - personale o altro;
  - promemoria.
- Nella stessa agenda, con stili **chiaramente distinguibili**:
  - le **scadenze delle lavorazioni**, con un'icona e un bordo dedicati, diverse dagli appuntamenti;
  - le tappe del giro;
  - le attività con scadenza.
- Ogni impegno ha:
  - titolo, data, ora di inizio e di fine;
  - cliente, dentista o lavorazione collegati;
  - luogo e note;
  - un segno di **fatto** (un impegno annullato si elimina).
- Le consegne, i ritiri e le attività si spostano di giorno (e di ora) trascinandoli anche nell'agenda; uno spostamento non valido (per esempio una consegna prima della ricezione) viene rifiutato e l'elemento torna al suo posto.
- Orari di lavoro, giorni lavorativi, **festività italiane** (calcolate in automatico, Pasqua compresa) e **chiusure** (per esempio ad agosto) impostabili.

#### Attività e promemoria
- Esempi: chiamare un cliente, ordinare componenti implantari, controllare un lavoro, ritirare, consegnare, chiedere informazioni.
- Collegabili a un cliente o a una lavorazione, oppure indipendenti.
- Priorità, scadenza (con ora facoltativa), promemoria, assegnazione a un utente.
- Si segnano come completate con un clic.
- **Notifiche di Windows** per i promemoria mentre il programma è aperto, e un **riepilogo all'apertura** ("Oggi: 3 consegne, 2 ritiri, 1 lavoro in ritardo").

#### Ricerca globale
- Si apre da ogni schermata con **Ctrl+K**.
- Trova clienti, dentisti, pazienti, lavorazioni (anche per codice), impegni e attività mentre si scrive.
- Ignora maiuscole e accenti e cerca ogni parola scritta ("verdi corona" trova le corone dello Studio Verdi).
- Dal risultato si va alla scheda; un appuntamento apre l'agenda sul suo giorno, con il dettaglio; un'attività apre la sua finestra.
- Ogni elenco ha inoltre filtri avanzati propri.

#### Riepiloghi e statistiche
- **Riepilogo mensile per dentista**: le lavorazioni consegnate nel mese con prezzo e totale, da cui preparare la fattura. Si stampa su A4 (anche come **PDF**, con "Salva come PDF" di Windows), tutto insieme, un dentista per foglio o un dentista solo, con o senza prezzi; si esporta in **Excel**.
- Statistiche:
  - lavorazioni per mese, per tipologia e per studio o dentista;
  - valore mensile;
  - puntualità delle consegne;
  - tempo medio dalla ricezione alla consegna;
  - rifacimenti e relativi motivi.
- Esportazione in **Excel** degli elenchi delle lavorazioni e dei clienti, così come sono filtrati e ordinati a video.
- I file Excel vanno nella cartella Download di Windows, senza mai sovrascriverne uno, e si aprono da soli; il registro annota solo quante righe sono state esportate, mai i dati dei pazienti.
- Riepiloghi, statistiche ed esportazioni richiedono il permesso "Riepiloghi"; gli importi compaiono solo a chi ha il permesso "Prezzi".

#### Impostazioni
- Dati del laboratorio (nome, indirizzo, logo), utilizzati nell'intestazione e nei documenti stampati.
- Elenchi personalizzabili:
  - categorie e tipologie di lavorazione, con il **listino prezzi**;
  - materiali e colori;
  - stati;
  - priorità;
  - tipi di attività e di impegno, con i loro colori;
  - voci del materiale ricevuto;
  - motivi di rifacimento;
  - etichette dei clienti;
  - laboratori esterni.
- Regole degli elenchi (modulo 5):
  - una voce già usata non si elimina: si disattiva, non viene più proposta e resta nei lavori registrati;
  - ogni gruppo di stati (da iniziare, in corso, pronta, consegnata…) conserva almeno uno stato attivo, e il gruppo di uno stato non cambia dopo la creazione;
  - le priorità sono tre livelli fissi: si rinominano, si cambia il colore e si sceglie quella proposta;
  - ritiro e altra tappa servono al giro e restano sempre attivi;
  - materiali, colori, materiale ricevuto e motivi si salvano come testo sulle lavorazioni: cambiarli non altera i lavori registrati;
  - le etichette dei clienti si scrivono nella scheda del cliente e spariscono da sole quando nessuno le usa.
- Campi personalizzati per lavorazioni e clienti (modulo 5):
  - tipi: testo, numero, data, sì o no, scelta da un elenco;
  - quelli delle lavorazioni valgono per tutte o solo per alcune categorie (es. «Ritenzione» per l'implantologia);
  - si compilano nelle finestre di modifica, si vedono nelle schede e diventano colonne nelle esportazioni in Excel;
  - un campo che ha già dei valori non si elimina e non cambia tipo: si disattiva, e i valori restano visibili.
- Agenda e orari:
  - giorni lavorativi (anche il sabato, se serve) e orario di lavoro, evidenziato in agenda;
  - chiusure (ferie, ponti, santo patrono), anche ripetute ogni anno: in quei giorni non si propongono consegne e l'agenda li mostra;
  - giorni di preavviso per le consegne in scadenza (da 1 a 5 giorni lavorativi);
  - con quante consegne una giornata è piena (5 in partenza, oppure mai);
  - l'agenda ricorda da sola l'ultima vista usata.
- Pagina Oggi: ogni profilo sceglie i riquadri direttamente dalla pagina, con «Personalizza».
- Aspetto: tema chiaro, scuro o automatico; dimensione del testo normale o grande.
- Profili utente.
- Le parti che toccano il funzionamento del programma (profili e permessi, stati e priorità, campi personalizzati, privacy, ripristino delle copie, aggiornamenti, modalità dimostrativa) richiedono il permesso «Sistema» (§9.3). Senza, il titolare vede solo le parti del lavoro di tutti i giorni: dati del laboratorio, aspetto, tipologie e listino, altri elenchi, agenda e orari, copie di sicurezza.
- In fondo all'elenco delle Impostazioni si vedono la versione del programma e il nome dell'assistenza tecnica, se c'è.
- **Pannello di controllo** (permesso Sistema, gruppo «Assistenza»; si apre anche dalla barra dell'assistenza). Si guarda soltanto, non si cambia niente:
  - in alto quattro riquadri: dati integri (controllo rapido di SQLite e dei collegamenti), ultima copia di sicurezza, errori del programma negli ultimi 30 giorni, allegati;
  - uso del programma: ultimo accesso di ogni profilo, lavorazioni aperte, clienti e pazienti, PIN o password sbagliati negli ultimi 30 giorni, versione e cartella dei dati;
  - errori e avvisi letti dal registro tecnico (`log\gestionale.log`), con il pulsante per aprirne la cartella;
  - registro delle operazioni: chi ha fatto cosa e quando, filtrabile per persona, 50 righe alla volta. Di un cliente privato si scrive solo «Privato»; dei pazienti mai il nome.
- Backup e ripristino; posizione dei dati con il pulsante "Apri cartella dati".
- Privacy: anonimizzazione facoltativa dei pazienti nei lavori vecchi (vedi §9.2).

#### Modalità dimostrativa
- Una modalità separata, con dati di esempio inventati, per provare il programma senza toccare i dati reali.
- È chiaramente segnalata da un banner e usa un database diverso, in una cartella a parte (§6.3).
- Si apre da Impostazioni → Programma, oppure dalla prima schermata di un programma appena installato. Si entra come titolare; se il programma si blocca, il PIN dei profili inventati è 1234.
- I dati si preparano al momento, intorno al giorno corrente: lavori in ritardo, consegne di oggi, giro, agenda e mesi passati per i riepiloghi. Si può cambiare e cancellare tutto.
- Mentre è aperta, i dati veri restano chiusi. Uscendo («Torna ai dati veri») i dati inventati si cancellano e serve il PIN vero.

### 3.2 Versioni successive (concordate come "più avanti")

| Funzione | Motivo del rinvio |
|---|---|
| Documenti di consegna: cedolino, DDT, dichiarazione di conformità | Richiesti, ma non prioritari ("intanto gestione operativa"). Il cedolino è anticipato alla versione 1: vedi §14. |
| Messaggi precompilati per WhatsApp o email ("il lavoro è pronto") | Indicato come possibile sviluppo futuro. |
| Preventivi | Rimandati insieme alla parte economica. Il listino e i prezzi concordati per studio sono già nel programma (§3.1). |
| Lavori tipo: una voce già pronta con materiale, colore e tempi | Proposta il 19 dicembre 2026, da fare più avanti. |
| Codici QR sui documenti | Giudicati interessanti; utili quando ci saranno i documenti stampati. |
| Uso su più PC o da telefono | Obiettivo finale: più PC. Si parte con uno solo; il programma è predisposto (vedi §7.2 e §8.1). |
| Icona nell'area di notifica e avvio con Windows | Da valutare dopo l'uso reale delle notifiche. |

### 3.3 Escluse

Seguire le fasi manuali di produzione; magazzino e scorte; gestione fornitori (oltre ai laboratori esterni);
acquisizione di nuovi clienti; fatturazione elettronica; sincronizzazione con calendari esterni; telemetria di qualsiasi tipo.

---

## 4. Flussi di lavoro

### 4.1 Dalla chiamata del dentista alla lavorazione registrata

```
 Il dentista chiama o scrive
          │
          ▼
 [+ Ritiro]  studio · dentista · giorno · "entro le…" (facoltativo)
          │                                   ⏱ circa 10 secondi
          ▼
 Il ritiro compare nel GIRO di quel giorno e nella dashboard
          │
          ▼
 Ritiro fatto ✓ ──► "Registrare ora la lavorazione?"
          │                 │
          │ Sì              │ Più tardi
          ▼                 ▼
 Modulo già compilato    Resta in "Ritiri da registrare"
 (studio, dentista,      sulla dashboard, finché non
 data di ricezione =     viene completato
 oggi). Dalla comanda
 si aggiungono:
 paziente ed età,
 voci, data di consegna
          │
          ▼
 Lavorazione 2026-0153 · stato "Ricevuta"
```

### 4.2 Ciclo di vita della lavorazione

Il gestionale **non** segue le fasi manuali di produzione: gli stati servono a sapere dove si trova il lavoro e cosa manca.
Stati iniziali proposti, tutti modificabili:

| Stato | Significato | Gruppo (*fase*) |
|---|---|---|
| Ricevuta | Il lavoro è in laboratorio, non ancora iniziato | da iniziare |
| In lavorazione | Il lavoro è in corso | in corso |
| In prova | Uscito per una prova dal dentista, in attesa di rientro | in prova |
| Presso laboratorio esterno | Affidato a un altro laboratorio | esterna |
| Pronta | Finita, da consegnare | pronta |
| Consegnata | Consegnata al dentista | consegnata |
| Sospesa | Ferma (attesa informazioni, paziente assente…) | sospesa |
| Annullata | Non più da fare | annullata |

**Come funziona la personalizzazione degli stati.** Si possono rinominare gli stati, aggiungerne altri (per esempio "In progettazione" o "In ceramica"), cambiarne i colori o l'ordine.
Ogni stato appartiene però a uno degli otto **gruppi** fissi della colonna di destra. In questo modo la dashboard sa sempre cosa significa "in corso", "in ritardo" o "consegnata", qualunque nome abbiano gli stati.
Uno stato usato da qualche lavorazione non si può eliminare: si può disattivare, oppure spostare prima le sue lavorazioni su un altro stato.

**Regole automatiche**
- **In ritardo:** una lavorazione non consegnata, non annullata e non sospesa, con la data di consegna passata. Se è indicata l'ora, conta anche quella.
- **In scadenza:** una consegna entro i giorni di preavviso impostati (predefinito: 2 giorni lavorativi).
- Passando a **Consegnata**, viene registrata la data di consegna effettiva, che serve per il riepilogo mensile e per la puntualità.
- Passando a **Sospesa**, il programma chiede il motivo e una data per sollecitare: a quella data compare un'attività "Sollecitare".
- Passando a **Presso laboratorio esterno**, chiede il laboratorio e il rientro previsto. Se il rientro previsto è troppo vicino alla consegna, la lavorazione viene evidenziata.
- Ogni cambio di stato viene registrato nello **storico** (data, ora, utente, nota facoltativa).

### 4.3 Prove e rifacimenti

- **Prova:** il lavoro passa a "In prova". Se serve, si aggiunge al giro una consegna per la prova e poi un ritiro; quando rientra torna "In lavorazione". La data di consegna resta quella finale indicata dal dentista.
- **Rifacimento:** dalla lavorazione originale si sceglie "Crea rifacimento". Nasce una nuova lavorazione collegata, con il motivo scelto da un elenco personalizzabile (per esempio "Non calza", "Colore", "Errore impronta"). Il prezzo è modificabile, anche a zero.

### 4.4 Il giro del giorno

Il giro di un giorno comprende:
1. i **ritiri** previsti in quel giorno;
2. le **consegne** delle lavorazioni con consegna in quel giorno e non ancora consegnate, a meno che non siano state spostate su un altro giorno;
3. eventuali **altre tappe** aggiunte a mano (per esempio "Passare dal laboratorio esterno").

Ogni tappa mostra l'indirizzo, l'orario ("entro le…"), cosa ritirare o consegnare e, per le consegne, il materiale da restituire.
L'ordine delle tappe si cambia trascinandole. Un pulsante apre il percorso nelle mappe del computer o del browser.

### 4.5 Chiusura del mese

1. Si apre **Riepiloghi → Riepilogo mensile** e si sceglie il mese.
2. Il programma elenca, **per ogni dentista**, le lavorazioni *consegnate* nel mese con codice, data, paziente, descrizione e prezzo, e il totale.
3. Si stampa (o si salva come PDF) o si esporta in Excel, per uso interno, da consegnare a ogni dentista o per preparare la fattura nel programma delle fatture.

### 4.6 Appuntamenti

- **Con i dentisti:** collegati a studio, dentista ed eventualmente a una lavorazione.
- **Con i pazienti privati:** il paziente viene registrato come cliente di tipo "privato".
- Gli appuntamenti si creano dall'agenda con un clic sulla fascia oraria, oppure dal pulsante **+ Nuovo**.

### 4.7 Attività e promemoria

Le attività nascono:
- **a mano**, per esempio "Ordinare componenti per 2026-0153";
- **in automatico** da alcuni eventi: un lavoro sospeso crea "Sollecitare", e un rientro previsto dal laboratorio esterno crea "Verificare rientro".

Compaiono nella dashboard e nell'agenda. Se hanno un promemoria, generano una notifica di Windows.

---

## 5. Struttura delle schermate

Il dettaglio grafico è nella proposta della Fase 2. Questa è la struttura generale.

```
┌─────────────┬──────────────────────────────────────────────────────────────┐
│  LOGO / NOME│  🔍 Cerca ovunque… (Ctrl+K)            [+ Nuovo ▾]  ☀/☾  👤 │
│             ├──────────────────────────────────────────────────────────────┤
│  Oggi       │                                                              │
│  Lavorazioni│                                                              │
│  Agenda     │                 contenuto della sezione                       │
│  Giro       │                                                              │
│  Attività   │                                                              │
│  Clienti    │                                                              │
│  Riepiloghi │                                                              │
│             │                                                              │
│  Impostaz.  │                                                              │
│  Profilo    │                                                              │
└─────────────┴──────────────────────────────────────────────────────────────┘
```

- **Menu laterale** sempre visibile, riducibile a sole icone; mostra i contatori (per esempio lavori in ritardo e tappe di oggi).
- **Barra in alto**: ricerca globale, pulsante **+ Nuovo** (lavorazione, ritiro, appuntamento, attività, cliente), cambio del tema, profilo attivo.
- **Scorciatoie da tastiera**:
  - **Ctrl+K**: cerca;
  - **N**: nuova lavorazione;
  - **R**: nuovo ritiro;
  - **A**: nuovo appuntamento;
  - **T**: nuova attività.
- **Schede di dettaglio** (lavorazione, cliente) come pagine complete. **Creazioni rapide** in finestre di dialogo, che non fanno perdere il punto in cui si era.
- **Conferme** solo per le operazioni irreversibili. Le altre operazioni si possono **annullare** dal messaggio che compare in basso ("Lavorazione spostata in Pronta · Annulla").

---

## 6. Architettura software

### 6.1 Schema a livelli

```
┌──────────────────────── INTERFACCIA (React + TypeScript) ─────────────────────────┐
│  Schermate · Componenti grafici · Validazione dei moduli · Gestione dello stato   │
└──────────────▲────────────────────────────────────────────────────────────────────┘
               │  chiamate tipizzate (comandi Tauri)
┌──────────────┴──────────────── LOGICA APPLICATIVA (Rust) ─────────────────────────┐
│  Servizi: clienti · lavorazioni · agenda · giro · attività · riepiloghi ·         │
│  ricerca · backup · impostazioni   ─  Regole, validazione, registro modifiche     │
└──────────────▲────────────────────────────────────────────────────────────────────┘
               │  repository (SQL con parametri, transazioni)
┌──────────────┴──────────────────── DATI (SQLite + file) ──────────────────────────┐
│  gestionale.db  ·  allegati/  ·  backup/  ·  log/                                 │
└───────────────────────────────────────────────────────────────────────────────────┘
```

- **Interfaccia.** Si occupa solo di mostrare i dati e raccogliere l'input. Non accede mai direttamente al database.
- **Logica applicativa.** Contiene tutte le regole: numerazione, cambi di stato, calcolo dei ritardi, giro, riepiloghi, backup. Valida **sempre** i dati ricevuti, anche se l'interfaccia li ha già controllati.
- **Dati.** Un solo file di database SQLite, più le cartelle degli allegati, dei backup e dei log.

L'interfaccia parla con la logica attraverso un **contratto** (`src/api`) con due implementazioni:
- la **reale**, che usa i comandi Tauri;
- una **simulata**, in memoria, usata per il prototipo, per i test automatici dell'interfaccia e per la modalità dimostrativa nel browser.

### 6.2 Organizzazione del codice

```
/                       configurazione del progetto (package.json, vite, tsconfig)
├─ src/                 INTERFACCIA
│  ├─ api/              contratto + implementazioni (tauri, simulata)
│  ├─ features/         un modulo per area: oggi, lavorazioni, agenda, giro,
│  │                    attivita, clienti, riepiloghi, impostazioni, ricerca
│  ├─ components/       componenti grafici riutilizzabili
│  └─ lib/              utilità (date, formati, validazione)
├─ src-tauri/           GUSCIO DESKTOP + LOGICA (Rust)
│  ├─ src/domain/       entità e regole
│  ├─ src/services/     casi d'uso (un file per area)
│  ├─ src/db/           connessione, migrazioni, repository
│  ├─ src/commands/     comandi esposti all'interfaccia
│  └─ migrations/       script SQL numerati
├─ docs/                documentazione
└─ .github/workflows/   compilazione automatica dell'installer per Windows
```

### 6.3 Posizione dei dati sul PC

| Versione | Cartella dei dati |
|---|---|
| Installata | `C:\Users\<utente>\AppData\Local\GestionaleLab\` |
| Portatile | cartella `dati\` accanto al programma |
| Modalità dimostrativa | `…\Local\GestionaleLab-dimostrazione\` (portatile: `dati\dimostrazione\`), cancellata all'uscita |

Contenuto:

```
GestionaleLab\
├─ gestionale.db        database
├─ allegati\            file allegati: una cartella per lavorazione (2026-0001\…) e il cestino
├─ backup\              backup automatici
└─ log\                 registro tecnico degli errori (senza dati dei pazienti)
```

- La cartella è **separata dai file del programma**: disinstallare o aggiornare il programma non la tocca.
- Non si trova in "Documenti" di proposito. Su Windows 11 "Documenti" è spesso sincronizzata con OneDrive: il database verrebbe copiato nel cloud e la sincronizzazione mentre il file è in uso può danneggiarlo.
- Nelle Impostazioni il percorso è sempre visibile e c'è il pulsante **"Apri cartella dati"**.

---

## 7. Tecnologie scelte e motivazioni

### 7.1 Il "guscio" dell'applicazione desktop

| Criterio | **Tauri 2** | Electron | .NET (WPF / WinUI 3) | Flutter |
|---|---|---|---|---|
| Dimensione dell'installer | **~5–15 MB** | ~80–150 MB | ~30–150 MB | ~20–40 MB |
| Memoria usata | **Bassa**: usa il motore web già presente in Windows 11 (WebView2) | Alta: porta con sé un intero Chromium | Bassa | Media |
| Interfaccia moderna | Ottima (tecnologie web) | Ottima (tecnologie web) | Buona, ma più costosa da realizzare | Buona |
| Componenti pronti (calendario, tabelle, grafici) | Vastissimi (ecosistema web) | Vastissimi | Pochi, spesso a pagamento | Limitati per il desktop |
| Sicurezza | Permessi espliciti per ogni funzione; logica in Rust | Buona se configurata con attenzione | Buona | Buona |
| Sviluppo e test nell'ambiente di lavoro attuale (cloud Linux, compilazione per Windows automatica) | Sì | Sì | Difficile (WPF richiede Windows) | Sì |
| Svantaggi | Rust richiede più tempo di compilazione; dipende da WebView2 (presente e aggiornato in Windows 11) | Pesante: contrario al requisito "leggero" | Interfaccia meno flessibile, ecosistema più chiuso | Esperienza desktop meno matura |

**Scelta: Tauri 2.** È l'unica opzione che offre insieme leggerezza (requisito esplicito), un'interfaccia moderna con componenti maturi e una logica robusta.
Electron sarebbe stato altrettanto valido per l'interfaccia, ma pesa dieci volte di più e consuma molta più memoria.

### 7.2 Il database

**Scelta: SQLite.** È un database in un solo file, senza server da installare né da amministrare, e supporta le transazioni (o un'operazione riesce del tutto, o non lascia traccia).
È tra i software più collaudati al mondo ed è ideale per un solo utente su un solo PC.

| Alternativa | Perché no |
|---|---|
| PostgreSQL / MySQL | Gratuiti anche loro, ma richiedono un server sempre attivo da installare, aggiornare e proteggere: complessità inutile finché si usa un solo PC. |
| File JSON o Excel | Nessuna garanzia contro la corruzione dei dati, nessun controllo di coerenza, lenti nelle ricerche. |

**Più PC in futuro** (decisione del 16 dicembre 2026: l'obiettivo finale è usare il gestionale su più PC, ma si parte da uno solo).
Il programma è costruito per non chiudere questa strada:
- tutta la lettura e la scrittura dei dati passa da un unico strato della logica applicativa: l'interfaccia non tocca mai il database direttamente;
- gli identificativi sono UUID (§8.1), quindi i dati si possono spostare o unire senza conflitti;
- le query usano SQL standard, evitando le particolarità di SQLite dove non servono.

Quando servirà un secondo PC, le strade possibili sono due, entrambe **senza costi**:
1. il PC principale fa da "centrale" e gli altri PC del laboratorio si collegano a lui nella rete locale;
2. si passa a **PostgreSQL** installato sul PC principale (gratuito e open source), sostituendo solo lo strato dei dati.

La scelta si farà in quel momento, in base a come verrà usato il secondo PC.

Impostazioni di affidabilità:
- modalità **WAL** (scritture sicure anche in caso di blocco del PC);
- `synchronous=FULL` (ogni salvataggio è scritto fisicamente su disco prima di essere confermato);
- vincoli di **integrità referenziale** attivi;
- controlli di coerenza (`CHECK`).

Il programma si apre in **una sola istanza**: un secondo avvio porta in primo piano la finestra già aperta, per evitare due scritture concorrenti.

### 7.3 Librerie principali

| Area | Libreria | Motivo |
|---|---|---|
| Interfaccia | React 19 + TypeScript + Vite | Standard maturo, tipizzazione forte, sviluppo rapido |
| Stile | Tailwind CSS 4 con variabili di tema | Tema chiaro e scuro coerenti, stile uniforme |
| Componenti accessibili | Radix UI (finestre, menu, schede, tooltip) | Comportamento corretto da tastiera e per l'accessibilità |
| Icone | Lucide | Set coerente, leggero, licenza libera |
| Carattere | Inter (incluso nel programma) | Molto leggibile, cifre allineate nelle tabelle; funziona anche senza Internet |
| Calendario | FullCalendar (moduli gratuiti MIT) | Viste giorno, settimana, mese ed elenco; trascinamento; lingua italiana |
| Tabelle | TanStack Table | Ordinamento, filtri, colonne configurabili |
| Trascinamento (lavagna, ordine del giro, dashboard) | dnd-kit | Leggero, accessibile |
| Dati lato interfaccia | TanStack Query | Cache e aggiornamento automatico dopo ogni modifica |
| Moduli e validazione | React Hook Form + Zod | Validazione chiara, messaggi in italiano |
| Date | date-fns con lingua italiana | Formati italiani (16/12/2026, 14:30), settimana da lunedì |
| Grafici | Componenti SVG leggeri realizzati per il progetto | Pochi grafici semplici: evitare librerie pesanti |
| Logica | Rust: rusqlite (SQLite incluso), serde, uuid, chrono, thiserror | Affidabile, veloce, errori gestiti in modo esplicito |
| Esportazioni | rust_xlsxwriter (Excel), stampa in PDF tramite il motore di Windows | Formati standard |
| Funzioni desktop | Plugin Tauri: dialoghi dei file, notifiche, apertura di collegamenti, istanza singola, stato della finestra | Solo le funzioni necessarie, ognuna con permesso esplicito |

---

## 8. Schema del database

### 8.1 Principi

- **Identificativi univoci universali (UUID v7)** per ogni record. Non cambiano mai, anche copiando i dati su un altro PC: è la predisposizione per un futuro uso su più dispositivi.
- **Date di calendario** (consegne, ricezioni) salvate come date pure (`2026-12-16`), senza fuso orario: "il 16 dicembre" resta il 16 dicembre.
- **Orari degli impegni** salvati come ora locale italiana (`2026-12-16T14:30`), quindi corretti anche al cambio dell'ora legale.
- **Istanti tecnici** (creato il, modificato il, storico) salvati in UTC.
- **Importi in centesimi** (numeri interi): nessun errore di arrotondamento.
- Ogni tabella ha `created_at`, `updated_at`, `created_by`, `updated_by`.
- I **nomi tecnici** sono in inglese, come d'uso nello sviluppo software. L'interfaccia è interamente in italiano.

### 8.2 Diagramma delle relazioni principali

```mermaid
erDiagram
    clients ||--o{ client_contacts : "ha (dentisti, segreteria)"
    clients ||--o{ patients : "ha"
    clients ||--o{ jobs : "commissiona"
    client_contacts ||--o{ jobs : "prescrive"
    patients ||--o{ jobs : "riguarda"
    jobs ||--|{ job_items : "contiene"
    jobs ||--o{ job_received_items : "materiale ricevuto"
    jobs ||--o{ job_status_history : "storico"
    jobs ||--o{ job_attachments : "allegati"
    jobs |o--o{ jobs : "rifacimento di"
    external_labs ||--o{ jobs : "esegue (esterno)"
    job_statuses ||--o{ jobs : "stato"
    job_types ||--o{ job_items : "tipologia"
    job_categories ||--o{ job_types : "raggruppa"
    clients ||--o{ events : ""
    jobs ||--o{ events : ""
    clients ||--o{ tasks : ""
    jobs ||--o{ tasks : ""
    activity_types ||--o{ tasks : "tipo (ritiro, consegna, chiamata…)"
    clients ||--o{ communications : ""
    jobs ||--o{ communications : ""
```

### 8.3 Tabelle

**Anagrafiche**

| Tabella | Contenuto | Campi principali |
|---|---|---|
| `clients` | Studi e privati | `kind` (studio/private), `name`, `street`, `zip`, `city`, `province`, `phone`, `whatsapp`, `email`, `always_remember`, `commercial_terms`, `notes`, `archived_at` (l'archiviazione sostituisce lo stato attivo/inattivo) |
| `client_contacts` | Dentisti e altri contatti dello studio | `client_id`, `role` (dentist/secretary/admin/other), `title` (Dott./Dott.ssa), `first_name`, `last_name`, `phone`, `whatsapp`, `email`, `notes`, `active` |
| `tags`, `client_tags` | Etichette dei clienti | `name` (unico, maiuscole indifferenti); `client_id`, `tag_id` |
| `patients` | Pazienti | `client_id`, `first_name`, `last_name`, `sex` (M/F/null), `anonymized_at` |
| `external_labs` | Laboratori esterni | `name`, `phone`, `email`, `address`, `notes`, `active` |
| `users` | Profili | `display_name`, `role` (owner/secretary/support), `color`, `pin_hash` (PIN di 4 cifre, o password per l'assistenza), `pin_required` (0 = entra senza PIN; mai per l'assistenza), `active` |

**Lavorazioni**

| Tabella | Contenuto | Campi principali |
|---|---|---|
| `jobs` | Lavorazione | `code` (univoco), `year`, `number`, `client_id`, `prescriber_id`, `patient_id`, `patient_age`, `received_on`, `due_on`, `due_time`, `status_id`, `priority_id`, `description`, `notes`, `external_lab_id`, `external_sent_on`, `external_expected_on`, `external_returned_on`, `remake_of_id`, `remake_reason` (testo), `suspended_reason`, `follow_up_on`, `delivered_at`. Il totale non si salva: è sempre la somma delle voci |
| `job_items` | Voci della lavorazione | `job_id`, `job_type_id`, `teeth` (elenco FDI), `arch` (superiore/inferiore/entrambe), `material` e `shade` (testo: gli elenchi servono solo come suggerimenti), `quantity`, `price_cents`, `notes`, `sort_order` |
| `job_received_items` | Materiale ricevuto | `job_id`, `name`, `to_return`, `returned_at`, `sort_order` |
| `job_status_history` | Storico degli stati | `job_id`, `from_status_id`, `to_status_id`, `changed_at`, `changed_by`, `note` |
| `job_counters` | Numerazione annuale | `year`, `last_number` (assegnato nella stessa transazione: nessun codice duplicato) |
| `job_attachments` | Allegati delle lavorazioni | `job_id`, `file_name` (nome mostrato), `stored_name` (percorso nella cartella `allegati`, es. `2026-0001/foto.jpg`), `kind` (image/pdf/scan/other), `size_bytes`, `sha256` (lo stesso file non si allega due volte), `created_at`, `created_by` |

**Agenda, giro, attività, comunicazioni**

| Tabella | Contenuto | Campi principali |
|---|---|---|
| `events` | Impegni in agenda | `event_type_id`, `title`, `starts_at`, `ends_at` (ora locale; tutto il giorno: dalla mezzanotte alla mezzanotte dopo l'ultimo giorno), `all_day`, `client_id`, `contact_id`, `job_id`, `location`, `description`, `done` |
| `tasks` | Attività e tappe del giro (ritiri e altre tappe; le consegne vengono dalle lavorazioni) | `activity_type_id`, `title`, `due_on`, `due_time`, `client_id`, `contact_id`, `job_id`, `assigned_to` (vuoto: chiunque), `priority_id`, `remind` e `reminded_at` (il promemoria si mostra una volta sola, a chi è assegnata l'attività), `origin` (sospensione/laboratorio esterno: attività automatiche), `no_job` (ritiro senza lavorazione da registrare), `notes`, `completed_at`, `completed_by` |
| `route_order` | Ordine delle tappe del giro | `day`, `stop` (attività o lavorazione da consegnare), `position` |
| `communications` | Registro comunicazioni | `client_id`, `contact_id`, `channel` (telefono/WhatsApp/email/di persona), `occurred_at`, `summary`, `created_by`, `job_id` (facoltativo). Senza «direzione»: una riga basta |

**Configurazione**

| Tabella | Contenuto |
|---|---|
| `job_statuses` | Stati: `name`, `phase` (uno degli 8 gruppi fissi), `color`, `sort_order`, `active` |
| `priorities` | Priorità: `name`, `level`, `color`, `is_default` |
| `job_categories`, `job_types` | Categorie e tipologie di lavorazione; per le tipologie `per_tooth`, `by_piece` e il prezzo di listino `price_cents` (vuoto: nessun prezzo) |
| `client_prices` | Prezzi concordati con un cliente: `client_id`, `job_type_id`, `price_cents` |
| `activity_types` | Tipi di attività: `name`, `tone` (colore), `route_kind` (ritiro/altra tappa/nessuna), `sort_order`, `active` |
| `event_types` | Tipi di impegno: `name`, `tone` (colore), `sort_order`, `active` |
| `lookup_values` | Elenchi semplici personalizzabili: materiali, colori, voci di materiale ricevuto, motivi di rifacimento, etichette |
| `custom_fields`, `custom_field_values` | Campi personalizzati e relativi valori (per lavorazioni e clienti, anche solo per certe categorie): `entity`, `name`, `kind`, `options`, `category_ids`, `sort_order`, `active` |
| `closures` | Chiusure e ferie |
| `settings` | Impostazioni (chiave → valore) |

**Tecniche**

| Tabella | Contenuto |
|---|---|
| `audit_log` | Registro delle modifiche: chi, cosa, quando. I dati identificativi dei pazienti non vengono copiati nel registro. |

La ricerca globale non usa un indice separato: confronta i testi con la funzione `normalizza()` registrata nel database (minuscole, senza accenti, punteggiatura come spazi), la stessa usata dal programma. Con i volumi di un laboratorio è immediata e non c'è un indice da tenere allineato.

### 8.4 Regole di integrità

- Una lavorazione richiede **cliente**, **data di ricezione**, **data di consegna** e **stato**. La data di consegna non può precedere quella di ricezione.
- Il **codice** della lavorazione è univoco a livello di database.
- Non si possono eliminare valori ancora in uso (uno stato, una tipologia, un dentista con lavorazioni): si possono solo disattivare.
- Eliminando una lavorazione si eliminano voci, storico e allegati collegati, dopo una conferma esplicita (si scrive il codice). Prima viene fatta una copia di sicurezza; i file allegati vanno nel cestino degli allegati (§9.4).
- Un cliente con lavorazioni si **archivia**. L'eliminazione definitiva è riservata al profilo amministratore, con doppia conferma.
- Per evitare duplicati, alla creazione il programma **avvisa** se esiste già un cliente o un paziente con un nome molto simile e propone quello esistente.

### 8.5 Migrazioni

- Ogni modifica alla struttura del database è uno **script numerato**, eseguito in una transazione.
- **Prima di ogni migrazione** il programma crea automaticamente un backup.
- Se una migrazione fallisce, tutto torna com'era e il programma lo segnala, senza mai aprirsi con un database a metà.
- Una versione vecchia del programma **si rifiuta di aprire** un database aggiornato da una versione più recente, per evitare danni.
- I test automatici verificano l'aggiornamento da **ogni** versione precedente del database.

---

## 9. Backup, sicurezza e protezione dei dati

### 9.1 Natura dei dati

Il gestionale conterrà nome, cognome, sesso ed età dei pazienti, insieme al tipo di dispositivo realizzato.
Sono **dati relativi alla salute**, la categoria più protetta dal GDPR. Gli obblighi di legge valgono anche se i dati restano all'interno del laboratorio.

Il software è progettato per facilitare il rispetto di questi obblighi:
- dati minimi;
- dati solo in locale;
- nessun invio verso l'esterno;
- backup;
- possibilità di cancellare e anonimizzare.

Questo però **non lo rende "conforme al GDPR" in sé**: la conformità riguarda l'organizzazione del laboratorio nel suo insieme (informative, registro dei trattamenti, rapporti con gli studi), che va verificata con un professionista o con l'associazione di categoria.

### 9.2 Principi applicati

- **Minimizzazione:** del paziente si registrano solo nome, cognome, sesso ed età. Nessuna data di nascita, nessun dato clinico, nessuna immagine radiografica prevista.
- **Nessuna comunicazione verso l'esterno:**
  - il programma non si collega mai a Internet da solo;
  - nessuna telemetria, nessuna statistica d'uso, nessun controllo automatico degli aggiornamenti;
  - l'unico collegamento è «Controlla aggiornamenti», quando il titolare lo preme: chiede a GitHub l'ultima versione pubblicata e non invia nessun dato (§11);
  - le regole di sicurezza del programma impediscono all'interfaccia di caricare risorse dalla rete.

  I collegamenti che apre l'utente (WhatsApp, email, mappe) si aprono nel browser o nel programma predefinito di Windows.
- **Registro delle modifiche:** ogni operazione registra chi l'ha fatta e quando.
- **Log tecnici senza dati personali.**
- **Anonimizzazione facoltativa** (disattivata in partenza): un'impostazione permette di sostituire nome e cognome dei pazienti con le iniziali quando **tutti** i loro lavori sono consegnati o annullati da più di un periodo scelto (da 1 a 10 anni).
  - Prima di attivarla il programma dice quanti pazienti riguarda e chiede conferma; poi controlla da solo, all'avvio e ogni ora.
  - Non si torna indietro. Le copie di sicurezza contengono ancora i nomi finché non si cancellano (14 giorni); i nomi scritti a mano nelle note o negli allegati non vengono toccati.
  - Lavorazioni, prezzi e statistiche restano invariati; nel registro si scrive solo il numero dei pazienti.

### 9.3 Accesso al programma

*Decisione del 16 dicembre 2026, che sostituisce la risposta 74 ("nessuna password").*

- All'avvio si sceglie il **profilo** e si inserisce il suo **PIN** (4 cifre).
- Il programma si **blocca** da solo dopo un periodo senza uso (15 minuti, modificabile) e in qualsiasi momento con `Ctrl + L`; per rientrare serve il PIN.
- Il profilo attivo è sempre visibile nel menu laterale.
- Ogni operazione registra chi l'ha fatta.

Due profili (decisione del 16 dicembre 2026). Permessi predefiniti, che il titolare cambia in Impostazioni → Profili:

| Profilo | Prezzi e importi | Riepiloghi e statistiche | Impostazioni | Eliminazioni definitive |
|---|---|---|---|---|
| Christian – titolare e odontotecnico | Sì | Sì | Sì | Sì |
| Segretario | Sì | Sì | Solo aspetto | No |

Tutti i profili possono gestire lavorazioni, agenda, giro, attività e clienti.

**Profilo di assistenza** (decisione del 19 dicembre 2026). Il programma lo userà solo Christian sul suo PC; la manutenzione la fa lo sviluppatore. Per questo c'è un terzo ruolo, «Assistenza», pensato come un normale accesso autorizzato e non come un ingresso nascosto:
- lo crea il **titolare**, da Impostazioni → Profili, scegliendo il ruolo Assistenza; ce ne può essere uno solo attivo;
- entra con una **password** di almeno 8 caratteri (non un PIN), salvata solo come impronta Argon2id come i PIN;
- non compare nella scelta del profilo: si entra con `Ctrl + Maiusc + A`, che apre la richiesta della password; se il profilo non esiste la combinazione non fa nulla;
- ha tutti i permessi più **«Sistema»**: profili e permessi, stati e priorità, campi personalizzati, privacy, ripristino delle copie, aggiornamenti, modalità dimostrativa;
- finché non esiste un profilo di assistenza, il permesso Sistema ce l'ha il titolare; quando esiste, passa all'assistenza e il titolare tiene tutto il resto;
- mentre è dentro, in alto compare la barra «Accesso assistenza · nome · ogni modifica resta nel registro con questo nome», con il pulsante Esci; `Ctrl + L` e Esci tornano al profilo di prima;
- ogni modifica finisce nel registro delle operazioni con il suo nome, come per gli altri profili;
- ha un **pannello di controllo** con lo stato del programma, gli errori e il registro delle operazioni (§3.1, Impostazioni);
- nelle Impostazioni di Christian si legge sempre «Assistenza tecnica: nome»;
- il permesso Sistema è controllato anche dal motore del programma, non solo nascosto nelle schermate.

**Entrare senza PIN.** Con il permesso Sistema si può far entrare un profilo senza PIN (Impostazioni → Profili → modifica → «Entra senza PIN»). Se è l'unico profilo attivo, all'apertura compare una schermata di benvenuto con il solo pulsante «Entra», senza nomi da scegliere (decisione del 20 dicembre 2026), e il programma non si blocca mai; il profilo di assistenza chiede sempre la password. In questo caso la protezione dei dati passa tutta all'account di Windows, che va protetto con una password.

L'aiuto a distanza (vedere lo schermo di Christian e intervenire) non è dentro il programma: si usa uno strumento a parte, come Assistenza rapida di Windows, che Christian avvia e accetta ogni volta.

**Cifratura del database: non prevista nella prima versione.** Un PIN di 4 cifre è troppo corto per fare da chiave di cifratura sicura, e salvare la chiave sullo stesso PC darebbe una protezione solo apparente.
Il PIN dei profili impedisce di usare il programma a chi non lo conosce, ma non protegge i file del database a chi accende il PC e li copia.
Per questo resta **consigliato** proteggere l'account di Windows con una password o un PIN (oggi non c'è, vedi §14) e attivare, se disponibile, la crittografia del dispositivo (Impostazioni → Privacy e sicurezza → Crittografia del dispositivo).

### 9.4 Backup

| Tipo | Quando | Dove |
|---|---|---|
| Automatico giornaliero | All'avvio, se l'ultimo backup ha più di 24 ore | `GestionaleLab\backup\` |
| Di sicurezza | Prima di ogni aggiornamento del database e di ogni ripristino | `GestionaleLab\backup\` |
| Manuale | Con il pulsante "Crea una copia ora" | `GestionaleLab\backup\` |

- **Contenuto:** un unico file `.labbackup` con il database e una scheda descrittiva (versione, data, codici di controllo).
- **Allegati (decisione del 18 dicembre 2026):** non entrano nelle copie. Foto e scansioni pesano molto: copiarle ogni giorno per 14 giorni riempirebbe il disco. Restano una volta sola nella cartella `allegati`. Un file tolto da una lavorazione, o di una lavorazione eliminata, va nel **cestino degli allegati** (`allegati\cestino\AAAA-MM-GG\`) e si cancella dopo 14 giorni, come le copie: ripristinando una copia, i suoi allegati si ritrovano (se un file è nel cestino, all'apertura torna al suo posto).
- **Verifica:** ogni backup viene **verificato** subito dopo la creazione, con un controllo di integrità del database e dei codici di controllo.
- **Conservazione:** le copie degli ultimi 14 giorni. Le più vecchie vengono eliminate in automatico.
- **Ripristino guidato:**
  1. in Impostazioni → Copie di sicurezza si sceglie una copia dell'elenco; «Aggiungi da un file» ne aggiunge una portata da un altro PC;
  2. il programma verifica che sia integra e compatibile (una copia fatta da una versione più recente si rifiuta) e mostra il confronto: lavorazioni, clienti e pazienti nella copia e adesso;
  3. crea una copia di sicurezza dei dati attuali: se ci si ripensa, si torna indietro da lì;
  4. sostituisce i dati, porta il database all'ultima versione e chiede di nuovo il PIN. Profili e PIN sono quelli della copia.

  Se qualcosa va storto a metà, tornano i dati di prima. Può ripristinare solo il titolare.
- **Se i dati non si aprono** (file danneggiato), il programma lo spiega e propone l'elenco delle copie già nella prima schermata. In quel caso non serve il PIN, perché non ci sono profili con cui entrare; i file danneggiati vengono messi da parte in `danneggiato-<data>\`, non cancellati.

**Perché i backup non vanno nella repository GitHub** (domanda 75):
1. I dati sanitari dei pazienti verrebbero inviati ai server di un'azienda esterna, contro il requisito "nessun invio di dati all'esterno".
2. Git conserva **per sempre** ogni versione caricata: cancellare davvero un dato diventa praticamente impossibile.
3. La repository è condivisa con chi sviluppa il software (compreso l'assistente AI): i dati dei pazienti sarebbero visibili a persone che non devono vederli.

**Decisione del 16 dicembre 2026:** niente chiavette, dischi esterni, servizi cloud o account esterni.
Restano solo le copie automatiche nella cartella del programma, sullo stesso PC: non richiedono nulla e permettono di tornare indietro se un errore o un aggiornamento danneggia i dati.
**Limite da conoscere:** se il disco del PC si guasta, i dati e le copie si perdono insieme. Una copia fuori dal PC si potrà aggiungere in qualsiasi momento, senza cambiare il programma.

---

## 10. Qualità del software

- **Validazione su due livelli:**
  - nell'interfaccia, con messaggi chiari in italiano accanto al campo;
  - nella logica applicativa, che rifiuta qualsiasi dato non valido anche se arriva da un errore dell'interfaccia.
- **Gestione degli errori:**
  - ogni errore ha un codice e un messaggio comprensibile ("Impossibile salvare: la data di consegna precede la data di ricezione");
  - gli errori imprevisti vengono registrati nel log tecnico e mostrati con un messaggio non allarmante;
  - nessun dato inserito va perso: il modulo resta compilato.
- **Doppio salvataggio impossibile:** il pulsante di salvataggio si disattiva durante il salvataggio, e le operazioni critiche (numerazione, cambio di stato) sono transazioni.
- **Date e orari:**
  - fuso orario Europe/Rome;
  - formati italiani (16/12/2026, 14:30, 24 ore);
  - settimana da lunedì;
  - festività italiane calcolate in automatico;
  - corretto passaggio all'ora legale.
- **Test automatici:**
  - logica: numerazione, stati e storico, calcolo dei ritardi, giro, riepilogo mensile, festività, migrazioni da ogni versione, backup e ripristino;
  - interfaccia: moduli e validazione, flussi principali simulati;
  - build: a ogni modifica la compilazione automatica su Windows verifica che l'installer si crei correttamente.
- **Codice:**
  - tipizzazione rigorosa;
  - controlli automatici di stile e di errori comuni;
  - moduli separati per area;
  - documentazione tecnica nella cartella `docs/`.

---

## 11. Installazione, aggiornamenti e versione portatile

- **Installer `.exe`:** creato automaticamente da GitHub Actions su un computer Windows a ogni nuova versione. Si scarica dalla pagina *Releases* della repository.
- **Avviso di Windows SmartScreen:** il programma non avrà la firma digitale (scelta confermata). Al primo avvio dell'installer Windows mostrerà "Windows ha protetto il PC": basta cliccare **Ulteriori informazioni → Esegui comunque**. Le istruzioni per l'installazione lo spiegheranno con le immagini.
- **Versione portatile:** un archivio `.zip` con il programma, la cartella `dati\` e un file LEGGIMI. Non si installa: si estrae e si apre. Serve per provare il programma; per il lavoro di tutti i giorni si usa quella installata.
  - Tiene tutto nella cartella `dati\` che ha accanto e non vede i dati del programma installato; i due si possono aprire insieme.
  - Se la cartella `dati\` manca (di solito perché il programma è stato aperto da dentro lo `.zip`), lo spiega e non crea niente.
  - I dati veri dei pazienti non vanno messi su una chiavetta: chi la trova li può leggere.
  - Funziona su Windows 10 e 11 aggiornati, dove WebView2 è già presente.
  - La prepara `scripts/portatile.ps1`, anche su GitHub a ogni modifica del programma.
- **Aggiornamenti su richiesta:** in Impostazioni → Programma il titolare preme «Controlla aggiornamenti». Nessun controllo automatico, nessun account.
  1. Il programma chiede a GitHub l'ultima versione pubblicata e, se è più recente, la propone.
  2. Con «Scarica e installa» scarica l'installer e ne controlla dimensione e impronta SHA-256 con quelle dichiarate da GitHub: se non coincidono non installa niente.
  3. Fa una copia di sicurezza, avvia l'installer e si chiude; l'installer sostituisce il programma e lo riapre.
  4. Alla riapertura il database si aggiorna da solo, dopo un'altra copia di sicurezza. I dati restano nella loro cartella.

  Resta possibile aggiornare a mano, scaricando il nuovo installer e avviandolo. La versione portatile si aggiorna sostituendo il programma e tenendo la cartella `dati\`.
- **Come si pubblica una versione:** si aggiorna il numero in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` e `package.json`, si scrivono le novità in `docs/novita.md` (è il testo che si legge con «Cosa cambia»), poi si pubblica l'etichetta corrispondente (es. `v0.2.0`). GitHub costruisce installer e versione portatile e li allega alla *Release*: da quel momento «Controlla aggiornamenti» la trova.
- **Disinstallazione:** rimuove il programma ma **non** i dati. Per eliminare anche i dati bisogna cancellare a mano la cartella dati, come indicato nel manuale.

---

## 12. Piano di sviluppo

Lo sviluppo procede per **moduli**. Ogni modulo si chiude con: test automatici superati, installer funzionante, prova sul PC del laboratorio.

| # | Modulo | Contenuto | Verifica |
|---|---|---|---|
| 0 | **Fondamenta** | Progetto Tauri, database e migrazioni, compilazione automatica dell'installer, struttura dell'interfaccia (menu, temi, profili), impostazioni di base, **backup automatico e manuale** | L'installer si crea, il programma si apre, crea il database, fa e verifica un backup |
| 1 | **Clienti** | Studi, privati, dentisti, contatti, pazienti, registro comunicazioni, WhatsApp, etichette, archiviazione | Creazione, modifica e archiviazione; controllo dei duplicati |
| 2 | **Lavorazioni** | Scheda completa, voci con schema dell'arcata, stati e storico, materiale ricevuto, allegati, laboratorio esterno, rifacimenti, sospensioni, elenco e lavagna | Ciclo completo di una lavorazione; collegamento con il cliente |
| 3 | **Agenda, giro, attività** | Calendario con trascinamento, scadenze, giro dei ritiri e delle consegne, attività, promemoria e notifiche | Creazione e spostamento degli impegni; giro del giorno |
| 4 | **Dashboard, ricerca, riepiloghi** | Dashboard personalizzabile, ricerca globale, riepilogo mensile, statistiche, esportazioni | Correttezza dei totali; ricerca e filtri |
| 5 | **Completamento** | Ripristino guidato, campi personalizzati, impostazioni complete, anonimizzazione, modalità dimostrativa, versione portatile, pulsante «Controlla aggiornamenti» (scarica e installa la nuova versione da GitHub solo quando viene premuto) | Backup e ripristino su un PC reale |
| 6 | **Collaudo e consegna** | Controllo qualità completo (elenco della Fase 4), manuale utente, istruzioni di installazione, versione 1.0 | Prova d'uso reale per alcuni giorni |

Il backup è già nel modulo 0: nessun dato reale deve essere inserito prima che esista un backup funzionante.

**Avanzamento (18 dicembre 2026):** moduli da 0 a 5 pronti; resta il modulo 6 (collaudo, manuale, versione 1.0). Il modulo 5 comprende le impostazioni complete (elenchi modificabili, agenda e orari), i campi personalizzati, l'anonimizzazione, il ripristino guidato, la modalità dimostrativa, la versione portatile e «Controlla aggiornamenti». Il modulo 4 comprende la pagina Oggi (numeri del giorno e riquadri scelti da ogni profilo), la ricerca con Ctrl+K, il riepilogo mensile per dentista (stampa A4 o PDF, Excel), le statistiche di un periodo e l'esportazione in Excel di lavorazioni e clienti. Il modulo 3 comprende il giro (consegne, ritiri e altre tappe, ordine trascinabile, percorso nelle mappe, stampa di tutti i cedolini del giorno, ritiri da registrare), le attività (tasto T, attività automatiche dalle lavorazioni sospese o affidate all'esterno), l'agenda (giorno, settimana, mese ed elenco; appuntamenti con il tasto A o selezionando una fascia; trascinamento di appuntamenti, consegne e attività) e i promemoria (notifica di Windows e avviso nel programma, controllati ogni minuto). L'installer viene creato da GitHub Actions a ogni modifica del programma (`.github/workflows/installer.yml`).

**Dopo le prime prove (19 dicembre 2026):** listino prezzi con i prezzi concordati per studio, avviso sulle giornate piene, andamento dello studio e schermo del laboratorio (§3.1). Nessuna voce nuova nel menu: ogni cosa sta dove si lavora già.

**Aggiornamenti del programma:** dalla prima versione pubblicata su GitHub si aggiorna con «Controlla aggiornamenti» (§11). L'aggiornamento da una versione pubblicata alla successiva si prova nel modulo 6.

---

## 13. Limiti tecnici e rischi

| Limite o rischio | Conseguenza | Come viene gestito |
|---|---|---|
| Sviluppo in un ambiente cloud Linux | Il programma Windows completo non può essere avviato nell'ambiente di sviluppo | La logica e l'interfaccia vengono testate in automatico; l'installer viene creato su Windows con GitHub Actions; ogni modulo viene provato sul PC del laboratorio |
| Nessuna firma digitale | Avviso SmartScreen alla prima installazione | Istruzioni con immagini |
| Un solo PC, nessuna copia esterna | Un guasto al disco significa perdere i dati | Copie automatiche sul PC contro errori e aggiornamenti; una copia esterna si può aggiungere in seguito |
| Più profili sullo stesso PC | Si lavora uno alla volta, dallo stesso computer | Sufficiente per l'uso previsto; l'uso da più PC insieme richiede un database condiviso (evoluzione futura) |
| Notifiche | Funzionano solo con il programma aperto | Riepilogo all'apertura; l'icona nell'area di notifica è valutabile in seguito |
| Minuti di compilazione GitHub | Gratuiti senza limiti per le repository pubbliche; limitati per quelle private | La repository è pubblica (contiene solo codice). Se diventasse privata, una compilazione richiede circa 10–15 minuti: basta compilare solo per le nuove versioni |
| Conformità normativa (GDPR, documentazione dei dispositivi su misura) | Il software non sostituisce gli adempimenti | Indicato chiaramente; il gestionale non è l'archivio ufficiale delle dichiarazioni di conformità |

---

## 14. Decisioni

Risposte del 16 dicembre 2026:

| # | Tema | Decisione |
|---|---|---|
| 1 | Accessi | Niente controllo remoto. **Due profili con PIN**: Christian (titolare e odontotecnico) e il segretario. Aggiornato il 19/12/2026: Christian può entrare senza PIN e c'è un profilo di assistenza con password, creato dal titolare, che non compare nella scelta del profilo ma lascia traccia nel registro e nelle Impostazioni. Vedi §9.3. |
| 2 | Laboratori esterni | I nomi dei laboratori esterni e dei dentisti verranno forniti più avanti. Lo stato "Presso laboratorio esterno" resta nel prototipo in attesa di conferma. |
| 3 | Backup | Niente chiavette, dischi esterni o servizi cloud. Solo copie automatiche sul PC (§9.4). |
| 4 | Stati iniziali | Confermati. |
| 5 | Cedolino | Stampa del cedolino di consegna **già nella versione 1**: formato A5, con logo, prezzi facoltativi, singolo o per tutte le consegne del giro. |
| 6 | Nome e logo | **Laboratorio Odontotecnico Christian**. Logo: un dente con la "C" incisa nella corona, nei colori verde acqua e petrolio. |
| 7 | Tipologie, materiali, colori | Confermati gli elenchi iniziali (§15). |
| 8 | Account di Windows | Oggi senza password. Consigliato proteggerlo (vedi §9.3); il PIN del programma copre l'uso del gestionale. |
| — | Fatture | Fuori dal progetto: restano nel programma già in uso. Il riepilogo mensile per dentista serve solo come base. |

Altre decisioni:
- ~~Dove lavora il segretario?~~ Deciso il 16/12/2026: **si parte con un solo PC**; l'uso su più PC è l'obiettivo finale e il programma è predisposto (§7.2).
- **Database:** SQLite, gratuito e senza server. PostgreSQL (anch'esso gratuito) resta un'opzione per quando si useranno più PC.

---

## 15. Appendice – Registro delle risposte

Sintesi delle risposte raccolte nell'analisi (i numeri si riferiscono al questionario).

**A. Persone, accessi e computer**

| # | Risposta | Decisione |
|---|---|---|
| 1–2 | Una persona (titolare e odontotecnico); più un accesso per l'aiuto da remoto | Aggiornato il 16/12/2026: due profili con PIN, Christian e il segretario (§9.3) |
| 3 | Si parte con un solo PC | Database locale, predisposto per il futuro |
| 4 | — | Permessi come al §9.3 |
| 5 | Sì, serve sapere chi ha fatto cosa | Registro delle modifiche |
| 6 | No (ma gli scheletrati si affidano a un altro laboratorio) | Gestione minima dei laboratori esterni |
| 7 | Windows 11, PC recente | Tauri + WebView2 |
| 8–9 | Non noto; nessun lettore di codici; stampante usata poco | Nessuna dipendenza da hardware particolare |
| 10 | Exocad occasionalmente; un programma per le fatture | Nessuna integrazione necessaria |

**B. Clienti**

| # | Risposta | Decisione |
|---|---|---|
| 11–12 | Circa 5–6 studi, qualche catena; altri laboratori come partner | Clienti studio/privato; etichette; laboratori esterni separati |
| 13 | Ogni studio ha più dentisti, serve sapere chi prescrive; a volte paga la segreteria | Studio → dentisti + altri contatti |
| 14 | Dati fiscali nel programma delle fatture | Non registrati |
| 15, 17, 19 | "Vedi tu" | Note commerciali, etichette, campo "Da ricordare sempre" |
| 16 | WhatsApp e telefono | Pulsante WhatsApp, registro comunicazioni |
| 18 | Nessuna acquisizione attiva | Nessuno stato "potenziale" |

**C. Lavorazioni**

| # | Risposta | Decisione |
|---|---|---|
| 20–21 | Chiamata o messaggio → ritiro di persona; nessun metodo di registrazione | Flusso "Ritiro da fare" → lavorazione (§4.1) |
| 22 | Nessun codice | Codice automatico annuale |
| 23 | Una prescrizione = una lavorazione = una consegna | Lavorazione con più voci |
| 24 | Tutte le tipologie; gli scheletrati spesso all'esterno | Elenco iniziale completo, modificabile |
| 26–28 | Non noto | Proposte standard: FDI, VITA, campi essenziali |
| 29 | Basta il tipo di materiale | Nessun lotto |
| 30 | I componenti li ordinano loro | Attività "Ordinare componenti" collegabile |
| 31–32 | Sì | Materiale ricevuto; prezzo |
| 33–34 | Nome e cognome, sesso, età | Paziente collegato allo studio; età sulla lavorazione |
| 35 | Allegati sì, file leggeri | Copia nell'archivio del programma |
| 36 | Nessun consulente privacy | Vedi §9.1 |

**D. Percorso, consegne, agenda**

| # | Risposta | Decisione |
|---|---|---|
| 37 | Interessa la gestione, non le fasi manuali | Stati snelli (§4.2) |
| 38 | Le prove esistono ma senza date dedicate; a volte rifacimenti | Stato "In prova"; rifacimenti collegati |
| 39–43 | Stati uguali per tutte le tipologie; un solo tecnico; niente tempi né checklist di qualità | Nessuna gestione di carichi, tempi o qualità |
| 44–45 | Rifacimenti e sospensioni: sì | §4.2–4.3 |
| 46–47 | La data di consegna la decide il dentista (scritta sulla comanda); nessun tempo standard | Data inserita a mano; ora facoltativa |
| 48 | Consegne e ritiri in auto o moto; utile il giro con orari | Modulo Giro (§4.4) |
| 49, 65, 67 | DDT, dichiarazione di conformità, cedolino: oggi sì; nel gestionale più avanti | Versioni successive; il cedolino è nella versione 1 (§14) |
| 50–53 | Gli slittamenti sono rari; nessuna maggiorazione; priorità "vedi tu" | Priorità: Normale, Alta, Urgente; ritardi evidenziati in automatico |
| 54 | Appuntamenti con dentisti e con pazienti privati | Tipi di impegno e clienti privati |
| 55 | Lunedì–venerdì, circa 8:00–19:30 | Orari predefiniti, modificabili |
| 56–58 | Agenda "vedi tu"; nessun calendario esterno; niente ricorrenze | Agenda unica condivisa |
| 59 | Oggi telefono, lavagna, post-it | Vista "Lavagna" delle lavorazioni |
| 61–62 | Notifiche "poi vediamo"; messaggi automatici più avanti | Notifiche a programma aperto + riepilogo all'apertura |
| 63–64 | Per ora solo gestione operativa; fattura mensile per dentista dalla somma dei cedolini | Riepilogo mensile per dentista |
| 66 | Niente magazzino | Escluso |
| 68 | Codici QR "interessanti" | Versioni successive |
| 70–71 | "Vedi tu" | Dashboard e statistiche del §3.1 |
| 72 | Nessun dato da importare; l'elenco dei dentisti verrà fornito | Inserimento manuale (pochi clienti) |
| 73 | Storico di circa un anno, "vedi tu" | Tutto conservato; anonimizzazione facoltativa |
| 74 | Nessuna password | Sostituita il 16/12/2026: accesso con profilo e PIN (§9.3) |
| 75 | Backup su GitHub? | Sconsigliato: vedi §9.4 |
| 76 | Non noto | Nessuna copia esterna (decisione del 16/12/2026) |
| 81, 88 | "Vedi tu" | Priorità come al §12; aggiornamenti manuali |
| 83–85 | Nessun gestionale provato; una sola sede; "il prima possibile" | Sviluppo per moduli, con una prima versione utilizzabile al più presto |
| 86–87 | Repository creata; nessuna firma digitale | Compilazione con GitHub Actions; avviso SmartScreen spiegato |

**Elenchi iniziali proposti** (da verificare con il titolare, tutti modificabili):

- **Categorie e tipologie**
  - **Protesi fissa:** corona, ponte, faccetta, intarsio, perno-moncone, provvisorio.
  - **Implantologia:** corona su impianto, ponte su impianti, abutment personalizzato, arcata completa su impianti (Toronto), barra / overdenture.
  - **Protesi mobile:** protesi totale, protesi parziale, scheletrato.
  - **Ortodonzia:** apparecchio mobile, mascherina, contenzione.
  - **Bite e dispositivi:** bite, paradenti.
  - **Riparazioni:** riparazione, ribasatura, aggiunta di un elemento.
- **Materiali:** zirconia, disilicato di litio, metallo-ceramica, ceramica integrale, cromo-cobalto, titanio, resina, PMMA, composito.
- **Colori:** scala VITA classical (A1–D4) e VITA 3D-Master, più testo libero.
- **Materiale ricevuto:** impronta, modello, scansione digitale, registrazione occlusale, arco facciale, componenti implantari, protesi esistente, fotografie, altro.
- **Motivi di rifacimento:** non calza, colore, forma o estetica, errore nell'impronta, frattura, altro.
