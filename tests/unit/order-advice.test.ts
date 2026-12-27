// Owns "What to do" under Sales: what the Worker reads from the full orders (domain/order-advice.ts) and how each
// suggestion turns it into an amount and a sentence, or waits for more data. No real customers.
import { describe, expect, it } from "vitest";
import { readAdvice } from "../../workers/phase1-foundation/src/domain/order-advice";
import { suggest } from "../../apps/owner/order-history/advice";
import { adviceCopy } from "../../apps/owner/order-history/advice/copy";
import type { AdviceAnswer, AdviceInput } from "../../apps/owner/order-history/advice/types";
import type { SalesData, ServerSalesDay } from "../../apps/owner/order-history/sales";
import { at, cafe, cake, CAIRO, latte, order } from "../fixtures/order-sales-cafe";

const guest = (phone: string, name: string) => order([latte()], { customerName: name, phone });
const read = async (made: Awaited<ReturnType<typeof cafe>>, now: number) => readAdvice(made.d1.db, made.book, "page-1", { timeZone: CAIRO, now });

describe("what is read from the full orders", () => {
  it("lists the orders never confirmed of past days, with their money and busiest two hours", async () => {
    const made = await cafe(), { send } = made;
    await send("a", at(10, 14, 5), order([latte({ quantity: 2, minor: 14_000 })]), null);
    await send("b", at(10, 14, 20), order([cake()]), null);
    await send("c", at(10, 15, 40), order([cake({ problem: "sold_out" }), latte()]), null);
    await send("d", at(10, 19), order([latte()]), null);
    await send("fake", at(10, 14, 30), order([latte()]), "ignore");
    await send("done", at(10, 14, 40), order([latte()]));
    await send("today", at(11, 9), order([latte()]), null);
    const { waiting, confirmed } = await read(made, at(11, 10));
    expect([waiting.orders, waiting.money, waiting.peak, confirmed]).toEqual([4, { EGP: 37_000 }, { hour: 14, orders: 3 }, 1]);
    // the menu id travels with each line, so the Arabic app can show the Arabic name
    expect(waiting.list.map((one) => [one.id, one.hour, one.items])).toEqual([["d", 19, [["Latte", 1, "latte"]]], ["c", 15, [["Latte", 1, "latte"]]],
      ["b", 14, [["Cheesecake", 1, "cake"]]], ["a", 14, [["Latte", 2, "latte"]]]]);
  });

  it("calls a regular stopped after 14 days and three times their usual gap, never for one visit or a silence still short", async () => {
    const made = await cafe(), { send, book, d1 } = made;
    // every second day, then nothing: stopped
    for (const day of [1, 3, 5]) await send(`gone-${day}`, at(day, 9), guest("0100", "Mona"));
    // every 9 days: 20 days of silence is under three gaps
    for (const day of [1, 10]) await send(`slow-${day}`, at(day, 9, 5), guest("0111", "Omar"));
    await send("slow-3", at(19, 9), guest("0111", "Omar"));
    // three orders in one day are one visit
    for (const minute of [1, 2, 3]) await send(`once-${minute}`, at(2, 10, minute), guest("0122", "Sara"));
    await book.nightly(d1.db, at(20, 0, 15));
    const { stopped } = await read(made, at(25, 12));
    expect(stopped).toEqual([{ name: "Mona", phone: "0100", orders: 3, lastDay: "2026-12-05", monthly: { EGP: 21_000 } }]);
    expect((await read(made, at(18, 12))).stopped).toEqual([]);
  });

  it("finds the item most often ordered alone and what is most often added to it, at its usual price", async () => {
    const made = await cafe(), { send } = made;
    for (let n = 0; n < 12; n += 1) await send(`alone-${n}`, at(10, 9, n), order([latte({ quantity: n ? 1 : 2, minor: n ? 7_000 : 14_000 })]));
    for (let n = 0; n < 3; n += 1) await send(`pair-${n}`, at(10, 10, n), order([latte(), cake()]));
    await send("tea", at(10, 11), order([{ name: "Tea", id: "tea", minor: 4_000 }]));
    expect((await read(made, at(11, 9))).together).toEqual({ item: { id: "latte", name: "Latte" }, orders: 12,
      partner: { id: "cake", name: "Cheesecake", minor: 9_000, currency: "EGP" } });
  });

  it("finds two hours that wait long beside guest cancels, and never one that is only as slow as the rest", async () => {
    const made = await cafe(), { send } = made;
    const slow = async (id: string, now: number, waited: number) => { await send(id, now, order([latte()]), null); await made.book.mark(id, "done", "Mona", now + waited * 1000); };
    for (let n = 0; n < 6; n += 1) await slow(`lunch-${n}`, at(10, 14, n), 540);
    for (let n = 0; n < 6; n += 1) await slow(`morning-${n}`, at(10, 9, n), 90);
    for (let n = 0; n < 3; n += 1) { await send(`left-${n}`, at(10, 15, n), order([latte()]), null); await made.book.cancel(`left-${n}`, at(10, 15, n) + 30_000); }
    expect((await read(made, at(11, 9))).slow).toEqual({ hour: 14, minutes: 9, cancelled: 3, money: { EGP: 21_000 } });
    for (let n = 0; n < 6; n += 1) await slow(`evening-${n}`, at(10, 20, n), 540);
    for (let n = 6; n < 30; n += 1) await slow(`evening-${n}`, at(10, 20, n), 540);
    // most of the day now waits as long: 2 PM is no slower than the rest
    expect((await read(made, at(11, 9))).slow).toBeNull();
  });

  it("counts people with one order and 14 quiet days, and only the checkout offers running today", async () => {
    const made = await cafe(), { send } = made;
    await send("one", at(2, 9), guest("0100", "Mona"));
    for (const n of [1, 2]) await send(`two-${n}`, at(2, 10, n), guest("0111", "Omar"));
    await send("new", at(20, 9), guest("0122", "Sara"));
    const deal = (id: string, extra: object = {}) => ({ id, kind: "order_off" as const, on: true, pct: 10, ...extra });
    const answer = await readAdvice(made.d1.db, made.book, "page-1", { timeZone: CAIRO, now: at(21, 9),
      deals: [deal("a"), deal("off", { on: false }), deal("ended", { to: "2026-12-01" }), deal("later", { from: "2027-01-01" })] });
    expect(answer.once).toEqual({ people: 1, money: { EGP: 7_000 }, list: [{ name: "Mona", phone: "0100", lastDay: "2026-12-02" }] });
    expect(answer.offers.map((each) => each.id)).toEqual(["a"]);
  });
});

const none: AdviceAnswer = { today: "2027-01-31", confirmed: 0, waiting: { orders: 0, money: {}, peak: null, list: [] }, stopped: [], together: null,
  slow: null, once: { people: 0, money: {}, list: [] }, offers: [] };
const day = (name: string, hours: Record<string, number>): ServerSalesDay => ({ day: name, orders: 1, confirmed: 1, cancelled: 0, ignored: 0, byHour: [], confirmSeconds: null, items: [],
  sales: { total: { EGP: Object.values(hours).reduce((a, b) => a + b, 0) }, unpriced: 0, hours: { EGP: hours }, count: {}, lost: { cancelled: [0, {}], ignored: [0, {}], waiting: [0, {}] },
    modes: { dine_in: [1, 1, {}], delivery: [0, 0, {}], pickup: [0, 0, {}] }, tables: {}, offers: [], pairs: [] } });
/** 28 days before 31 January 2027, open every day; Tuesdays (5, 12, 19, 26) sell little from 2 to 4 PM. */
const month = Array.from({ length: 28 }, (_, n) => {
  const name = `2027-01-${String(n + 3).padStart(2, "0")}`, tuesday = new Date(`${name}T00:00:00Z`).getUTCDay() === 2;
  return day(name, { 9: 50_000, 14: tuesday ? 10_000 : 41_000 });
});
const input = (advice: Partial<AdviceAnswer>, over: Partial<AdviceInput> = {}, since = "2026-12-01"): AdviceInput => ({ advice: { ...none, ...advice },
  data: { today: "2027-01-31", hour: 12, since, days: month, menu: [] } as SalesData, currency: "EGP", locale: "en", age: 61, itemName: (item) => item.name, skipped: new Set(), ...over });

describe("the suggestions", () => {
  it("puts the most valuable first, each with one sentence", () => {
    const { list, later } = suggest(input({ confirmed: 340,
      waiting: { orders: 28, money: { EGP: 256_000 }, peak: { hour: 14, orders: 19 }, list: [] },
      stopped: [{ name: "Mona", phone: "0100", orders: 5, lastDay: "2027-01-01", monthly: { EGP: 190_000 } }],
      together: { item: { name: "Latte" }, orders: 340, partner: { name: "Croissant", minor: 4_500, currency: "EGP" } } }));
    expect(later).toEqual([]);
    // each sentence says how much and over what time
    expect(list.map((card) => [card.id, card.amount, card.unit, card.line])).toEqual([
      ["waiting", 256_000, "not confirmed, in 30 days", "28 orders worth EGP\u00a02,560 were not confirmed in the last 30 days. 19 of them came between 2 PM and 4 PM."],
      ["stopped", 190_000, "a month, from people who stopped", "1 regular customer stopped ordering. They used to pay about EGP\u00a01,900 a month."],
      ["together", 153_000, "more in 30 days, if 1 in 10 adds it", "340 orders in the last 30 days had Latte and nothing else. If 1 in 10 of them adds Croissant, that is EGP\u00a01,530 more."],
      ["quiet", 132_800, "a month below other days", "Tuesday 2 PM to 4 PM sells about EGP\u00a01,328 a month less than other days at the same hours."]]);
    // the colour and the sign follow what it means for the owner: money being lost, a gap to look at, a chance to earn
    expect(list.map((card) => [card.tone, card.sign])).toEqual([["bad", -1], ["bad", -1], ["good", 1], ["watch", -1]]);
    expect(list.every((card) => card.tip.length > 0)).toBe(true);
  });

  it("never rounds up money the owner might gain", () => {
    const { list } = suggest(input({ confirmed: 200, together: { item: { name: "Latte" }, orders: 106, partner: { name: "Croissant", minor: 6_000, currency: "EGP" } } }));
    expect(list.find((card) => card.id === "together")?.amount).toBe(63_600);
  });

  it("says when a part will be ready instead of guessing, and nothing at all when there is nothing to do", () => {
    const early = suggest(input({ confirmed: 12 }, { age: 3 }));
    expect([early.list, early.later.map((each) => [each.id, each.when])]).toEqual([[], [["stopped", "In 3 weeks"], ["together", "At 100 orders"],
      ["quiet", "In 4 weeks"], ["falling", "In 8 weeks"], ["slow", "In 2 weeks"], ["once", "In 3 weeks"], ["price", "In 4 weeks"], ["unsold", "In 4 weeks"], ["busy", "In 3 weeks"]]]);
    const even = suggest(input({ confirmed: 500 }, { data: { today: "2027-01-31", hour: 12, since: "2026-12-01", menu: [],
      days: month.map((each) => day(each.day, { 9: 50_000, 14: 41_000 })) } }));
    expect([even.list, even.later]).toEqual([[], []]);
  });

  it("leaves out people this phone was told not to message", () => {
    const stopped = [{ name: "Mona", phone: "0100", orders: 5, lastDay: "2027-01-01", monthly: { EGP: 1_000 } }];
    expect(suggest(input({ stopped, confirmed: 200 }, { skipped: new Set(["0100"]) })).list.map((card) => card.id)).toEqual(["quiet"]);
  });
});

/** 8 weeks before 31 January 2027: the latte sells half as much in the last 4, the cake steadily; mornings only. */
const weeks = Array.from({ length: 56 }, (_, n) => {
  const name = new Date(Date.UTC(2027, 0, 31) - (56 - n) * 86_400_000).toISOString().slice(0, 10);
  const lattes = n < 28 ? 4 : 2;
  const made = day(name, { 9: lattes * 7_000 + 4 * 9_000 });
  made.sales!.count = { 9: 6 };
  made.sales!.offers = n === 30 ? [["d1", "Tuesday deal", 2, { EGP: 1_000 }, 100]] : [];
  made.items = [["Latte", lattes, lattes * 7_000, { 9: lattes }, { id: "latte", money: {} }], ["Cheesecake", 4, 36_000, { 9: 4 }, { id: "cake", money: {} }]];
  return made;
});
const menu: SalesData["menu"] = [["latte", "Latte", "لاتيه"], ["cake", "Cheesecake", "تشيز كيك"], ["tea", "Tea", "شاي"]];

describe("the suggestions from the daily totals", () => {
  const made = () => suggest(input({ offers: [{ id: "d1", kind: "order_off", on: true, pct: 10 }] },
    { data: { today: "2027-01-31", hour: 12, since: "2026-12-01", days: weeks, menu } as SalesData }));

  it("orders by amount with the ones without an amount last, each with a short title for its line", () => {
    const { list } = made(), amounts = list.map((card) => card.amount);
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
    expect(list.slice(-3).map((card) => [card.id, card.title])).toEqual([["offer", "“Tuesday deal” is barely used"], ["unsold", "1 item did not sell"], ["busy", "Busy: Monday 8 AM to 10 AM"]]);
    expect(list.at(-1)?.line).toBe("Monday 8 AM to 10 AM is your busy time: you usually sell 4 × Cheesecake then.");
    expect(list.find((card) => card.id === "falling")?.title).toBe("Latte is selling less");
  });

  it("finds the item that fell, a small price step on the best seller, the barely used offer and what never sold", () => {
    const all = made().list;
    const line = (id: string) => all.find((card) => card.id === id)?.line;
    expect(line("falling")).toBe("Latte sold 56 in the last 4 weeks, down from 112 in the 4 before: EGP\u00a03,920 less.");
    expect(line("price")).toBe("EGP\u00a05 more on Cheesecake would bring about EGP\u00a0600 more a month, if sales stay the same.");
    expect(line("offer")).toBe("Your offer “Tuesday deal” was used 2 times in the last 30 days.");
    expect(line("unsold")).toBe("1 item did not sell in the last 30 days.");
  });
});

describe("the Arabic sentences", () => {
  it("end with one full stop after money, whose Arabic form has its own", () => {
    const worth = new Intl.NumberFormat("ar-EG", { style: "currency", currency: "EGP", maximumFractionDigits: 0 }).format(636);
    const t = adviceCopy.ar;
    for (const line of [t.togetherLine(3, "لاتيه", "كيك", worth), t.fallingLine("لاتيه", 20, 10, worth), t.slowLine("2 م", "4 م", 9, 3, worth), t.onceLine(3, worth)]) {
      expect(line).not.toMatch(/\.\u200f?\./);
      expect(line).toMatch(/\.\u200f?$/);
    }
    expect(t.slowLine("2 م", "4 م", 9, 3, "").endsWith(".")).toBe(true);
  });
});
