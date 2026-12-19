-- The loyalty minimum (owner, 2026-12-19): the smallest order that earns a stamp, in minor units of the page's currency
-- (0 is off, the default). An order with a server price is checked on its total without the delivery fee; a stamp with
-- no known total needs staff to confirm the bill reached it (domain/loyalty-minimum.ts).
ALTER TABLE loyalty_programs ADD COLUMN min_order_minor INTEGER NOT NULL DEFAULT 0 CHECK (min_order_minor BETWEEN 0 AND 100000000);
