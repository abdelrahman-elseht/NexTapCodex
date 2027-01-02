// Owns answering a question about the numbers and offers: the Sales page's permission (page:edit) checked before any
// figure is read, the reply written from fixed words (texts.ts reportText) and the figures code worked out
// (report-numbers.ts, report-offers.ts), and the buttons. No model sees a figure or a reply, names in a reply are plain
// data, and nothing here changes any data. Excludes understanding the question (report-ask.ts).
import type { Money } from "../domain/order-day-summary";
import { dayIn } from "../domain/order-book";
import type { ActionContext } from "./chat";
import { botMay } from "./links";
import type { DecisionModel } from "./models";
import { botText, reportText as words } from "./texts";
import type { TelegramButton } from "./telegram-api";
import { CHOICES, PERIODS, askReportModel, askedReport, asksAboutOffers, looksLikeReport, readPeriod, reportData, wantsSuggestion, type Asked, type ModelAsk, type Period, type Report } from "./report-ask";
import { before, busyHours, change, notSold, periodDays, periodRange, quietHours, readPageSales, soldItems, totals, usedOffers, type Orders, type PageSales, type Totals } from "./report-numbers";
import { showIdeas } from "./offer-ideas-chat";
import type { Awaiting, SessionState } from "./session";
import { dayMonth, dealLine, plainName as name } from "./offer-words";
import { reportRow } from "./report-link";
import { readRunningOffers, type RunningOffers } from "./report-offers";

/** `reportOrigin`: where the report page opens (report-link.ts); no button without it. */
export interface ReportDeps { decision: DecisionModel; orders: Orders; reportOrigin?: string | null }

const TOP = 5;
const LISTED = 10;

/** Money in each currency, the larger first. */
const amounts = (money: Money) => Object.entries(money).sort((a, b) => b[1] - a[1]).map(([currency, minor]) => words.money(minor, currency)).join(" + ");
const listed = (lines: string[], limit = LISTED) => lines.length > limit ? [...lines.slice(0, limit), words.more(lines.length - limit)] : lines;

const button = (label: string, asked: Asked): TelegramButton => ({ text: label, callbackData: reportData(asked) });
const rows = (buttons: TelegramButton[], perRow: number) => Array.from({ length: Math.ceil(buttons.length / perRow) }, (_, row) => buttons.slice(row * perRow, (row + 1) * perRow));
const periodButtons = (report: Report, except?: Period) => PERIODS.filter((period) => period !== except).map((period) => button(words.periods[period], { report, period }));
export const reportButtons = (reports: readonly Report[], period: Period) => rows(reports.map((report) => button(words.reports[report], { report, period })), 2);

const send = (ctx: ActionContext, text: string, buttons?: TelegramButton[][]) => ctx.telegram.sendMessage(ctx.person.chatId, text, buttons);

/** Buttons for the reports, with no figure. */
export const offerReports = (ctx: ActionContext, text = words.whichReport as string, reports: readonly Report[] = CHOICES, period: Period = "today") =>
  send(ctx, text, reportButtons(reports, period));

/** One question answered with figures, for the linked person's own page only. */
export async function sendReport(deps: ReportDeps, ctx: ActionContext, asked: Asked): Promise<void> {
  if (!await botMay(ctx.db, ctx.person, "page:edit")) return void await send(ctx, botText.notAllowed);
  const { report, period } = asked;
  if (report === "offers") {
    const offers = await readRunningOffers(ctx.db, ctx.person, ctx.now);
    return void await send(ctx, offersNow(offers), [[button(words.reports.best, { report: "best", period: "7" })]]);
  }
  const sales = await readPageSales(ctx.db, deps.orders, ctx.person, ctx.now);
  if (!sales) return void await send(ctx, words.notOperating);
  const buttons = rows(periodButtons(report, period), 3);
  if (report === "best") buttons.push([button(words.reports.offers, { report: "offers", period: "today" })]);
  if ((report === "sales" || report === "profit") && totals(periodDays(sales, period), sales.today).orders) {
    buttons.unshift(...reportRow(deps.reportOrigin, period === "7" || period === "30" ? { range: period } : { day: periodRange(sales.today, period)[0] }));
  }
  await send(ctx, body(sales, report, period), buttons);
}

/** "النهارده لحد دلوقتي", or the period with its dates. */
function whenOf(today: string, period: Period): string {
  if (period === "today") return words.soFar;
  const [from, to] = periodRange(today, period);
  return `${words.periods[period]} (${from === to ? dayMonth(from) : words.range(dayMonth(from), dayMonth(to))})`;
}

function body(sales: PageSales, report: Exclude<Report, "offers">, period: Period): string {
  const when = whenOf(sales.today, period), days = periodDays(sales, period), sum = totals(days, sales.today);
  if (report === "sales" || report === "profit") return salesBody(sales, report, period, when);
  if (report === "best") return bestBody(sales, period, when);
  if (report === "quiet") {
    const { by, open, quiet } = quietHours(sales, period);
    if (!open) return by === "hours" ? words.noOpenHours(when) : words.noOrders(when);
    if (!quiet.length) return words.noQuiet(when);
    return [by === "hours" ? words.quiet(when) : words.quietByOrders(when), ...ranges(quiet).map((range) => `• ${range}`)].join("\n");
  }
  if (report === "unsold" && !sales.menu.some((item) => !item[3])) return words.noMenu;
  if (!sum.orders) return words.noOrders(when);
  if (report === "items") {
    return [words.items(when), ...soldItems(days, sales, TOP).map((item, index) => `${index + 1}. ${name(item.ar)}: ${item.quantity}`)].join("\n");
  }
  if (report === "unsold") {
    const missed = notSold(days, sales);
    return missed.length ? [words.unsold(when, missed.length), ...listed(missed.map((item) => `• ${name(item)}`))].join("\n") : words.allSold(when);
  }
  return [words.hours(when), ...busyHours(days).map(({ hour, orders }) => `• ${words.hour(hour)}: ${words.orders(orders)}`)].join("\n");
}

/** Confirmed orders and their money, then what else there was. */
export const sumLines = (sum: Totals, when: string): string[] => [
  sum.orders ? [words.confirmed(sum.orders), amounts(sum.money)].filter(Boolean).join(" · ") : words.noOrders(when),
  ...(["unpriced", "cancelled", "waiting", "unanswered", "fake"] as const).filter((key) => sum[key]).map((key) => words[key](sum[key]))];

/** An earlier period's orders and money, and the change since in percent when there is one. */
export const earlierLines = (label: string, earlier: Totals, percent: number | null): string[] => [
  `${label}: ${earlier.orders ? [words.orders(earlier.orders), amounts(earlier.money)].filter(Boolean).join("، ") : words.orders(0)}`,
  ...(percent === null ? [] : [words.changed(percent)])];

function salesBody(sales: PageSales, report: "sales" | "profit", period: Period, when: string): string {
  const sum = totals(periodDays(sales, period), sales.today);
  const lines: string[] = [words.sales(when), ...sumLines(sum, when)];
  const earlier = before(sales, period);
  if (earlier && period !== "today") lines.push(...earlierLines(words.before[period], earlier, change(sum.money, earlier.money)));
  if (report === "profit") lines.push(words.notProfit);
  return lines.join("\n");
}

/** Hours in a row as one range; a late café's last and first hours of the day join. */
function ranges(hours: number[]): string[] {
  if (hours.length === 24) return [words.allDay];
  const groups: Array<[number, number]> = [];
  for (const hour of hours) {
    const last = groups.at(-1);
    if (last && last[1] % 24 === hour) last[1] += 1; else groups.push([hour, hour + 1]);
  }
  if (groups.length > 1 && groups[0]![0] === 0 && groups.at(-1)![1] === 24) groups.at(-1)![1] = 24 + groups.shift()![1];
  return groups.map(([from, to]) => words.span(from, to % 24));
}

function bestBody(sales: PageSales, period: Period, when: string): string {
  const { offers, meals } = usedOffers(periodDays(sales, period), sales);
  if (!offers.length && !meals.length) return [words.noUse(when), words.itemOffersNotCounted].join("\n");
  const lines: string[] = [words.used(when), ...offers.slice(0, TOP).map((offer, index) => {
    // the discount has no currency of its own: said only when the offer's orders are all in one
    const [currency, more] = Object.keys(offer.money);
    const parts = [words.offerUse(offer.orders), ...(currency ? [words.offerOrders(amounts(offer.money))] : []),
      ...(currency && !more && offer.offMinor > 0 ? [words.offerOff(words.money(offer.offMinor, currency))] : [])];
    return `${index + 1}. ${name(offer.name)}: ${parts.join("، ")}`;
  })];
  if (meals.length) {
    lines.push(words.meals, ...meals.flatMap((list) => list.slice(0, TOP))
      .map((meal) => `• ${name(meal.name)}: ${words.mealSold(meal.quantity, words.money(meal.minor, meal.currency))}`));
  }
  lines.push(words.itemOffersNotCounted);
  return lines.join("\n");
}

function offersNow(offers: RunningOffers): string {
  const money = (minor: number) => words.money(minor, offers.currency);
  const until = (at: string) => words.until(dayMonth(dayIn(Date.parse(at), offers.timeZone)));
  const parts = [
    [words.onOrder, offers.checkout.map((deal) => dealLine(deal, money, deal.buy === 0 ? offers.names : undefined))],
    [words.onItems, offers.items.map((item) => `${name(item.name)}: ${item.afterMinor !== undefined ? words.priceNow(money(item.afterMinor), item.beforeMinor === undefined ? undefined : money(item.beforeMinor))
      : item.percent !== undefined ? words.percentOff(item.percent) : words.amountOff(money(item.offMinor ?? 0))} (${until(item.endsAtUtc)})`)],
    [words.meals, offers.meals.map((meal) => `${name(meal.name)}: ${words.priceNow(money(meal.priceMinor), meal.beforeMinor === undefined ? undefined : money(meal.beforeMinor))} (${until(meal.endsAtUtc)})`)],
  ] as const;
  const lines = parts.flatMap(([title, list]) => list.length ? [title, ...listed(list.map((line) => `• ${line}`))] : []);
  return lines.length ? [words.offersNow, ...lines].join("\n") : words.noOffersNow;
}

/** What is awaited from a request that stays open beside a question about the offers; the others take free words, which may be one. */
const BESIDE: ReadonlySet<Awaiting> = new Set(["confirm", "choice", "offer"]);
/** L0: a message that is one known question is answered with no model. False when it is anything else. */
export async function answerQuestion(deps: ReportDeps, ctx: ActionContext, text: string, awaiting?: Awaiting): Promise<boolean> {
  const asked = askedReport(text) ?? (awaiting && BESIDE.has(awaiting) && asksAboutOffers(text) ? { report: "offers" as const, period: "today" as const } : null);
  if (asked) await sendReport(deps, ctx, asked);
  return asked !== null;
}

/** The intent call said the message asks for numbers: the decision model picks from closed lists, buttons when unsure. A wish
 *  for suggestions gets them, and only those leave a request open. */
export async function answerByModel(deps: ReportDeps, ctx: ActionContext, state: SessionState, text: string, namesItem: boolean): Promise<SessionState> {
  const asked = await askReportModel(deps.decision, text, namesItem);
  if (asked.kind === "suggestion") return showIdeas(ctx, state);
  await answerAsked(deps, ctx, asked);
  return state;
}

async function answerAsked(deps: ReportDeps, ctx: ActionContext, asked: Exclude<ModelAsk, { kind: "suggestion" }>): Promise<void> {
  if (asked.kind === "report") return sendReport(deps, ctx, asked);
  if (asked.kind === "which_report") return offerReports(ctx, words.whichReport, asked.reports, asked.period);
  if (asked.kind === "which_period") return send(ctx, asked.other ? words.otherPeriod : words.whichPeriod, rows(periodButtons(asked.report), 2));
  return asked.what === "one_item" ? offerReports(ctx, words.oneItem, ["items", "sales"]) : offerReports(ctx, words.notCovered);
}

/** With no model, or a press of the "numbers" intent button: a wish for suggestions gets them; words of a numbers question
 *  get the report buttons. Null when it is neither. */
export async function answerWithoutModel(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  if (wantsSuggestion(text)) return showIdeas(ctx, state);
  if (!looksLikeReport(text)) return null;
  await offerReports(ctx, words.whichReport, CHOICES, named(text));
  return state;
}

const named = (text: string): Period => {
  const period = readPeriod(text).period;
  return period && period !== "several" ? period : "today";
};
