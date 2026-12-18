-- Modulo 2 – Lavorazioni: stati con storico, priorità, tipologie, voci con gli elementi dentali,
-- materiale ricevuto, laboratori esterni, rifacimenti, sospensioni (docs §3.1 "Lavorazioni", §4.2, §4.3).
-- Gli elenchi iniziali (§15) sono modificabili: qui hanno identificativi fissi, uguali su ogni PC.

/* ------------------------------------------------------------------ Elenchi */

-- Ogni stato appartiene a uno degli otto gruppi fissi (phase): così il programma sa sempre
-- cosa vuol dire "in corso" o "consegnata", qualunque nome abbia lo stato.
CREATE TABLE job_statuses (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) BETWEEN 1 AND 40),
  phase      TEXT NOT NULL CHECK (phase IN ('to_start', 'in_progress', 'try_in', 'external', 'ready', 'delivered', 'suspended', 'cancelled')),
  tone       TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

INSERT INTO job_statuses (id, name, phase, tone, sort_order, created_at, updated_at) VALUES
  ('st-ricevuta',    'Ricevuta',            'to_start',    'slate',  1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('st-lavorazione', 'In lavorazione',      'in_progress', 'blue',   2, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('st-prova',       'In prova',            'try_in',      'violet', 3, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('st-esterno',     'Presso lab. esterno', 'external',    'amber',  4, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('st-pronta',      'Pronta',              'ready',       'teal',   5, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('st-consegnata',  'Consegnata',          'delivered',   'green',  6, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('st-sospesa',     'Sospesa',             'suspended',   'pink',   7, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('st-annullata',   'Annullata',           'cancelled',   'gray',   8, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));

CREATE TABLE priorities (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) BETWEEN 1 AND 30),
  level      INTEGER NOT NULL,
  tone       TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1))
) STRICT;

INSERT INTO priorities (id, name, level, tone, is_default) VALUES
  ('pr-normale', 'Normale', 1, 'gray', 1),
  ('pr-alta', 'Alta', 2, 'amber', 0),
  ('pr-urgente', 'Urgente', 3, 'red', 0);

CREATE TABLE job_categories (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) BETWEEN 1 AND 40),
  tone       TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
) STRICT;

INSERT INTO job_categories (id, name, tone, sort_order) VALUES
  ('cat-fissa', 'Protesi fissa', 'blue', 1),
  ('cat-impianti', 'Implantologia', 'teal', 2),
  ('cat-mobile', 'Protesi mobile', 'violet', 3),
  ('cat-orto', 'Ortodonzia', 'sky', 4),
  ('cat-bite', 'Bite e dispositivi', 'amber', 5),
  ('cat-riparazioni', 'Riparazioni', 'orange', 6);

-- per_tooth: la voce si descrive scegliendo gli elementi dentali (corone, ponti…);
-- altrimenti si indica l'arcata (protesi mobili, bite…).
CREATE TABLE job_types (
  id          TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES job_categories (id),
  name        TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
  per_tooth   INTEGER NOT NULL CHECK (per_tooth IN (0, 1)),
  sort_order  INTEGER NOT NULL,
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  UNIQUE (category_id, name)
) STRICT;

INSERT INTO job_types (id, category_id, name, per_tooth, sort_order) VALUES
  ('tp-corona', 'cat-fissa', 'Corona', 1, 1),
  ('tp-ponte', 'cat-fissa', 'Ponte', 1, 2),
  ('tp-faccetta', 'cat-fissa', 'Faccetta', 1, 3),
  ('tp-intarsio', 'cat-fissa', 'Intarsio', 1, 4),
  ('tp-perno', 'cat-fissa', 'Perno-moncone', 1, 5),
  ('tp-provvisorio', 'cat-fissa', 'Provvisorio', 1, 6),
  ('tp-corona-imp', 'cat-impianti', 'Corona su impianto', 1, 1),
  ('tp-ponte-imp', 'cat-impianti', 'Ponte su impianti', 1, 2),
  ('tp-abutment', 'cat-impianti', 'Abutment personalizzato', 1, 3),
  ('tp-toronto', 'cat-impianti', 'Arcata completa su impianti (Toronto)', 0, 4),
  ('tp-barra', 'cat-impianti', 'Barra / overdenture', 0, 5),
  ('tp-totale', 'cat-mobile', 'Protesi totale', 0, 1),
  ('tp-parziale', 'cat-mobile', 'Protesi parziale', 0, 2),
  ('tp-scheletrato', 'cat-mobile', 'Scheletrato', 0, 3),
  ('tp-apparecchio', 'cat-orto', 'Apparecchio mobile', 0, 1),
  ('tp-mascherina', 'cat-orto', 'Mascherina', 0, 2),
  ('tp-contenzione', 'cat-orto', 'Contenzione', 0, 3),
  ('tp-bite', 'cat-bite', 'Bite', 0, 1),
  ('tp-paradenti', 'cat-bite', 'Paradenti', 0, 2),
  ('tp-riparazione', 'cat-riparazioni', 'Riparazione', 0, 1),
  ('tp-ribasatura', 'cat-riparazioni', 'Ribasatura', 0, 2),
  ('tp-aggiunta', 'cat-riparazioni', 'Aggiunta di un elemento', 0, 3);

-- Elenchi semplici: materiali, colori, voci del materiale ricevuto, motivi di rifacimento.
-- Sulle voci si salva il testo scelto, così cambiare un elenco non altera i lavori già registrati.
CREATE TABLE lookup_values (
  id                TEXT PRIMARY KEY,
  list              TEXT NOT NULL CHECK (list IN ('material', 'shade', 'received_item', 'remake_reason')),
  name              TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
  default_to_return INTEGER NOT NULL DEFAULT 0 CHECK (default_to_return IN (0, 1)),  -- solo per il materiale ricevuto
  sort_order        INTEGER NOT NULL,
  active            INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  UNIQUE (list, name)
) STRICT;

INSERT INTO lookup_values (id, list, name, sort_order) VALUES
  ('mat-zirconia', 'material', 'Zirconia', 1),
  ('mat-disilicato', 'material', 'Disilicato di litio', 2),
  ('mat-metallo-ceramica', 'material', 'Metallo-ceramica', 3),
  ('mat-ceramica', 'material', 'Ceramica integrale', 4),
  ('mat-cromo-cobalto', 'material', 'Cromo-cobalto', 5),
  ('mat-titanio', 'material', 'Titanio', 6),
  ('mat-resina', 'material', 'Resina', 7),
  ('mat-pmma', 'material', 'PMMA', 8),
  ('mat-composito', 'material', 'Composito', 9),
  ('col-a1', 'shade', 'A1', 1), ('col-a2', 'shade', 'A2', 2), ('col-a3', 'shade', 'A3', 3), ('col-a35', 'shade', 'A3.5', 4),
  ('col-a4', 'shade', 'A4', 5), ('col-b1', 'shade', 'B1', 6), ('col-b2', 'shade', 'B2', 7), ('col-b3', 'shade', 'B3', 8),
  ('col-b4', 'shade', 'B4', 9), ('col-c1', 'shade', 'C1', 10), ('col-c2', 'shade', 'C2', 11), ('col-c3', 'shade', 'C3', 12),
  ('col-c4', 'shade', 'C4', 13), ('col-d2', 'shade', 'D2', 14), ('col-d3', 'shade', 'D3', 15), ('col-d4', 'shade', 'D4', 16),
  ('col-bl1', 'shade', 'BL1', 17), ('col-bl2', 'shade', 'BL2', 18),
  ('rif-non-calza', 'remake_reason', 'Non calza', 1),
  ('rif-colore', 'remake_reason', 'Colore', 2),
  ('rif-forma', 'remake_reason', 'Forma o estetica', 3),
  ('rif-impronta', 'remake_reason', 'Errore nell''impronta', 4),
  ('rif-frattura', 'remake_reason', 'Frattura', 5),
  ('rif-altro', 'remake_reason', 'Altro', 6);

INSERT INTO lookup_values (id, list, name, default_to_return, sort_order) VALUES
  ('ric-impronta', 'received_item', 'Impronta', 0, 1),
  ('ric-modello', 'received_item', 'Modello', 1, 2),
  ('ric-scansione', 'received_item', 'Scansione digitale', 0, 3),
  ('ric-occlusale', 'received_item', 'Registrazione occlusale', 0, 4),
  ('ric-arco', 'received_item', 'Arco facciale', 0, 5),
  ('ric-componenti', 'received_item', 'Componenti implantari', 0, 6),
  ('ric-protesi', 'received_item', 'Protesi esistente', 1, 7),
  ('ric-foto', 'received_item', 'Fotografie', 0, 8);

-- Altri laboratori a cui si affidano lavori (soprattutto scheletrati). I nomi si inseriranno nel programma.
CREATE TABLE external_labs (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) BETWEEN 1 AND 80),
  phone      TEXT NOT NULL DEFAULT '',
  email      TEXT NOT NULL DEFAULT '',
  address    TEXT NOT NULL DEFAULT '',
  notes      TEXT NOT NULL DEFAULT '',
  active     INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

/* ------------------------------------------------------------------ Lavorazioni */

-- Numerazione annuale: il numero si assegna nella stessa transazione della lavorazione,
-- quindi non ci sono mai codici doppi; un codice eliminato non si riusa.
CREATE TABLE job_counters (
  year        INTEGER PRIMARY KEY,
  last_number INTEGER NOT NULL
) STRICT;

-- Cliente, dentista e paziente non si possono eliminare finché hanno lavorazioni (RESTRICT):
-- il cliente si archivia, il dentista si disattiva (docs §8.4).
CREATE TABLE jobs (
  id                   TEXT PRIMARY KEY,
  code                 TEXT NOT NULL UNIQUE,                 -- es. 2026-0001
  year                 INTEGER NOT NULL,
  number               INTEGER NOT NULL,
  client_id            TEXT NOT NULL REFERENCES clients (id) ON DELETE RESTRICT,
  prescriber_id        TEXT REFERENCES client_contacts (id) ON DELETE RESTRICT,
  patient_id           TEXT REFERENCES patients (id) ON DELETE RESTRICT,
  patient_age          INTEGER CHECK (patient_age BETWEEN 0 AND 120),
  received_on          TEXT NOT NULL,                        -- data pura, es. 2026-12-18
  due_on               TEXT NOT NULL,
  due_time             TEXT,                                 -- "entro le", es. 12:00
  status_id            TEXT NOT NULL REFERENCES job_statuses (id),
  priority_id          TEXT NOT NULL REFERENCES priorities (id),
  description          TEXT NOT NULL DEFAULT '',
  notes                TEXT NOT NULL DEFAULT '',
  external_lab_id      TEXT REFERENCES external_labs (id),
  external_sent_on     TEXT,
  external_expected_on TEXT,
  external_returned_on TEXT,
  remake_of_id         TEXT REFERENCES jobs (id) ON DELETE SET NULL,
  remake_reason        TEXT,
  suspended_reason     TEXT,
  follow_up_on         TEXT,                                 -- data per sollecitare un lavoro sospeso
  delivered_at         TEXT,                                 -- istante UTC della consegna effettiva
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL,
  created_by           TEXT REFERENCES users (id),
  updated_by           TEXT REFERENCES users (id),
  UNIQUE (year, number),
  CHECK (due_on >= received_on)
) STRICT;

CREATE INDEX jobs_client ON jobs (client_id, due_on);
CREATE INDEX jobs_patient ON jobs (patient_id);
CREATE INDEX jobs_status ON jobs (status_id, due_on);
CREATE INDEX jobs_remake ON jobs (remake_of_id);

-- Voci: tipologia, elementi dentali FDI ("11,12,21") oppure arcata, materiale, colore, quantità, prezzo in centesimi.
CREATE TABLE job_items (
  id          TEXT PRIMARY KEY,
  job_id      TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  job_type_id TEXT NOT NULL REFERENCES job_types (id),
  teeth       TEXT NOT NULL DEFAULT '',
  arch        TEXT CHECK (arch IN ('upper', 'lower', 'both')),
  material    TEXT NOT NULL DEFAULT '',
  shade       TEXT NOT NULL DEFAULT '',
  quantity    INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  notes       TEXT NOT NULL DEFAULT '',
  sort_order  INTEGER NOT NULL
) STRICT;

CREATE INDEX job_items_job ON job_items (job_id, sort_order);

CREATE TABLE job_received_items (
  id          TEXT PRIMARY KEY,
  job_id      TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  name        TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 60),
  to_return   INTEGER NOT NULL DEFAULT 0 CHECK (to_return IN (0, 1)),
  returned_at TEXT,
  sort_order  INTEGER NOT NULL
) STRICT;

CREATE INDEX job_received_items_job ON job_received_items (job_id, sort_order);

-- Storico: ogni cambio di stato, con chi e quando. Una riga con lo stesso stato prima e dopo
-- registra un altro evento (per esempio la consegna spostata), descritto nella nota.
CREATE TABLE job_status_history (
  id             TEXT PRIMARY KEY,
  job_id         TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  from_status_id TEXT REFERENCES job_statuses (id),
  to_status_id   TEXT NOT NULL REFERENCES job_statuses (id),
  changed_at     TEXT NOT NULL,
  changed_by     TEXT REFERENCES users (id),
  note           TEXT NOT NULL DEFAULT ''
) STRICT;

CREATE INDEX job_status_history_job ON job_status_history (job_id, changed_at);

-- Le comunicazioni si possono collegare a una lavorazione (annunciato nel modulo 1).
ALTER TABLE communications ADD COLUMN job_id TEXT REFERENCES jobs (id) ON DELETE SET NULL;
CREATE INDEX communications_job ON communications (job_id);
