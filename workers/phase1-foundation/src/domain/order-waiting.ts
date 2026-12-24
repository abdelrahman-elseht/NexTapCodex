// Owns who may be given the orders still waiting, and what each is given as: a signed-in cashier or an owner app phone, only
// the tables its alerts cover, and the order as its push carried it when its contents can still be opened (order-content.ts).
// Used by routes/order-made.ts inside the late-orders read; the rows are order-book-waiting.ts.
import type { D1Database } from "@cloudflare/workers-types";
import { tierHasFeature } from "./entitlements";
import type { WaitingRow } from "./order-book-waiting";
import { ringingPhones } from "./pager-subscriptions";
import { sectionsOf, type Sections } from "./pager-tables";

/** A cashier phone's signed-in staff member and their tables, or an owner app phone and its pager subscription id. */
export type Phone = { tables: string | null } | { device: string | undefined };

/**
 * The tables whose waiting orders this phone may be given, or null for none: below the tier that rings, and for a phone that
 * was removed. Below tier 4 there are no waiter sections. An owner app that names no connected phone is given everything only
 * while the page has no sections, so a waiter's phone is never given another's table.
 */
export async function phoneSections(db: D1Database, pageId: string, planTier: string | null | undefined, phone: Phone): Promise<Sections | null> {
  if (!tierHasFeature(planTier, "cashierRing")) return null;
  const basic = !tierHasFeature(planTier, "staffExtras"), everything: Sections = { mine: null, covered: null };
  if ("tables" in phone) return basic || phone.tables === null ? everything : sectionsOf(await ringingPhones(db, pageId), phone.tables);
  if (phone.device === undefined && basic) return everything;
  const phones = await ringingPhones(db, pageId);
  if (phone.device === undefined) return phones.every((one) => one.tables === null) ? everything : null;
  const own = phones.find((one) => one.id === phone.device);
  if (!own) return null;
  return basic ? everything : sectionsOf(phones, own.tables);
}

export type WaitingOrder = { id: string; at: number; table?: string; m?: "delivery" | "pickup"; payload?: Record<string, unknown> };

/** Each waiting row as the staff app reads it. `payload` is the push's JSON, uncut, with the order's own time; absent when the
 * contents are gone or cannot be opened. */
export function waitingAnswer(rows: readonly WaitingRow[]): WaitingOrder[] {
  return rows.map(({ id, at, table, order }) => {
    // a delivery or pickup order's table key is D: or P: and a hash (routes/pager.ts remoteKey)
    const where = /^D:/.test(table) ? { m: "delivery" as const } : /^P:/.test(table) ? { m: "pickup" as const } : { table };
    return { id, at, ...where, ...(order ? { payload: { ...order, at } } : {}) };
  });
}
