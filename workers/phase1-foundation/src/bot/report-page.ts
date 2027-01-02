// Owns what the report page inside Telegram is given for one café day. `sales` is the Sales page's own answer
// (routes/owner-order-history.ts), so the owner app's summaries, charts and "What to do" take it as it is; beside it only what
// those cannot work out: the same weekday a week before, hours with no order by the opening hours, late orders, the advice.
// Nobody is named: the advice keeps how many people and their money. Read only, no model. Excludes who may ask
// (routes/telegram-report.ts).
import type { Env } from "../env";
import { orderBook } from "../domain/order-book";
import type { AdviceAnswer } from "../domain/order-advice";
import { readLateOrders, type LateOrders } from "../domain/order-late";
import { oldestKeptDay, shiftDay, type SavedOrder } from "../domain/order-records";
import { readPageAdvice } from "../domain/page-advice";
import type { BotPerson } from "./links";
import { busyHours, change, quietHoursIn, readPageSales, weekBefore, type PageSales, type Totals } from "./report-numbers";

/** A real date: 31 February is not one. */
const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`)) && shiftDay(text, 0) === text;

export type ReportPage = {
  day: string;
  sales: Omit<PageSales, "hours">;
  /** Null when the two days cannot be compared fairly. Of today, both are counted up to `hour`. `change`: the money's, in %. */
  week: { now: Totals; was: Totals; hour: number | null; change: number | null } | null;
  /** `busy`: the hours with most confirmed orders; the rest as quietHours tells it. */
  hours: { busy: ReturnType<typeof busyHours> } & ReturnType<typeof quietHoursIn>;
  /** Null when the day's full orders cannot be read. */
  late: LateOrders | null;
  advice: AdviceAnswer;
};

/** The advice with nobody in it, still in the shape the app's suggestions take: a regular who stopped keeps only what they
 *  paid a month, people who ordered once are a number, and the orders never confirmed are not listed. */
export function withoutPeople(advice: AdviceAnswer): AdviceAnswer {
  return { ...advice, waiting: { ...advice.waiting, list: [] },
    stopped: advice.stopped.map(({ monthly }) => ({ name: "", phone: "", orders: 0, lastDay: "", monthly })),
    once: { ...advice.once, list: [] } };
}

/** The day the last daily report covered; yesterday when there was none in the past week. */
async function reportDay(env: Env, businessId: string, today: string): Promise<string> {
  const last = await env.DB.prepare("SELECT last_day FROM telegram_notices WHERE business_id=? AND kind='daily_report'").bind(businessId).first<string | null>("last_day");
  return last && last <= today && last >= shiftDay(today, -7) ? last : shiftDay(today, -1);
}

/** Null for a day that is not one, is not kept any more or has not come, and for a page that takes no orders. */
export async function readReportPage(env: Env, person: BotPerson, asked: string | undefined, now: Date): Promise<ReportPage | null> {
  if (asked !== undefined && !isDay(asked)) return null;
  const book = orderBook(env, person.pageId);
  // one look at the order book serves the three reads
  let rows: Promise<SavedOrder[]> | undefined;
  const once = { history: () => rows ??= book.history() };
  const read = await readPageSales(env.DB, () => once, person, now);
  if (!read) return null;
  const { hours: opening, ...sales } = read, { today } = sales;
  const day = asked ?? await reportDay(env, person.businessId, today);
  if (day > today || day < oldestKeptDay(today)) return null;
  const [late, advice] = await Promise.all([readLateOrders(env.DB, once, person.pageId, { day, timeZone: person.timeZone || "Africa/Cairo" }),
    readPageAdvice(env.DB, once, person.pageId)]);
  const days = sales.days.filter((entry) => entry.day === day), week = weekBefore(read, day);
  return { day, sales, week: week && { ...week, change: change(week.now.money, week.was.money) },
    hours: { busy: busyHours(days), ...quietHoursIn({ ...sales, hours: opening }, day, day) },
    // no orders at all that day is a known nought; totals with no full orders behind them are not
    late: late ?? (days[0]?.orders ? null : { orders: 0, confirmed: 0, byHour: new Array<number>(24).fill(0) }), advice: withoutPeople(advice) };
}
