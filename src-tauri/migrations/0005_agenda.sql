-- Modulo 3: attività e promemoria, ritiri e altre tappe del giro, ordine del giro, appuntamenti
-- (docs §3.1 "Giro", "Agenda", "Attività e promemoria", §4.1, §4.4, §4.6, §4.7).
-- Le consegne del giro non hanno righe proprie: si ricavano dalle lavorazioni (data di consegna).

-- Tipi di attività. route_kind indica le tappe del giro: ritiro oppure altra tappa.
CREATE TABLE activity_types (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) BETWEEN 1 AND 40),
  tone       TEXT NOT NULL,
  route_kind TEXT CHECK (route_kind IN ('pickup', 'stop')),
  sort_order INTEGER NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

INSERT INTO activity_types (id, name, tone, route_kind, sort_order, created_at, updated_at) VALUES
  ('ta-ritiro',    'Ritiro',                'orange', 'pickup', 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('ta-tappa',     'Altra tappa',           'slate',  'stop',   2, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('ta-chiamata',  'Chiamare',              'blue',   NULL,     3, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('ta-ordine',    'Ordinare',              'violet', NULL,     4, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('ta-controllo', 'Controllare',           'sky',    NULL,     5, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('ta-sollecito', 'Sollecitare',           'pink',   NULL,     6, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('ta-info',      'Chiedere informazioni', 'gray',   NULL,     7, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('ta-altro',     'Altro',                 'gray',   NULL,     8, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));

-- Attività, ritiri e altre tappe. origin indica quelle create in automatico da una lavorazione
-- (sospesa → "Sollecitare", affidata a un laboratorio esterno → "Verificare il rientro").
CREATE TABLE tasks (
  id               TEXT PRIMARY KEY,
  activity_type_id TEXT NOT NULL REFERENCES activity_types (id),
  title            TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  due_on           TEXT,                                  -- facoltativa; le tappe del giro l'hanno sempre
  due_time         TEXT,                                  -- "entro le", es. 11:00
  client_id        TEXT REFERENCES clients (id) ON DELETE CASCADE,
  contact_id       TEXT REFERENCES client_contacts (id) ON DELETE SET NULL,
  job_id           TEXT REFERENCES jobs (id) ON DELETE CASCADE,
  assigned_to      TEXT REFERENCES users (id),
  priority_id      TEXT NOT NULL REFERENCES priorities (id),
  remind           INTEGER NOT NULL DEFAULT 0 CHECK (remind IN (0, 1)),   -- notifica di Windows alla scadenza
  reminded_at      TEXT,                                  -- quando la notifica è già stata mostrata
  notes            TEXT NOT NULL DEFAULT '',
  origin           TEXT CHECK (origin IN ('suspension', 'external')),
  no_job           INTEGER NOT NULL DEFAULT 0 CHECK (no_job IN (0, 1)),   -- ritiro senza lavorazione da registrare
  completed_at     TEXT,
  completed_by     TEXT REFERENCES users (id),
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  created_by       TEXT REFERENCES users (id),
  updated_by       TEXT REFERENCES users (id),
  CHECK (due_time IS NULL OR due_on IS NOT NULL)
) STRICT;

CREATE INDEX tasks_due ON tasks (due_on, completed_at);
CREATE INDEX tasks_job ON tasks (job_id);
CREATE INDEX tasks_client ON tasks (client_id);

-- Ordine delle tappe nel giro di un giorno, scelto trascinandole. stop è "task:<id>" o "job:<id>".
-- Le tappe senza posizione vanno in fondo, per orario.
CREATE TABLE route_order (
  day      TEXT NOT NULL,
  stop     TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (day, stop)
) STRICT, WITHOUT ROWID;

-- Tipi di impegno dell'agenda, con il loro colore.
CREATE TABLE event_types (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) BETWEEN 1 AND 40),
  tone       TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

INSERT INTO event_types (id, name, tone, sort_order, created_at, updated_at) VALUES
  ('ti-dentista',   'Appuntamento con dentista', 'blue',   1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('ti-paziente',   'Paziente privato',          'violet', 2, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('ti-personale',  'Personale o altro',         'slate',  3, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  ('ti-promemoria', 'Promemoria',                'amber',  4, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));

-- Impegni in agenda. Orari locali ("2026-12-18T09:30"): l'agenda segue l'ora del PC.
-- Per gli impegni di tutto il giorno la fine è la mezzanotte del giorno dopo l'ultimo.
CREATE TABLE events (
  id            TEXT PRIMARY KEY,
  event_type_id TEXT NOT NULL REFERENCES event_types (id),
  title         TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  starts_at     TEXT NOT NULL,
  ends_at       TEXT NOT NULL,
  all_day       INTEGER NOT NULL DEFAULT 0 CHECK (all_day IN (0, 1)),
  client_id     TEXT REFERENCES clients (id) ON DELETE CASCADE,
  contact_id    TEXT REFERENCES client_contacts (id) ON DELETE SET NULL,
  job_id        TEXT REFERENCES jobs (id) ON DELETE SET NULL,
  location      TEXT NOT NULL DEFAULT '',
  description   TEXT NOT NULL DEFAULT '',
  done          INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  created_by    TEXT REFERENCES users (id),
  updated_by    TEXT REFERENCES users (id),
  CHECK (ends_at > starts_at)
) STRICT;

CREATE INDEX events_starts ON events (starts_at);
CREATE INDEX events_client ON events (client_id);
