// Covers the report page that opens inside Telegram (apps/owner/report/): what it counts for a day, 7 days and 30, its words in
// both languages, what it says to do first, which days its address opens, and where each advice button goes in the owner app.
import { readFileSync } from "node:fs";
import { matchPath } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { adviceLink, todoOf, topTodo } from "../../apps/owner/report/advice";
import { reportCopy, sums } from "../../apps/owner/report/copy";
import { dayList, emptyOf, firstPeriod, stretches, tooOld, viewOf } from "../../apps/owner/report/numbers";
import { answerOf } from "../../apps/owner/report/sections";
import { ADVICE_VIEWS } from "../../apps/owner/order-history/advice/page";
import type { Advice } from "../../apps/owner/order-history/advice/types";
import { readOfferHash, type OfferStart } from "../../apps/owner/screens/live-editor/editors/offer-start";
import { pathFor } from "../../apps/owner/ui";
import { GIFT_OFFER } from "../../workers/phase1-foundation/src/domain/order-pricing";
import { reportPageCafe } from "../fixtures/report-page-cafe";

const FRIDAY = "2026-11-13", LOCALES = ["en", "ar"] as const;
const TODAY = "2026-11-14", TIMED = ["lost", "late", "hours"] as const;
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
    expect(view.lost.orders).toBe(add(days.map((day) => day.orders - day.confirmed - day.ignored)));
    expect(add(view.lost.byHour)).toBe(view.lost.orders);
    expect(view.late.orders).toBe(add(times.flatMap((day) => Object.values(day.late))));
    expect(add(view.late.byHour)).toBe(view.late.orders);
    // every hour with something in it is drawn
    for (let hour = 0; hour < 24; hour += 1) if (view.sum.byHour[hour]! + view.lost.byHour[hour]! + view.late.byHour[hour]! > 0) expect(view.hours).toContain(hour);
    expect(view.before === null).toBe(period === FRIDAY);
  });

  it("counts each offer and gift once, though a gift is among the day's offers too", () => {
    const view = viewOf(cafe, FRIDAY, "ar"), rows = cafe.sales.days.find((day) => day.day === FRIDAY)!.sales!.offers;
    const gift = rows.find(([key]) => key === GIFT_OFFER)!;
    expect(gift[2]).toBeGreaterThan(0);
    expect(view.gifts).toEqual({ orders: gift[2], money: { EGP: gift[4] } });
    expect(view.offers.map(({ key }) => key)).toEqual(["weekend"]);
    // in the owner's language, not the guest's
    expect(view.offers[0]!.name).toBe("خصم 10% لنهاية الأسبوع");
    // a day whose offers do not name its gifts still has them from its times
    const days = cafe.sales.days.map((day) => day.sales ? { ...day, sales: { ...day.sales, offers: [] } } : day);
    expect(viewOf({ ...cafe, sales: { ...cafe.sales, days } }, FRIDAY, "en").gifts).toEqual({ orders: gift[2], money: { EGP: gift[4] } });
  });

  it("says the coming day only for the newest finished day and today", () => {
    expect(viewOf(cafe, FRIDAY, "en").next!.booked!.orders).toBe(3);
    expect(viewOf(cafe, TODAY, "en").next).not.toBeNull();
    for (const period of ["2026-11-12", "7", "30"]) expect(viewOf(cafe, period, "en").next).toBeNull();
    expect(viewOf({ ...cafe, next: { day: TODAY, booked: null, ending: [] } }, FRIDAY, "en").next).toBeNull();
  });

  it("names what is sold out, and not as unsold too", () => {
    const out = { ...cafe, soldOut: { [FRIDAY]: ["date-cake", "gone-item"] } };
    expect(viewOf(cafe, FRIDAY, "en")).toMatchObject({ soldOut: ["Lemon and mint"], unsold: ["Date cake"] });
    expect(viewOf(out, FRIDAY, "ar")).toMatchObject({ soldOut: ["كيكة التمر"], unsold: [] });
    expect(viewOf(out, "7", "en").soldOut).toEqual([]);
  });

  it("counts today's unanswered orders as waiting, never as lost", () => {
    const today = reportPageCafe("today"), view = viewOf(today, TODAY, "en");
    expect(view.pending).toEqual({ orders: 2, money: { EGP: 31_000 } });
    expect(view.lost).toMatchObject({ orders: 1, waiting: 0 });
    expect(topTodo(view, todoOf(today, "EGP", "en"))).toBe("pending");
    expect(viewOf(today, FRIDAY, "en").pending.orders).toBe(0);
  });

  it("knows why a day is empty", () => {
    const why = (state: string, period = FRIDAY) => { const answer = reportPageCafe(state); return emptyOf(answer, viewOf(answer, period, "en")); };
    expect([why(""), why("today", TODAY), why("empty"), why("dayoff"), why("new"), why("", TODAY)]).toEqual([null, null, "none", "closed", "new", "today"]);
    const quiet = reportPageCafe(""); quiet.sales.days = quiet.sales.days.slice(0, 20);
    expect(emptyOf(quiet, viewOf(quiet, "7", "en"))).toBe("range");
    // before money was saved there is no first day, but there were orders
    const old = reportPageCafe("old"); old.sales.since = null;
    expect(emptyOf(old, viewOf(old, FRIDAY, "en"))).toBeNull();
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
  it("calls a day too old only when it is a real one from before the days held", () => {
    for (const day of ["2026-10-31", "2025-11-13"]) expect(tooOld(cafe, `?day=${day}`), day).toBe(true);
    for (const search of ["", "?day=", "?day=nonsense", "?day=2026-02-31", "?day=2026-11-01", "?day=2026-11-13", "?day=2026-11-15", "?range=7&day=2026-01-01"]) expect(tooOld(cafe, search), search).toBe(false);
  });
});

describe("the report page's words", () => {
  it("says the Friday in both languages, with 1 2 3 digits", () => {
    const en = viewOf(cafe, FRIDAY, "en"), ar = viewOf(cafe, FRIDAY, "ar");
    const lost = answerOf("lost", en, "en");
    expect([lost.text.replace("\u00a0", " "), lost.good]).toEqual(["3 orders lost, worth EGP 450.", false]);
    expect(answerOf("late", en, "en").text).toBe("6 orders waited more than 5 minutes for an answer.");
    expect(answerOf("hours", en, "en").text).toBe("No orders 3 PM to 5 PM");
    expect(answerOf("lost", ar, "ar").text).toMatch(/^3 طلبات ضاعت، بقيمة .*450/);
    expect(answerOf("hours", ar, "ar").text).toBe("بلا طلبات من 3 م إلى 5 م");
    expect(sums({ EGP: 653_500 }, "EGP", "ar")).toContain("6,535");
  });

  it("says a day with nothing wrong, and an old one with no prices", () => {
    const fine = viewOf(reportPageCafe("fine"), FRIDAY, "en");
    expect(answerOf("lost", fine, "en")).toEqual({ good: true, text: "No order was lost." });
    expect(answerOf("late", fine, "en")).toEqual({ good: true, text: "No order waited more than 5 minutes." });
    const old = viewOf(reportPageCafe("old"), FRIDAY, "en");
    expect(old.sum).toMatchObject({ orders: 46, priced: 0, unpriced: 46, money: {} });
    // its times were not kept, so it never says "no order was late"
    expect(answerOf("late", old, "en")).toEqual({ good: false, text: "The times of these orders were not kept." });
    expect(answerOf("lost", old, "en")).toEqual({ good: false, text: "3 orders lost." });
  });

  it("counts right in Arabic: one, two, a few and many", () => {
    const t = reportCopy.ar;
    expect([1, 2, 3, 11].map((n) => t.booked(n, "1 م", ""))).toEqual(["طلب محجوز واحد الساعة 1 م", "طلبان محجوزان، أولهما الساعة 1 م", "3 طلبات محجوزة، أولها الساعة 1 م", "11 طلبًا محجوزًا، أولها الساعة 1 م"]);
    expect([1, 2, 3, 11].map((n) => t.pending(n, ""))).toEqual(["طلب واحد ينتظر الرد الآن.", "طلبان ينتظران الرد الآن.", "3 طلبات تنتظر الرد الآن.", "11 طلبًا تنتظر الرد الآن."]);
    expect([1, 2, 3, 11].map((n) => t.used(n, ""))).toEqual(["مرة واحدة", "مرتان", "3 مرات", "11 مرة"]);
    expect([30, 60, 120, 200].map((seconds) => t.usual(seconds))).toEqual(["ترد عادةً خلال أقل من دقيقة.", "ترد عادةً خلال دقيقة واحدة.", "ترد عادةً خلال دقيقتين.", "ترد عادةً خلال 3 دقائق."]);
  });

  it("never speaks of profit or loss, as costs are not known", () => {
    const shown = LOCALES.flatMap((locale) => {
      const t = reportCopy[locale] as unknown as Record<string, unknown>, todo = todoOf(cafe, "EGP", locale);
      const own = Object.values(t).flatMap((text) => typeof text === "string" ? [text] : typeof text === "object" ? Object.values(text as object).flat() as string[] : []);
      const said = [FRIDAY, "7", "30"].flatMap((period) => { const view = viewOf(cafe, period, locale); return TIMED.map((section) => answerOf(section, view, locale).text); });
      return [...own, ...said, ...Object.values(todo.of).flatMap((advice) => advice ? [advice.line, advice.tip, advice.button] : [])];
    });
    expect(shown.length).toBeGreaterThan(90);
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
