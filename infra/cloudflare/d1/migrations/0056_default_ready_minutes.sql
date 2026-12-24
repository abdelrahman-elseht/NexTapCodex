-- The guest's countdown when no item in an order has a "Ready in" time (owner, 2026-12-24): one time per business for the whole
-- order, 15 minutes by default, 1 to 120, and 0 is off (no countdown). The extra minutes of 0055 are not added to it
-- (domain/late-order.ts).
ALTER TABLE business_counter_settings ADD COLUMN default_ready_minutes INTEGER NOT NULL DEFAULT 15 CHECK (default_ready_minutes BETWEEN 0 AND 120);
