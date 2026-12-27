// Owns the page's nightly write: from the order book's rows to D1's daily totals and day packs (order-history-store.ts).
// It is safe to run again, late, or after a failed run: a day is built from its saved orders and its rows together and written
// only when that differs, so nothing is counted twice and nothing is lost when a later order has taken over a row. A
// confirm or cancel made after a day was written is picked up on the next night, while the row is still kept (2 days).
import type { D1Database } from "@cloudflare/workers-types";
import { dayWrites, readPacks, storedDays } from "./order-history-store";
import { summarise, type DayItem, type DaySales } from "./order-day-summary";
import { mergeDays, oldestKeptDay, sameOrders, savedOrder, shiftDay, type HistoryRow } from "./order-records";

export type DayTotals = { day: string; orders: number; confirmed: number; cancelled: number; ignored: number; blocked: number; dineIn: number;
  delivery: number; pickup: number; stamped: number; byHour: number[]; medianConfirmSeconds: number | null; sales: DaySales; items: DayItem[] };

/** Writes every whole local day before today that the rows change. Returns the days written. */
export async function writeDays(db: D1Database, pageId: string, rows: readonly HistoryRow[], input: { now: number; dayOf: (at: number) => string; hourOf: (at: number) => number }): Promise<DayTotals[]> {
  const { now, dayOf, hourOf } = input;
  const today = dayOf(now);
  const past = rows.filter((row) => dayOf(Number(row.created_at)) < today);
  if (!past.length) return [];
  const orders = past.filter((row) => row.state !== "blocked").map(savedOrder);
  const blocked = new Map<string, number>();
  for (const row of past) if (row.state === "blocked") { const day = dayOf(Number(row.created_at)); blocked.set(day, (blocked.get(day) ?? 0) + 1); }
  const days = past.map((row) => dayOf(Number(row.created_at))).sort();
  // the neighbour days too: an order saved under one of them (a changed time zone) stays there
  const from = shiftDay(days[0]!, -1), to = shiftDay(days[days.length - 1]!, 1);
  const broken = new Set<string>();
  const [saved, counted] = await Promise.all([readPacks(db, pageId, from, to, broken), storedDays(db, pageId, from, to)]);
  const merged = mergeDays(saved, orders, dayOf);
  const at = new Date(now).toISOString(), oldest = oldestKeptDay(today);
  const written: DayTotals[] = [], statements = [];
  for (const day of [...new Set([...merged.keys(), ...blocked.keys()])].sort()) {
    // a pack that cannot be read is left as it is, with its totals: writing over it would lose what it holds
    if (day >= today || broken.has(day)) continue;
    const before = counted.get(day), pack = saved.get(day);
    // A day with orders counted but no pack was counted before orders were saved: its totals stand.
    if (before && Number(before.orders) > 0 && !pack && day >= oldest) continue;
    const list = merged.get(day) ?? pack ?? [];
    const refused = Math.max(Number(before?.blocked ?? 0), blocked.get(day) ?? 0);
    if (before && (day < oldest || (sameOrders(pack ?? [], list) && refused === Number(before.blocked)))) continue;
    const summary = summarise(list, hourOf);
    statements.push(...await dayWrites(db, pageId, day, summary, refused, day >= oldest ? list : null, at));
    written.push({ day, orders: summary.orders, confirmed: summary.confirmed, cancelled: summary.cancelled, ignored: summary.ignored, blocked: refused, dineIn: summary.dineIn,
      delivery: summary.delivery, pickup: summary.pickup, stamped: summary.stamped, byHour: summary.byHour, medianConfirmSeconds: summary.medianConfirmSeconds,
      sales: summary.sales, items: summary.items });
  }
  // one batch, one transaction: a run that fails halfway writes nothing
  if (statements.length) await db.batch(statements);
  return written;
}
