// Owns how many customers came back, for the report page: of one day, the last 7 days and the last 30, from the full orders the
// caller has read (order-sales.ts keptOrders, 45 days). Pure, and only counts and money leave it: no name, no phone number.
// The rules: a customer is the phone number on a confirmed order, compared as the regular customers are (order-sales.ts
// readRegulars); a group order counts only its own number. They came back when they had a confirmed order on an earlier café
// day too: a second order on the same day is the same visit. `second` and `more` are all their confirmed orders up to the end
// of the day or range. Excludes who stopped ordering (order-advice.ts).
import type { Money } from "./order-day-summary";
import { oldestKeptDay, pricesOf, shiftDay, type SavedOrder } from "./order-records";
import type { CustomerCount } from "./report-page";

type Kept = { days: ReadonlyMap<string, readonly SavedOrder[]>; broken: ReadonlySet<string> };
type Person = { orders: number; money: Money; days: Set<string>; came: boolean; back: boolean };
const daysFrom = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

/** The customers of `from` to `to`. Null when none of these days has its full orders. `whole`: every day of the look back was read. */
function countOf(kept: Kept, oldest: string, from: string, to: string, whole: boolean): CustomerCount | null {
  const days = [...kept.days].filter(([day]) => day >= oldest && day <= to && !kept.broken.has(day)).sort(([a], [b]) => a.localeCompare(b));
  if (!days.some(([day]) => day >= from)) return null;
  const people = new Map<string, Person>();
  for (const [day, orders] of days) for (const { state, who, sale } of orders) {
    if (state !== "confirmed" || !who?.phone) continue;
    let person = people.get(who.phone);
    if (!person) people.set(who.phone, person = { orders: 0, money: {}, days: new Set(), came: false, back: false });
    person.orders += 1;
    person.days.add(day);
    if (day < from) continue;
    person.came = true;
    person.back ||= person.days.size > 1;
    const prices = pricesOf(sale);
    if (prices) person.money[prices.currency] = (person.money[prices.currency] ?? 0) + prices.total;
  }
  const came = [...people.values()].filter((person) => person.came), back = came.filter((person) => person.back), money: Money = {};
  for (const person of back) for (const [currency, minor] of Object.entries(person.money)) money[currency] = (money[currency] ?? 0) + minor;
  const second = back.filter((person) => person.orders === 2).length;
  return { left: came.length, back: back.length, second, more: back.length - second, money, ...(whole ? { looked: daysFrom(oldest, to) } : {}) };
}

/** One count for each of `days` that has its full orders, and for the last 7 ("7") and 30 ("30") days. `ordered`: the days that had confirmed
 *  orders, so one whose full orders are missing is known; such a look back then says no number of days. */
export function returningCustomers(kept: Kept, input: { today: string; days: readonly string[]; ordered: readonly string[] }): Record<string, CustomerCount> {
  const oldest = oldestKeptDay(input.today), unread = [...kept.broken, ...input.ordered.filter((day) => !kept.days.has(day))].filter((day) => day >= oldest);
  const spans: Array<[key: string, from: string, to: string]> = [...input.days.map((day): [string, string, string] => [day, day, day]),
    ["7", shiftDay(input.today, -6), input.today], ["30", shiftDay(input.today, -29), input.today]];
  return Object.fromEntries(spans.flatMap(([key, from, to]) => {
    const count = countOf(kept, oldest, from, to, !unread.some((day) => day <= to));
    return count ? [[key, count] as const] : [];
  }));
}
