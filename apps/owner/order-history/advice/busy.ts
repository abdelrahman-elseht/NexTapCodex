// Suggestion: the busiest two hours of the coming day, as the same week day went over the last 4 weeks, and what sells most
// then, so the café can have it ready. Today while those hours are still ahead, otherwise tomorrow. It has no amount.
import { addDays, hourOrders, SLOT_HOURS, weekdayOf, type SalesData } from "../sales";
import { hour } from "../sales-copy";
import { adviceCopy } from "./copy";
import { daysBack, onMenu } from "./totals";
import type { Suggestion } from "./types";

const WEEKS = 4, OPEN_WEEKS = 3;
const SLOTS = 24 / SLOT_HOURS;

export type Busy = { weekday: number; from: number; items: Array<{ id?: string | undefined; name: string; quantity: number }> };

/** What usually sells in the busiest two hours of that week day; null when it was not open often enough. */
function busiestOf(data: SalesData, weekday: number): Busy | null {
  const days = daysBack(data, WEEKS * 7).filter((day) => weekdayOf(day.day) === weekday && day.confirmed > 0);
  if (days.length < OPEN_WEEKS) return null;
  const orders = Array.from({ length: SLOTS }, (_, slot) => days.reduce((sum, day) => sum + Array.from({ length: SLOT_HOURS }, (__, n) => hourOrders(day, slot * SLOT_HOURS + n)).reduce((a, b) => a + b, 0), 0));
  const from = orders.indexOf(Math.max(...orders)) * SLOT_HOURS;
  const menu = onMenu(data), sold = new Map<string, { id?: string | undefined; name: string; quantity: number }>();
  for (const day of days) for (const [name, , , hours, extra] of day.items) {
    if (extra?.meal || (extra?.id && !menu.has(extra.id))) continue;
    const quantity = Array.from({ length: SLOT_HOURS }, (_, n) => hours[from + n] ?? 0).reduce((a, b) => a + b, 0);
    if (!quantity) continue;
    const key = extra?.id ?? name, found = sold.get(key);
    sold.set(key, { id: extra?.id, name, quantity: (found?.quantity ?? 0) + quantity });
  }
  const items = [...sold.values()].map((item) => ({ ...item, quantity: Math.round(item.quantity / days.length) }))
    .filter((item) => item.quantity > 0).sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name)).slice(0, 10);
  return items.length ? { weekday, from, items } : null;
}

/** Today's while they are still to come, otherwise tomorrow's. */
export function comingBusy(data: SalesData): Busy | null {
  const today = busiestOf(data, weekdayOf(data.today));
  return today && today.from > data.hour ? today : busiestOf(data, weekdayOf(addDays(data.today, 1)));
}

const busy: Suggestion = ({ data, locale, age, itemName }) => {
  const t = adviceCopy[locale], need = OPEN_WEEKS * 7;
  if (age < need) return { kind: "wait", id: "busy", title: t.busyTitle, when: t.inWeeks(Math.ceil((need - age) / 7)) };
  const found = comingBusy(data), top = found?.items[0];
  if (!found || !top || top.quantity < 2) return null;
  return { kind: "do", id: "busy", tone: "same", sign: 0, tip: t.busyTip, amount: 0, unit: "", title: t.busyName(found.weekday, hour(found.from, locale), hour(found.from + SLOT_HOURS, locale)),
    line: t.busyLine(found.weekday, hour(found.from, locale), hour(found.from + SLOT_HOURS, locale), top.quantity, itemName(top)), button: t.seeBusy, go: "busy" };
};
export default busy;
