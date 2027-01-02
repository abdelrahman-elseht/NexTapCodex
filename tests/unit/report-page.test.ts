// Covers the report page that opens inside Telegram (apps/owner/report/): what it counts for a day, 7 days and 30, its words in
// both languages, its one suggestion for each area, which days its address opens, and where each button goes in the owner app.
import { readFileSync } from "node:fs";
import { matchPath } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { answerOf } from "../../apps/owner/report/areas";
import { between, glued, hourWords, reportCopy, sums, timeWords } from "../../apps/owner/report/copy";
import { ideasOf, pathTo, sameAsLost, type Target } from "../../apps/owner/report/ideas";
import { ideasCopy } from "../../apps/owner/report/ideas-copy";
import { dayList, emptyOf, firstPeriod, stretches, together, tooOld, viewOf } from "../../apps/owner/report/numbers";
import { ADVICE_VIEWS } from "../../apps/owner/order-history/advice/page";
import { readOfferHash, type OfferStart } from "../../apps/owner/screens/live-editor/editors/offer-start";
import { pathFor } from "../../apps/owner/ui";
import { GIFT_OFFER } from "../../workers/phase1-foundation/src/domain/order-pricing";
import { reportPageCafe } from "../fixtures/report-page-cafe";

const FRIDAY = "2026-11-13", LOCALES = ["en", "ar"] as const;
const TODAY = "2026-11-14", TIMED = ["lost", "late", "hours"] as const;
const cafe = reportPageCafe();
/** A sentence with plain spaces, as it is read. */
const plain = (text: string) => text.replaceAll("\u00a0", " ").replaceAll("\u200f", "");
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
    expect(view.lost.list).toHaveLength(1);
    expect(viewOf(today, FRIDAY, "en").pending.orders).toBe(0);
  });

  it("lists a day's lost orders from its start and a range's newest first, and none for an older answer", () => {
    const day = viewOf(cafe, FRIDAY, "en").lost, month = viewOf(cafe, "30", "en").lost;
    expect(day.list.map(({ hour, reason, total }) => [hour, reason, total])).toEqual([[20, "cancelled", 14_500], [21, "cancelled", 19_000], [21, "unanswered", 11_500]]);
    expect(month.list).toHaveLength(month.orders);
    expect(month.list.map(({ at }) => at)).toEqual(month.list.map(({ at }) => at).sort((a, b) => b - a));
    expect(viewOf(reportPageCafe("older"), FRIDAY, "en").lost).toMatchObject({ orders: 3, list: [] });
  });

  it("finds the hours lost orders share", () => {
    const hours = (counts: Record<number, number>) => Array.from({ length: 24 }, (_, hour) => counts[hour] ?? 0);
    expect(together(hours({ 20: 1, 21: 2 }))).toEqual({ from: 20, to: 22, all: true });
    expect(together(hours({ 21: 2 }))).toEqual({ from: 21, to: 22, all: true });
    expect(together(hours({ 23: 1, 0: 1 }))).toEqual({ from: 23, to: 1, all: true });
    expect(together(hours({ 9: 1, 20: 2, 21: 1 }))).toEqual({ from: 20, to: 22, all: false });
    for (const spread of [{}, { 9: 1, 20: 1 }, { 9: 3, 14: 3 }]) expect(together(hours(spread))).toBeNull();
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
  const say = (area: (typeof TIMED)[number], state: string, period: string, locale: "en" | "ar") => plain(answerOf(area, viewOf(reportPageCafe(state), period, locale), locale));

  it("says the Friday in both languages, with 1 2 3 digits", () => {
    expect(TIMED.map((area) => say(area, "", FRIDAY, "en"))).toEqual(["3 orders were lost, worth EGP 450.", "6 orders waited more than 5 minutes for a reply.", "Busiest at 9 PM. No orders from 3 to 5 PM."]);
    expect(TIMED.map((area) => say(area, "", FRIDAY, "ar"))).toEqual(["ضاعت 3 طلبات، قيمتها 450 ج.م.", "6 طلبات انتظرت الرد أكثر من 5 دقائق.", "أكثر ساعة زحامًا 9 مساءً، ولا طلبات من 3 إلى 5 مساءً."]);
    expect(sums({ EGP: 653_500 }, "EGP", "ar")).toContain("6,535");
  });

  it("says a range as a range, and today as so far", () => {
    for (const area of TIMED) {
      expect(say(area, "", "7", "en")).toContain("in the last 7 days");
      expect(say(area, "", "30", "ar")).toContain("في آخر 30 يومًا");
      expect(say(area, "today", TODAY, "en")).toContain("so far today");
      expect(say(area, "today", TODAY, "ar")).toContain("حتى الآن");
    }
    // no word of a range or of today is about yesterday
    for (const locale of LOCALES) for (const span of ["today", "7", "30"] as const) {
      const t = reportCopy[locale];
      for (const text of [t.salesOf(span, ""), t.ordersOf(span, ""), t.salesAnswer(3, "x", span), t.noSales(span), t.noneLost(span), t.noneLate(5, span), t.notSold[span]]) expect(text).not.toMatch(/yesterday|أمس/i);
    }
  });

  it("says a day with nothing wrong, and an old one with no prices", () => {
    expect(say("lost", "fine", FRIDAY, "en")).toBe("No order was lost.");
    expect(say("late", "fine", FRIDAY, "en")).toBe("No order waited more than 5 minutes for a reply.");
    expect(viewOf(reportPageCafe("old"), FRIDAY, "en").sum).toMatchObject({ orders: 46, priced: 0, unpriced: 46, money: {} });
    // its times were not kept, so it never says "no order was late"
    expect(say("late", "old", FRIDAY, "en")).toBe("The times of these orders were not saved.");
    expect(say("lost", "old", FRIDAY, "en")).toBe("3 orders were lost.");
  });

  it("counts right in Arabic: one, two, a few and many", () => {
    const t = reportCopy.ar, each = (words: (n: number) => string) => [1, 2, 3, 11].map((n) => plain(words(n)));
    expect(each((n) => t.booked(n, "1 ظهرًا"))).toEqual(["طلب محجوز واحد الساعة 1 ظهرًا", "طلبان محجوزان، أولهما 1 ظهرًا", "3 طلبات محجوزة، أولها 1 ظهرًا", "11 طلبًا محجوزًا، أولها 1 ظهرًا"]);
    expect(each((n) => t.pending(n, ""))).toEqual(["طلب واحد ينتظر الرد الآن.", "طلبان ينتظران الرد الآن.", "3 طلبات تنتظر الرد الآن.", "11 طلبًا تنتظر الرد الآن."]);
    expect(each((n) => t.used(n, ""))).toEqual(["مرة واحدة", "مرتان", "3 مرات", "11 مرة"]);
    expect(each((n) => t.salesAnswer(n, "", "day"))).toEqual(["بعت طلبًا واحدًا.", "بعت طلبين.", "بعت 3 طلبات.", "بعت 11 طلبًا."]);
    expect(each((n) => t.lostAnswer(n, "9", "day"))).toEqual(["ضاع طلب واحد، قيمته 9.", "ضاع طلبان، قيمتهما 9.", "ضاعت 3 طلبات، قيمتها 9.", "ضاع 11 طلبًا، قيمتها 9."]);
    expect(each((n) => t.wait(n * 60))).toEqual(["دقيقة واحدة", "دقيقتان", "3 دقائق", "11 دقيقة"]);
    expect([30, 60, 120, 200].map((seconds) => plain(t.usual(seconds)))).toEqual(["ترد عادةً خلال أقل من دقيقة.", "ترد عادةً خلال دقيقة واحدة.", "ترد عادةً خلال دقيقتين.", "ترد عادةً خلال 3 دقائق."]);
  });

  it("writes hours as people say them", () => {
    expect([0, 9, 13, 21].map((hour) => plain(hourWords(hour, "ar")))).toEqual(["12 ليلًا", "9 صباحًا", "1 ظهرًا", "9 مساءً"]);
    expect([[20, 22], [11, 13], [22, 0], [0, 2], [12, 14]].map(([from, to]) => plain(between(from!, to!, "en")))).toEqual(["from 8 to 10 PM", "from 11 AM to 1 PM", "from 10 PM to 12 AM", "from 12 to 2 AM", "from 12 to 2 PM"]);
    expect([plain(timeWords(21, 5, "en")), plain(timeWords(13, 5, "ar"))]).toEqual(["9:05 PM", "1:05 ظهرًا"]);
  });

  it("never splits an amount from its currency", () => {
    expect(glued("تبيع 530 ج.م. أكثر")).toBe("تبيع 530\u00a0ج.م. أكثر");
    expect(glued("about EGP 530 more")).toBe("about EGP\u00a0530 more");
    expect(glued("٥٣٠ ج.م.")).toBe("530\u00a0ج.م.");
  });

  it("never speaks of profit or loss, as costs are not known", () => {
    const shown = LOCALES.flatMap((locale) => {
      const own = [reportCopy[locale], ideasCopy[locale]].flatMap((copy) => Object.values(copy as unknown as Record<string, unknown>))
        .flatMap((text) => typeof text === "string" ? [text] : typeof text === "object" ? Object.values(text as object).flat() as unknown[] : []).filter((text) => typeof text === "string");
      const said = [FRIDAY, "7", "30"].flatMap((period) => {
        const view = viewOf(cafe, period, locale);
        return [...TIMED.map((area) => answerOf(area, view, locale)), ...Object.values(ideasOf(cafe, view, locale)).flatMap((idea) => idea ? [idea.say, idea.why, idea.button!.name] : [])];
      });
      return [...own, ...said];
    });
    expect(shown.length).toBeGreaterThan(90);
    for (const text of shown) expect(text).not.toMatch(/profit|\bloss\b|ربح|أرباح|خسارة|خسائر/i);
  });
});

describe("its one suggestion for each area", () => {
  const of = (state: string, period = FRIDAY, locale: "en" | "ar" = "en") => { const answer = reportPageCafe(state); return ideasOf(answer, viewOf(answer, period, locale), locale); };

  it("says the ready-made advice as an order with its hours and money, and why with its time", () => {
    for (const locale of LOCALES) {
      const ideas = of("", FRIDAY, locale);
      expect([ideas.lost!.id, ideas.late!.id, ideas.hours!.id]).toEqual(["waiting", "slow", "quiet"]);
      for (const idea of Object.values(ideas)) expect(idea!.why).toMatch(/last (30 days|4 weeks)|آخر (30 يومًا|4 أسابيع)/);
    }
    const { lost } = of("");
    expect([plain(lost!.say), plain(lost!.why)]).toEqual(["Take orders on two phones from 8 to 10 PM.", "In the last 30 days, nobody answered 13 orders, worth EGP 1,745. 8 of them came at this time."]);
  });

  it("says every kind of ready-made advice without the vague words", () => {
    const answer = reportPageCafe(), view = viewOf(answer, FRIDAY, "ar"), calm = { ...answer.advice, together: null };
    const first = (advice: typeof answer.advice) => ideasOf({ ...answer, advice }, view, "ar").sales!;
    const person = { name: "", phone: "", orders: 5, lastDay: "2026-10-20", monthly: { EGP: 900_000 } };
    const found = [first(answer.advice), first({ ...calm, stopped: [person, person] }), first({ ...calm, once: { people: 3, money: { EGP: 900_000 }, list: [] } })];
    expect(found.map(({ id }) => id).slice(1)).toEqual(["stopped", "once"]);
    for (const { say, why } of found) { expect(why).toMatch(/آخر \d+/); expect(`${say} ${why}`).not.toContain("من يستطيع الرد"); }
    const noPeak = ideasOf({ ...answer, advice: { ...answer.advice, waiting: { ...answer.advice.waiting, peak: null } } }, view, "ar").lost!;
    expect(noPeak.button!.path).toContain("#sales/todo/orders");
  });

  it("suggests nothing where the day had no problem", () => {
    const fine = of("fine");
    expect([fine.lost, fine.late]).toEqual([null, null]);
    const full = reportPageCafe(); full.quiet.days[FRIDAY]!.quiet = [];
    expect(ideasOf(full, viewOf(full, FRIDAY, "en"), "en").hours).toBeNull();
  });

  it("takes the night's ideas for their own day only, and leaves Late to Lost when both ask the same", () => {
    const night = of("ideas");
    expect(Object.values(night).map((idea) => idea!.id)).toEqual(["night-sales", "night-lost", "night-late", "night-hours"]);
    expect(readOfferHash(new URL(night.sales!.button!.path, "https://owner.test").hash)).toEqual({ start: { kind: "combo", items: [{ id: "turkish", name: "Turkish coffee" }, { id: "cookie", name: "Chocolate cookie" }] } });
    expect(of("ideas", "7").lost!.id).toBe("waiting");
    expect([sameAsLost(night), sameAsLost(of("")), sameAsLost({ ...night, lost: null }), sameAsLost({ ...night, late: night.hours })]).toEqual([true, true, false, false]);
    const none = reportPageCafe("ideas"); none.ideas![FRIDAY]!.forEach((idea) => { idea.action = { kind: "none" }; });
    expect(ideasOf(none, viewOf(none, FRIDAY, "en"), "en").lost!.button).toBeNull();
  });
});

describe("where the advice buttons go", () => {
  const screens = [...readFileSync(new URL("../../apps/owner/workspace.tsx", import.meta.url), "utf8").matchAll(/\bpath="([a-z-]+)(?:\/\*)?"/g)].map((found) => found[1]);
  const to = (target: Target) => {
    const url = new URL(pathTo(cafe, target), "https://owner.test");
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
