-- Fewer written rows for loyalty and guest orders (owner-approved 2026-12-12, loyalty cost plan). Every index costs one
-- more written row on each insert and each delete, and the hourly cleanup deletes every row these tables write.
-- loyalty_card_links goes: a guest's card token is now signed (domain/loyalty-keys.ts cardToken), so nothing is stored
-- for it; tokens made before this stop working and the guest's phone forgets them.
-- loyalty_order_claims.guest_token_hash and its index go for the same reason.
-- The cleanup now walks rows in the order they were written (rowid, domain/prune-oldest.ts), so the time indexes go.
-- The cashier's daily cap is counted through loyalty_events_business_day_idx, so the cashier index goes.
DROP INDEX loyalty_card_links_card_idx;
DROP TABLE loyalty_card_links;
DROP INDEX loyalty_order_claims_token_idx;
ALTER TABLE loyalty_order_claims DROP COLUMN guest_token_hash;
DROP INDEX loyalty_order_claims_created_idx;
DROP INDEX loyalty_events_created_idx;
DROP INDEX loyalty_events_cashier_day_idx;
DROP INDEX pager_order_guard_age;
