-- Group orders (owner request 2026-12-13): guests at one table send their items by QR to one phone, which places a single
-- order. loyalty_programs.group_stamps is the owner's choice for such an order: 'owner' stamps the guest who placed it only
-- (one stamp per order, as before); 'members' also stamps each guest in the group who added a WhatsApp number.
-- loyalty_group_claims: those other guests' numbers for one order, as loyalty_order_claims keeps the order owner's: the keyed
-- phone hash, the last 3 digits and the first name, never the number. They are stamped with the order's own stamp, under the
-- same gap between stamps and the cashier's daily cap; routes/pager.ts keeps at most one stamp per item ordered, and staff
-- approve how many of them are stamped at the table. 30 is NexTap's own ceiling on rows per order, not a business cap. Pruned with
-- the order claims (domain/loyalty.ts ORDER_CLAIM_RETENTION_DAYS). Staff never see these names.
ALTER TABLE loyalty_programs ADD COLUMN group_stamps TEXT NOT NULL DEFAULT 'owner' CHECK (group_stamps IN ('owner','members'));
CREATE TABLE loyalty_group_claims (
  order_id TEXT NOT NULL,
  seq INTEGER NOT NULL CHECK (seq BETWEEN 1 AND 30),
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  phone_key TEXT NOT NULL CHECK (length(phone_key) = 64),
  phone_last3 TEXT NOT NULL CHECK (length(phone_last3) = 3),
  first_name TEXT CHECK (first_name IS NULL OR length(first_name) BETWEEN 1 AND 40),
  created_at TEXT NOT NULL,
  stamped_at TEXT,
  PRIMARY KEY (order_id, seq)
);
