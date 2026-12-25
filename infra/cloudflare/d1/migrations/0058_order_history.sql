-- Order history (owner, 2026-12-24; docs/specs/ui-refactor/HISTORY_SCREEN.md).
-- page_order_days gains the day's sales money and sold items, both by local hour (domain/order-records.ts DaySales,
-- DayItem). Counts, names of items and money only: nothing about a customer. Written by the same nightly row as before.
-- page_order_records: a page's full orders of one local day (items, prices, the customer's name, number and address), as
-- gzipped JSON, one row per page per day (a very busy day splits into parts), written by the nightly run and removed whole
-- after 45 days by the 03 UTC cron run. No index beyond the key: one row written and one deleted per page per day.
ALTER TABLE page_order_days ADD COLUMN sales_json TEXT CHECK (sales_json IS NULL OR json_valid(sales_json));
ALTER TABLE page_order_days ADD COLUMN items_json TEXT CHECK (items_json IS NULL OR json_valid(items_json));

CREATE TABLE page_order_records (
  page_id TEXT NOT NULL,
  day TEXT NOT NULL CHECK (length(day) = 10),
  part INTEGER NOT NULL CHECK (part >= 0),
  orders INTEGER NOT NULL CHECK (orders > 0),
  data BLOB NOT NULL CHECK (length(data) <= 1900000),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (page_id, day, part)
) WITHOUT ROWID;
