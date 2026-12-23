-- Security review 2026-12-13: a script that drops the order route's phone cookie looks like a new phone on every order,
-- so staff marking one of its orders as fake did not flag the next. ip_key is 32 hex of SHA-256 over the page and the
-- guest's address (never the address itself), so an order from an address whose order staff ignored, or that kept
-- hitting the limits, in the last day reaches staff flagged even with a new cookie. Flags only: nothing is blocked by it.
-- NULL on older rows. Pruned with the rest of pager_order_guard.
ALTER TABLE pager_order_guard ADD COLUMN ip_key TEXT;
CREATE INDEX pager_order_guard_ip ON pager_order_guard(page_id, ip_key, state, created_at);
