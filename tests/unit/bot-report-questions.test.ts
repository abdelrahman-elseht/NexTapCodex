// Covers the code-only parts of the bot's number questions: Arabic-Indic digits in a period, and which hours count as
// quiet (opening hours past midnight, special dates, today so far, and no opening hours), and meal money on a day saved
// before it was kept per currency. Every order is made up.
import { describe, expect, it } from "vitest";
import { askedReport } from "../../workers/phase1-foundation/src/bot/report-ask";
import { quietHours, usedOffers, type PageSales } from "../../workers/phase1-foundation/src/bot/report-numbers";

/** Wednesday 30 December 2026. */
const TODAY = "2026-12-30", YESTERDAY = "2026-12-29";
const week = (start: number, end: number): PageSales["hours"] => ({ openingHours: [], openingWeek: { timezone: "Africa/Cairo",
  intervals: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: start * 60, endMinute: end * 60, allDay: false })) } });
const special = (hours: Array<[number, number]>): PageSales["hours"] => ({ ...week(9, 12),
  openingExceptions: [{ from: YESTERDAY, to: YESTERDAY, hours: hours.map(([start, end]) => ({ startMinute: start * 60, endMinute: end * 60 })) }] });
/** One confirmed order in each of `sold` on `day`. */
const sales = (hours: PageSales["hours"], day: string, sold: number[]): PageSales => ({ today: TODAY, hour: 11, since: null, menu: [], hours,
  days: [{ day, orders: sold.length, confirmed: sold.length, cancelled: 0, ignored: 0, byHour: Array.from({ length: 24 }, (_, hour) => sold.includes(hour) ? 1 : 0),
    confirmSeconds: null, sales: null, items: [] }] });

describe("bot number questions", () => {
  it("reads a period written with Arabic-Indic digits", () => {
    expect(askedReport("مبيعات آخر ٧ أيام")).toEqual({ report: "sales", period: "7" });
    expect(askedReport("ايه اللي ما باعش آخر ٣٠ يوم")).toEqual({ report: "unsold", period: "30" });
  });

  it.each<[string, PageSales["hours"], "today" | "yesterday", number[], ReturnType<typeof quietHours>]>([
    ["hours past midnight, with the night before", week(18, 2), "yesterday", [23, 0], { by: "hours", open: 8, quiet: [1, 18, 19, 20, 21, 22] }],
    ["a special date's hours instead of the week's", special([[14, 16]]), "yesterday", [14], { by: "hours", open: 2, quiet: [15] }],
    ["today, only the hours that have passed", week(9, 22), "today", [9], { by: "hours", open: 2, quiet: [10] }],
    ["no opening hours and no orders", { openingHours: [] }, "yesterday", [], { by: "orders", open: 0, quiet: [] }],
  ])("quiet hours: %s", (_case, hours, period, sold, expected) => {
    expect(quietHours(sales(hours, period === "today" ? TODAY : YESTERDAY, sold), period)).toEqual(expected);
  });

  it("leaves a mixed-currency day saved without meal money per currency out of the meal list", () => {
    const day = (date: string, total: Record<string, number>, meal: string): PageSales["days"][number] => ({ day: date, orders: 1, confirmed: 1,
      cancelled: 0, ignored: 0, byHour: [], confirmSeconds: null, sales: { total, unpriced: 0, offers: [] } as unknown as PageSales["days"][number]["sales"],
      items: [[meal, 1, 5000, {}, { meal: 1, money: {} }]] });
    const page = { ...sales({ openingHours: [] }, TODAY, []), days: [day(YESTERDAY, { EGP: 9000, USD: 500 }, "Old meal"), day(TODAY, { EGP: 5000 }, "New meal")] };
    expect(usedOffers(page.days, page).meals).toEqual([[{ name: "New meal", quantity: 1, minor: 5000, currency: "EGP" }]]);
  });
});
