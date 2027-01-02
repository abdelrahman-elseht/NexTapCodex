// Owns how a staff screen that connects or comes back is caught up (docs/specs/ui-refactor/UNRUNG_ORDERS.md): what an order's
// own row keeps beside its record (column `ring`), which orders still wait, their content rebuilt as the push carried it, and
// which of those a screen still shows have been answered. The page's order book object only: no extra row, no D1. The
// connections are order-book-unrung.ts. Content is never logged.
import type { OrderSql } from "./order-book-schema";
import { HELD_FOR_MS } from "./order-held";
import { readRecord, type OrderRecord } from "./order-records";
import { formatPagerPayload, type PagerMessage } from "./pager-push";
import type { RingRule, StaffRing } from "./staff-ring";

/** What the push says and the record does not. `i`: the order it belongs to (an older Worker takes a row over without clearing
 * the column); `r`: which screens ring; `b`, `p`: business and page; `c`: the customer's card before the order, `n` its ready gift's name; `g`: the gift
 * used (1) or missed (2); `q`: an open app lists it without ringing. */
type Kept = { i: string; r: RingRule; b?: string; p?: string; c?: [number, number, number, number]; n?: [en: string, ar: string]; g?: 1 | 2; q?: 1 };
type Row = { id: string; at: number; ring: string };
export type WaitingOrder = { id: string; at: number; rule: RingRule };
export type CaughtUp = WaitingOrder & { order: unknown };

/** The column for a new order's row; null without a ring (a booked order rings at its time, from the list of booked ones). */
export function ringColumn(id: string, ring: StaffRing | undefined): string | null {
  if (!ring) return null;
  const { message, ...rule } = ring;
  const card = message.card;
  return JSON.stringify({ i: id, r: rule, ...(message.businessId ? { b: message.businessId } : {}), ...(message.pageId ? { p: message.pageId } : {}),
    ...(card ? { c: [card.stamps, card.needed, card.ready, card.taken], ...(card.gift ? { n: [card.gift.en, card.gift.ar] } : {}) } : {}), ...(message.gift ? { g: message.gift === "used" ? 1 : 2 } : {}),
    ...(message.counterQuiet ? { q: 1 } : {}) } satisfies Kept);
}

function keptOf(row: Row): Kept | null {
  try {
    const kept = JSON.parse(row.ring) as Kept;
    return kept.i === row.id && kept.r ? kept : null;
  } catch { return null; }
}

/** An order can be caught up for as long as staff act on it: the 24 hours a held one is kept. The first condition reads only
 * those rows (k is the order's time in ms * 1000, or just above). */
const WAITING = "k>? AND created_at>? AND state='waiting' AND ring IS NOT NULL";
const since = (now: number) => [(now - HELD_FOR_MS) * 1000, now - HELD_FOR_MS] as const;

/** Every order still waiting, oldest first, without its content. */
export async function waitingOrders(sql: OrderSql, now: number): Promise<WaitingOrder[]> {
  const rows = await sql.all<Row>(`SELECT id,created_at AS at,ring FROM order_book WHERE ${WAITING} ORDER BY k`, ...since(now));
  return rows.flatMap((row) => {
    const kept = keptOf(row);
    return kept ? [{ id: row.id, at: Number(row.at), rule: kept.r }] : [];
  });
}

/** The push's message again, from the record and the column. */
function messageOf(id: string, record: OrderRecord, kept: Kept): PagerMessage {
  const { sale, who = {} } = record, prices = sale.prices;
  return {
    orderId: id, ...(kept.b ? { businessId: kept.b } : {}), ...(kept.p ? { pageId: kept.p } : {}), ...(sale.table ? { tableNumber: sale.table } : {}),
    ...(sale.mode ? { mode: sale.mode } : {}), ...(who.name ? { customerName: who.name } : {}), ...(who.phone ? { phone: who.phone } : {}),
    ...(who.details ? { details: who.details } : {}), ...(who.building ? { building: who.building } : {}),
    ...(who.instructions ? { instructions: who.instructions } : {}), ...(who.note ? { note: who.note } : {}),
    ...(sale.flagged ? { flagged: true } : {}), ...(sale.repeat ? { repeat: true } : {}), ...(sale.stamp ? { stamp: true } : {}),
    ...(sale.stampByPhone ? { stampByPhone: true } : {}), ...(sale.groupStamps ? { groupStamps: sale.groupStamps } : {}),
    ...(sale.readyInMinutes ? { readyInMinutes: sale.readyInMinutes } : {}), ...(sale.offers ? { offers: sale.offers } : {}),
    ...(sale.offerMinors ? { offerMinors: sale.offerMinors } : {}),
    ...(prices ? { prices: { subtotalMinor: prices.subtotal, serviceMinor: prices.service, taxMinor: prices.tax, deliveryFeeMinor: prices.delivery,
      totalMinor: prices.total, currency: prices.currency } } : {}),
    ...(kept.c ? { card: { stamps: kept.c[0], needed: kept.c[1], ready: kept.c[2], taken: kept.c[3], ...(kept.n ? { gift: { en: kept.n[0], ar: kept.n[1] } } : {}) } } : {}),
    ...(kept.g ? { gift: kept.g === 1 ? "used" : "missed" } : {}), ...(kept.q ? { counterQuiet: true } : {}),
    items: sale.items.map((line) => ({ name: line.n, quantity: line.q, ...(line.o ? { options: line.o } : {}), ...(line.p !== undefined ? { minor: line.p } : {}),
      ...(line.x ? { problem: line.x as NonNullable<NonNullable<PagerMessage["items"]>[number]["problem"]> } : {}), ...(line.d ? { offer: true } : {}) })),
  };
}

/** SQLite in a Durable Object binds at most 100 values in one statement. */
const AT_ONCE = 90;
const marks = (count: number) => Array.from({ length: count }, () => "?").join(",");
const parts = (ids: string[]) => Array.from({ length: Math.ceil(ids.length / AT_ONCE) }, (_, at) => ids.slice(at * AT_ONCE, (at + 1) * AT_ONCE));

/** Those of these orders still waiting, oldest first, each with what its push carried; `at` is when the order came. */
export async function orderContents(sql: OrderSql, ids: string[], now: number): Promise<CaughtUp[]> {
  const found: CaughtUp[] = [];
  for (const part of parts(ids)) {
    const rows = await sql.all<Row & { record: string | null }>(`SELECT id,created_at AS at,ring,record FROM order_book WHERE id IN (${marks(part.length)}) AND ${WAITING}`,
      ...part, ...since(now));
    for (const row of rows) {
      const kept = keptOf(row), record = readRecord(row.id, row.record);
      if (!kept || !record) continue;
      const content = JSON.parse(new TextDecoder().decode(formatPagerPayload(messageOf(row.id, record, kept)))) as Record<string, unknown>;
      found.push({ id: row.id, at: Number(row.at), rule: kept.r, order: { ...content, at: Number(row.at) } });
    }
  }
  return found.sort((a, b) => a.at - b.at);
}

/** Which of these no longer wait: answered by staff, or cancelled by the guest. One this book does not have is not named. */
export async function settledAmong(sql: OrderSql, ids: string[]): Promise<{ answered: string[]; cancelled: string[] }> {
  const answered: string[] = [], cancelled: string[] = [];
  for (const part of parts(ids)) {
    const rows = await sql.all<{ id: string; off: number }>(`SELECT id,guest_cancelled AS off FROM order_book WHERE id IN (${marks(part.length)}) AND state NOT IN ('waiting','blocked')`, ...part);
    for (const row of rows) (Number(row.off) === 1 ? cancelled : answered).push(row.id);
  }
  return { answered, cancelled };
}
