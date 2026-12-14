-- Loyalty history, mixed design (owner's yes 2026-12-14, docs/REBUILD_EXECUTION_PLAN.md). The stamp log
-- (loyalty_events) was kept 90 days and was the largest data in D1. Now it is kept 14 days (the double-stamp check, undo
-- and the cashier's daily cap need only that), and what the owner reads later lives in smaller tables:
-- loyalty_daily: stamps, free items and undone stamps per business, branch-local day, branch and cashier name, updated in
--   the stamp's own write batch (domain/loyalty-history.ts) and kept 400 days. No phone number or card.
-- loyalty_reward_claims: one row per free item given (card, branch, cashier name, day), kept 90 days for disputes.
-- loyalty_flags: a cashier stamping the same card more than 5 times in 7 days, one row per card, cashier and day, kept
--   400 days for the owner. Removing a guest removes the card's claims and flags (ON DELETE CASCADE and removeCard).
-- loyalty_cards.round_marks: the minutes (5 base-36 characters each, newest last) of the card's latest stamps, at most the
--   stamps one free item needs; older stamps, and stamps the owner set by hand, have no date. last_stamp_by: the cashier
--   name of the latest stamp. Cards made before this have no dates.
-- The cashier's daily cap is now counted from loyalty_daily (cashier names are unique in a business), and the owner's
-- view reads it too, so the log's (business_id, local_day) index goes: one written row less on every stamp and delete.
-- The totals and claims are filled from the log as it is (up to 90 days); older stamps show as earlier.
CREATE TABLE loyalty_daily (
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  local_day TEXT NOT NULL CHECK (length(local_day) = 10),
  page_id TEXT NOT NULL,
  cashier_name TEXT NOT NULL CHECK (length(cashier_name) BETWEEN 1 AND 40),
  stamps INTEGER NOT NULL DEFAULT 0 CHECK (stamps >= 0),
  rewards INTEGER NOT NULL DEFAULT 0 CHECK (rewards >= 0),
  undone INTEGER NOT NULL DEFAULT 0 CHECK (undone >= 0),
  PRIMARY KEY (business_id, local_day, page_id, cashier_name)
) WITHOUT ROWID;

CREATE TABLE loyalty_reward_claims (
  id INTEGER PRIMARY KEY,
  business_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  card_id TEXT NOT NULL REFERENCES loyalty_cards(id) ON DELETE CASCADE,
  cashier_name TEXT NOT NULL CHECK (length(cashier_name) BETWEEN 1 AND 40),
  local_day TEXT NOT NULL CHECK (length(local_day) = 10),
  created_at TEXT NOT NULL
);
CREATE INDEX loyalty_reward_claims_card_idx ON loyalty_reward_claims(card_id);

CREATE TABLE loyalty_flags (
  card_id TEXT NOT NULL REFERENCES loyalty_cards(id) ON DELETE CASCADE,
  cashier_name TEXT NOT NULL CHECK (length(cashier_name) BETWEEN 1 AND 40),
  local_day TEXT NOT NULL CHECK (length(local_day) = 10),
  business_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  stamps INTEGER NOT NULL CHECK (stamps > 5),
  PRIMARY KEY (card_id, cashier_name, local_day)
) WITHOUT ROWID;
CREATE INDEX loyalty_flags_business_day_idx ON loyalty_flags(business_id, local_day);

ALTER TABLE loyalty_cards ADD COLUMN round_marks TEXT CHECK (round_marks IS NULL OR length(round_marks) % 5 = 0);
ALTER TABLE loyalty_cards ADD COLUMN last_stamp_by TEXT CHECK (last_stamp_by IS NULL OR length(last_stamp_by) BETWEEN 1 AND 40);

INSERT INTO loyalty_daily (business_id, local_day, page_id, cashier_name, stamps, rewards, undone)
  SELECT business_id, local_day, page_id, cashier_name, SUM(kind = 'stamp' AND undone_at IS NULL), SUM(kind = 'redeem'), SUM(undone_at IS NOT NULL)
  FROM loyalty_events GROUP BY business_id, local_day, page_id, cashier_name;

INSERT INTO loyalty_reward_claims (business_id, page_id, card_id, cashier_name, local_day, created_at)
  SELECT business_id, page_id, card_id, cashier_name, local_day, created_at FROM loyalty_events WHERE kind = 'redeem' ORDER BY rowid;

DROP INDEX loyalty_events_business_day_idx;
