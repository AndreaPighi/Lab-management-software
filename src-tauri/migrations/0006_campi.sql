-- Modulo 5: campi personalizzati per lavorazioni e clienti (docs §3.1 "Lavorazioni", "Impostazioni", §8.3).
-- Un campo può valere solo per alcune categorie di lavorazione (es. solo "Implantologia").

CREATE TABLE custom_fields (
  id            TEXT PRIMARY KEY,
  entity        TEXT NOT NULL CHECK (entity IN ('job', 'client')),
  name          TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 40),
  kind          TEXT NOT NULL CHECK (kind IN ('text', 'number', 'date', 'yes_no', 'choice')),
  options       TEXT NOT NULL DEFAULT '[]',  -- JSON: le scelte possibili, per il tipo "choice"
  category_ids  TEXT NOT NULL DEFAULT '[]',  -- JSON: solo per queste categorie (vuoto = tutte); solo per le lavorazioni
  sort_order    INTEGER NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  UNIQUE (entity, name)
) STRICT;

-- I valori si salvano come testo: data "AAAA-MM-GG", numero con il punto, sì/no "1" o "0".
CREATE TABLE custom_field_values (
  field_id  TEXT NOT NULL REFERENCES custom_fields (id) ON DELETE CASCADE,
  entity_id TEXT NOT NULL,
  value     TEXT NOT NULL,
  PRIMARY KEY (field_id, entity_id)
) STRICT;

CREATE INDEX custom_field_values_entity ON custom_field_values (entity_id);
