// Covers the report page that opens inside Telegram (apps/owner/report/): what it counts for a day, 7 days and 30, its words in
// both languages, what it says to do first, which days its address opens, and where each advice button goes in the owner app.
import { readFileSync } from "node:fs";
import { matchPath } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { adviceLink, todoOf } from "../../apps/owner/report/advice";
import { reportCopy, sums } from "../../apps/owner/report/copy";
import { dayList, firstPeriod, peakOf, stretches, viewOf } from "../../apps/owner/report/numbers";
import { say, SECTIONS, sentence } from "../../apps/owner/report/sections";
import { ADVICE_VIEWS } from "../../apps/owner/order-history/advice/page";
import type { Advice } from "../../apps/owner/order-history/advice/types";
import { readOfferHash, type OfferStart } from "../../apps/owner/screens/live-editor/editors/offer-start";
import { pathFor } from "../../apps/owner/ui";
import { reportPageCafe } from "../fixtures/report-page-cafe";

const FRIDAY = "2026-11-13", LOCALES = ["en", "ar"] as const;
const cafe = reportPageCafe();
const add = (counts: readonly number[]) => counts.reduce((sum, count) => sum + count, 0);

describe("the report page's numbers", () => {
  it("counts the Friday: 46 confirmed, 3 lost, 6 late, two quiet hours", () => {
    const view = viewOf(cafe, FRIDAY, "en"), day = cafe.sales.days.find((each) => each.day === FRIDAY)!;
    expect(view.sum.orders).toBe(46);
    expect(view.sum.money).toEqual(day.sales!.total);
    expect(view.lost).toMatchObject({ orders: 3, cancelled: 2, waiting: 1, money: { EGP: 45_000 } });
    expect(view.late.orders).toBe(6);
    expect(view.late.list.map((order) => Math.floor(order.seconds / 60))).toEqual([14, 11, 9, 8, 7, 6]);
    expect(stretches(view.hours, view.quiet!.quiet)).toEqual([[15, 17]]);
    expect(view.week!.was.orders).toBe(cafe.sales.days.find((each) => each.day === "2026-11-06")!.confirmed);
  });

  it.each([FRIDAY, "7", "30"])("adds up %s from its days, and its lost orders equal the hours' sum", (period) => {
    const view = viewOf(cafe, period, "en");
    const from = period === "7" ? "2026-11-08" : period === "30" ? "2026-10-16" : FRIDAY;
    const days = cafe.sales.days.filter((day) => day.day >= from), times = cafe.times.days.filter((day) => day.day >= from);
    expect(view.sum.orders).toBe(add(days.map((day) => day.confirmed)));
    expect(view.sum.money.EGP).toBe(add(days.map((day) => day.sales!.total.EGP!)));
    expect(view.lost.orders).toBe(add(days.map((day) => day.orders - day.confirmed)));
    expect(add(view.lost.byHour)).toBe(view.lost.orders);
    expect(view.late.orders).toBe(add(times.flatMap((day) => Object.values(day.late))));
    expect(add(view.late.byHour)).toBe(view.late.orders);
    // every hour with something in it is drawn
    for (let hour = 0; hour < 24; hour += 1) if (view.sum.byHour[hour]! + view.lost.byHour[hour]! + view.late.byHour[hour]! > 0) expect(view.hours).toContain(hour);
    expect(view.before === null).toBe(period === FRIDAY);
  });

  it("names where most of them came, and nothing when they are spread", () => {
    const at = (hours: Record<number, number>) => Array.from({ length: 24 }, (_, hour) => hours[hour] ?? 0);
    expect(peakOf(at({ 20: 2, 21: 3, 13: 1 }))).toEqual({ from: 20, to: 22, orders: 5 });
    expect(peakOf(at({ 23: 2, 0: 2 }))).toEqual({ from: 23, to: 1, orders: 4 });
    expect(peakOf(at({ 14: 1 }))).toEqual({ from: 14, to: 14, orders: 1 });
    expect(peakOf(at({ 9: 1, 13: 1, 20: 1 }))).toBeNull();
    expect(peakOf(at({}))).toBeNull();
  });
});

describe("the days its address opens", () => {
  it("opens the day, or the range, or yesterday", () => {
    expect(dayList(cafe)).toHaveLength(14);
    expect(firstPeriod(cafe, "")).toBe(FRIDAY);
    expect(firstPeriod(cafe, "?day=2026-11-08")).toBe("2026-11-08");
    expect(firstPeriod(cafe, "?day=2026-11-01")).toBe("2026-11-01");
    for (const outside of ["2026-10-31", "2026-11-15", "nonsense", ""]) expect(firstPeriod(cafe, `?day=${outside}`)).toBe(FRIDAY);
    expect(firstPeriod(cafe, "?range=7")).toBe("7");
    expect(firstPeriod(cafe, "?range=30")).toBe("30");
    expect(firstPeriod(cafe, "?range=90")).toBe(FRIDAY);
    const evening = { ...cafe, sales: { ...cafe.sales, hour: 20 } };
    expect(firstPeriod(evening, "")).toBe("2026-11-14");
    expect(firstPeriod(evening, "?day=2026-01-01")).toBe(FRIDAY);
  });
});

describe("the report page's words", () => {
  it("says the Friday in both languages, with 1 2 3 digits", () => {
    const en = viewOf(cafe, FRIDAY, "en"), ar = viewOf(cafe, FRIDAY, "ar");
    expect(say("lost", en, "en")).toMatchObject({ value: "3 orders", under: "All from 8 PM to 10 PM", bad: true });
    expect(say("late", en, "en")).toMatchObject({ value: "6 orders", under: "Most from 8 PM to 10 PM", valueUnder: "longest 14 min" });
    expect(say("hours", en, "en")).toMatchObject({ value: "9 PM", under: "No orders 3 PM to 5 PM" });
    expect(sentence("late", en, "en")).toBe("6 orders waited more than 5 minutes for an answer.");
    expect(say("lost", ar, "ar")).toMatchObject({ value: "3 طلبات", under: "كلها من 8 م إلى 10 م" });
    expect(say("sales", ar, "ar").under).toContain("فلات وايت");
    expect(sums({ EGP: 653_500 }, "EGP", "ar")).toContain("6,535");
  });

  it("says a day with no orders, one with nothing wrong, and an old one with no prices", () => {
    const empty = viewOf(reportPageCafe("empty"), FRIDAY, "en");
    expect([empty.sum.orders, empty.lost.orders, empty.late.orders]).toEqual([0, 0, 0]);
    const fine = viewOf(reportPageCafe("fine"), FRIDAY, "en");
    expect(say("lost", fine, "en")).toMatchObject({ good: true, under: "No order was lost." });
    expect(say("late", fine, "en")).toMatchObject({ good: true, under: "No order waited more than 5 minutes." });
    const old = viewOf(reportPageCafe("old"), FRIDAY, "en");
    expect(old.sum).toMatchObject({ orders: 46, priced: 0, unpriced: 46, money: {} });
    // its times were not kept, so it never says "no order was late"
    expect(say("late", old, "en")).toMatchObject({ good: false, value: null, under: "The times of these orders were not kept." });
    expect(say("lost", old, "en")).toMatchObject({ value: "3 orders", bad: true });
    expect(say("sales", old, "en").under).toBe("The items of this day were not saved.");
  });

  it("never speaks of profit or loss, as costs are not known", () => {
    const shown = LOCALES.flatMap((locale) => {
      const t = reportCopy[locale] as unknown as Record<string, unknown>, todo = todoOf(cafe, "EGP", locale);
      const own = Object.values(t).flatMap((text) => typeof text === "string" ? [text] : typeof text === "object" ? Object.values(text as object) as string[] : []);
      const said = [FRIDAY, "7", "30"].flatMap((period) => { const view = viewOf(cafe, period, locale); return SECTIONS.flatMap((section) => [say(section, view, locale).under, sentence(section, view, locale)]); });
      return [...own, ...said, ...Object.values(todo.of).flatMap((advice) => advice ? [advice.line, advice.tip, advice.button] : [])];
    });
    expect(shown.length).toBeGreaterThan(100);
    for (const text of shown) expect(text).not.toMatch(/profit|\bloss\b|ربح|أرباح|خسارة|خسائر/i);
  });
});

describe("what it says to do", () => {
  it("starts with what goes wrong, and keeps each advice in its section", () => {
    for (const locale of LOCALES) {
      const { first, of } = todoOf(cafe, "EGP", locale);
      expect(first!.id).toBe("waiting");
      // a quiet day brings more money than that, and still comes after
      expect(of.hours!.amount).toBeGreaterThan(first!.amount);
      expect([of.lost!.id, of.late!.id, of.hours!.id]).toEqual(["waiting", "slow", "quiet"]);
      expect(["waiting", "slow", "quiet", "busy"]).not.toContain(of.sales!.id);
    }
  });

  it("takes the biggest amount when nothing goes wrong, and says nothing when there is nothing", () => {
    const calm = reportPageCafe();
    calm.advice = { ...calm.advice, waiting: { orders: 0, money: {}, peak: null, list: [] }, slow: null };
    const { first, of } = todoOf(calm, "EGP", "en");
    expect(of.lost).toBeNull();
    expect(of.late).toBeNull();
    expect(first!.tone).not.toBe("bad");
    expect(first!.amount).toBe(Math.max(...Object.values(of).map((each) => each?.amount ?? 0)));
  });
});

describe("where the advice buttons go", () => {
  const screens = [...readFileSync(new URL("../../apps/owner/workspace.tsx", import.meta.url), "utf8").matchAll(/\bpath="([a-z-]+)(?:\/\*)?"/g)].map((found) => found[1]);
  const to = (go: Partial<Advice> & { go: Advice["go"] }) => {
    const url = new URL(adviceLink(cafe, go as Advice), "https://owner.test");
    // the address is the one the app's own links make, on a screen the app has
    const screen = matchPath("/owner/businesses/:businessId/pages/:pageId/:screen", url.pathname)?.params.screen;
    expect(screens).toContain(screen);
    expect(url.pathname).toBe(pathFor(cafe.businessId, cafe.pageId, screen!));
    return { screen, hash: url.hash };
  };

  it.each(["orders", "message", "once", "busy", "unsold"] as const)("opens the %s list of What to do", (go) => {
    expect(to({ go })).toEqual({ screen: "order-history", hash: `#sales/todo/${go}` });
    expect(ADVICE_VIEWS).toContain(go);
  });

  it("opens one item, its key read back as the Sales page reads it", () => {
    for (const key of ["i:flat-white", "n:قهوة تركي", "m:Latte + Cake/50%"]) {
      const { screen, hash } = to({ go: "item", key });
      const [view, part, ...rest] = hash.slice(1).split("/");
      expect([screen, view, part, decodeURIComponent(rest.join("/"))]).toEqual(["order-history", "sales", "item", key]);
    }
  });

  it("opens the phones, and the offers window filled in", () => {
    expect(to({ go: "phones" })).toEqual({ screen: "pager-devices", hash: "" });
    const starts: OfferStart[] = [{ kind: "day", weekday: 1, from: 20, to: 22 }, { kind: "deal", id: "deal 1/a" }, { kind: "combo", items: [{ id: "turkish", name: "قهوة تركي" }, { name: "Cookie, big" }] }];
    for (const start of starts) {
      const { screen, hash } = to({ go: "offers", start });
      expect(screen).toBe("pages");
      expect(readOfferHash(hash)).toEqual({ start });
    }
  });
});
