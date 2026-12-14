-- Nightly order totals (Phase 3 cost plan): one row per page per local day, written by the page's order-check Durable
-- Object after the page's local midnight (domain/order-book.ts nightly). Counts only, no order content. A second run
-- rewrites the same row from the object's rows, so nothing is counted twice. by_hour is a JSON list of 24 counts in the
-- page's local hours. The guest order rows move into the object (from pager_order_guard and loyalty_order_claims) in the
-- release after the one that adds the object; those tables stay until a later release drops them.
-- IF NOT EXISTS because the demo database got this table as 0041 before staging took that number.
CREATE TABLE IF NOT EXISTS page_order_days (
  page_id TEXT NOT NULL,
  day TEXT NOT NULL CHECK (length(day) = 10),
  orders INTEGER NOT NULL CHECK (orders >= 0),
  confirmed INTEGER NOT NULL CHECK (confirmed >= 0),
  cancelled INTEGER NOT NULL CHECK (cancelled >= 0),
  ignored INTEGER NOT NULL CHECK (ignored >= 0),
  blocked INTEGER NOT NULL CHECK (blocked >= 0),
  dine_in INTEGER NOT NULL CHECK (dine_in >= 0),
  delivery INTEGER NOT NULL CHECK (delivery >= 0),
  pickup INTEGER NOT NULL CHECK (pickup >= 0),
  stamped INTEGER NOT NULL CHECK (stamped >= 0),
  by_hour TEXT NOT NULL CHECK (json_valid(by_hour)),
  median_confirm_seconds INTEGER,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (page_id, day)
) WITHOUT ROWID;
