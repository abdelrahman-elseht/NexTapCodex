-- Late orders (owner decision 2026-12-12): per business, how many minutes an incoming order may wait for a staff answer
-- (Confirm or Ignore) before the cashier screen marks it "Late". No row is the default, 5 minutes; a row exists once the
-- owner saved a value. The Worker validates 1 to 60 (domain/late-order.ts); the CHECK keeps a bad write out of D1 as well.
-- Orders themselves are still not stored: the cashier phone compares an order's arrival time with this number.
CREATE TABLE business_counter_settings (
  business_id TEXT PRIMARY KEY NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  late_after_minutes INTEGER NOT NULL CHECK (late_after_minutes BETWEEN 1 AND 60),
  updated_at TEXT NOT NULL
);
