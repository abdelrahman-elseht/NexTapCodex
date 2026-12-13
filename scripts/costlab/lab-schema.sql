-- Cost lab only (applied by scripts/costlab/run.mjs to the lab database, never to a real one): loyalty_events keyed by
-- its time-ordered id with no hidden rowid, so each stamp writes one row fewer. Same columns, checks and indexes.
CREATE TABLE loyalty_events_lab (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES loyalty_cards(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('stamp','redeem')),
  cashier_id TEXT REFERENCES counter_cashiers(id) ON DELETE SET NULL,
  cashier_name TEXT NOT NULL CHECK (length(cashier_name) BETWEEN 1 AND 40),
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 64),
  local_day TEXT NOT NULL CHECK (length(local_day) = 10),
  undone_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (business_id, idempotency_key)
) WITHOUT ROWID;
INSERT INTO loyalty_events_lab SELECT id,business_id,page_id,card_id,kind,cashier_id,cashier_name,idempotency_key,local_day,undone_at,created_at FROM loyalty_events;
DROP TABLE loyalty_events;
ALTER TABLE loyalty_events_lab RENAME TO loyalty_events;
CREATE INDEX loyalty_events_business_day_idx ON loyalty_events(business_id, local_day);
CREATE INDEX loyalty_events_card_idx ON loyalty_events(card_id, created_at);
-- The owner's nightly rollup: one row per page per day.
CREATE TABLE lab_order_daily (page_id TEXT NOT NULL, day TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (page_id, day)) WITHOUT ROWID;
