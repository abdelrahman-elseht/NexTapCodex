// Owns ringing the staff's open screens over their live connection the moment an order is accepted, so an open app never
// waits for the push (docs/specs/ui-refactor/UNRUNG_ORDERS.md): which screens ring (the same phones the push rings:
// pager-tables.ts sections, pager-push.ts plan phones). A screen that connects later is caught up from the order's own row
// (order-catch-up.ts). The object's connections are in order-book-unrung.ts.
import type { D1Database, DurableObjectNamespace } from "@cloudflare/workers-types";
import { pagerPhones, type PagerMessage } from "./pager-push";
import { pagerRecipients, storedTables } from "./pager-tables";

/** A screen that connects this soon after an order is rung it as it greets it: as long as the push service keeps trying
 * (pager-push.ts TTL). */
export const RING_KEPT_MS = 5 * 60_000;

/** `first`: the phones (subscription and counter phone ids) the push rings; `leftOut`: those it leaves out. `covered`: some
 * phone's section has the table. */
export type RingRule = { table: number | null; covered: boolean; first: string[]; leftOut: string[] };
export type StaffRing = RingRule & { message: PagerMessage };
/** What is known of an open screen's phone: its ids, and its staff member's tables (null: every table). */
export type ScreenPhone = { ids: string[]; tables: string | null };

/** The ring for a new order, from the phone list the push is about to use (read once: sendPager takes it from its cache).
 * Undefined only without the order book object. When the list can't be read the order rings every open screen of the page, and
 * its row keeps that, so a screen that connects later is caught up too: an order never fails, or goes unheard, for its ring. */
export async function staffRing(env: { DB: D1Database; ORDER_BOOK?: DurableObjectNamespace | undefined }, pageId: string, message: PagerMessage,
  table: number | null): Promise<StaffRing | undefined> {
  if (!env.ORDER_BOOK) return undefined;
  try {
    const { rows, silent } = await pagerPhones(env.DB, pageId);
    const { first, fallback } = pagerRecipients(rows, table);
    const ids = (phones: ReadonlyArray<{ id: string; counterLockId?: string | null }>) => phones.flatMap((one) => [one.id, ...(one.counterLockId ? [one.counterLockId] : [])]);
    const rung = ids(first);
    return { message, table, covered: table !== null && rows.some((row) => row.tables === null || (storedTables(row.tables) ?? []).includes(table)),
      first: rung, leftOut: ids([...fallback, ...silent]).filter((id) => !rung.includes(id)) };
  } catch (error) {
    console.warn("staff_ring_failed", error instanceof Error ? error.name : "unknown");
    // who the push would leave out is not known: no screen is left out
    return { message, table, covered: false, first: [], leftOut: [] };
  }
}

/** A phone the push rings, or leaves out, is treated the same; a screen whose phone has no alerts goes by its own tables. */
export function ringsScreen(rule: RingRule, phone: ScreenPhone): boolean {
  if (phone.ids.some((id) => rule.first.includes(id))) return true;
  if (phone.ids.some((id) => rule.leftOut.includes(id))) return false;
  return rule.table === null || !rule.covered || phone.tables === null || (storedTables(phone.tables) ?? []).includes(rule.table);
}
