-- Counter mode's delivery switch (owner request 2026-12-12): per operating page, whether a phone in counter mode rings on a
-- loop for delivery and pickup orders too, or only for table orders. No row is the default, ring for every order; a row
-- exists only while the owner chose table orders only. The guest order route reads it in the same query as the table
-- count (one more LEFT JOIN, no extra request); the push then carries `q` and the staff phone shows a normal notification.
CREATE TABLE page_counter_settings (
  page_id TEXT PRIMARY KEY NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  ring_remote INTEGER NOT NULL CHECK (ring_remote IN (0, 1)),
  updated_at TEXT NOT NULL
);
