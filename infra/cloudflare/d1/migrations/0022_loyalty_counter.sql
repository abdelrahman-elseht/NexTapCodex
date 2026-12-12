-- Loyalty stamps and cashier mode (owner-approved 2026-12-12): a guest's card is found by phone number, stored only as a
-- keyed hash (phone_key) with the last 3 digits for the cashier to confirm. No SMS. One program per business.
-- counter_cashiers: names and PIN hashes the owner sets; 'manager' PINs can also leave cashier mode.
-- counter_locks: phones in cashier mode, found by the hash of their HttpOnly cookie; while a lock is active the server
-- answers only discovery and cashier routes from that phone.
-- loyalty_events: every stamp and free item, kept 90 days (cron), with the branch-local day for the owner's daily view.
CREATE TABLE loyalty_programs (
  business_id TEXT PRIMARY KEY NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  stamps_needed INTEGER NOT NULL DEFAULT 8 CHECK (stamps_needed BETWEEN 2 AND 20),
  reward_en TEXT NOT NULL DEFAULT 'A free drink' CHECK (length(reward_en) BETWEEN 1 AND 60),
  reward_ar TEXT NOT NULL DEFAULT 'مشروب مجاني' CHECK (length(reward_ar) BETWEEN 1 AND 60),
  cooldown_minutes INTEGER NOT NULL DEFAULT 30 CHECK (cooldown_minutes BETWEEN 0 AND 1440),
  cashier_daily_cap INTEGER NOT NULL DEFAULT 200 CHECK (cashier_daily_cap BETWEEN 1 AND 2000),
  updated_at TEXT NOT NULL
);

CREATE TABLE counter_cashiers (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  role TEXT NOT NULL CHECK (role IN ('cashier','manager')),
  pin_salt TEXT NOT NULL CHECK (length(pin_salt) = 32),
  pin_hash TEXT NOT NULL CHECK (length(pin_hash) = 64),
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX counter_cashiers_business_idx ON counter_cashiers(business_id, active, name);

CREATE TABLE counter_locks (
  token_hash TEXT PRIMARY KEY NOT NULL CHECK (length(token_hash) = 64),
  id TEXT NOT NULL UNIQUE,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  identity_id TEXT NOT NULL REFERENCES owner_identities(id) ON DELETE CASCADE,
  label TEXT CHECK (label IS NULL OR length(label) BETWEEN 1 AND 40),
  cashier_id TEXT REFERENCES counter_cashiers(id) ON DELETE SET NULL,
  cashier_since TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until TEXT,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX counter_locks_business_idx ON counter_locks(business_id, revoked_at);

CREATE TABLE loyalty_cards (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  phone_key TEXT NOT NULL CHECK (length(phone_key) = 64),
  phone_last3 TEXT NOT NULL CHECK (length(phone_last3) = 3),
  first_name TEXT CHECK (first_name IS NULL OR length(first_name) BETWEEN 1 AND 40),
  stamps INTEGER NOT NULL DEFAULT 0 CHECK (stamps >= 0),
  rewards_redeemed INTEGER NOT NULL DEFAULT 0 CHECK (rewards_redeemed >= 0),
  last_stamp_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (business_id, phone_key)
);

CREATE TABLE loyalty_events (
  id TEXT PRIMARY KEY NOT NULL,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  page_id TEXT NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES loyalty_cards(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('stamp','redeem')),
  cashier_id TEXT REFERENCES counter_cashiers(id) ON DELETE SET NULL,
  cashier_name TEXT NOT NULL CHECK (length(cashier_name) BETWEEN 1 AND 40),
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 64),
  local_day TEXT NOT NULL CHECK (length(local_day) = 10),
  undone_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (business_id, idempotency_key)
);
CREATE INDEX loyalty_events_business_day_idx ON loyalty_events(business_id, local_day);
CREATE INDEX loyalty_events_card_idx ON loyalty_events(card_id, created_at);
CREATE INDEX loyalty_events_cashier_day_idx ON loyalty_events(cashier_id, local_day);
CREATE INDEX loyalty_events_created_idx ON loyalty_events(created_at);
