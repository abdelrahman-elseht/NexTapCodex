// Owns the daily report: which café day it covers, the message, and the once-a-minute run that sends the due ones, each once.
// The figures are the Sales page's (report-numbers.ts) and no model is used. The link, the plan and the Sales page's
// permission are checked before any figure is read. Excludes due times and settings (notices.ts).
import type { Env } from "../env";
import { shiftDay, weekdayOf } from "../domain/cafe-day";
import { planHasProFeature } from "../domain/entitlements";
import { dayIn, hourIn, orderBook } from "../domain/order-book";
import { dailyText } from "./daily-report-texts";
import { botMay, findBotPerson } from "./links";
import { claimNotice, dueNotices, retryNotice, type DueNotice } from "./notices";
import { dayMonth, plainName } from "./offer-words";
import type { Period, Report } from "./report-ask";
import { change, notSold, readPageSales, soldItems, totals, weekBefore, type PageSales } from "./report-numbers";
import { earlierLines, reportButtons, sumLines } from "./report-replies";
import { soldOutTwoDays } from "./sold-out-days";
import { TelegramRefusedError, type TelegramButton, type TelegramClient } from "./telegram-api";
import { reportText as words } from "./texts";

export const REPORTS_PER_RUN = 20;
export const TOO_LATE_MS = 6 * 60 * 60_000;
const SEND_TIMEOUT_MS = 20_000;
const TOP = 3;
const NAMED = 5;

/** Before noon the day that ended, from noon on the day it is. A later try keeps the day of the first. */
export function coveredDay(notice: Pick<DueNotice, "dueAt" | "timeZone" | "attempts" | "lastDay">): string {
  if (notice.attempts && notice.lastDay) return notice.lastDay;
  const due = Date.parse(notice.dueAt), date = dayIn(due, notice.timeZone);
  return hourIn(due, notice.timeZone) < 12 ? shiftDay(date, -1) : date;
}

const few = (names: string[]) => names.slice(0, NAMED).map(plainName).join("، ") + (names.length > NAMED ? ` ${words.more(names.length - NAMED)}` : "");

/** The message about one café day. `soldOut`: ids of the items sold out that day and the day before. */
export function dailyReport(sales: PageSales, day: string, soldOut: ReadonlySet<string>): { text: string; buttons: TelegramButton[][] } {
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
  return { text: lines.join("\n"), buttons: reportButtons(reports, period) };
}

/** What to send and where; null when this person or page gets no report. */
async function prepare(env: Env, notice: DueNotice, day: string, now: Date) {
  const found = await findBotPerson(env.DB, notice.userId!);
  if (found.status !== "active" || found.person.businessId !== notice.businessId) return null;
  const { person } = found;
  const plan = await env.DB.prepare("SELECT plan_tier,plan_pro FROM businesses WHERE id=?").bind(person.businessId).first<{ plan_tier: string | null; plan_pro: number }>();
  if (!planHasProFeature(plan?.plan_tier, plan?.plan_pro ?? 0, "telegramBot") || !await botMay(env.DB, person, "page:edit")) return null;
  const sales = await readPageSales(env.DB, (pageId) => orderBook(env, pageId), person, now);
  if (!sales) return null;
  return { chatId: person.chatId, ...dailyReport(sales, day, await soldOutTwoDays(env, person.pageId, day, notice.timeZone, now)) };
}

/** A send with no answer in time counts as unknown, and the other cafés do not wait for it. */
async function inTime(send: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([send, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("telegram_send_timeout")), SEND_TIMEOUT_MS); })]);
  } finally { clearTimeout(timer); }
}

const failed = (reason: string, businessId: string) => console.error(JSON.stringify({ code: "daily_report_failed", reason, businessId }));

/** True when the report was sent. */
async function sendOne(env: Env, notice: DueNotice, now: Date, telegram: TelegramClient): Promise<boolean> {
  const late = now.getTime() - Date.parse(notice.dueAt) > TOO_LATE_MS, day = coveredDay(notice);
  const { mine, next } = await claimNotice(env.DB, notice, late || notice.userId === null ? null : day, now);
  if (!mine || late || notice.userId === null) return false;
  let message: Awaited<ReturnType<typeof prepare>>;
  try { message = await prepare(env, notice, day, now); } catch {
    failed("not_read", notice.businessId);
    await retryNotice(env.DB, notice, next, now);
    return false;
  }
  if (!message) return false;
  try { await inTime(telegram.sendMessage(message.chatId, message.text, message.buttons)); } catch (error) {
    // only a clear no is tried again: after anything else it may have arrived
    const refused = error instanceof TelegramRefusedError;
    failed(refused ? "refused" : "unknown", notice.businessId);
    if (refused) await retryNotice(env.DB, notice, next, now);
    return false;
  }
  return true;
}

/** The once-a-minute cron: the due reports, oldest first, one after another. One query when nothing is due. */
export async function runDueReports(env: Env, now: Date, telegram: TelegramClient): Promise<number> {
  let sent = 0;
  for (const notice of await dueNotices(env.DB, "daily_report", now, REPORTS_PER_RUN)) {
    try { if (await sendOne(env, notice, now, telegram)) sent += 1; } catch { failed("run", notice.businessId); }
  }
  return sent;
}
