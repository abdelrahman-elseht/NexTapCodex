-- Finds the pager subscriptions of a staff phone (pager_push_subscriptions.counter_lock_id, 0033) without reading every
-- business's subscriptions: changing a waiter's tables (domain/counter.ts) updates the subscriptions of the phones they
-- are signed in on by this column. Partial: phones the owner connected from the owner app (counter_lock_id NULL) are not
-- in the index, so their writes cost no extra index row.
CREATE INDEX IF NOT EXISTS pager_push_subscriptions_counter_lock_idx
  ON pager_push_subscriptions (counter_lock_id) WHERE counter_lock_id IS NOT NULL;
