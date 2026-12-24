// Owns the content of an order that rang no phone (docs/specs/ui-refactor/UNRUNG_ORDERS.md): what the push would have carried,
// kept in the page's order book object until a cashier phone has saved it, the owner has opened it, or the order is answered
// or cancelled, and 24 hours at most. Apart from the café's order history (domain/order-records.ts),
// nothing else keeps order content; never logs or addresses. The row
// outlives its content, so the staff's screens can still be told "answered". The object's connections are in order-book-unrung.ts.
import type { DurableObjectNamespace } from "@cloudflare/workers-types";
import type { OrderSql } from "./order-book-schema";

export const HELD_FOR_MS = 24 * 60 * 60_000;
export type HeldOrder = { id: string; at: number; content: string | null };

/** Holds a still-waiting order's content; false when the order no longer waits. The same order again keeps the first copy. */
export async function holdOrder(sql: OrderSql, id: string, content: string, now: number): Promise<boolean> {
  await sql.run("INSERT OR IGNORE INTO order_held (id,at,content) SELECT id,?,? FROM order_book WHERE id=? AND state='waiting'", now, content, id);
  return isHeld(sql, id);
}
export const isHeld = async (sql: OrderSql, id: string) => (await sql.all("SELECT 1 AS x FROM order_held WHERE id=?", id)).length > 0;
export const anyHeld = async (sql: OrderSql) => (await sql.all("SELECT 1 AS x FROM order_held LIMIT 1")).length > 0;
/** The unanswered orders that rang no phone, oldest first. */
export const openHeld = (sql: OrderSql, now: number) => sql.all<HeldOrder>("SELECT id,at,content FROM order_held WHERE at>? ORDER BY at", now - HELD_FOR_MS);
/** A phone has the order now: the content goes, the id stays until the order is answered. */
export const dropContent = async (sql: OrderSql, id: string) => { await sql.run("UPDATE order_held SET content=NULL WHERE id=? AND content IS NOT NULL", id); };
/** The order was answered or cancelled. True when it was one that rang no phone. */
export const closeHeld = async (sql: OrderSql, id: string) => (await sql.run("DELETE FROM order_held WHERE id=?", id)) > 0;
/** Removes what is 24 hours old, and names it, so the staff's screens can drop it. */
export const expireHeld = async (sql: OrderSql, now: number) =>
  (await sql.all<{ id: string }>("DELETE FROM order_held WHERE at<=? RETURNING id", now - HELD_FOR_MS)).map((row) => row.id);
/** When the oldest held order's 24 hours end; null when none is held. */
export async function nextExpiry(sql: OrderSql): Promise<number | null> {
  const oldest = (await sql.all<{ at: number | null }>("SELECT MIN(at) AS at FROM order_held"))[0]?.at;
  return oldest === null || oldest === undefined ? null : Number(oldest) + HELD_FOR_MS;
}

/** Asks the page's order book to hold an order that rang no phone. False without the order book object, or when the order
 * no longer waits: the caller then answers as for any order that could not reach staff. */
export async function holdUnrung(env: { ORDER_BOOK?: DurableObjectNamespace | undefined }, pageId: string, orderId: string, content: string): Promise<boolean> {
  if (!env.ORDER_BOOK) return false;
  const book = env.ORDER_BOOK.get(env.ORDER_BOOK.idFromName(pageId)) as unknown as { hold(pageId: string, orderId: string, content: string): Promise<boolean> };
  return book.hold(pageId, orderId, content);
}
