-- Guest order status (owner-approved 2026-12-12). Three columns on the order limit row, no new rows and no new index:
-- repeat_key: 16 hex of SHA-256 over the page, the table (or the hashed number of a delivery or pickup order) and the
--   ordered lines, so the same items sent again from the same place within 10 minutes reach staff as "Possible repeat".
--   It holds no item names.
-- closed_by: the name of whoever confirmed the order first (a cashier's name or a phone's label; empty when the phone has
--   none), so the next staff phone that taps Confirm sees "Already confirmed by ...".
-- guest_cancelled: 1 when the guest tapped "Waiter took my order"; the row is 'done' and frees its table place.
ALTER TABLE pager_order_guard ADD COLUMN repeat_key TEXT;
ALTER TABLE pager_order_guard ADD COLUMN closed_by TEXT;
ALTER TABLE pager_order_guard ADD COLUMN guest_cancelled INTEGER NOT NULL DEFAULT 0;
