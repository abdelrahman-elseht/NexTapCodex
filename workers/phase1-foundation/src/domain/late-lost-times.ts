// Owns when a café answers late and when it loses orders, by day and local hour, and the gifts each day's orders used, from the kept full orders. Late: confirmed
// after more than the café's minutes. Lost: cancelled, or never answered on a day before today, as the Sales page counts
// them, each listed without its guest; an order staff marked fake is neither. Pure, and no guest's name or number leaves it.
// Excludes reading the orders (order-sales.ts keptOrders) and the cashier screen's own rule for a waiting order (late-order.ts).
import { GIFT_OFFER } from "./order-pricing";
import { pricesOf, shiftDay, type SavedOrder } from "./order-records";
import type { LateOrder, LostOrder, TimesDay } from "./report-page";

/** Today and the 29 days before it. */
export const TIMES_DAYS = 30;
const LISTED = 20;

const bump = (hours: Record<string, number>, hour: number) => { hours[hour] = (hours[hour] ?? 0) + 1; };

/** The confirmed orders that used a gift, and what the gifts took off. A gift is kept among its order's offers, one line each in a shared
 *  cart, and one that was lost or given back has left them (order-book-gift.ts). Money is never added across currencies: the day's first one counts. */
function giftsUsed(orders: readonly SavedOrder[]): TimesDay["gifts"] {
  let used: TimesDay["gifts"];
  for (const { state, sale } of orders) {
    if (state !== "confirmed" || !sale?.prices || !sale.offerIds?.includes(GIFT_OFFER)) continue;
    used ??= { orders: 0, offMinor: 0, currency: sale.prices.currency };
    used.orders += 1;
    if (sale.prices.currency === used.currency) used.offMinor += sale.offerIds.reduce((sum, id, at) => sum + (id === GIFT_OFFER ? sale.offerMinors?.[at] ?? 0 : 0), 0);
  }
  return used;
}

/** The kept days, oldest first. A day whose saved orders could not all be read is left out: its counts would be short. */
export function orderTimes(kept: { days: ReadonlyMap<string, readonly SavedOrder[]>; broken: ReadonlySet<string> },
  input: { today: string; minutes: number; hourOf: (at: number) => number }): TimesDay[] {
  const from = shiftDay(input.today, 1 - TIMES_DAYS);
  return [...kept.days].filter(([day]) => day >= from && day <= input.today && !kept.broken.has(day)).sort(([a], [b]) => a.localeCompare(b)).map(([day, orders]) => {
    const gifts = giftsUsed(orders), late: Record<string, number> = {}, lost: Record<string, number> = {}, list: LateOrder[] = [], lostList: LostOrder[] = [];
    for (const order of orders) {
      const hour = input.hourOf(order.at), prices = pricesOf(order.sale), paid = prices ? { total: prices.total, currency: prices.currency } : {};
      if (order.state === "cancelled" || (order.state === "waiting" && day < input.today)) {
        bump(lost, hour);
        lostList.push({ at: order.at, hour, reason: order.state === "cancelled" ? "cancelled" : "unanswered", ...paid });
      }
      if (order.state !== "confirmed" || order.doneAt === undefined || order.doneAt - order.at <= input.minutes * 60_000) continue;
      bump(late, hour);
      list.push({ at: order.at, hour, seconds: Math.round((order.doneAt - order.at) / 1000), table: order.sale?.table ?? "",
        ...(order.sale?.mode ? { mode: order.sale.mode } : {}), ...paid });
    }
    return { day, late, lost, list: list.sort((a, b) => b.seconds - a.seconds || a.at - b.at).slice(0, LISTED), ...(gifts ? { gifts } : {}),
      lostList: lostList.sort((a, b) => a.at - b.at).slice(0, LISTED) };
  });
}
