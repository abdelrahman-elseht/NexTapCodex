// The owner's "Busiest hours" numbers: reads the nightly order totals (page_order_days, written by the page's order book
// after local midnight, domain/order-book.ts nightly) and says which local hours had the most orders. Counts only, no order
// content. Today's orders are not in the table until the next night, so the newest day is yesterday at best.
//
// Map: busiestHours (pure), pageOrderHours (D1 read + plan check).
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { dayIn } from "./order-book";
import { featureMinimumTier, tierHasFeature } from "./entitlements";

/** Most days the owner app can ask for at once. */
export const ORDER_HOURS_MAX_DAYS = 90;
/** How many of the busiest hours a summary names. */
export const TOP_HOURS = 3;

export type OrderDayRow = { day: string; orders: number; byHour: number[] };
export type HourCount = { hour: number; orders: number };
export type OrderHoursSummary = {
  /** Orders in each local hour 0..23, added over the days asked for. */
  byHour: number[];
  /** Up to TOP_HOURS hours with at least one order, most orders first; a tie goes to the earlier hour. */
  busiest: HourCount[];
  orders: number;
  /** Days in the range that had at least one order. */
  daysWithOrders: number;
};

/** A day's 24 counts as stored; anything that is not a list of 24 whole numbers reads as no orders. */
export function readByHour(json: string | null | undefined): number[] {
  try {
    const value: unknown = json ? JSON.parse(json) : null;
    if (Array.isArray(value) && value.length === 24 && value.every((n) => Number.isInteger(n) && n >= 0)) return value as number[];
  } catch { /* a broken row counts as empty */ }
  return new Array<number>(24).fill(0);
}

/** Adds the days' hours together and picks the busiest. */
export function busiestHours(days: OrderDayRow[]): OrderHoursSummary {
  const byHour = new Array<number>(24).fill(0);
  let daysWithOrders = 0;
  for (const day of days) {
    let any = false;
    day.byHour.forEach((count, hour) => { if (hour < 24 && count > 0) { byHour[hour]! += count; any = true; } });
    if (any) daysWithOrders += 1;
  }
  const busiest = byHour.map((orders, hour) => ({ hour, orders })).filter((entry) => entry.orders > 0)
    .sort((a, b) => b.orders - a.orders || a.hour - b.hour).slice(0, TOP_HOURS);
  return { byHour, busiest, orders: byHour.reduce((sum, n) => sum + n, 0), daysWithOrders };
}

/**
 * The page's busiest order hours over the last `lastDays` local days (today included, though today has no row until the
 * night), plus the newest day that has a row on its own. `yesterday` is the café's yesterday, so the app can say
 * "yesterday" instead of a date. Below the analytics pack (tier 3) it answers not_in_plan, like the tap report.
 */
export async function pageOrderHours(db: D1Database, input: { businessId: string; pageId: string; lastDays: number; now?: Date }) {
  if (!Number.isInteger(input.lastDays) || input.lastDays < 1 || input.lastDays > ORDER_HOURS_MAX_DAYS) throw new DomainError("invalid_analytics_range", 400);
  const page = await db.prepare(`SELECT p.timezone AS timeZone, b.plan_tier AS planTier FROM business_pages p JOIN businesses b ON b.id = p.business_id
    WHERE p.id = ? AND p.business_id = ?`).bind(input.pageId, input.businessId).first<{ timeZone: string | null; planTier: string | null }>();
  if (!page) return null;
  const timeZone = page.timeZone || "Africa/Cairo";
  if (!tierHasFeature(page.planTier, "analyticsPack")) {
    return { pageId: input.pageId, timeZone, status: "not_in_plan" as const, requiredTier: featureMinimumTier("analyticsPack") };
  }
  const now = (input.now ?? new Date()).getTime();
  const today = dayIn(now, timeZone);
  const fromDay = dayIn(now - (input.lastDays - 1) * 86_400_000, timeZone);
  const yesterday = dayIn(now - 86_400_000, timeZone);
  const rows = await db.prepare(`SELECT day, orders, by_hour AS byHour FROM page_order_days WHERE page_id = ? AND day >= ? AND day <= ? ORDER BY day`)
    .bind(input.pageId, fromDay, today).all<{ day: string; orders: number; byHour: string }>();
  const days: OrderDayRow[] = (rows.results ?? []).map((row) => ({ day: row.day, orders: Number(row.orders), byHour: readByHour(row.byHour) }));
  const latest = days.length ? days[days.length - 1]! : null;
  return {
    pageId: input.pageId, timeZone, status: "available" as const, fromDay, throughDay: today, yesterday,
    summary: busiestHours(days),
    latestDay: latest ? { day: latest.day, ...busiestHours([latest]) } : null,
  };
}
