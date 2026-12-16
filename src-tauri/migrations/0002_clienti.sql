-- Modulo 1 – Clienti: studi e privati, dentisti e contatti, pazienti, etichette, comunicazioni.
-- Il collegamento delle comunicazioni alle lavorazioni si aggiunge con il modulo 2.

CREATE TABLE clients (
  id               TEXT PRIMARY KEY,
  kind             TEXT NOT NULL CHECK (kind IN ('studio', 'private')),
  name             TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  search_name      TEXT NOT NULL,                 -- nome normalizzato (minuscole, senza accenti) per ricerca e doppioni
  street           TEXT NOT NULL DEFAULT '',
  zip              TEXT NOT NULL DEFAULT '',
  city             TEXT NOT NULL DEFAULT '',
  province         TEXT NOT NULL DEFAULT '',
  phone            TEXT NOT NULL DEFAULT '',
  whatsapp         TEXT NOT NULL DEFAULT '',
  email            TEXT NOT NULL DEFAULT '',
  always_remember  TEXT NOT NULL DEFAULT '',       -- "Da ricordare sempre", in evidenza su ogni nuovo lavoro
  commercial_terms TEXT NOT NULL DEFAULT '',
  notes            TEXT NOT NULL DEFAULT '',
  archived_at      TEXT,
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  created_by       TEXT REFERENCES users (id),
  updated_by       TEXT REFERENCES users (id)
) STRICT;

CREATE INDEX clients_search_name ON clients (search_name);

CREATE TABLE client_contacts (
  id          TEXT PRIMARY KEY,
  client_id   TEXT NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('dentist', 'secretary', 'admin', 'other')),
  title       TEXT NOT NULL DEFAULT '',            -- Dott., Dott.ssa…
  first_name  TEXT NOT NULL DEFAULT '',
  last_name   TEXT NOT NULL DEFAULT '',
  phone       TEXT NOT NULL DEFAULT '',
  whatsapp    TEXT NOT NULL DEFAULT '',
  email       TEXT NOT NULL DEFAULT '',
  notes       TEXT NOT NULL DEFAULT '',
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  created_by  TEXT REFERENCES users (id),
  updated_by  TEXT REFERENCES users (id),
  CHECK (length(trim(first_name || last_name)) > 0)
) STRICT;

CREATE INDEX client_contacts_client ON client_contacts (client_id);

-- Del paziente solo il minimo (docs §9.2): nome, cognome, sesso. L'età si registra sulla lavorazione.
CREATE TABLE patients (
  id            TEXT PRIMARY KEY,
  client_id     TEXT NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  first_name    TEXT NOT NULL DEFAULT '',
  last_name     TEXT NOT NULL DEFAULT '',
  sex           TEXT CHECK (sex IN ('M', 'F')),
  search_name   TEXT NOT NULL,
  anonymized_at TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  created_by    TEXT REFERENCES users (id),
  updated_by    TEXT REFERENCES users (id),
  CHECK (length(trim(first_name || last_name)) > 0)
) STRICT;

CREATE INDEX patients_client ON patients (client_id, search_name);

-- Etichette libere dei clienti (es. "Catena"). Quelle non più usate si cancellano da sole.
CREATE TABLE tags (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) BETWEEN 1 AND 30),
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE client_tags (
  client_id TEXT NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  tag_id    TEXT NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  PRIMARY KEY (client_id, tag_id)
) STRICT;

-- Registro delle comunicazioni: telefonate e messaggi importanti, una riga ciascuno.
CREATE TABLE communications (
  id          TEXT PRIMARY KEY,
  client_id   TEXT NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  contact_id  TEXT REFERENCES client_contacts (id) ON DELETE SET NULL,
  channel     TEXT NOT NULL CHECK (channel IN ('phone', 'whatsapp', 'email', 'in_person')),
  occurred_at TEXT NOT NULL,                       -- ora locale, es. 2026-12-16T10:30
  summary     TEXT NOT NULL CHECK (length(trim(summary)) BETWEEN 1 AND 500),
  created_at  TEXT NOT NULL,
  created_by  TEXT REFERENCES users (id)
) STRICT;

CREATE INDEX communications_client ON communications (client_id, occurred_at);
