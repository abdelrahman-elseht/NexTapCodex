-- Waiters on the staff phone (owner request 2026-12-13): a staff member the owner gives tables to is a waiter. A phone
-- signed in as that waiter gets pager pushes for those tables only (its pager_push_subscriptions.tables follows the
-- waiter's tables), so two waiters never get each other's orders. NULL: a cashier who takes every table.
-- Same format as pager_push_subscriptions.tables: sorted ranges like "1-5,8".
ALTER TABLE counter_cashiers ADD COLUMN tables TEXT CHECK (tables IS NULL OR length(tables) BETWEEN 1 AND 600);
-- The staff phone (counter_locks.id) a pager subscription belongs to, so a change to a waiter's tables reaches the phone
-- they are signed in on. NULL: a phone the owner connected from the owner app (its section is set there).
ALTER TABLE pager_push_subscriptions ADD COLUMN counter_lock_id TEXT;
