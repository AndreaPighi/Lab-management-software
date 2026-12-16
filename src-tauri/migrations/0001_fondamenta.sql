-- Modulo 0 – Fondamenta: profili, permessi, impostazioni e registro delle modifiche.
-- Nomi tecnici in inglese (docs/01-analisi-e-progettazione.md §8.1). Istanti in UTC, formato RFC 3339.

CREATE TABLE users (
  id              TEXT PRIMARY KEY,                -- UUID v7
  display_name    TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 60),
  title           TEXT NOT NULL DEFAULT '',        -- qualifica mostrata sotto il nome
  role            TEXT NOT NULL CHECK (role IN ('owner', 'secretary')),
  is_person       INTEGER NOT NULL DEFAULT 1 CHECK (is_person IN (0, 1)), -- 0 = nome generico, senza saluto personale
  color           TEXT NOT NULL DEFAULT 'teal',
  pin_hash        TEXT NOT NULL,                   -- Argon2id: il PIN non viene mai salvato in chiaro
  active          INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until    TEXT,                            -- dopo troppi PIN errati si attende prima di riprovare
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  created_by      TEXT REFERENCES users (id),
  updated_by      TEXT REFERENCES users (id)
) STRICT;

-- Permessi per ruolo. Il titolare ha sempre tutto (regola nel codice): qui contano quelli della segreteria.
CREATE TABLE role_permissions (
  role       TEXT NOT NULL CHECK (role IN ('owner', 'secretary')),
  permission TEXT NOT NULL CHECK (permission IN ('prices', 'reports', 'settings', 'deletions')),
  allowed    INTEGER NOT NULL CHECK (allowed IN (0, 1)),
  updated_at TEXT,
  updated_by TEXT REFERENCES users (id),
  PRIMARY KEY (role, permission)
) STRICT;

INSERT INTO role_permissions (role, permission, allowed) VALUES
  ('owner', 'prices', 1), ('owner', 'reports', 1), ('owner', 'settings', 1), ('owner', 'deletions', 1),
  ('secretary', 'prices', 1), ('secretary', 'reports', 1), ('secretary', 'settings', 0), ('secretary', 'deletions', 0);

-- Impostazioni: chiave → valore JSON.
CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL CHECK (json_valid(value)),
  updated_at TEXT NOT NULL,
  updated_by TEXT REFERENCES users (id)
) STRICT;

-- Registro delle modifiche: chi, cosa, quando. Mai dati identificativi dei pazienti.
CREATE TABLE audit_log (
  id        TEXT PRIMARY KEY,
  at        TEXT NOT NULL,
  user_id   TEXT REFERENCES users (id),
  action    TEXT NOT NULL,
  entity    TEXT,
  entity_id TEXT,
  details   TEXT
) STRICT;

CREATE INDEX audit_log_at ON audit_log (at);
