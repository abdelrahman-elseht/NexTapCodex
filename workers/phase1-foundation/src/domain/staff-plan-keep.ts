// Owns "Choose what to keep" after a move below tier 4 (owner, Dec 16, Job 8 item 9): which counter phones, cashier and
// manager PINs and connected ringing phones a business has over its plan's staff limits, and removing the rest in one D1
// batch. A tier change itself removes nothing (domain/entitlements.ts changeBusinessPlanTier). Limits: counter.ts
// BASIC_STAFF; ringing below tier 4: pager-push.ts phonesForTier. Route: routes/owner-loyalty.ts keep-staff.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { BASIC_STAFF, revokeLockStatements, signOutEverywhere } from "./counter";
import { pagerPublicKeyCacheBust } from "./pager-push";
import { pagerSubscriptionDelete } from "./pager-subscriptions";

type Item = { id: string; label: string | null; createdAt: string };
/** Oldest first, so the first of each list is the one that works below tier 4 today. Counter phones and staff are the
 *  business's; devices are this page's phones connected in the owner app (a counter phone's own alerts go with it). */
export type StaffOverPlan = { over: boolean; counterPhones: Item[]; cashiers: Item[]; managers: Item[]; devices: Item[] };
export type KeepChoice = { counterPhones: string[]; staff: string[]; devices: string[] };

/** A ringing phone below tier 4 is one connected in the owner app; at most this many stay. */
const BASIC_DEVICES = 1;

export async function staffOverPlan(db: D1Database, businessId: string, pageId: string, basic: boolean): Promise<StaffOverPlan> {
  const { over, counterPhones, cashiers, managers, devices } = await loadStaff(db, businessId, pageId, basic);
  return { over, counterPhones, cashiers, managers, devices };
}

/** staffOverPlan plus the page each counter phone is on (its alerts' phone list is cleared after a removal). */
async function loadStaff(db: D1Database, businessId: string, pageId: string, basic: boolean): Promise<StaffOverPlan & { lockPages: Map<string, string> }> {
  const [locks, staff, devices] = await Promise.all([
    db.prepare(`SELECT id,label,created_at AS createdAt,page_id AS pageId FROM counter_locks WHERE business_id=? AND revoked_at IS NULL ORDER BY created_at,id`)
      .bind(businessId).all<Item & { pageId: string }>(),
    db.prepare(`SELECT id,name AS label,created_at AS createdAt,role FROM counter_cashiers WHERE business_id=? AND active=1 ORDER BY created_at,id`)
      .bind(businessId).all<Item & { role: string }>(),
    db.prepare(`SELECT id,label,created_at AS createdAt FROM pager_push_subscriptions WHERE page_id=? AND counter_lock_id IS NULL ORDER BY created_at,id`)
      .bind(pageId).all<Item>(),
  ]);
  const plain = ({ id, label, createdAt }: Item) => ({ id, label, createdAt });
  const lockRows = locks.results ?? [];
  const staffRows = staff.results ?? [];
  const result = { counterPhones: lockRows.map(plain), cashiers: staffRows.filter((row) => row.role === "cashier").map(plain),
    managers: staffRows.filter((row) => row.role === "manager").map(plain), devices: (devices.results ?? []).map(plain) };
  const over = basic && (result.counterPhones.length > BASIC_STAFF.phones || result.cashiers.length > BASIC_STAFF.perRole
    || result.managers.length > BASIC_STAFF.perRole || result.devices.length > BASIC_DEVICES);
  return { over, ...result, lockPages: new Map(lockRows.map((row) => [row.id, row.pageId])) };
}

/**
 * Keeps the chosen items and removes the rest of each list that is over the plan (a list within it is left alone):
 * counter phones are turned off with their alerts (as revokeLock), cashiers and managers are turned off and signed out
 * (as the owner's Turn off), and extra connected phones are removed (as Remove on Pager devices). Removed items do not
 * come back on a move up; the owner adds them again. Refuses a business within its plan (409 staff_within_plan), an id
 * that is not this business's or page's (404 staff_not_found), a choice still over the plan (409 keep_over_plan_limit),
 * and keeping a counter phone with no manager left to take it out of cashier mode (409 manager_pin_required).
 */
export async function keepWithinPlan(db: D1Database, place: { businessId: string; pageId: string }, keep: KeepChoice, now: string, basic: boolean): Promise<{ removed: number }> {
  const staff = await loadStaff(db, place.businessId, place.pageId, basic);
  const known = (items: Item[], ids: string[]) => ids.every((id) => items.some((item) => item.id === id));
  if (!known(staff.counterPhones, keep.counterPhones) || !known([...staff.cashiers, ...staff.managers], keep.staff) || !known(staff.devices, keep.devices)) {
    throw new DomainError("staff_not_found", 404);
  }
  if (!staff.over) throw new DomainError("staff_within_plan", 409);
  const kept = (items: Item[], ids: string[]) => items.filter((item) => ids.includes(item.id));
  if (new Set(keep.counterPhones).size > BASIC_STAFF.phones || kept(staff.cashiers, keep.staff).length > BASIC_STAFF.perRole
    || kept(staff.managers, keep.staff).length > BASIC_STAFF.perRole || new Set(keep.devices).size > BASIC_DEVICES) {
    throw new DomainError("keep_over_plan_limit", 409, undefined, { feature: "staffExtras", requiredTier: 4 });
  }
  const extras = (items: Item[], ids: string[], limit: number) => (items.length > limit ? items.filter((item) => !ids.includes(item.id)) : []);
  const locks = extras(staff.counterPhones, keep.counterPhones, BASIC_STAFF.phones);
  const people = [...extras(staff.cashiers, keep.staff, BASIC_STAFF.perRole), ...extras(staff.managers, keep.staff, BASIC_STAFF.perRole)];
  const devices = extras(staff.devices, keep.devices, BASIC_DEVICES);
  const managerLeft = staff.managers.some((manager) => !people.includes(manager));
  if (staff.counterPhones.length > locks.length && staff.managers.length && !managerLeft) throw new DomainError("manager_pin_required", 409);
  const statements = [
    ...locks.flatMap((lock) => revokeLockStatements(db, place.businessId, lock.id, now)),
    ...people.flatMap((person) => [
      db.prepare("UPDATE counter_cashiers SET active=0, updated_at=? WHERE id=? AND business_id=? AND active=1").bind(now, person.id, place.businessId),
      signOutEverywhere(db, place.businessId, person.id)]),
    ...devices.map((device) => pagerSubscriptionDelete(db, place.pageId, device.id)),
  ];
  if (statements.length) await db.batch(statements);
  // each page's phone list in sendPager is cleared now (another Worker instance's within a minute, as with revokeLock)
  for (const pageId of new Set([place.pageId, ...locks.map((lock) => staff.lockPages.get(lock.id) ?? place.pageId)])) pagerPublicKeyCacheBust(pageId);
  return { removed: locks.length + people.length + devices.length };
}
