-- Listino prezzi: un prezzo per ogni tipologia e, se serve, prezzi concordati con un cliente (docs §3.1 "Lavorazioni").

-- Il prezzo è per un elemento, un'arcata o un pezzo, secondo come si indica la tipologia. NULL: non è a listino.
ALTER TABLE job_types ADD COLUMN price_cents INTEGER CHECK (price_cents BETWEEN 0 AND 100000000);

-- by_piece: la voce si descrive con una quantità (attacchi, saldature…), senza elementi né arcata.
-- Vale solo per le tipologie con per_tooth = 0.
ALTER TABLE job_types ADD COLUMN by_piece INTEGER NOT NULL DEFAULT 0 CHECK (by_piece IN (0, 1));

-- Solo i prezzi diversi dal listino: per tutto il resto vale quello della tipologia.
CREATE TABLE client_prices (
  client_id   TEXT NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
  job_type_id TEXT NOT NULL REFERENCES job_types (id) ON DELETE CASCADE,
  price_cents INTEGER NOT NULL CHECK (price_cents BETWEEN 0 AND 100000000),
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (client_id, job_type_id)
) STRICT;
