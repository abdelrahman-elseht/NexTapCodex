-- The customer's PIN for the gifts on their stamp card (owner, 2026-12-30). Additive only. 0063 is another branch's.
-- loyalty_pins: a card's PIN and reset address, or a manager's clear. pin_salt and pin_hash: PBKDF2 of the PIN, keyed first with the
-- server's phone secret (domain/loyalty-pin.ts). email_key: keyed HMAC of the address, never the address. mail_times: when (ms) the
-- reset emails of the last 24 hours were sent. cleared_by, cleared_at (ms): who last cleared the card's PIN ("Owner" or the manager's
-- name) and when, so a card token is enough for the next PIN for 15 minutes. The row goes with its card.
-- loyalty_pin_tries: wrong tries by business and keyed phone hash, so a number with no card or no PIN is counted and locked like any
-- other. run: wrong tries in a row. marks: when (ms) the wrong tries of the last 24 hours were. code_*: the emailed reset code (digest
-- only) and its tries. Deleted after a day without use (daily cleanup, domain/loyalty-history.ts).
-- loyalty_email_days: reset emails reserved per UTC day, for the whole system's cap (domain/loyalty-pin-email.ts).
CREATE TABLE loyalty_pins (
  card_id TEXT PRIMARY KEY NOT NULL REFERENCES loyalty_cards(id) ON DELETE CASCADE,
  pin_salt TEXT CHECK (pin_salt IS NULL OR length(pin_salt) = 32),
  pin_hash TEXT CHECK (pin_hash IS NULL OR length(pin_hash) = 64),
  email_key TEXT CHECK (email_key IS NULL OR length(email_key) = 64),
  mail_times TEXT NOT NULL DEFAULT '[]',
  cleared_by TEXT,
  cleared_at INTEGER,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE loyalty_pin_tries (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  phone_key TEXT NOT NULL CHECK (length(phone_key) = 64),
  run INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  marks TEXT NOT NULL DEFAULT '[]',
  code_digest TEXT CHECK (code_digest IS NULL OR length(code_digest) = 64),
  code_until INTEGER NOT NULL DEFAULT 0,
  code_tries INTEGER NOT NULL DEFAULT 0,
  last_at INTEGER NOT NULL,
  PRIMARY KEY (business_id, phone_key)
) WITHOUT ROWID;
CREATE TABLE loyalty_email_days (
  day TEXT PRIMARY KEY NOT NULL CHECK (length(day) = 10),
  sent INTEGER NOT NULL CHECK (sent >= 0)
) WITHOUT ROWID;
