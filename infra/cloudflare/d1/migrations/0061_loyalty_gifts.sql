-- The loyalty gift a guest can use in the cart (owner, 2026-12-28). Additive only.
-- loyalty_gifts: each gift an owner ever saved, by an 8-character id; a row never changes, an edit adds one, so a guest keeps the gift
-- they earned. gift_json says what it does to an order (domain/loyalty-gift.ts); kind "text" is a name only, given at the counter.
-- loyalty_programs.gift_id: the gift a full card earns now; NULL is a program from before, whose gift is only its words.
-- loyalty_cards.ready_gifts: the ids of the card's ready gifts, oldest first, 8 characters each (domain/loyalty-gift-list.ts).
-- gift_hold_*: the order that holds the oldest ready gift until staff answer it: its id, until when (ms) and where it is
-- (JSON {p: page, t: table or "delivery" or "pickup", n?: first name, a: ms}).
-- loyalty_reward_claims.order_id, gift_id: how a gift was used (order_id NULL: at the counter) and which one it was.
CREATE TABLE loyalty_gifts (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 8),
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name_en TEXT NOT NULL CHECK (length(name_en) BETWEEN 1 AND 60),
  name_ar TEXT NOT NULL CHECK (length(name_ar) BETWEEN 1 AND 60),
  gift_json TEXT NOT NULL CHECK (length(gift_json) <= 24576),
  created_at TEXT NOT NULL
);
CREATE INDEX loyalty_gifts_business_idx ON loyalty_gifts(business_id, created_at);
ALTER TABLE loyalty_programs ADD COLUMN gift_id TEXT;
ALTER TABLE loyalty_cards ADD COLUMN ready_gifts TEXT CHECK (ready_gifts IS NULL OR length(ready_gifts) % 8 = 0);
ALTER TABLE loyalty_cards ADD COLUMN gift_hold_order TEXT;
ALTER TABLE loyalty_cards ADD COLUMN gift_hold_until INTEGER;
ALTER TABLE loyalty_cards ADD COLUMN gift_hold_ref TEXT;
ALTER TABLE loyalty_reward_claims ADD COLUMN order_id TEXT;
ALTER TABLE loyalty_reward_claims ADD COLUMN gift_id TEXT;
