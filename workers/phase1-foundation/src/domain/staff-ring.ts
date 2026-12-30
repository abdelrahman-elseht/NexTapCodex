// Owns ringing the staff's open screens over their live connection the moment an order is accepted, so an open app never
// waits for the push (docs/specs/ui-refactor/UNRUNG_ORDERS.md): which screens ring (the same phones the push rings:
// pager-tables.ts sections, pager-push.ts plan phones) and what is kept, in the page's order book object only, for a screen
// that signs in again first. The object's connections are in order-book-unrung.ts. Never logged, never in D1.
import type { D1Database, DurableObjectNamespace } from "@cloudflare/workers-types";
import type { OrderSql } from "./order-book-schema";
import { pagerPhones, type PagerMessage } from "./pager-push";
import { pagerRecipients, storedTables } from "./pager-tables";

/** As long as the push service keeps trying (pager-push.ts TTL). */
export const RING_KEPT_MS = 5 * 60_000;

/** `first`: the phones (subscription and counter phone ids) the push rings; `leftOut`: those it leaves out. `covered`: some
 * phone's section has the table. */
export type RingRule = { table: number | null; covered: boolean; first: string[]; leftOut: string[] };
export type StaffRing = RingRule & { message: PagerMessage };
/** What is known of an open screen's phone: its ids, and its staff member's tables (null: every table). */
export type ScreenPhone = { ids: string[]; tables: string | null };
export type KeptRing = { id: string; rule: RingRule; content: string };

/** The ring for a new order, from the phone list the push is about to use (read once: sendPager takes it from its cache).
 * Undefined without the order book object, or when the list can't be read: an order never fails for its ring. */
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
    return undefined;
  }
}

/** A phone the push rings, or leaves out, is treated the same; a screen whose phone has no alerts goes by its own tables. */
export function ringsScreen(rule: RingRule, phone: ScreenPhone): boolean {
  if (phone.ids.some((id) => rule.first.includes(id))) return true;
  if (phone.ids.some((id) => rule.leftOut.includes(id))) return false;
  return rule.table === null || !rule.covered || phone.tables === null || (storedTables(phone.tables) ?? []).includes(rule.table);
}

export const expireRings = async (sql: OrderSql, now: number) => { await sql.run("DELETE FROM order_ring WHERE at<=?", now - RING_KEPT_MS); };
export async function keepRing(sql: OrderSql, ring: KeptRing, now: number): Promise<void> {
  await expireRings(sql, now);
  await sql.run("INSERT OR IGNORE INTO order_ring (id,at,rule,content) VALUES (?,?,?,?)", ring.id, now, JSON.stringify(ring.rule), ring.content);
}
export const anyRing = async (sql: OrderSql) => (await sql.all("SELECT 1 AS x FROM order_ring LIMIT 1")).length > 0;
/** The order was answered or cancelled. True when it was kept. */
export const closeRing = async (sql: OrderSql, id: string) => (await sql.run("DELETE FROM order_ring WHERE id=?", id)) > 0;
/** The orders still unanswered that rang within RING_KEPT_MS, oldest first. */
export async function recentRings(sql: OrderSql, now: number): Promise<KeptRing[]> {
  await expireRings(sql, now);
  return (await sql.all<{ id: string; rule: string; content: string }>("SELECT id,rule,content FROM order_ring ORDER BY at"))
    .map((row) => ({ id: row.id, rule: JSON.parse(row.rule) as RingRule, content: row.content }));
}
