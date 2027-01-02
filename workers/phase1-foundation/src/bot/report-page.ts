// Owns building what the report page inside Telegram shows (domain/report-page.ts) from the reads and sums that exist: the
// Sales page's own answer, the bot's sums (report-numbers.ts), the advice (domain/page-advice.ts) and the late and lost orders
// (domain/late-lost-times.ts), what ends soon (ending-soon.ts), what is sold out (sold-out-days.ts), who came back (domain/returning-customers.ts), the stamp card (domain/loyalty-report.ts) and the ideas kept at night (report-ideas-store.ts, one KV read). The order book's history is read once and so are the full orders; its booked orders are one more read. Nobody is named: the advice keeps how
// many people and their money. Read only, no model is asked here. Excludes who may ask (routes/telegram-report.ts).
import type { Env } from "../env";
import { getLateMinutes } from "../domain/late-order-settings";
import { orderTimes } from "../domain/late-lost-times";
import type { AdviceAnswer } from "../domain/order-advice";
import { cardsNearGift, stampCardOn, stampDays } from "../domain/loyalty-report";
import { dayIn, hourIn, orderBook } from "../domain/order-book";
import { oldestKeptDay, pricesOf, shiftDay, type SavedOrder } from "../domain/order-records";
import { keptOrders } from "../domain/order-sales";
import { readPageAdvice } from "../domain/page-advice";
import { REPORT_DAYS, type DayTotals, type NextDay, type ReportIdea, type ReportPageAnswer, type StampCard } from "../domain/report-page";
import { returningCustomers } from "../domain/returning-customers";
import { endingTomorrow } from "./ending-soon";
import type { BotPerson } from "./links";
import { readIdeas } from "./report-ideas-store";
import { quietHours, quietHoursIn, readPageSales, weekBefore, type Totals } from "./report-numbers";
import { soldOutTwoDays } from "./sold-out-days";

/** The advice with nobody in it, still in the shape the app's suggestions take: a regular who stopped keeps only what they
 *  paid a month, people who ordered once are a number, and the orders never confirmed are not listed. */
export function withoutPeople(advice: AdviceAnswer): AdviceAnswer {
  return { ...advice, waiting: { ...advice.waiting, list: [] },
    stopped: advice.stopped.map(({ monthly }) => ({ name: "", phone: "", orders: 0, lastDay: "", monthly })),
    once: { ...advice.once, list: [] } };
}
const short = ({ orders, money }: Totals): DayTotals => ({ orders, money });

/** A part the report can do without: when its read fails the rest still shows. */
async function part<T>(name: string, read: () => Promise<T>, without: T): Promise<T> {
  try { return await read(); } catch { console.error(JSON.stringify({ code: "report_part_not_read", part: name })); return without; }
}

/** The orders guests asked for on `day` that nobody has started on, waiting or confirmed. */
async function bookedOn(env: Env, pageId: string, day: string, timeZone: string, now: Date): Promise<NextDay["booked"]> {
  const orders = (await orderBook(env, pageId).booked(now.getTime())).orders.filter((order) => order.started === undefined && order.readyAt === undefined && dayIn(order.due, timeZone) === day);
  if (!orders.length) return null;
  const money: DayTotals["money"] = {};
  for (const { sale } of orders) { const prices = pricesOf(sale); if (prices) money[prices.currency] = (money[prices.currency] ?? 0) + prices.total; }
  return { orders: orders.length, money, first: hourIn(Math.min(...orders.map((order) => order.due)), timeZone) };
}

/** The night's ideas of the days shown. A day with none is left out, and so is an idea about an item guests do not see any more. */
async function ideasOn(env: Env, pageId: string, days: readonly string[], shown: ReadonlySet<string>): Promise<Pick<ReportPageAnswer, "ideas">> {
  const real = ({ action }: ReportIdea) => action.kind === "offer" ? action.items.every((id) => shown.has(id)) : action.kind !== "item" || shown.has(action.id);
  const kept = await readIdeas(env.LOOKUP_CACHE, pageId), found = days.flatMap((day) => { const ideas = (kept[day] ?? []).filter(real); return ideas.length ? [[day, ideas] as const] : []; });
  return found.length ? { ideas: Object.fromEntries(found) } : {};
}

/** The stamp card: on or not, its days, and the cards one stamp from a gift. Undefined when it is not known whether it is on. */
async function stampsOf(env: Env, { businessId, pageId }: BotPerson, since: string): Promise<StampCard | undefined> {
  const [on, days, near] = await Promise.all([part("stamp_card", () => stampCardOn(env.DB, businessId), null), part("stamp_days", () => stampDays(env.DB, businessId, pageId, since), null),
    part("stamps_near", () => cardsNearGift(env.DB, businessId), null)]);
  if (on === null) return undefined;
  return on ? { on, ...(days ? { days } : {}), ...(near === null ? {} : { near }) } : { on };
}

/** Null for a page that takes no orders. The caller has checked the person, the plan and the permission. */
export async function readReportPage(env: Env, person: BotPerson, now: Date): Promise<ReportPageAnswer | null> {
  const { pageId, businessId } = person, timeZone = person.timeZone || "Africa/Cairo", dayOf = (at: number) => dayIn(at, timeZone);
  // one look at the order book serves every read
  let rows: Promise<SavedOrder[]> | undefined;
  const once = { history: () => rows ??= orderBook(env, pageId).history() };
  const read = await readPageSales(env.DB, () => once, person, now);
  if (!read) return null;
  const { today, hour, since, days: salesDays, menu, cafe } = read;
  const days = Array.from({ length: REPORT_DAYS }, (_, index) => shiftDay(today, index + 1 - REPORT_DAYS));
  const coming = hour < 12 ? today : shiftDay(today, 1), shown = new Set(menu.filter(([, , , hidden]) => !hidden).map(([id]) => id)), marks = new Map<string, Promise<Set<string>>>();
  const gone = (day: string) => part("sold_out", async () => [...await soldOutTwoDays(env, pageId, day, timeZone, now, marks)].filter((id) => shown.has(id)), []);
  const [kept, minutes, booked, ending, ideas, stamps, ...soldOut] = await Promise.all([keptOrders(env.DB, once, pageId, oldestKeptDay(today), dayOf, today), getLateMinutes(env.DB, businessId),
    part("booked", () => bookedOn(env, pageId, coming, timeZone, now), null), part("ending", () => endingTomorrow(env.DB, pageId, timeZone, now, coming), []), part("ideas", () => ideasOn(env, pageId, days, shown), {}), stampsOf(env, person, shiftDay(today, -29)), gone(today), gone(shiftDay(today, -1))]);
  const advice = withoutPeople(await readPageAdvice(env.DB, once, pageId, { now: now.getTime(), kept }));
  const week = (day: string) => { const found = weekBefore(read, day); return found && { now: short(found.now), was: short(found.was), hour: found.hour }; };
  // counts of returning customers come with the plan that has regular customers and the lists of past guests, and so does the stamp card
  const customers = advice.locked ? undefined : { counts: returningCustomers(kept, { today, days, ordered: salesDays.filter((day) => day.confirmed > 0).map((day) => day.day) }), ...(stamps ? { stamps } : {}) };
  return { businessId, pageId, cafe, sales: { today, hour, since, days: salesDays, menu }, advice,
    times: { minutes, days: orderTimes(kept, { today, minutes, hourOf: (at) => hourIn(at, timeZone) }) },
    quiet: { days: Object.fromEntries(days.map((day) => [day, quietHoursIn(read, day, day)])), "7": quietHours(read, "7"), "30": quietHours(read, "30") },
    week: Object.fromEntries(days.map((day) => [day, week(day)])),
    next: { day: coming, booked, ending: ending.map(({ kind, en, name }) => ({ kind: kind === "menu" ? "menu" : "offer", en, ar: name })) },
    soldOut: { [today]: soldOut[0], [shiftDay(today, -1)]: soldOut[1] }, ...ideas, ...(customers ? { customers } : {}),
    ...(advice.failed ? { failed: advice.failed } : {}) };
}
