// Owns answering a question about the numbers and offers: the Sales page's permission (page:edit) checked before any
// figure is read, the reply written from fixed words (texts.ts reportText) and the figures code worked out
// (report-numbers.ts, report-offers.ts), and the buttons. No model sees a figure or a reply, names in a reply are plain
// data, and nothing here changes any data. Excludes understanding the question (report-ask.ts).
import type { OrderDeal } from "../domain/order-deals";
import type { Money } from "../domain/order-day-summary";
import { dayIn } from "../domain/order-book";
import type { ActionContext } from "./actions";
import { botMay } from "./links";
import type { DecisionModel } from "./models";
import { botText, reportText as words } from "./texts";
import type { TelegramButton } from "./telegram-api";
import { CHOICES, PERIODS, askReportModel, askedReport, looksLikeReport, readPeriod, reportData, wantsSuggestion, type Asked, type Period, type Report } from "./report-ask";
import { before, busyHours, change, notSold, periodDays, periodRange, quietHours, readPageSales, soldItems, totals, usedOffers, type Orders, type PageSales } from "./report-numbers";
import { readRunningOffers, type RunningOffers } from "./report-offers";

export interface ReportDeps { decision: DecisionModel; orders: Orders }

const TOP = 5;
const LISTED = 10;

/** A name as data: one line, no control or direction characters, not too long. */
const name = (value: string) => value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
const dayMonth = (day: string) => `${Number(day.slice(8, 10))}/${Number(day.slice(5, 7))}`;
/** Money in each currency, the larger first. */
const amounts = (money: Money) => Object.entries(money).sort((a, b) => b[1] - a[1]).map(([currency, minor]) => words.money(minor, currency)).join(" + ");
const listed = (lines: string[], limit = LISTED) => lines.length > limit ? [...lines.slice(0, limit), words.more(lines.length - limit)] : lines;

const button = (label: string, asked: Asked): TelegramButton => ({ text: label, callbackData: reportData(asked) });
const rows = (buttons: TelegramButton[], perRow: number) => Array.from({ length: Math.ceil(buttons.length / perRow) }, (_, row) => buttons.slice(row * perRow, (row + 1) * perRow));
const periodButtons = (report: Report, except?: Period) => PERIODS.filter((period) => period !== except).map((period) => button(words.periods[period], { report, period }));
const reportButtons = (reports: readonly Report[], period: Period) => rows(reports.map((report) => button(words.reports[report], { report, period })), 2);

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

function salesBody(sales: PageSales, report: "sales" | "profit", period: Period, when: string): string {
  const sum = totals(periodDays(sales, period), sales.today);
  const lines: string[] = [words.sales(when), sum.orders ? [words.confirmed(sum.orders), amounts(sum.money)].filter(Boolean).join(" · ") : words.noOrders(when)];
  for (const key of ["unpriced", "cancelled", "waiting", "unanswered", "fake"] as const) if (sum[key]) lines.push(words[key](sum[key]));
  const earlier = before(sales, period);
  if (earlier && period !== "today") {
    const percent = change(sum.money, earlier.money);
    lines.push(`${words.before[period]}: ${earlier.orders ? [words.orders(earlier.orders), amounts(earlier.money)].filter(Boolean).join("، ") : words.orders(0)}`);
    if (percent !== null) lines.push(words.changed(percent));
  }
  if (report === "profit") lines.push(words.notProfit);
  return lines.join("\n");
}

/** Hours in a row as one range; a late café's last and first hours of the day join. */
function ranges(hours: number[]): string[] {
  if (hours.length === 24) return [words.allDay];
  const groups: Array<[number, number]> = [];
  for (const hour of hours) {
    const last = groups.at(-1);
    if (last && last[1] === hour) last[1] = hour + 1; else groups.push([hour, hour + 1]);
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
    const currency = sales.days.flatMap((day) => Object.keys(day.sales?.total ?? {}))[0] ?? "EGP";
    lines.push(words.meals, ...meals.slice(0, TOP).map((meal) => `• ${name(meal.name)}: ${words.mealSold(meal.quantity, words.money(meal.minor, currency))}`));
  }
  lines.push(words.itemOffersNotCounted);
  return lines.join("\n");
}

function offersNow(offers: RunningOffers): string {
  const money = (minor: number) => words.money(minor, offers.currency);
  const until = (at: string) => words.until(dayMonth(dayIn(Date.parse(at), offers.timeZone)));
  const parts = [
    [words.onOrder, offers.checkout.map((deal) => dealLine(deal, money))],
    [words.onItems, offers.items.map((item) => `${name(item.name)}: ${item.afterMinor !== undefined ? words.priceNow(money(item.afterMinor), item.beforeMinor === undefined ? undefined : money(item.beforeMinor))
      : item.percent !== undefined ? words.percentOff(item.percent) : words.amountOff(money(item.offMinor ?? 0))} (${until(item.endsAtUtc)})`)],
    [words.meals, offers.meals.map((meal) => `${name(meal.name)}: ${words.priceNow(money(meal.priceMinor), meal.beforeMinor === undefined ? undefined : money(meal.beforeMinor))} (${until(meal.endsAtUtc)})`)],
  ] as const;
  const lines = parts.flatMap(([title, list]) => list.length ? [title, ...listed(list.map((line) => `• ${line}`))] : []);
  return lines.length ? [words.offersNow, ...lines].join("\n") : words.noOffersNow;
}

function dealLine(deal: OrderDeal, money: (minor: number) => string): string {
  const what = deal.kind === "free_delivery" ? words.freeDelivery : deal.kind === "buy_get" ? words.buyGet(deal.buy ?? 0, deal.get ?? 0, deal.pct)
    : words.orderOff(deal.pct ? words.percentOff(deal.pct) : words.amountOff(money(deal.amountMinor ?? 0)));
  const conditions = [
    ...(deal.minSubtotalMinor ? [words.minimum(money(deal.minSubtotalMinor))] : []),
    ...(deal.hours ? [words.hoursOf(deal.hours[0], deal.hours[1])] : []),
    ...(deal.modes && deal.kind !== "free_delivery" ? [deal.modes.map((mode) => words.modes[mode]).join(" و")] : []),
    ...(deal.to ? [words.until(dayMonth(deal.to))] : []),
  ];
  const own = deal.i18n?.ar?.name ?? deal.name;
  return `${own ? `${name(own)}: ` : ""}${what}${conditions.length ? ` (${conditions.join("، ")})` : ""}`;
}

/** L0: a message that is one known question is answered with no model. False when it is anything else. */
export async function answerQuestion(deps: ReportDeps, ctx: ActionContext, text: string): Promise<boolean> {
  const asked = askedReport(text);
  if (asked) await sendReport(deps, ctx, asked);
  return asked !== null;
}

/** The intent call said the message asks for numbers: the decision model picks from closed lists, buttons when unsure. */
export async function answerByModel(deps: ReportDeps, ctx: ActionContext, text: string, namesItem: boolean): Promise<void> {
  const asked = await askReportModel(deps.decision, text, namesItem);
  if (asked.kind === "report") return sendReport(deps, ctx, asked);
  if (asked.kind === "suggestion") return send(ctx, botText.notInBotYet);
  if (asked.kind === "which_report") return offerReports(ctx, words.whichReport, asked.reports, asked.period);
  if (asked.kind === "which_period") return send(ctx, asked.other ? words.otherPeriod : words.whichPeriod, rows(periodButtons(asked.report), 2));
  return asked.what === "one_item" ? offerReports(ctx, words.oneItem, ["items", "sales"]) : offerReports(ctx, words.notCovered);
}

/** With no model, or a press of the "numbers" intent button: a wish for a new offer is still the app's; words of a numbers
 *  question get the report buttons. False when it is neither. */
export async function answerWithoutModel(ctx: ActionContext, text: string): Promise<boolean> {
  if (wantsSuggestion(text)) await send(ctx, botText.notInBotYet);
  else if (looksLikeReport(text)) await offerReports(ctx, words.whichReport, CHOICES, named(text));
  else return false;
  return true;
}

const named = (text: string): Period => {
  const period = readPeriod(text).period;
  return period && period !== "several" ? period : "today";
};
