// Owns building what the report page inside Telegram shows (domain/report-page.ts) from the reads and sums that exist: the
// Sales page's own answer, the bot's sums (report-numbers.ts), the advice (domain/page-advice.ts) and the late and lost orders
// (domain/late-lost-times.ts). The order book is read once and so are the full orders. Nobody is named: the advice keeps how
// many people and their money. Read only, no model. Excludes who may ask (routes/telegram-report.ts).
import type { Env } from "../env";
import { getLateMinutes } from "../domain/late-order-settings";
import { orderTimes } from "../domain/late-lost-times";
import type { AdviceAnswer } from "../domain/order-advice";
import { dayIn, hourIn, orderBook } from "../domain/order-book";
import { oldestKeptDay, shiftDay, type SavedOrder } from "../domain/order-records";
import { keptOrders } from "../domain/order-sales";
import { readPageAdvice } from "../domain/page-advice";
import { REPORT_DAYS, type DayTotals, type ReportPageAnswer } from "../domain/report-page";
import type { BotPerson } from "./links";
import { quietHours, quietHoursIn, readPageSales, weekBefore, type Totals } from "./report-numbers";

/** The advice with nobody in it, still in the shape the app's suggestions take: a regular who stopped keeps only what they
 *  paid a month, people who ordered once are a number, and the orders never confirmed are not listed. */
export function withoutPeople(advice: AdviceAnswer): AdviceAnswer {
  return { ...advice, waiting: { ...advice.waiting, list: [] },
    stopped: advice.stopped.map(({ monthly }) => ({ name: "", phone: "", orders: 0, lastDay: "", monthly })),
    once: { ...advice.once, list: [] } };
}
const short = ({ orders, money }: Totals): DayTotals => ({ orders, money });

/** Null for a page that takes no orders. The caller has checked the person, the plan and the permission. */
export async function readReportPage(env: Env, person: BotPerson, now: Date): Promise<ReportPageAnswer | null> {
  const { pageId, businessId } = person, timeZone = person.timeZone || "Africa/Cairo", dayOf = (at: number) => dayIn(at, timeZone);
  // one look at the order book serves every read
  let rows: Promise<SavedOrder[]> | undefined;
  const once = { history: () => rows ??= orderBook(env, pageId).history() };
  const read = await readPageSales(env.DB, () => once, person, now);
  if (!read) return null;
  const { today, hour, since, days: salesDays, menu, cafe } = read;
  const [kept, minutes] = await Promise.all([keptOrders(env.DB, once, pageId, oldestKeptDay(today), dayOf, today), getLateMinutes(env.DB, businessId)]);
  const advice = withoutPeople(await readPageAdvice(env.DB, once, pageId, { now: now.getTime(), kept }));
  const days = Array.from({ length: REPORT_DAYS }, (_, index) => shiftDay(today, index + 1 - REPORT_DAYS));
  const week = (day: string) => { const found = weekBefore(read, day); return found && { now: short(found.now), was: short(found.was), hour: found.hour }; };
  return { businessId, pageId, cafe, sales: { today, hour, since, days: salesDays, menu }, advice,
    times: { minutes, days: orderTimes(kept, { today, minutes, hourOf: (at) => hourIn(at, timeZone) }) },
    quiet: { days: Object.fromEntries(days.map((day) => [day, quietHoursIn(read, day, day)])), "7": quietHours(read, "7"), "30": quietHours(read, "30") },
    week: Object.fromEntries(days.map((day) => [day, week(day)])),
    ...(advice.failed ? { failed: advice.failed } : {}) };
}
