-- Allegati delle lavorazioni (docs §8.3, §9.4): foto, PDF, scansioni.
-- Il file sta nella cartella "allegati" del programma con un nome interno univoco (stored_name).
-- Qui restano il nome originale, il tipo, la dimensione e l'impronta SHA-256,
-- che evita di allegare due volte lo stesso file alla stessa lavorazione.
CREATE TABLE job_attachments (
  id           TEXT PRIMARY KEY,
  job_id       TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  file_name    TEXT NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200),
  stored_name  TEXT NOT NULL UNIQUE,
  kind         TEXT NOT NULL CHECK (kind IN ('image', 'pdf', 'scan', 'other')),
  size_bytes   INTEGER NOT NULL CHECK (size_bytes > 0),
  sha256       TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  created_by   TEXT REFERENCES users (id),
  UNIQUE (job_id, sha256)
) STRICT;

CREATE INDEX job_attachments_job ON job_attachments (job_id, created_at);
