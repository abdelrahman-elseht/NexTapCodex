-- "Sold out today": an item a branch has run out of. It is live state, not part of the catalog draft, so flipping it never
-- publishes unpublished menu edits. until_utc is when it turns itself off (04:00 branch time, the next business day);
-- guests' pages compare it with the clock, so no job has to clear it. One row per sold-out item; turning it off deletes it.
CREATE TABLE catalog_sold_out (
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  until_utc TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (page_id, product_id)
) WITHOUT ROWID;
