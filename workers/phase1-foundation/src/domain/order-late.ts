// Owns one day's late orders: confirmed more than 5 minutes after they came, by the hour they came in. Read from the full
// orders (45 days), which hold both times: when it was sent (`at`) and when it was confirmed (`doneAt`). The daily totals
// keep only the day's usual wait, so a day without its full orders has no answer. Read only, and it says nobody's name.
import type { D1Database } from "@cloudflare/workers-types";
import { dayIn, hourIn } from "./order-book";
import { WAITING_TOO_LONG_MS } from "./order-book-waiting";
import { readPacks } from "./order-history-store";
import { mergeDays, shiftDay, type SavedOrder } from "./order-records";

/** `orders`: how many were late, of `confirmed` with both times; `byHour`: the late ones by local hour. */
export type LateOrders = { orders: number; confirmed: number; byHour: number[] };

/** Null when the day's orders could not be read, or are not there. */
export async function readLateOrders(db: D1Database, book: { history(): Promise<SavedOrder[]> }, pageId: string, input: { day: string; timeZone: string }): Promise<LateOrders | null> {
  const { day, timeZone } = input, broken = new Set<string>();
  // the book first, then D1, and the neighbour days too, as in order-sales.ts
  const live = await book.history();
  const saved = await readPacks(db, pageId, shiftDay(day, -1), shiftDay(day, 1), broken);
  const orders = mergeDays(saved, live, (at) => dayIn(at, timeZone)).get(day) ?? saved.get(day);
  if (broken.has(day) || !orders) return null;
  const late: LateOrders = { orders: 0, confirmed: 0, byHour: new Array<number>(24).fill(0) };
  for (const order of orders) {
    if (order.state !== "confirmed" || order.doneAt === undefined) continue;
    late.confirmed += 1;
    if (order.doneAt - order.at <= WAITING_TOO_LONG_MS) continue;
    late.orders += 1;
    late.byHour[hourIn(order.at, timeZone)]! += 1;
  }
  return late;
}
