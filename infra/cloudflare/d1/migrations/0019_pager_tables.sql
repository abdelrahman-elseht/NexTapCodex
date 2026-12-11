-- Pager table limit and waiter sections (owner decision 2026-12-11).
-- page_pager_settings: one row per operating page that has a table count; no row means any table number is accepted.
-- pager_push_subscriptions.label: the owner's name for a connected phone, such as the waiter's name.
-- pager_push_subscriptions.tables: the tables that phone answers, as sorted ranges like "1-5,8"; NULL means every table.
CREATE TABLE page_pager_settings (
  page_id TEXT PRIMARY KEY NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  table_count INTEGER NOT NULL CHECK (table_count BETWEEN 1 AND 500),
  updated_at TEXT NOT NULL
);

ALTER TABLE pager_push_subscriptions ADD COLUMN label TEXT CHECK (label IS NULL OR length(label) BETWEEN 1 AND 40);
ALTER TABLE pager_push_subscriptions ADD COLUMN tables TEXT CHECK (tables IS NULL OR length(tables) BETWEEN 1 AND 600);
