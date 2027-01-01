// Owns cashier mode: the cashiers and their PINs that the owner sets, the phones locked into cashier mode (found by the
// hash of their cookie), which cashier is signed in on a locked phone, wrong-PIN limits, and leaving cashier mode with a
// manager PIN. Route wiring and the cookie live in routes/owner-counter.ts; hashing in loyalty-keys.ts.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { hashPin, newCounterToken, verifyPin } from "./loyalty-keys";
import { pagerPublicKeyCacheBust } from "./pager-push";

export type CashierRole = "cashier" | "manager";
/** tables: a waiter's tables ("1-5,8"), null for a cashier who takes every table. */
export type CashierSummary = { id: string; name: string; role: CashierRole; active: boolean; lockedUntil: string | null; tables: string | null };
export type CounterLock = { id: string; businessId: string; pageId: string; identityId: string; label: string | null;
  cashierId: string | null; cashierName: string | null; cashierRole?: CashierRole | null; cashierTables?: string | null; lockedUntil: string | null;
  /** The phone's identity is still a member of a business whose owner app is on, and that business's plan. */ member: boolean; planTier: string | null };

/** A manager is signed in on this phone (lockRead reads the role with the lock): the one who may give a gift by a number alone. */
export const signedManager = (lock: CounterLock): boolean => Boolean(lock.cashierId) && lock.cashierRole === "manager";

/** Wrong PINs before a cashier's PIN is refused for PIN_LOCK_MINUTES; a phone has its own, higher limit across cashiers. */
export const CASHIER_PIN_TRIES = 5;
export const PHONE_PIN_TRIES = 10;
export const PIN_LOCK_MINUTES = 15;

export async function listCashiers(db: D1Database, businessId: string, activeOnly = false): Promise<CashierSummary[]> {
  const rows = await db.prepare(`SELECT id,name,role,active,locked_until AS lockedUntil,tables FROM counter_cashiers WHERE business_id=?
    ${activeOnly ? "AND active=1" : ""} ORDER BY active DESC, name`).bind(businessId).all<{ id: string; name: string; role: CashierRole; active: number; lockedUntil: string | null; tables: string | null }>();
  return (rows.results ?? []).map((row) => ({ ...row, active: row.active === 1 }));
}

async function nameTaken(db: D1Database, businessId: string, name: string, exceptId?: string): Promise<boolean> {
  return !!await db.prepare("SELECT 1 AS found FROM counter_cashiers WHERE business_id=? AND active=1 AND lower(name)=lower(?) AND id!=?")
    .bind(businessId, name, exceptId ?? "").first();
}

/** PINs must differ between a business's active cashiers, so a PIN never signs in as someone else by mistake. */
async function pinTaken(db: D1Database, businessId: string, pin: string, exceptId?: string): Promise<boolean> {
  const rows = await db.prepare("SELECT id,pin_salt,pin_hash FROM counter_cashiers WHERE business_id=? AND active=1 AND id!=?")
    .bind(businessId, exceptId ?? "").all<{ id: string; pin_salt: string; pin_hash: string }>();
  for (const row of rows.results ?? []) if (await verifyPin(pin, row.pin_salt, row.pin_hash)) return true;
  return false;
}

/**
 * Tier 2 cashier (owner, Dec 16, job 7 call 7): one cashier PIN and one manager PIN (to take the phone out of cashier mode)
 * on one counter phone, with no waiter tables. More staff, sections and phones stay tier 3 staff extras. A café that moved
 * down from tier 3 keeps its other staff saved, and only the first cashier and the first manager can sign in, until the
 * owner chooses what to keep (domain/staff-plan-keep.ts, owner Dec 16): the rest are then removed for good.
 */
export const BASIC_STAFF = { perRole: 1, phones: 1 } as const;

/** Below tier 3: the ids of the staff who may sign in (the oldest active cashier and the oldest active manager). */
export async function basicStaffIds(db: D1Database, businessId: string): Promise<Set<string>> {
  const rows = await db.prepare(`SELECT id FROM counter_cashiers c WHERE business_id=?1 AND active=1 AND NOT EXISTS
    (SELECT 1 FROM counter_cashiers o WHERE o.business_id=?1 AND o.active=1 AND o.role=c.role AND (o.created_at<c.created_at OR (o.created_at=c.created_at AND o.id<c.id)))`)
    .bind(businessId).all<{ id: string }>();
  return new Set((rows.results ?? []).map((row) => row.id));
}

async function roleTaken(db: D1Database, businessId: string, role: CashierRole, exceptId?: string): Promise<boolean> {
  return !!await db.prepare("SELECT 1 AS found FROM counter_cashiers WHERE business_id=? AND active=1 AND role=? AND id!=?").bind(businessId, role, exceptId ?? "").first();
}

export async function createCashier(db: D1Database, businessId: string, input: { name: string; role: CashierRole; pin: string; tables?: string | null }, now: string, basic = false): Promise<string> {
  const count = await db.prepare("SELECT COUNT(*) AS n FROM counter_cashiers WHERE business_id=? AND active=1").bind(businessId).first<{ n: number }>();
  if ((count?.n ?? 0) >= 50) throw new DomainError("too_many_cashiers", 409);
  if (basic && input.tables) throw new DomainError("feature_not_entitled", 403, "feature_not_entitled", { feature: "staffExtras", requiredTier: 3 });
  if (basic && await roleTaken(db, businessId, input.role)) throw new DomainError("one_per_role_below_tier_4", 409, undefined, { feature: "staffExtras", requiredTier: 3 });
  if (await nameTaken(db, businessId, input.name)) throw new DomainError("cashier_name_taken", 409);
  if (await pinTaken(db, businessId, input.pin)) throw new DomainError("cashier_pin_taken", 409);
  const id = crypto.randomUUID();
  const { salt, hash } = await hashPin(input.pin);
  await db.prepare(`INSERT INTO counter_cashiers (id,business_id,name,role,pin_salt,pin_hash,tables,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .bind(id, businessId, input.name, input.role, salt, hash, input.tables ?? null, now, now).run();
  return id;
}

/** Changes a cashier; a new PIN also clears wrong tries. Removing (active false) signs them out of every locked phone. */
export async function updateCashier(db: D1Database, businessId: string, id: string, input: { name?: string | undefined; role?: CashierRole | undefined; pin?: string | undefined; active?: boolean | undefined; tables?: string | null | undefined }, now: string, basic = false): Promise<void> {
  const current = await db.prepare("SELECT id,active,role FROM counter_cashiers WHERE id=? AND business_id=?").bind(id, businessId).first<{ id: string; active: number; role: CashierRole }>();
  if (!current) throw new DomainError("cashier_not_found", 404);
  if (basic && input.tables) throw new DomainError("feature_not_entitled", 403, "feature_not_entitled", { feature: "staffExtras", requiredTier: 3 });
  // below tier 3, bringing someone back or changing their role may not make a second cashier or a second manager
  const activeAfter = input.active ?? current.active === 1;
  if (basic && activeAfter && (input.active === true || (input.role && input.role !== current.role)) && await roleTaken(db, businessId, input.role ?? current.role, id)) {
    throw new DomainError("one_per_role_below_tier_4", 409, undefined, { feature: "staffExtras", requiredTier: 3 });
  }
  if (input.name !== undefined && await nameTaken(db, businessId, input.name, id)) throw new DomainError("cashier_name_taken", 409);
  if (input.pin !== undefined && await pinTaken(db, businessId, input.pin, id)) throw new DomainError("cashier_pin_taken", 409);
  const pin = input.pin === undefined ? null : await hashPin(input.pin);
  const statements = [db.prepare(`UPDATE counter_cashiers SET name=COALESCE(?,name), role=COALESCE(?,role),
    pin_salt=COALESCE(?,pin_salt), pin_hash=COALESCE(?,pin_hash),
    failed_attempts=CASE WHEN ? IS NULL THEN failed_attempts ELSE 0 END, locked_until=CASE WHEN ? IS NULL THEN locked_until ELSE NULL END,
    active=COALESCE(?,active), tables=CASE WHEN ? THEN ? ELSE tables END, updated_at=? WHERE id=? AND business_id=?`)
    .bind(input.name ?? null, input.role ?? null, pin?.salt ?? null, pin?.hash ?? null, pin?.hash ?? null, pin?.hash ?? null,
      input.active === undefined ? null : input.active ? 1 : 0, input.tables === undefined ? 0 : 1, input.tables ?? null, now, id, businessId)];
  // A waiter's new tables reach the phones they are signed in on at once.
  if (input.tables !== undefined) statements.push(db.prepare(`UPDATE pager_push_subscriptions SET tables=?, updated_at=? WHERE counter_lock_id IN
    (SELECT id FROM counter_locks WHERE business_id=? AND cashier_id=? AND revoked_at IS NULL)`).bind(input.tables, now, businessId, id));
  if (input.active === false || input.role === "cashier") statements.push(signOutEverywhere(db, businessId, id));
  await db.batch(statements);
}

/** Signs a cashier out of every locked phone (they were removed, or are no longer a manager). */
export function signOutEverywhere(db: D1Database, businessId: string, cashierId: string) {
  return db.prepare("UPDATE counter_locks SET cashier_id=NULL, cashier_since=NULL WHERE business_id=? AND cashier_id=?").bind(businessId, cashierId);
}

export async function hasActiveManager(db: D1Database, businessId: string): Promise<boolean> {
  return !!await db.prepare("SELECT 1 AS found FROM counter_cashiers WHERE business_id=? AND active=1 AND role='manager'").bind(businessId).first();
}

/** Puts this phone in cashier mode; returns the cookie value (shown once, stored only as a hash). */
export async function createLock(db: D1Database, input: { businessId: string; pageId: string; identityId: string; label: string | null }, now: string, basic = false): Promise<{ id: string; token: string }> {
  if (!await hasActiveManager(db, input.businessId)) throw new DomainError("manager_pin_required", 409);
  const active = await db.prepare("SELECT COUNT(*) AS n FROM counter_locks WHERE business_id=? AND revoked_at IS NULL").bind(input.businessId).first<{ n: number }>();
  if ((active?.n ?? 0) >= 20) throw new DomainError("too_many_counter_phones", 409);
  if (basic && (active?.n ?? 0) >= BASIC_STAFF.phones) throw new DomainError("one_phone_below_tier_4", 409, undefined, { feature: "staffExtras", requiredTier: 3 });
  const { token, tokenHash } = await newCounterToken();
  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO counter_locks (token_hash,id,business_id,page_id,identity_id,label,created_at) VALUES (?,?,?,?,?,?,?)`)
    .bind(tokenHash, id, input.businessId, input.pageId, input.identityId, input.label, now).run();
  return { id, token };
}

/** The read of the lock a cookie's hash names, as a statement, so it can go in one D1 call with the session's read
 *  (routes/owner-counter.ts counterGate). Read its row with lockFromRow. */
export function lockRead(db: D1Database, tokenHash: string) {
  return db.prepare(`SELECT l.id,l.business_id AS businessId,l.page_id AS pageId,l.identity_id AS identityId,l.label,
    l.cashier_id AS cashierId,c.name AS cashierName,c.role AS cashierRole,c.tables AS cashierTables,l.locked_until AS lockedUntil,
    m.id IS NOT NULL AND s.business_id IS NOT NULL AND b.id IS NOT NULL AS member,b.plan_tier AS planTier FROM counter_locks l
    LEFT JOIN counter_cashiers c ON c.id=l.cashier_id AND c.active=1
    LEFT JOIN owner_memberships m ON m.identity_id=l.identity_id AND m.business_id=l.business_id AND m.active=1
    LEFT JOIN owner_service_settings s ON s.business_id=l.business_id AND s.enabled=1
    LEFT JOIN businesses b ON b.id=l.business_id WHERE l.token_hash=? AND l.revoked_at IS NULL`).bind(tokenHash);
}

export type LockRow = Omit<CounterLock, "member"> & { member: number };

export function lockFromRow(row: LockRow | null | undefined): CounterLock | null {
  if (!row) return null;
  return { ...row, member: row.member === 1, ...(row.cashierName ? {} : { cashierId: null }) };
}

export async function listLocks(db: D1Database, businessId: string) {
  const rows = await db.prepare(`SELECT l.id,l.page_id AS pageId,l.label,l.created_at AS createdAt,c.name AS cashierName FROM counter_locks l
    LEFT JOIN counter_cashiers c ON c.id=l.cashier_id AND c.active=1 WHERE l.business_id=? AND l.revoked_at IS NULL ORDER BY l.created_at`).bind(businessId)
    .all<{ id: string; pageId: string; label: string | null; createdAt: string; cashierName: string | null }>();
  return rows.results ?? [];
}

/** Turns a staff phone off. Its order alerts go with it (job 7, Dec 15: a removed phone kept ringing, as its push
 *  subscription stayed on the page); sendPager also skips any subscription whose lock is revoked. */
export async function revokeLock(db: D1Database, businessId: string, lockId: string, now: string): Promise<boolean> {
  const [revoked] = await db.batch(revokeLockStatements(db, businessId, lockId, now));
  const pageId = (revoked?.results as Array<{ pageId: string }> | undefined)?.[0]?.pageId;
  if (!pageId) return false;
  // sendPager keeps each page's phone list for 60 s per Worker instance: this instance's list is cleared now, another
  // instance's may still ring the removed phone for up to a minute
  pagerPublicKeyCacheBust(pageId);
  return true;
}

/** revokeLock's two writes, for a caller that turns off several phones in one batch (domain/staff-plan-keep.ts); the
 *  caller clears each page's phone list (pagerPublicKeyCacheBust) afterwards. */
export function revokeLockStatements(db: D1Database, businessId: string, lockId: string, now: string) {
  return [
    db.prepare("UPDATE counter_locks SET revoked_at=? WHERE id=? AND business_id=? AND revoked_at IS NULL RETURNING page_id AS pageId").bind(now, lockId, businessId),
    db.prepare(`DELETE FROM pager_push_subscriptions WHERE counter_lock_id=? AND EXISTS
      (SELECT 1 FROM counter_locks WHERE id=? AND business_id=? AND revoked_at=?)`).bind(lockId, lockId, businessId, now),
  ];
}

/**
 * Checks a PIN on a locked phone. Counts wrong tries on the cashier and on the phone, and refuses while either is
 * locked. With `managerOnly` only a manager's PIN passes (leaving cashier mode).
 * Each try is counted before the PIN is checked, in one conditional write per counter, so many tries sent at once cannot
 * all pass the "not locked yet" check and slip past the limit: the try that reaches the limit locks at once, and a right
 * PIN clears both counters again.
 */
export async function checkPin(db: D1Database, lock: CounterLock, cashierId: string, pin: string, now: Date, managerOnly = false): Promise<{ id: string; name: string; role: CashierRole }> {
  const at = now.toISOString();
  if (lock.lockedUntil && lock.lockedUntil > at) throw new DomainError("pin_locked", 429, undefined, { lockedUntil: lock.lockedUntil });
  const cashier = await db.prepare(`SELECT id,name,role,pin_salt,pin_hash,locked_until FROM counter_cashiers WHERE id=? AND business_id=? AND active=1`)
    .bind(cashierId, lock.businessId).first<{ id: string; name: string; role: CashierRole; pin_salt: string; pin_hash: string; locked_until: string | null }>();
  if (!cashier) throw new DomainError("cashier_not_found", 404);
  if (cashier.locked_until && cashier.locked_until > at) throw new DomainError("pin_locked", 429, undefined, { lockedUntil: cashier.locked_until });
  // Leaving cashier mode needs a manager: a cashier's PIN is not checked at all, so it is neither guessed nor counted.
  if (managerOnly && cashier.role !== "manager") throw new DomainError("manager_pin_required", 403);
  const until = new Date(now.getTime() + PIN_LOCK_MINUTES * 60_000).toISOString();
  const reserve = (table: "counter_locks" | "counter_cashiers", id: string, tries: number) => db.prepare(`UPDATE ${table}
    SET locked_until=CASE WHEN failed_attempts+1>=?1 THEN ?2 ELSE NULL END, failed_attempts=CASE WHEN failed_attempts+1>=?1 THEN 0 ELSE failed_attempts+1 END
    WHERE id=?3 AND (locked_until IS NULL OR locked_until<=?4) RETURNING id`).bind(tries, until, id, at).first();
  const lockedNow = async (table: "counter_locks" | "counter_cashiers", id: string) => {
    const row = await db.prepare(`SELECT locked_until AS lockedUntil FROM ${table} WHERE id=?`).bind(id).first<{ lockedUntil: string | null }>();
    return new DomainError("pin_locked", 429, undefined, { lockedUntil: row?.lockedUntil ?? until });
  };
  if (!await reserve("counter_locks", lock.id, PHONE_PIN_TRIES)) throw await lockedNow("counter_locks", lock.id);
  if (!await reserve("counter_cashiers", cashier.id, CASHIER_PIN_TRIES)) {
    // the cashier was locked by a try sent at the same moment: this phone's try is handed back
    await db.prepare("UPDATE counter_locks SET failed_attempts=failed_attempts-1 WHERE id=? AND failed_attempts>0").bind(lock.id).run();
    throw await lockedNow("counter_cashiers", cashier.id);
  }
  if (await verifyPin(pin, cashier.pin_salt, cashier.pin_hash)) {
    await db.batch([
      db.prepare("UPDATE counter_cashiers SET failed_attempts=0, locked_until=NULL WHERE id=?").bind(cashier.id),
      db.prepare("UPDATE counter_locks SET failed_attempts=0, locked_until=NULL WHERE id=?").bind(lock.id),
    ]);
    return { id: cashier.id, name: cashier.name, role: cashier.role };
  }
  throw new DomainError("wrong_pin", 403);
}

export async function signInCashier(db: D1Database, lockId: string, cashierId: string | null, now: string): Promise<void> {
  await db.prepare("UPDATE counter_locks SET cashier_id=?, cashier_since=? WHERE id=? AND revoked_at IS NULL").bind(cashierId, cashierId ? now : null, lockId).run();
}

/** The staff phone's pager subscription: pushes for the signed-in staff member's tables (all tables for a cashier). */
export async function linkStaffPhonePush(db: D1Database, lock: CounterLock, subscriptionId: string, now: string): Promise<void> {
  await db.prepare("UPDATE pager_push_subscriptions SET counter_lock_id=?, tables=?, label=?, updated_at=? WHERE id=? AND page_id=?")
    .bind(lock.id, lock.cashierTables ?? null, (lock.label ?? lock.cashierName ?? "").slice(0, 40) || null, now, subscriptionId, lock.pageId).run();
}
