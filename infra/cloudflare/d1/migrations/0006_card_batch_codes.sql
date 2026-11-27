-- Preserve stable legacy manufacturing batch codes in the target inventory.
-- Existing target-only rows receive a deterministic migration placeholder; all
-- future writers and imports must supply their BATCH-* code explicitly.
PRAGMA defer_foreign_keys = ON;

CREATE TABLE card_batches_v6 (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 10000),
  created_by_subject TEXT NOT NULL,
  created_at TEXT NOT NULL,
  batch_code TEXT NOT NULL UNIQUE CHECK (length(batch_code) > 0 AND substr(batch_code, 1, 6) = 'BATCH-')
);

INSERT INTO card_batches_v6 (id, name, quantity, created_by_subject, created_at, batch_code)
SELECT id, name, quantity, created_by_subject, created_at, 'BATCH-MIGRATED-' || id
FROM card_batches;

DROP TABLE card_batches;
ALTER TABLE card_batches_v6 RENAME TO card_batches;
CREATE INDEX card_batches_code_idx ON card_batches(batch_code);
-- Validate deferred card references after restoring the replacement parent table.
PRAGMA defer_foreign_keys = OFF;
