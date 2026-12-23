-- Guest order limits and spam flags (owner-approved 2026-12-12). One small row per guest order attempt that passed the
-- request checks: no items, no name, no note. device_key is a SHA-256 of the page id and the guest phone's random id
-- (or of its IP when the page sent none), so one phone cannot be followed across pages.
-- state: 'waiting' (rang the staff, not yet done), 'done' (staff finished it), 'ignored' (staff marked it fake),
-- 'blocked' (a limit stopped it; at most one such row a minute per phone). Rows older than 2 days are pruned hourly (cron).
CREATE TABLE pager_order_guard (
  id TEXT PRIMARY KEY NOT NULL,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  table_key TEXT NOT NULL CHECK (length(table_key) BETWEEN 1 AND 12),
  device_key TEXT NOT NULL CHECK (length(device_key) = 32),
  state TEXT NOT NULL CHECK (state IN ('waiting','done','ignored','blocked')),
  created_at INTEGER NOT NULL
);
CREATE INDEX pager_order_guard_device ON pager_order_guard(page_id, device_key, created_at);
CREATE INDEX pager_order_guard_table ON pager_order_guard(page_id, table_key, state, created_at);
CREATE INDEX pager_order_guard_age ON pager_order_guard(created_at);
