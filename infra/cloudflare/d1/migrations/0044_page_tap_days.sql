-- NexTap's own tap counter (Phase 3 task 5, replaces GA4): daily totals of the tracked buttons ('a', the action id) and
-- menu items ('p', the product id) per page and local day, written by the staff Worker's hourly cron from Workers Analytics
-- Engine (domain/taps.ts rollupTaps). Counts only: no visitor, phone or address. A second run of a day replaces its rows,
-- so nothing is counted twice. tap_rollup_days marks each time zone's local day as done, so a day is read once.
CREATE TABLE IF NOT EXISTS page_tap_days (
  page_id TEXT NOT NULL,
  day TEXT NOT NULL CHECK (length(day) = 10),
  kind TEXT NOT NULL CHECK (kind IN ('a', 'p')),
  item_id TEXT NOT NULL CHECK (length(item_id) BETWEEN 1 AND 120),
  taps INTEGER NOT NULL CHECK (taps >= 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (page_id, day, kind, item_id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS tap_rollup_days (
  time_zone TEXT NOT NULL,
  day TEXT NOT NULL CHECK (length(day) = 10),
  rows INTEGER NOT NULL CHECK (rows >= 0),
  finished_at TEXT NOT NULL,
  PRIMARY KEY (time_zone, day)
) WITHOUT ROWID;
