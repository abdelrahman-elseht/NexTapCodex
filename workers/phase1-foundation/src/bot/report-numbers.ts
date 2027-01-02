// Owns the sales figures the bot answers with, read only and from code: the Sales page's own read (domain/order-sales.ts)
// added up for one period by the Sales page's definitions (apps/owner/order-history/sales.ts; tests keep the two equal):
// money and orders, the days before, items sold and not sold, busy and quiet hours, and the offers used.
// Excludes who may ask and every word of the replies (report-replies.ts) and the offers running now (report-offers.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { BUSINESS_DAY_START_HOUR } from "../domain/catalog-sold-out";
import { localDay } from "../domain/loyalty";
import { operatingPageCondition } from "../domain/operating-pages";
import { readSales, type SalesDay } from "../domain/order-sales";
import type { OrderBookApi } from "../domain/order-book";
import { busiestHours } from "../domain/order-hours";
import { shiftDay } from "../domain/order-records";
import type { DayItem, Money } from "../domain/order-day-summary";
import { itemsNotSold, publishedMenuNames, topItems } from "../domain/plan-sales-view";
import type { Quiet } from "../domain/report-page";
import { openingParts } from "../profile-ui/site/opening-schedule";
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import type { BotPerson } from "./links";
import type { Period } from "./report-ask";

/** A page's order book: its rows hold today's orders, which the daily totals do not have yet. */
export type Orders = (pageId: string) => Pick<OrderBookApi, "history">;

type Hours = Pick<BusinessProfileViewModel, "openingHours" | "openingWeek" | "openingExceptions">;
export type CafeName = { en: string; ar: string };
export type PageSales = { today: string; hour: number; since: string | null; days: SalesDay[]; menu: ReturnType<typeof publishedMenuNames>; hours: Hours };

const parse = <T>(text: string | null, otherwise: T): T => {
  try { return text ? JSON.parse(text) as T : otherwise; } catch { return otherwise; }
};

/** A part of the page guests see, of the business_pages row `p`. */
const published = (path: string) => `(SELECT json_extract(pp.snapshot_json,'${path}') FROM page_publications pp WHERE pp.id=p.published_publication_id)`;
type HoursRow = { openingHours: string | null; openingWeek: string | null; exceptions: string | null };
const HOURS_SQL = `${published("$.profile.openingHours")} AS openingHours, ${published("$.profile.openingWeek")} AS openingWeek, ${published("$.profile.openingExceptions")} AS exceptions`;
function hoursOf(row: HoursRow): Hours {
  const week = parse<Hours["openingWeek"] | null>(row.openingWeek, null), exceptions = parse<Hours["openingExceptions"] | null>(row.exceptions, null);
  return { openingHours: parse<Hours["openingHours"]>(row.openingHours, []), ...(week ? { openingWeek: week } : {}), ...(exceptions ? { openingExceptions: exceptions } : {}) };
}
/** The café's week and special dates, as the phone reads them. */
const openOn = (hours: Hours, day: string) => openingParts({ ...hours, openingHours: hours.openingHours ?? [] } as BusinessProfileViewModel, new Date(`${day}T12:00:00Z`));

/** The café's usual week today; null when its hours cannot be read. */
export const openWeek = (sales: Pick<PageSales, "hours" | "today">) => openOn(sales.hours, sales.today).week;

/** The café's date now, and the minute its day starts on: the earliest it opens in the week, so a night past midnight still belongs to the day
 *  before; without usable hours, the start of the business day. */
export async function readCafeDay(db: D1Database, person: BotPerson, now: Date): Promise<{ today: string; opens: number; timeZone: string }> {
  const page = await db.prepare(`SELECT p.timezone AS timezone, ${HOURS_SQL} FROM business_pages p WHERE p.id=? AND p.business_id=?`).bind(person.pageId, person.businessId)
    .first<HoursRow & { timezone: string | null }>();
  const timeZone = page?.timezone || "Africa/Cairo", today = localDay(now, timeZone), week = page ? openOn(hoursOf(page), today).week : null;
  return { today, timeZone, opens: week?.length ? Math.min(...week.map(([, start]) => start)) : BUSINESS_DAY_START_HOUR * 60 };
}

/** The linked page's sales as the Sales page reads them, on the café's days; null when the page takes no orders (the main
 *  page of a business with branches), which has no Sales page either. */
export async function readPageSales(db: D1Database, orders: Orders, person: BotPerson, now: Date): Promise<(PageSales & { cafe: CafeName }) | null> {
  const page = await db.prepare(`SELECT p.timezone AS timezone, ${published("$.catalog.products")} AS products,
      ${HOURS_SQL}, ${published("$.profile.language")} AS language,
      COALESCE(${published("$.profile.businessName")}, (SELECT b.name FROM businesses b WHERE b.id=p.business_id)) AS name,
      ${published("$.profile.i18n.en.businessName")} AS nameEn, ${published("$.profile.i18n.ar.businessName")} AS nameAr,
      (SELECT MIN(d.day) FROM page_order_days d WHERE d.page_id=p.id AND d.sales_json IS NOT NULL) AS since
    FROM business_pages p WHERE p.id=? AND p.business_id=? AND ${operatingPageCondition("p")}`).bind(person.pageId, person.businessId)
    .first<HoursRow & { timezone: string | null; products: string | null; since: string | null; language: string | null; name: string | null; nameEn: string | null; nameAr: string | null }>();
  if (!page) return null;
  const name = page.name ?? "";
  const sales = await readSales(db, orders(person.pageId), person.pageId, { timeZone: page.timezone || "Africa/Cairo", now: now.getTime() });
  return { today: sales.today, hour: sales.hour, days: sales.days, since: page.since ?? sales.days.find((day) => day.sales)?.day ?? null,
    menu: publishedMenuNames(page.products),
    hours: hoursOf(page),
    // the page's own language has the name as written; the other one its translation, when there is one
    cafe: { en: page.language === "en" ? name : page.nameEn || name, ar: page.language === "ar" ? name : page.nameAr || name } };
}

/** The first and last café day of a period; "7" and "30" end today. */
export function periodRange(today: string, period: Period): [from: string, to: string] {
  if (period === "today") return [today, today];
  if (period === "yesterday") return [shiftDay(today, -1), shiftDay(today, -1)];
  return [shiftDay(today, 1 - Number(period)), today];
}
export function periodDays(sales: PageSales, period: Period): SalesDay[] {
  const [from, to] = periodRange(sales.today, period);
  return sales.days.filter((day) => day.day >= from && day.day <= to);
}

/** `orders`: confirmed ones. `waiting`: today's, not answered yet; `unanswered`: older days', never answered. */
export type Totals = { orders: number; money: Money; unpriced: number; cancelled: number; fake: number; waiting: number; unanswered: number };

const addMoney = (into: Money, from: Money) => { for (const [currency, minor] of Object.entries(from)) into[currency] = (into[currency] ?? 0) + minor; };

export function totals(days: readonly SalesDay[], today: string): Totals {
  const sum: Totals = { orders: 0, money: {}, unpriced: 0, cancelled: 0, fake: 0, waiting: 0, unanswered: 0 };
  for (const day of days) {
    sum.orders += day.confirmed;
    sum.cancelled += day.cancelled;
    sum.fake += day.ignored;
    sum[day.day < today ? "unanswered" : "waiting"] += Math.max(0, day.orders - day.confirmed - day.cancelled - day.ignored);
    if (!day.sales) { sum.unpriced += day.confirmed; continue; }
    sum.unpriced += day.sales.unpriced;
    addMoney(sum.money, day.sales.total);
  }
  return sum;
}

/** A day as it stood at the end of that hour: what was confirmed and paid by then. */
function upTo(day: SalesDay, last: number): SalesDay {
  const sales = day.sales!, by = <T>(hours: Record<string, T>) => Object.entries(hours).filter(([hour]) => Number(hour) <= last).map(([, value]) => value);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  return { ...day, confirmed: sum(by(sales.count)), sales: { ...sales, total: Object.fromEntries(Object.entries(sales.hours).map(([currency, each]) => [currency, sum(by(each))])) } };
}

/** The same sum for the period before, when it can be compared fairly, as the Sales page does: never for today; yesterday
 *  against the whole day before it; 7 and 30 days with the last day counted up to the hour it is now. Null when the café's
 *  sales do not reach back that far or a day in it has no money saved. */
export function before(sales: PageSales, period: Period): Totals | null {
  if (period === "today") return null;
  const size = period === "yesterday" ? 1 : Number(period);
  const from = shiftDay(sales.today, period === "yesterday" ? -2 : 1 - 2 * size), to = shiftDay(sales.today, period === "yesterday" ? -2 : -size);
  if (sales.since === null || sales.since > from) return null;
  const days: SalesDay[] = [];
  for (const day of sales.days) {
    if (day.day < from || day.day > to) continue;
    if (!day.sales) { if (day.confirmed) return null; continue; }
    days.push(period !== "yesterday" && day.day === to ? upTo(day, sales.hour) : day);
  }
  return totals(days, sales.today);
}

/** One café day and the same weekday a week before, when both have their money and the café's sales reach back that far. Of
 *  today both are counted up to `hour`, the end of its last full hour. */
export function weekBefore(sales: PageSales, day: string): { now: Totals; was: Totals; hour: number | null } | null {
  const from = shiftDay(day, -7), hour = day === sales.today ? sales.hour : null;
  if (sales.since === null || sales.since > from || hour === 0) return null;
  const both = sales.days.filter((entry) => entry.day === day || entry.day === from);
  if (both.some((entry) => !entry.sales && entry.confirmed)) return null;
  const cut = both.map((entry) => hour === null || !entry.sales ? entry : upTo(entry, hour - 1));
  const on = (date: string) => totals(cut.filter((entry) => entry.day === date), sales.today);
  return { now: on(day), was: on(from), hour };
}

/** The change in whole percent; null when there is nothing to compare with, or in more than one currency. */
export function change(now: Money, was: Money): number | null {
  const sum = (money: Money) => Object.values(money).reduce((total, minor) => total + minor, 0);
  const currencies = new Set([...Object.keys(now), ...Object.keys(was)]), old = sum(was);
  return currencies.size === 1 && old > 0 ? Math.round((sum(now) - old) / old * 100) : null;
}

export const soldItems = (days: readonly SalesDay[], sales: PageSales, limit: number) => topItems(days, sales.menu, limit);

/** Menu items guests see that did not sell, by the Sales page's rule: not by id, not by name, not inside a meal that sold. */
export const notSold = (days: readonly SalesDay[], sales: PageSales): string[] => itemsNotSold(days, sales.menu).map(([, , ar]) => ar);

/** Confirmed orders of each local hour, over the days. */
export function ordersByHour(days: readonly SalesDay[]): number[] {
  return Array.from({ length: 24 }, (_, hour) => days.reduce((sum, day) => sum + (day.sales ? day.sales.count[hour] ?? 0 : day.byHour[hour] ?? 0), 0));
}
export const busyHours = (days: readonly SalesDay[]) => busiestHours([{ day: "", orders: 0, byHour: ordersByHour(days) }]).busiest;

const DAY_MINUTES = 1440;
const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** The hours with no confirmed order in the period, in the order of the day. With opening hours, only hours the café was
 *  open on at least one of the days (`by: "hours"`), today only the hours that have passed; with none usable, the hours
 *  between the first and last that had orders (`by: "orders"`). `open`: how many hours were looked at. */
export const quietHours = (sales: PageSales, period: Period) => quietHoursIn(sales, ...periodRange(sales.today, period));
/** The same for any days, the first and the last included. */
export function quietHoursIn(sales: PageSales, from: string, to: string): Quiet {
  const counts = ordersByHour(sales.days.filter((day) => day.day >= from && day.day <= to));
  const { week, x } = openOn(sales.hours, from);
  if (week && (week.length || x.length)) {
    const open = new Set<number>();
    for (let day = from; day <= to; day = shiftDay(day, 1)) {
      // the day before too: its hours may run past midnight
      for (const back of [-1, 0]) {
        const date = shiftDay(day, back);
        const special = x.find(([first, last]) => first <= date && date <= last);
        const ranges = special ? special[2] : week.filter(([weekday]) => weekday === weekdayOf(date)).map(([, start, end]) => [start, end] as const);
        for (const [start, end] of ranges) {
          const first = back * DAY_MINUTES + start, past = back * DAY_MINUTES + (end > start ? end : end + DAY_MINUTES);
          for (let hour = 0; hour < (day === sales.today ? sales.hour : 24); hour += 1) if (first <= hour * 60 && past >= hour * 60 + 60) open.add(hour);
        }
      }
    }
    return { by: "hours", open: open.size, quiet: [...open].filter((hour) => !counts[hour]).sort((a, b) => a - b) };
  }
  // the café's day starts after the longest stretch with no order, so a late café reads 6 PM to 2 AM
  let start = 0, longest = 0;
  counts.forEach((count, hour) => {
    if (!count) return;
    let gap = 0;
    while (gap < 24 && !counts[(hour + 23 - gap) % 24]) gap += 1;
    if (gap >= longest) { longest = gap; start = hour; }
  });
  const span = counts.some(Boolean) ? Array.from({ length: 24 - longest }, (_, index) => (start + index) % 24) : [];
  return { by: "orders", open: span.length, quiet: span.filter((hour) => !counts[hour]) };
}

export type UsedOffer = { name: string; orders: number; money: Money; offMinor: number };
export type UsedMeal = { name: string; quantity: number; minor: number; currency: string };

/** A day's meal offers as paid in one currency. All of a one-currency day is in it, a day with no price goes with `main`,
 *  and a day in several gives each meal's own part (`paid`). */
function mealsPaidIn(day: SalesDay, currency: string, main: string): DayItem[] {
  const own = Object.keys(day.sales?.total ?? {});
  return day.items.flatMap((item): DayItem[] => {
    const [name, , , hours, extra] = item;
    if (!extra?.meal) return [];
    if (own.length < 2) return (own[0] ?? main) === currency ? [item] : [];
    const part = extra.paid?.[currency];
    return part ? [[name, part[0], part[1], hours, extra]] : [];
  });
}

/** The Sales page's two offer lists: checkout offers by how many orders used them, and meal offers by their money, one list
 *  for each currency (money is never added across them). An offer on a single item changes that item's price and is in
 *  neither. */
export function usedOffers(days: readonly SalesDay[], sales: PageSales): { offers: UsedOffer[]; meals: UsedMeal[][] } {
  const offers = new Map<string, UsedOffer>();
  for (const day of days) {
    for (const [key, name, orders, money, offMinor] of day.sales?.offers ?? []) {
      let offer = offers.get(key);
      if (!offer) offers.set(key, offer = { name, orders: 0, money: {}, offMinor: 0 });
      offer.name = name;
      offer.orders += orders;
      offer.offMinor += offMinor;
      addMoney(offer.money, money);
    }
  }
  const paid = totals(days, sales.today).money;
  const main = Object.keys(paid).sort((a, b) => paid[b]! - paid[a]!);
  // no price anywhere in the period: the café's currency as its other days have it
  if (!main.length) main.push(sales.days.flatMap((day) => Object.keys(day.sales?.total ?? {}))[0] ?? "EGP");
  const meals = main.map((currency) => topItems(days.map((day) => ({ items: mealsPaidIn(day, currency, main[0]!) })), sales.menu, Number.MAX_SAFE_INTEGER)
    .map(({ ar, quantity, minor }) => ({ name: ar, quantity, minor, currency })).sort((a, b) => b.minor - a.minor));
  return { offers: [...offers.values()].sort((a, b) => b.orders - a.orders || a.name.localeCompare(b.name)), meals: meals.filter((list) => list.length) };
}
