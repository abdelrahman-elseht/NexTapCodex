// Owns the daily report: which café day it covers, the message, and sending a due one once (the run is notice-run.ts).
// The figures are the Sales page's (report-numbers.ts) and no model is used. The link, the plan and the Sales page's
// permission are checked before any figure is read. Excludes due times and settings (notices.ts).
import type { Env } from "../env";
import { shiftDay, weekdayOf } from "../domain/cafe-day";
import { dayIn, hourIn, orderBook } from "../domain/order-book";
import type { SavedOrder } from "../domain/order-records";
import { dailyText } from "./daily-report-texts";
import { inTime, noticePerson } from "./notice-send";
import { claimNotice, retryNotice, type DueNotice } from "./notices";
import { dayMonth, plainName } from "./offer-words";
import type { Period, Report } from "./report-ask";
import { change, notSold, readPageSales, soldItems, totals, weekBefore, type PageSales } from "./report-numbers";
import type { SentReport } from "./report-ideas";
import { reportOrigin, reportRow } from "./report-link";
import { earlierLines, reportButtons, sumLines } from "./report-replies";
import { soldOutTwoDays } from "./sold-out-days";
import { TelegramRefusedError, type TelegramButton, type TelegramClient } from "./telegram-api";
import { reportText as words } from "./texts";

export const TOO_LATE_MS = 6 * 60 * 60_000;
const TOP = 3;
const NAMED = 5;

/** Before noon the day that ended, from noon on the day it is. A later try keeps the day of the first. */
export function coveredDay(notice: Pick<DueNotice, "dueAt" | "timeZone" | "attempts" | "lastDay">): string {
  if (notice.attempts && notice.lastDay) return notice.lastDay;
  const due = Date.parse(notice.dueAt), date = dayIn(due, notice.timeZone);
  return hourIn(due, notice.timeZone) < 12 ? shiftDay(date, -1) : date;
}

const few = (names: string[]) => names.slice(0, NAMED).map(plainName).join("، ") + (names.length > NAMED ? ` ${words.more(names.length - NAMED)}` : "");

/** The message about one café day. `soldOut`: ids of the items sold out that day and the day before; `origin`: where the report page opens, no button without it. */
export function dailyReport(sales: PageSales, day: string, soldOut: ReadonlySet<string>, origin: string | null = null): { text: string; buttons: TelegramButton[][] } {
  const days = sales.days.filter((entry) => entry.day === day), sum = totals(days, sales.today);
  const name = dailyText.day(weekdayOf(day), dayMonth(day)), when = day === sales.today ? dailyText.soFar(name) : name, that = day === sales.today ? words.periods.today : dailyText.thatDay;
  const gone = sales.menu.filter(([id, , , hidden]) => !hidden && soldOut.has(id)).map(([, , ar]) => ar);
  const goneLines = gone.length ? ["", dailyText.soldOut(gone.length), few(gone)] : [];
  if (!sum.orders) return { text: [...sumLines(sum, when), ...goneLines].join("\n"), buttons: [] };
  const week = weekBefore(sales, day), missed = notSold(days, sales);
  const lines = [dailyText.title(when), ...sumLines(sum, when),
    ...(week ? earlierLines(dailyText.weekBefore(week.hour), week.was, change(week.now.money, week.was.money)) : []),
    "", words.items(that), ...soldItems(days, sales, TOP).map((item, index) => `${index + 1}. ${plainName(item.ar)}: ${item.quantity}`),
    ...(missed.length ? ["", words.unsold(that, missed.length), few(missed)] : []), ...goneLines];
  const period: Period = day === sales.today ? "today" : "yesterday", reports: Report[] = missed.length ? ["items", "unsold", "hours"] : ["items", "hours"];
  return { text: lines.join("\n"), buttons: [...reportRow(origin, { day }), ...reportButtons(reports, period)] };
}

/** What to send and where; null when this person or page gets no report. */
async function prepare(env: Env, notice: DueNotice, day: string, now: Date) {
  const person = await noticePerson(env.DB, notice.userId!, notice.businessId);
  if (!person) return null;
  let rows: SavedOrder[] = [];
  const sales = await readPageSales(env.DB, (pageId) => ({ history: async () => rows = await orderBook(env, pageId).history() }), person, now);
  if (!sales) return null;
  const soldOut = await soldOutTwoDays(env, person.pageId, day, notice.timeZone, now), made: SentReport = { person, day, sales, soldOut, rows };
  return { chatId: person.chatId, ...dailyReport(sales, day, soldOut, reportOrigin(env)), made };
}

const failed = (reason: string, businessId: string) => console.error(JSON.stringify({ code: "daily_report_failed", reason, businessId }));

/** What the sent report was made of, for the night's ideas (report-ideas.ts); null when none was sent. */
export async function sendDueReport(env: Env, notice: DueNotice, now: Date, telegram: TelegramClient): Promise<SentReport | null> {
  const late = now.getTime() - Date.parse(notice.dueAt) > TOO_LATE_MS, day = coveredDay(notice);
  const { mine, next } = await claimNotice(env.DB, notice, late || notice.userId === null ? null : day, now);
  if (!mine || late || notice.userId === null) return null;
  let message: Awaited<ReturnType<typeof prepare>>;
  try { message = await prepare(env, notice, day, now); } catch {
    failed("not_read", notice.businessId);
    await retryNotice(env.DB, notice, next, now);
    return null;
  }
  if (!message) return null;
  try { await inTime(telegram.sendMessage(message.chatId, message.text, message.buttons)); } catch (error) {
    // only a clear no is tried again: after anything else it may have arrived
    const refused = error instanceof TelegramRefusedError;
    failed(refused ? "refused" : "unknown", notice.businessId);
    if (refused) await retryNotice(env.DB, notice, next, now);
    return null;
  }
  return message.made;
}
