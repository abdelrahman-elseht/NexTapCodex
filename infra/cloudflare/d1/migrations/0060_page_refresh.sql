-- Refreshing every live page after a deploy (owner, 2026-12-28; domain/page-refresh-run.ts). Additive only.
-- page_refresh_runs: one row per run. state: first (page one is being made), check (staff look at it), running, stopped, done,
-- undoing, undone. cursor is the last page id the run passed, so a run cut short goes on where it was; lease_until keeps two
-- drivers (the open staff screen and the cron) from working on one run together.
CREATE TABLE page_refresh_runs (
  id TEXT PRIMARY KEY NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('first','check','running','stopped','done','undoing','undone')),
  first_page_id TEXT NOT NULL,
  cursor TEXT NOT NULL DEFAULT '',
  total INTEGER NOT NULL DEFAULT 0,
  refreshed INTEGER NOT NULL DEFAULT 0,
  unchanged INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  error_page_id TEXT,
  error_code TEXT,
  lease_until TEXT,
  started_by TEXT NOT NULL,
  started_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- At most one run at work or waiting for its check.
CREATE UNIQUE INDEX page_refresh_runs_open ON page_refresh_runs((1)) WHERE state IN ('first','check','running','undoing');
-- page_refresh_pages: only the pages a run changed or could not refresh; a page that was up to date already is just counted.
CREATE TABLE page_refresh_pages (
  run_id TEXT NOT NULL REFERENCES page_refresh_runs(id) ON DELETE CASCADE,
  page_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('refreshed','skipped','failed','undone','kept')),
  publication_id TEXT,
  previous_publication_id TEXT,
  reason TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (run_id, page_id)
) WITHOUT ROWID;
