-- Accesso di assistenza e accesso senza PIN (docs §9.3).
--
-- - Ruolo «support»: chi fa manutenzione e aggiornamenti. Entra con una password, non compare nella scelta
--   dei profili e ogni sua modifica finisce nel registro con il suo nome, come per tutti.
-- - pin_required = 0: il profilo entra senza PIN (pensato per chi usa il programma da solo). Mai per l'assistenza.
--
-- SQLite non cambia un CHECK esistente: la tabella si ricostruisce con gli stessi dati e gli stessi id,
-- così i riferimenti delle altre tabelle restano validi (il programma li ricontrolla prima di confermare).

CREATE TABLE users_nuova (
  id              TEXT PRIMARY KEY,
  display_name    TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 60),
  title           TEXT NOT NULL DEFAULT '',
  role            TEXT NOT NULL CHECK (role IN ('owner', 'secretary', 'support')),
  is_person       INTEGER NOT NULL DEFAULT 1 CHECK (is_person IN (0, 1)),
  color           TEXT NOT NULL DEFAULT 'teal',
  pin_hash        TEXT NOT NULL,                   -- Argon2id del PIN o della password: mai in chiaro
  pin_required    INTEGER NOT NULL DEFAULT 1 CHECK (pin_required IN (0, 1)),
  active          INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until    TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  created_by      TEXT REFERENCES users (id),
  updated_by      TEXT REFERENCES users (id),
  CHECK (pin_required = 1 OR role <> 'support')
) STRICT;

INSERT INTO users_nuova (id, display_name, title, role, is_person, color, pin_hash, pin_required, active, failed_attempts,
                         locked_until, created_at, updated_at, created_by, updated_by)
SELECT id, display_name, title, role, is_person, color, pin_hash, 1, active, failed_attempts,
       locked_until, created_at, updated_at, created_by, updated_by
FROM users;

DROP TABLE users;
ALTER TABLE users_nuova RENAME TO users;
