-- Static public host (owner-approved step 2, 2026-12-11): pages whose b/<slug> copies in PUBLIC_OUTPUT may be out of date.
-- A row is written in the same batch as the change (publish, rollback, availability, archive, slug change); the change's
-- request then refreshes the copies and deletes the row, and the cron repairs any row left behind.
CREATE TABLE static_page_sync (
  page_id TEXT PRIMARY KEY NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  queued_at TEXT NOT NULL
);
CREATE INDEX static_page_sync_queued_idx ON static_page_sync(queued_at);
