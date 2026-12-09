CREATE TABLE pager_push_subscriptions (
  id TEXT PRIMARY KEY NOT NULL,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(page_id, endpoint)
);

CREATE INDEX pager_push_subscriptions_page_id_id_idx ON pager_push_subscriptions(page_id, id);
