// Owns the customer's PIN for the gifts on their stamp card (owner, 2026-12-30), so staff cannot use a gift for themselves: the PIN's
// rules and hash, the wrong-try limits, the first PIN, changing it, the emailed reset code and a manager's clear (migration 0064).
// Routes: routes/loyalty-pin.ts; the email itself and its monthly cap: loyalty-pin-email.ts. Excludes giving or using a gift.
//
// A PIN has 4 to 6 digits, so someone holding the database and the server secret can try them all: the try limits protect it online
// only. The hash is keyed with the phone secret first, so the database alone is not enough.
//
// Wrong tries are counted by business and keyed phone hash, not by card: a number with no card or no PIN is counted, locked and
// answered like any other. Each try is counted in one statement before it is checked, so tries sent at once cannot pass the limit.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { hashPin, signBytes, verifyPin } from "./loyalty-keys";
import { randomCode } from "../security/owner-sign-in";

/** Wrong tries in a row before the card waits PIN_RUN_LOCK_MINUTES, and within 24 hours before it waits 24 hours. */
export const PIN_RUN_TRIES = 5;
export const PIN_RUN_LOCK_MINUTES = 15;
export const PIN_DAY_TRIES = 10;
export const RESET_CODE_MINUTES = 10;
export const RESET_CODE_TRIES = 5;
export const RESET_RESEND_SECONDS = 60;
export const RESET_SENDS_PER_DAY = 3;
/** After a manager's clear, a card token is enough for the next PIN this long, even with a gift ready. */
export const MANAGER_ALLOW_MINUTES = 15;
const DAY = 86_400_000;

/** All one digit, or a run up or down (0000, 1234, 4321). */
export const weakPin = (pin: string) => [0, 1, -1].some((step) => [...pin].every((digit, i) => i === 0 || Number(digit) - Number(pin[i - 1]) === step));

const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const keyed = async (secret: string, text: string) => hex(await signBytes(secret, text));
const keyedPin = (secret: string, businessId: string, pin: string) => keyed(secret, `pin\n${businessId}\n${pin}`);
export const pinHash = async (secret: string, businessId: string, pin: string) => hashPin(await keyedPin(secret, businessId, pin));
/** The address as it is compared: the same business key for any capitals. The address itself is never stored. */
export const emailKeyOf = (secret: string, businessId: string, address: string) => keyed(secret, `email\n${businessId}\n${address.toLowerCase()}`);
const codeDigest = (secret: string, businessId: string, key: string, code: string, until: number) => keyed(secret, `pin-reset\n${businessId}\n${key}\n${until}\n${code}`);

export type PinCard = { id: string; phone_last3: string; rewards_redeemed: number; pin_salt: string | null; pin_hash: string | null };
/** A card of this business by its keyed phone hash or by its id, with its PIN if it has one. */
export const pinCard = (db: D1Database, businessId: string, by: { key: string } | { id: string }) => db.prepare(`SELECT c.id,c.phone_last3,c.rewards_redeemed,p.pin_salt,p.pin_hash
  FROM loyalty_cards c LEFT JOIN loyalty_pins p ON p.card_id=c.id WHERE c.business_id=? AND c.${"key" in by ? "phone_key" : "id"}=?`)
  .bind(businessId, "key" in by ? by.key : by.id).first<PinCard>();

type Counted = { code_digest: string | null; code_until: number; code_tries: number };
/** Counts one try as wrong before it is checked (giveBack undoes it for a right one); refused while the number is locked.
 * `reset`: a try of the emailed code, whose own tries it counts too. */
async function countTry(db: D1Database, businessId: string, key: string, at: number, reset: 0 | 1): Promise<Counted> {
  const counted = await db.prepare(`INSERT INTO loyalty_pin_tries (business_id,phone_key,run,marks,code_tries,last_at) VALUES (?1,?2,1,json_array(?3),?4,?3)
    ON CONFLICT(business_id,phone_key) DO UPDATE SET
      run=CASE WHEN run+1>=${PIN_RUN_TRIES} THEN 0 ELSE run+1 END,
      locked_until=CASE WHEN (SELECT COUNT(*) FROM json_each(loyalty_pin_tries.marks) WHERE value>?3-${DAY})+1>=${PIN_DAY_TRIES} THEN ?3+${DAY}
        WHEN run+1>=${PIN_RUN_TRIES} THEN ?3+${PIN_RUN_LOCK_MINUTES * 60_000} ELSE 0 END,
      marks=(SELECT json_group_array(value) FROM (SELECT value FROM json_each(loyalty_pin_tries.marks) WHERE value>?3-${DAY} UNION ALL SELECT ?3)),
      code_tries=code_tries+?4, last_at=?3
    WHERE locked_until<=?3 RETURNING code_digest,code_until,code_tries`).bind(businessId, key, at, reset).first<Counted>();
  if (counted) return counted;
  const row = await db.prepare("SELECT locked_until FROM loyalty_pin_tries WHERE business_id=? AND phone_key=?").bind(businessId, key).first<{ locked_until: number }>();
  throw new DomainError("pin_locked", 429, undefined, { lockedUntil: new Date(row?.locked_until ?? at).toISOString() });
}

/** A right PIN or code: its try is not a wrong one, and the tries in a row start again. The other wrong tries of the day stay. */
const giveBack = (db: D1Database, businessId: string, key: string, at: number) => db.prepare(`UPDATE loyalty_pin_tries SET run=0, locked_until=0,
  marks=(SELECT json_group_array(value) FROM json_each(loyalty_pin_tries.marks) WHERE key IS NOT (SELECT key FROM json_each(loyalty_pin_tries.marks) WHERE value=?3 LIMIT 1))
  WHERE business_id=?1 AND phone_key=?2`).bind(businessId, key, at).run();

const NO_SALT = "0".repeat(32), NO_HASH = "0".repeat(64);
/** The card, when `pin` is its PIN. A wrong PIN, an unknown number and a card with no PIN are one answer, and each is hashed. */
export async function tryPin(db: D1Database, secret: string, businessId: string, key: string, pin: string, now: Date): Promise<PinCard & { pin_hash: string }> {
  await countTry(db, businessId, key, now.getTime(), 0);
  const card = await pinCard(db, businessId, { key });
  const right = await verifyPin(await keyedPin(secret, businessId, pin), card?.pin_salt ?? NO_SALT, card?.pin_hash ?? NO_HASH);
  if (!right || !card?.pin_hash) throw new DomainError("wrong_pin", 403);
  await giveBack(db, businessId, key, now.getTime());
  return { ...card, pin_hash: card.pin_hash };
}

/**
 * The first PIN of a card that has none, in one conditional write. With no gift ready, the order's card token or a code of the
 * card is enough (the caller checked it). With a gift ready it needs either the code of the customer's own order (`ownUsed`: the free
 * items used that the code names) with no gift from before it, so one gift ready, or a manager's clear in the last
 * MANAGER_ALLOW_MINUTES (`managerMayAllow`: the request holds an order's card token or such a code). `needed`: the program's stamps needed.
 */
export async function setFirstPin(db: D1Database, input: { cardId: string; businessId: string; key: string | null; salt: string; hash: string; emailKey: string | null;
  needed: number; ownUsed: number | null; managerMayAllow: boolean }, now: Date): Promise<void> {
  const at = now.getTime();
  const saved = await db.prepare(`INSERT INTO loyalty_pins (card_id,pin_salt,pin_hash,email_key,updated_at)
    SELECT c.id,?2,?3,?4,?5 FROM loyalty_cards c WHERE c.id=?1 AND (c.stamps<COALESCE(c.stamps_target,?6)
      OR (?7 IS NOT NULL AND (c.rewards_redeemed & 65535)=?7 AND c.stamps<2*COALESCE(c.stamps_target,?6))
      OR (?8=1 AND EXISTS (SELECT 1 FROM loyalty_pins m WHERE m.card_id=c.id AND m.cleared_at>?5-${MANAGER_ALLOW_MINUTES * 60_000})))
    ON CONFLICT(card_id) DO UPDATE SET pin_salt=excluded.pin_salt, pin_hash=excluded.pin_hash, email_key=excluded.email_key, updated_at=excluded.updated_at
      WHERE loyalty_pins.pin_hash IS NULL RETURNING card_id`)
    .bind(input.cardId, input.salt, input.hash, input.emailKey, at, input.needed, input.ownUsed, input.managerMayAllow ? 1 : 0).first();
  if (!saved) {
    const has = await db.prepare("SELECT 1 AS ok FROM loyalty_pins WHERE card_id=? AND pin_hash IS NOT NULL").bind(input.cardId).first();
    throw has ? new DomainError("pin_exists", 409) : new DomainError("ask_manager", 403);
  }
  // tries made while the card had no PIN guessed nothing
  if (input.key) await db.prepare("DELETE FROM loyalty_pin_tries WHERE business_id=? AND phone_key=?").bind(input.businessId, input.key).run();
}

const dropCode = (db: D1Database, businessId: string, key: string) => db.prepare("UPDATE loyalty_pin_tries SET code_digest=NULL WHERE business_id=? AND phone_key=?").bind(businessId, key);

/** A new PIN or reset address for a card whose current PIN was just checked (tryPin). `emailKey` undefined keeps it, null removes it. */
export async function changePin(db: D1Database, businessId: string, key: string, card: { id: string; pin_hash: string },
  change: { pin?: { salt: string; hash: string } | undefined; emailKey?: string | null | undefined }, now: Date): Promise<void> {
  const [saved] = await db.batch([
    db.prepare(`UPDATE loyalty_pins SET pin_salt=COALESCE(?1,pin_salt), pin_hash=COALESCE(?2,pin_hash), email_key=CASE WHEN ?3=1 THEN ?4 ELSE email_key END, updated_at=?5
      WHERE card_id=?6 AND pin_hash=?7`).bind(change.pin?.salt ?? null, change.pin?.hash ?? null, change.emailKey === undefined ? 0 : 1, change.emailKey ?? null, now.getTime(), card.id, card.pin_hash),
    dropCode(db, businessId, key),
  ]);
  if ((saved?.meta.changes ?? 0) !== 1) throw new DomainError("card_changed", 409);
}

/**
 * Makes a reset code when `emailKey` is the card's reset address and the card may get another email now; null otherwise. The check
 * and the count of the card's emails are one statement. `reserve`: the system's monthly cap, asked only for a matching address.
 */
export async function newResetCode(db: D1Database, secret: string, businessId: string, key: string, emailKey: string, now: Date, reserve: () => Promise<boolean>): Promise<string | null> {
  const at = now.getTime();
  const claimed = await db.prepare(`UPDATE loyalty_pins SET mail_times=(SELECT json_group_array(value) FROM (SELECT value FROM json_each(loyalty_pins.mail_times) WHERE value>?1-${DAY} UNION ALL SELECT ?1))
    WHERE card_id=(SELECT id FROM loyalty_cards WHERE business_id=?2 AND phone_key=?3) AND pin_hash IS NOT NULL AND email_key=?4
      AND (SELECT COUNT(*) FROM json_each(loyalty_pins.mail_times) WHERE value>?1-${DAY})<${RESET_SENDS_PER_DAY}
      AND NOT EXISTS (SELECT 1 FROM json_each(loyalty_pins.mail_times) WHERE value>?1-${RESET_RESEND_SECONDS * 1000}) RETURNING card_id`)
    .bind(at, businessId, key, emailKey).first();
  if (!claimed || !await reserve()) return null;
  const code = randomCode(), until = at + RESET_CODE_MINUTES * 60_000;
  await db.prepare(`INSERT INTO loyalty_pin_tries (business_id,phone_key,code_digest,code_until,last_at) VALUES (?1,?2,?3,?4,?5)
    ON CONFLICT(business_id,phone_key) DO UPDATE SET code_digest=excluded.code_digest, code_until=excluded.code_until, code_tries=0, last_at=excluded.last_at`)
    .bind(businessId, key, await codeDigest(secret, businessId, key, code, until), until, at).run();
  return code;
}

/** The emailed code sets a new PIN, once. A wrong, old or used code, and a number that never got one, are one answer. */
export async function resetPin(db: D1Database, secret: string, businessId: string, key: string, code: string, pin: string, now: Date): Promise<void> {
  const at = now.getTime();
  const counted = await countTry(db, businessId, key, at, 1);
  const used = await db.prepare("UPDATE loyalty_pin_tries SET code_digest=NULL WHERE business_id=? AND phone_key=? AND code_digest=? AND code_until>? AND ?=1 RETURNING 1 AS ok")
    .bind(businessId, key, await codeDigest(secret, businessId, key, code, counted.code_until), at, counted.code_tries <= RESET_CODE_TRIES ? 1 : 0).first();
  if (!used) throw new DomainError("reset_invalid", 403);
  const { salt, hash } = await pinHash(secret, businessId, pin);
  const saved = await db.prepare(`UPDATE loyalty_pins SET pin_salt=?, pin_hash=?, updated_at=? WHERE pin_hash IS NOT NULL
    AND card_id=(SELECT id FROM loyalty_cards WHERE business_id=? AND phone_key=?) RETURNING card_id`).bind(salt, hash, at, businessId, key).first();
  if (!saved) throw new DomainError("reset_invalid", 403);
  await giveBack(db, businessId, key, at);
}

/** A manager or the owner clears a card's PIN, reset address and wrong tries, with their name and the time kept. */
export async function clearPin(db: D1Database, input: { businessId: string; key: string; by: string; role: "manager" | "owner"; actorId: string }, now: Date): Promise<void> {
  const card = await pinCard(db, input.businessId, { key: input.key });
  if (!card) throw new DomainError("card_not_found", 404);
  const at = now.getTime();
  await db.batch([
    db.prepare(`INSERT INTO loyalty_pins (card_id,cleared_by,cleared_at,updated_at) VALUES (?1,?2,?3,?3)
      ON CONFLICT(card_id) DO UPDATE SET pin_salt=NULL, pin_hash=NULL, email_key=NULL, cleared_by=?2, cleared_at=?3, updated_at=?3`).bind(card.id, input.by, at),
    db.prepare("DELETE FROM loyalty_pin_tries WHERE business_id=? AND phone_key=?").bind(input.businessId, input.key),
    db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      VALUES (?,?,'loyalty_pin_cleared',?,'loyalty_card',?,'succeeded',?,?)`).bind(crypto.randomUUID(), input.actorId, input.businessId, card.id,
      JSON.stringify({ phone_last3: card.phone_last3, by: input.by, role: input.role, token_enough_minutes: MANAGER_ALLOW_MINUTES }), now.toISOString()),
  ]);
}

/** Daily cleanup (loyalty-history.ts pruneHistory): tries and codes unused for a day (no lock lasts longer), and email day counts
 * past the cap's window. */
export const prunePinStatements = (db: D1Database, now: Date) => [
  db.prepare("DELETE FROM loyalty_pin_tries WHERE last_at<?").bind(now.getTime() - DAY),
  db.prepare("DELETE FROM loyalty_email_days WHERE day<?").bind(new Date(now.getTime() - 40 * DAY).toISOString().slice(0, 10)),
];
