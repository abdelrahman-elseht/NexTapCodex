// Owns "What to do" under Sales: what the Worker reads from the full orders (domain/order-advice.ts) and how each
// suggestion turns it into an amount and a sentence, or waits for more data. No real customers.
import { describe, expect, it } from "vitest";
import { readAdvice } from "../../workers/phase1-foundation/src/domain/order-advice";
import { suggest } from "../../apps/owner/order-history/advice";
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
    expect(waiting.list.map((one) => [one.id, one.hour, one.items])).toEqual([["d", 19, [["Latte", 1]]], ["c", 15, [["Latte", 1]]],
      ["b", 14, [["Cheesecake", 1]]], ["a", 14, [["Latte", 2]]]]);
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
});

const none: AdviceAnswer = { today: "2027-01-31", confirmed: 0, waiting: { orders: 0, money: {}, peak: null, list: [] }, stopped: [], together: null };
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
    const { todo, later } = suggest(input({ confirmed: 340,
      waiting: { orders: 28, money: { EGP: 256_000 }, peak: { hour: 14, orders: 19 }, list: [] },
      stopped: [{ name: "Mona", phone: "0100", orders: 5, lastDay: "2027-01-01", monthly: { EGP: 190_000 } }],
      together: { item: { name: "Latte" }, orders: 340, partner: { name: "Croissant", minor: 4_500, currency: "EGP" } } }));
    expect(later).toEqual([]);
    expect(todo.map((card) => [card.id, card.amount, card.line])).toEqual([
      ["waiting", 256_000, "28 orders were never confirmed. 19 of them came between 2 PM and 4 PM."],
      ["stopped", 190_000, "1 regular customer stopped ordering. This is what they used to pay."],
      ["together", 153_000, "340 orders had Latte and nothing else. If 1 in 10 adds Croissant, you gain this."],
      ["quiet", 132_900, "Tuesday 2 PM to 4 PM sells less than other days at the same hours."]]);
  });

  it("says when a part will be ready instead of guessing, and nothing at all when there is nothing to do", () => {
    const early = suggest(input({ confirmed: 12 }, { age: 3 }));
    expect([early.todo, early.later.map((each) => [each.id, each.when])]).toEqual([[], [["stopped", "In 3 weeks"], ["together", "At 100 orders"], ["quiet", "In 4 weeks"]]]);
    const even = suggest(input({ confirmed: 500 }, { data: { today: "2027-01-31", hour: 12, since: "2026-12-01", menu: [],
      days: month.map((each) => day(each.day, { 9: 50_000, 14: 41_000 })) } }));
    expect([even.todo, even.later]).toEqual([[], []]);
  });

  it("leaves out people this phone was told not to message", () => {
    const stopped = [{ name: "Mona", phone: "0100", orders: 5, lastDay: "2027-01-01", monthly: { EGP: 1_000 } }];
    expect(suggest(input({ stopped, confirmed: 200 }, { skipped: new Set(["0100"]) })).todo.map((card) => card.id)).toEqual(["quiet"]);
  });
});
