-- Loyalty for delivery and pickup orders and the guest's own stamp card (owner-approved 2026-12-12).
-- loyalty_order_claims: a guest order sent through NexTap with a phone number, so staff can stamp it with one tap. Holds
-- the keyed phone hash (as loyalty_cards.phone_key), the last 3 digits and the guest's first name, never the number
-- itself, and the SHA-256 of the private card token the guest's phone received with the order. One stamp per order.
-- Rows older than 2 days are pruned by the loyalty cron step.
-- loyalty_card_links: private card links. A guest phone holding a token whose SHA-256 is here can read that card's
-- count (no lookup by phone number). Removing the card removes its links.
CREATE TABLE loyalty_order_claims (
  order_id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  phone_key TEXT NOT NULL CHECK (length(phone_key) = 64),
  phone_last3 TEXT NOT NULL CHECK (length(phone_last3) = 3),
  first_name TEXT CHECK (first_name IS NULL OR length(first_name) BETWEEN 1 AND 40),
  guest_token_hash TEXT CHECK (guest_token_hash IS NULL OR length(guest_token_hash) = 64),
  created_at TEXT NOT NULL,
  stamped_at TEXT
);
CREATE INDEX loyalty_order_claims_created_idx ON loyalty_order_claims(created_at);
CREATE UNIQUE INDEX loyalty_order_claims_token_idx ON loyalty_order_claims(guest_token_hash) WHERE guest_token_hash IS NOT NULL;

CREATE TABLE loyalty_card_links (
  token_hash TEXT PRIMARY KEY NOT NULL CHECK (length(token_hash) = 64),
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES loyalty_cards(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
CREATE INDEX loyalty_card_links_card_idx ON loyalty_card_links(card_id);
