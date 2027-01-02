// Owns when a café answers late and when it loses orders, by day and local hour, from the kept full orders. Late: confirmed
// after more than the café's minutes. Lost: cancelled, or never answered on a day before today, as the Sales page counts
// them; an order staff marked fake is neither. Pure, and no guest's name or number leaves it.
// Excludes reading the orders (order-sales.ts keptOrders) and the cashier screen's own rule for a waiting order (late-order.ts).
import { pricesOf, shiftDay, type SavedOrder } from "./order-records";
import type { LateOrder, TimesDay } from "./report-page";

/** Today and the 29 days before it. */
export const TIMES_DAYS = 30;
const LISTED = 20;

const bump = (hours: Record<string, number>, hour: number) => { hours[hour] = (hours[hour] ?? 0) + 1; };

/** The kept days, oldest first. A day whose saved orders could not all be read is left out: its counts would be short. */
export function orderTimes(kept: { days: ReadonlyMap<string, readonly SavedOrder[]>; broken: ReadonlySet<string> },
  input: { today: string; minutes: number; hourOf: (at: number) => number }): TimesDay[] {
  const from = shiftDay(input.today, 1 - TIMES_DAYS);
  return [...kept.days].filter(([day]) => day >= from && day <= input.today && !kept.broken.has(day)).sort(([a], [b]) => a.localeCompare(b)).map(([day, orders]) => {
    const late: Record<string, number> = {}, lost: Record<string, number> = {}, list: LateOrder[] = [];
    for (const order of orders) {
      const hour = input.hourOf(order.at);
      if (order.state === "cancelled" || (order.state === "waiting" && day < input.today)) bump(lost, hour);
      if (order.state !== "confirmed" || order.doneAt === undefined || order.doneAt - order.at <= input.minutes * 60_000) continue;
      bump(late, hour);
      const prices = pricesOf(order.sale);
      list.push({ at: order.at, hour, seconds: Math.round((order.doneAt - order.at) / 1000), table: order.sale?.table ?? "",
        ...(order.sale?.mode ? { mode: order.sale.mode } : {}), ...(prices ? { total: prices.total, currency: prices.currency } : {}) });
    }
    return { day, late, lost, list: list.sort((a, b) => b.seconds - a.seconds || a.at - b.at).slice(0, LISTED) };
  });
}
