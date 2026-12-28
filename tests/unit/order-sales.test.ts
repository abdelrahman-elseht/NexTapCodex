// Owns the Sales page's numbers (docs/specs/ui-refactor/SALES_SCREEN.md): what a day keeps (domain/order-day-summary.ts),
// the sales read and regular customers (domain/order-sales.ts) and the app's adding up (apps/owner/order-history/sales.ts),
// with the edge cases: midnight, a cancel after the day was saved, renamed and deleted items, offers, options, days with no
// money, very busy days, another branch. Order rows sit in Node's SQLite, D1 has the real tables. No real customers.
import { describe, expect, it, vi } from "vitest";
import { priceOrder, pricingSource } from "../../workers/phase1-foundation/src/domain/order-pricing";
import { readRegulars } from "../../workers/phase1-foundation/src/domain/order-sales";
import { packOldDayItems } from "../../workers/phase1-foundation/src/domain/order-history-store";
import { readHistory } from "../../workers/phase1-foundation/src/domain/order-history";
import { fromServer, type ServerOrder } from "../../apps/owner/order-history/server";
import { activeSteps, arabicNames, bestWeekday, busiestSquare, cell, change, daysIn, itemMoneyBefore, lostCompared, moneyBars, moneyBefore, neverSold, soldIn, summarise, summaryBefore, type SalesData } from "../../apps/owner/order-history/sales";
import { moneyTone } from "../../apps/owner/order-history/change";
import { salesCopy } from "../../apps/owner/order-history/sales-copy";
import { shares } from "../../apps/owner/order-history/sales-parts";
import { hourName } from "../../apps/shared/clock";
import { at, cafe, cake, CAIRO, latte, night, order, type Line } from "../fixtures/order-sales-cafe";
import { historyD1 } from "../fixtures/order-history-d1";

const sumOf = (data: SalesData, range: "today" | "7" | "30" | "all" = "30", weekday: number | null = null) => summarise(daysIn(data, range, weekday), data.today);

describe("what a day keeps", () => {
  it("reads the same after an old day's items are packed, packs only days past the orders' keeping, and keeps the day when its packed items are damaged", async () => {
    const { book, d1, send, read } = await cafe();
    await send("a", at(1, 9), order([latte({ quantity: 2, minor: 16_000, options: ["حليب: شوفان"], optionMinors: [2_000] }), cake()], { total: 25_000 }));
    await book.nightly(d1.db, night(1));
    await book.prune(night(1));
    await send("b", at(20, 9), order([cake()]));
    await book.nightly(d1.db, night(20));
    const later = at(1, 9) + 50 * 86_400_000, before = await read(later, true);
    expect(await packOldDayItems(d1.db, new Date(at(1, 9) + 40 * 86_400_000))).toBe(0);
    expect(await packOldDayItems(d1.db, new Date(later))).toBe(1);
    expect(d1.file.prepare("SELECT day,items_json IS NULL AS packed,items_gz IS NULL AS whole FROM page_order_days ORDER BY day").all().map((row) => ({ ...row })))
      .toEqual([{ day: "2026-12-01", packed: 1, whole: 0 }, { day: "2026-12-20", packed: 0, whole: 1 }]);
    expect(await read(later, true)).toEqual(before);
    expect(await packOldDayItems(d1.db, new Date(later))).toBe(0);
    // the nightly run leaves a packed day as it is
    await book.nightly(d1.db, later);
    expect(await read(later, true)).toEqual(before);
    d1.file.exec("UPDATE page_order_days SET items_gz=x'00' WHERE day='2026-12-01'");
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const damaged = await read(later, true);
    expect(errors).toHaveBeenCalledOnce();
    errors.mockRestore();
    expect(damaged.days.map((day) => [day.day, day.orders, day.items.length])).toEqual(before.days.map((day) => [day.day, day.orders, day.day === "2026-12-01" ? 0 : day.items.length]));
  });

  it("keeps items by their menu id with options, paid extras, meal offers, offers, lost money and what goes together", async () => {
    const { book, d1, send, read } = await cafe();
    await send("a", at(10, 9), order([latte({ quantity: 2, minor: 16_000, options: ["Milk: Oat", "Size: Large"], optionMinors: [2_000, 0] }), cake()],
      { offers: ["Buy 2 get 1"], offerIds: ["b2g1"], offerMinors: [7_000], total: 18_000 }));
    await send("b", at(10, 9, 5), order([latte(), { name: "Breakfast set", members: ["cake", "latte"], minor: 12_000 }, cake({ problem: "sold_out" })]));
    await send("ignored", at(10, 20), order([latte()]), "ignore");
    await send("unanswered", at(10, 21), order([cake()]), null);
    await book.nightly(d1.db, night(10));
    const sum = sumOf(await read(at(11, 9)));
    expect([sum.orders, sum.priced, sum.unpriced, sum.money]).toEqual([2, 2, 0, { EGP: 37_000 }]);
    expect(sum.items.get("i:latte")).toMatchObject({ quantity: 3, minor: 23_000, options: [{ label: "Milk: Oat", quantity: 2, minor: 2_000 }, { label: "Size: Large", quantity: 2, minor: 0 }] });
    expect(sum.items.get("i:cake")).toMatchObject({ quantity: 1, minor: 9_000 });   // the sold-out line was not sold
    expect(sum.items.get("m:Breakfast set")).toMatchObject({ meal: true, quantity: 1, members: ["cake", "latte"] });
    expect(sum.offers).toEqual([{ key: "b2g1", name: "Buy 2 get 1", orders: 1, money: { EGP: 18_000 }, offMinor: 7_000 }]);
    // the one staff marked fake is counted apart, never as lost money
    expect(sum.lost).toEqual({ cancelled: { orders: 0, money: {} }, waiting: { orders: 1, money: { EGP: 9_000 } } });
    expect(sum.fake).toBe(1);
    expect(sum.tables).toEqual([["4", 2]]);
    expect(sum.modes.dine_in).toEqual({ orders: 2, priced: 2, money: { EGP: 37_000 } });
    expect(sum.pairs).toContainEqual({ first: "i:cake", second: "i:latte", orders: 1 });
    expect(sum.confirmSeconds).toBe(90);
    // the day row names nobody
    const row = d1.file.prepare("SELECT sales_json||items_json AS text FROM page_order_days").get() as { text: string };
    expect(row.text).not.toMatch(/Mona|phone|201/);
  });

  it("counts an order with no priced line as without a price, and keeps the total of one with some", async () => {
    const { book, d1, send, read, regulars } = await cafe();
    const gone = (extra: Partial<Line> = {}) => latte({ minor: undefined, problem: "option", ...extra });
    // the Worker still sends totals for them: 0, or the delivery fee alone
    await send("none", at(10, 9), order([gone(), cake({ minor: undefined, problem: "gone" })], { total: 0 }));
    await send("some", at(10, 10), order([gone(), cake()]));
    await send("lost", at(10, 11), order([gone()], { total: 2_000 }), "ignore");
    for (const id of ["d1", "d2", "d3"]) await send(id, at(10, 12), order([gone()], { total: 2_000, mode: "delivery", tableNumber: undefined, phone: "201000000001", customerName: "Ali" }));
    await book.nightly(d1.db, night(10));
    const sum = sumOf(await read(at(11, 9)));
    expect([sum.orders, sum.priced, sum.unpriced, sum.money]).toEqual([5, 1, 4, { EGP: 9_000 }]);
    expect(sum.modes.delivery).toEqual({ orders: 3, priced: 0, money: {} });
    expect(sum.fake).toBe(1);
    expect((await regulars(at(11, 9))).customers).toEqual([{ name: "Ali", phone: "201000000001", orders: 3, money: {} }]);
    const history = await readHistory(d1.db, book, "page-1", { timeZone: CAIRO, now: at(11, 9) });
    expect(history.days!.map((day) => [day.unpriced, day.money])).toEqual([[4, { EGP: 9_000 }]]);
    const listed = history.orders.map((one) => fromServer(one as unknown as ServerOrder, "page-1"));
    expect(listed.find((one) => one.id === "none")!.prices).toBeUndefined();
    expect(listed.find((one) => one.id === "some")!.prices!.total).toBe(9_000);
  });

  it("takes the server's own pricing for the ids, the meal's items and what each option added", () => {
    const source = pricingSource(JSON.stringify([
      [{ id: "latte", title: { en: "Latte" }, priceMinor: 5_000, categoryIds: ["c"], options: [{ title: { en: "Milk" }, values: [{ label: { en: "Oat" }, priceMinorDelta: 1_000 }] }] },
        { id: "cake", title: { en: "Cake" }, priceMinor: 9_000, categoryIds: ["c"] }],
      [{ id: "c" }], [{ productIds: ["latte", "cake"], title: "Set", priceMinor: 12_000, endsAtUtc: "2027-01-01T00:00:00Z" }], null, null,
      [{ id: "ten", kind: "order_off", on: true, pct: 10 }], false, "EGP"]))!;
    const priced = priceOrder(source, [{ id: "latte", name: "Latte", quantity: 3, options: ["Milk: Oat"] }, { id: "__bundle_offer_0", name: "Set", quantity: 1 }, { id: "gone", name: "Old", quantity: 1 }],
      { mode: "dine_in", now: new Date(at(10, 12)), timeZone: CAIRO, language: "en" })!;
    expect(priced.detail).toEqual({ lines: [{ id: "latte", optionMinors: [3_000] }, { members: ["latte", "cake"] }, {}], offerIds: ["ten"] });
  });

  it("stays far below D1's row limit on a very busy day with a big menu", async () => {
    const { book, d1, send } = await cafe();
    const lines = (from: number) => Array.from({ length: 30 }, (_, index): Line => ({ name: `Dish with a long Arabic name طبق كبير ${from + index}`, id: `product-${from + index}-${"x".repeat(30)}`, minor: 100,
      options: Array.from({ length: 8 }, (_, option) => `Group ${option}: a long choice name ${(from + index + option) % 40}`), optionMinors: [1, 0, 0, 0, 0, 0, 0, 0] }));
    for (let index = 0; index < 40; index += 1) await send(`o${index}`, at(10, index % 24), order(lines(index * 30 % 600)));
    await book.nightly(d1.db, night(10));
    const size = d1.file.prepare("SELECT length(sales_json)+length(items_json) AS bytes,json_array_length(items_json) AS items,json_array_length(sales_json,'$.pairs') AS pairs FROM page_order_days").get() as { bytes: number; items: number; pairs: number };
    expect(size.items).toBe(300);
    expect(size.pairs).toBeLessThanOrEqual(500);
    expect(size.bytes).toBeLessThan(900_000);
  });
});

describe("the sales read", () => {
  it("splits at local midnight and takes a cancel made after the day was saved", async () => {
    const { book, d1, send, read } = await cafe();
    await send("late", at(10, 23, 59), order([latte()]));
    await send("early", at(11, 0, 0), order([latte()]));
    await book.nightly(d1.db, night(10));
    let data = await read(at(11, 0, 20));
    expect(data.days.map((day) => [day.day, day.confirmed])).toEqual([["2026-12-10", 1], ["2026-12-11", 1]]);
    await book.staffCancel("late", "Mona", 0, at(11, 0, 30));
    data = await read(at(11, 9));
    expect(sumOf(data).money).toEqual({ EGP: 7_000 });
    expect(sumOf(data).lost.cancelled).toEqual({ orders: 1, money: { EGP: 7_000 } });
    await book.nightly(d1.db, night(11));
    expect(sumOf(await read(at(12, 9))).lost.cancelled.orders).toBe(1);
  });

  it("does not call today's waiting order lost, and counts it lost from tomorrow", async () => {
    const { send, read } = await cafe();
    await send("w", at(10, 12), order([latte()]), null);
    expect(sumOf(await read(at(10, 13))).lost.waiting.orders).toBe(0);
    expect(sumOf(await read(at(11, 13))).lost.waiting.orders).toBe(1);
  });

  it("keeps a renamed item as one item under its new name, and a deleted one under its last name", async () => {
    const { book, d1, send, read } = await cafe();
    await send("old", at(9, 12), order([latte(), cake()]));
    await book.nightly(d1.db, night(9));
    await send("new", at(10, 12), order([latte({ name: "Caffè latte" })]));
    const data = await read(at(10, 13));
    const sum = sumOf(data);
    expect(sum.items.get("i:latte")).toMatchObject({ name: "Caffè latte", quantity: 2, minor: 14_000 });
    expect(sum.items.get("i:cake")).toMatchObject({ name: "Cheesecake", quantity: 1 });
    expect(neverSold([["latte", "Caffè latte", "لاتيه"], ["tea", "Tea", "شاي"]], sum, "ar")).toEqual(["شاي"]);
  });

  it("does not list an item as never sold when a meal offer with it sold, and joins lines with no menu id by name", async () => {
    const { send, read } = await cafe();
    await send("meal", at(10, 12), order([{ name: "Set", members: ["cake"], minor: 12_000 }]));
    await send("priced", at(10, 12, 1), order([latte()]));
    await send("old-page", at(10, 12, 2), order([{ name: "Latte", quantity: 2 }], { total: null }));
    const sum = sumOf(await read(at(10, 13)));
    expect([...sum.items.keys()].sort()).toEqual(["i:latte", "m:Set"]);
    expect(sum.items.get("i:latte")!.quantity).toBe(3);
    expect(sum.unpriced).toBe(1);
    expect(neverSold([["cake", "Cheesecake", "كيك"], ["latte", "Latte", "لاتيه"]], sum, "en")).toEqual([]);
  });

  it("shows a day counted before money was saved as orders only, and compares nothing with it", async () => {
    const { d1, send, read } = await cafe();
    d1.file.prepare(`INSERT INTO page_order_days (page_id,day,orders,confirmed,cancelled,ignored,blocked,dine_in,delivery,pickup,stamped,by_hour,updated_at)
      VALUES ('page-1','2026-12-02',5,4,1,0,0,5,0,0,0,?,'now')`).run(JSON.stringify(Array.from({ length: 24 }, (_, hour) => hour === 9 ? 5 : 0)));
    await send("now", at(10, 12));
    const data = await read(at(10, 13));
    const sum = sumOf(data);
    expect([sum.orders, sum.priced, sum.unpriced, sum.money, sum.byHour[9]]).toEqual([5, 1, 4, { EGP: 7_000 }, 5]);
    expect(moneyBefore(data, "7", null)).toBeNull();
  });

  it("answers an empty café, and only the asked branch", async () => {
    const d1 = historyD1();
    const one = await cafe("page-1", d1), two = await cafe("page-2", d1);
    expect((await one.read(at(10, 9))).days).toEqual([]);
    await two.send("b", at(10, 12));
    await two.book.nightly(d1.db, night(10));
    expect((await one.read(at(11, 9))).days).toEqual([]);
    expect((await two.read(at(11, 9))).days).toHaveLength(1);
  });

  it("brings 60 days, and everything only when asked", async () => {
    const { book, d1, send, read } = await cafe();
    await send("old", Date.UTC(2026, 8, 1, 10));
    await book.nightly(d1.db, Date.UTC(2026, 8, 2, 0, 15));
    expect((await read(at(11, 9))).days).toEqual([]);
    expect((await read(at(11, 9), true)).days.map((day) => day.day)).toEqual(["2026-09-01"]);
  });
});

describe("regular customers", () => {
  const delivery = (phone: string, name: string, total = 10_000) => order([latte({ minor: total })], { mode: "delivery", tableNumber: undefined, phone, customerName: name });

  it("groups every order with a number, three or more, newest name, one week day when asked", async () => {
    const { book, d1, send, regulars } = await cafe();
    // Tuesdays 1, 8 and Wednesday 9 December
    await send("a", at(1, 12), delivery("201000000001", "Ali"));
    await send("b", at(8, 12), delivery("201000000001", "Ali"));
    await book.nightly(d1.db, night(8));
    await send("c", at(9, 12), delivery("201000000001", "Ali H"));
    await send("two", at(9, 13), delivery("201000000002", "Sara"));
    await send("two-again", at(9, 14), delivery("201000000002", "Sara"));
    // a table guest who left a number counts too; an order with no number never does
    for (const id of ["t1", "t2", "t3"]) await send(id, at(9, 15), order([latte()], { phone: "201000000003", customerName: "Nour" }));
    for (const id of ["n1", "n2", "n3"]) await send(id, at(9, 15), order([latte()], { customerName: "Nameless" }));
    await send("ignored", at(9, 16), delivery("201000000002", "Sara"), "ignore");
    expect(await regulars(at(10, 9))).toEqual({ count: 2, customers: [{ name: "Ali H", phone: "201000000001", orders: 3, money: { EGP: 30_000 } },
      { name: "Nour", phone: "201000000003", orders: 3, money: { EGP: 21_000 } }] });
    expect((await regulars(at(10, 9), "2026-12-05")).customers.map((person) => person.name)).toEqual(["Nour"]);   // Ali has two orders since then
    expect((await regulars(at(10, 9), undefined, 2)).count).toBe(0);   // Ali has two Tuesday orders only, Nour none
  });

  it("never looks past 45 days, whatever is asked", async () => {
    const { book, d1, send, regulars } = await cafe();
    for (const id of ["a", "b", "c"]) await send(id, at(1, 12), delivery("201000000001", "Ali"));
    await book.nightly(d1.db, night(1));
    expect((await regulars(at(20, 9), "2020-01-01")).count).toBe(1);
    expect((await regulars(at(1, 9) + 46 * 86_400_000, "2020-01-01")).count).toBe(0);
  });
});

describe("the page's own adding up", () => {
  it("compares with the days before, the last one only up to this hour", async () => {
    const { send, read } = await cafe();
    await send("this", at(10, 12));                        // today 10 Dec
    await send("week-ago-early", at(3, 9));                 // the same week day last week
    await send("week-ago-late", at(3, 20));
    await send("before", at(1, 12));
    const data = await read(at(10, 13));
    expect(sumOf(data, "7").money).toEqual({ EGP: 7_000 });
    expect(moneyBefore(data, "7", null)).toEqual({ EGP: 14_000 });
    expect(change(sumOf(data, "7").money, moneyBefore(data, "7", null))).toBe(-50);
    expect(itemMoneyBefore(data, "7", null, "i:latte")).toBe(14_000);
    expect(moneyBefore(data, "today", null)).toBeNull();
    expect(change({ EGP: 5 }, {})).toBeNull();
    expect(moneyBefore({ ...data, since: "2026-12-05" }, "7", null)).toBeNull();
    // the same cut for orders and items, so "more orders" and "each paid more" compare like with like
    const before = summaryBefore(data, "7", null)!;
    expect([before.orders, before.priced, before.items.get("i:latte")?.quantity]).toEqual([2, 2, 2]);
    expect(summaryBefore(data, "today", null)).toBeNull();
  });

  it("compares lost orders over whole days only, up to yesterday", async () => {
    const { send, read } = await cafe();
    await send("old-1", at(1, 12), order([latte()]), "ignore");
    await send("old-2", at(2, 12), order([latte()]), null);
    await send("old-3", at(2, 13), order([latte()]), null);
    await send("new", at(8, 12), order([latte()]), null);
    await send("today", at(15, 9), order([latte()]), null);
    const data = await read(at(15, 10));
    // a fake one is not a lost order, and today is not over
    expect(lostCompared({ ...data, since: "2026-12-01" }, "7", null)).toEqual({ now: 1, before: 2, days: 7 });
    expect(lostCompared(data, "today", null)).toBeNull();
    expect(lostCompared({ ...data, since: "2026-12-05" }, "7", null)).toBeNull();
  });

  it("colours a change by what it means and says why the money moved", () => {
    expect([30, 3, 2, 0, -2, -3, -9, -10, -60].map(moneyTone)).toEqual(["good", "good", "same", "same", "same", "watch", "watch", "bad", "bad"]);
    expect(salesCopy.en.why(8, true, "", false)).toBe("8 more orders, and each paid about the same.");
    expect(salesCopy.en.why(1, false, "EGP 5", true)).toBe("1 fewer order, but each paid EGP 5 more.");
    expect(salesCopy.en.why(0, false, "EGP 5", false)).toBe("About the same number of orders, and each paid EGP 5 less.");
    // an order with no price is not in the average, and the words say so
    expect([salesCopy.en.average("EGP 5"), salesCopy.en.average("EGP 5", true)]).toEqual(["about EGP 5 each", "about EGP 5 per priced order"]);
    // Arabic money ends with its own full stop, so no second one
    expect(salesCopy.ar.why(3, true, "5 ج.م.\u200f", true)).toBe("3 طلبات أكثر، ومتوسط الطلب أعلى بمبلغ 5 ج.م.\u200f");
  });

  it("limits everything to one week day and finds what sold in a square", async () => {
    const { send, read } = await cafe();
    await send("tue1", at(1, 18), order([latte({ quantity: 2, minor: 14_000 })]));
    await send("tue2", at(8, 19), order([cake()]));
    await send("thu", at(10, 18), order([latte()]));
    const data = await read(at(10, 20));
    const tuesdays = daysIn(data, "30", 2);
    expect(tuesdays.map((day) => day.day)).toEqual(["2026-12-01", "2026-12-08"]);
    expect(summarise(tuesdays, data.today).money).toEqual({ EGP: 23_000 });
    expect(cell(tuesdays, 2, 18)).toEqual({ orders: 2, money: { EGP: 23_000 } });
    expect(soldIn(summarise(tuesdays, data.today), 18).map((item) => [item.name, item.quantity, item.minor])).toEqual([["Latte", 2, 14_000], ["Cheesecake", 1, 9_000]]);
    expect(moneyBars(data, "7").bars.map((bar) => [bar.key, bar.money])).toEqual([["2026-12-04", 0], ["2026-12-05", 0], ["2026-12-06", 0], ["2026-12-07", 0], ["2026-12-08", 9_000], ["2026-12-09", 0], ["2026-12-10", 7_000]]);
  });

  it("names the best week day and the busiest square for the first sentences", async () => {
    const { send, read } = await cafe();
    await send("tue", at(1, 18), order([latte({ minor: 20_000 })]));
    await send("wed", at(2, 9), order([latte()]));
    await send("wed2", at(2, 9, 5), order([latte()]));
    await send("today", at(10, 12), order([latte({ minor: 90_000 })]));
    const data = await read(at(10, 13));
    expect(bestWeekday(data.days, data.today)).toBe(2);   // Tuesday; today is not over, so it does not count
    expect(busiestSquare(data.days)).toEqual({ weekday: 3, hour: 8 });
    expect(bestWeekday(daysIn(data, "today", null), data.today)).toBeNull();
    expect(busiestSquare([])).toBeNull();
  });

  it("draws weeks, then months, when the days are many", () => {
    const day = (name: string) => ({ day: name, orders: 1, confirmed: 1, cancelled: 0, ignored: 0, byHour: [], confirmSeconds: null, sales: null, items: [] });
    const data = (first: string): SalesData => ({ today: "2026-12-10", hour: 12, since: first, menu: [], days: [day(first), day("2026-12-10")] });
    expect(moneyBars(data("2026-10-01"), "all").unit).toBe("week");
    expect(moneyBars(data("2025-12-01"), "all")).toMatchObject({ unit: "month" });
    expect(moneyBars(data("2025-12-01"), "all").bars).toHaveLength(13);
  });

  it("starts a late café's day in the evening, and writes AM and PM", () => {
    const hours = Array.from({ length: 24 }, (_, hour) => hour >= 18 || hour < 2 ? 1 : 0);
    expect(activeSteps(hours, 2)).toEqual([18, 20, 22, 0]);
    expect(activeSteps(hours)[0]).toBe(18);
    expect(activeSteps(new Array(24).fill(0))).toEqual([]);
    expect([hourName(0, "en"), hourName(12, "en"), hourName(20, "ar"), hourName(26, "en")]).toEqual(["12 AM", "12 PM", "8 م", "2 AM"]);
    expect(shares([1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(100);
    expect(shares([0, 0, 0])).toEqual([0, 0, 0]);
  });
});

describe("a saved day that cannot be read", () => {
  it("keeps that day's stored totals in Sales and names it under regular customers", async () => {
    const { book, d1, send, read } = await cafe();
    const from = (phone: string) => order([latte()], { customerName: "Guest", phone });
    await send("a", at(10, 9), from("0100"));
    for (const id of ["b", "c", "d"]) await send(id, at(11, 9, id.charCodeAt(0) - 97), from("0100"));
    await book.nightly(d1.db, night(10));
    await book.nightly(d1.db, night(11));
    d1.file.prepare("UPDATE page_order_records SET data=? WHERE day=?").run(new Uint8Array([1, 2, 3]), "2026-12-10");
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const day = (await read(at(14, 9))).days.find((entry) => entry.day === "2026-12-10");
    expect([day?.confirmed, day?.sales?.total]).toEqual([1, { EGP: 7_000 }]);
    // the book's rows gone: only the saved days are left to count from
    const saved = (from?: string) => readRegulars(d1.db, { history: async () => [] }, "page-1", { timeZone: CAIRO, now: at(14, 9), from });
    const answer = await saved();
    expect([answer.failed, answer.customers.map((person) => person.orders)]).toEqual([["2026-12-10"], [3]]);
    expect((await saved("2026-12-11")).failed).toBeUndefined();
    log.mockRestore();
  });
});

describe("item names on the Arabic page", () => {
  it("uses the menu's Arabic name, keeps the sold name of a deleted item and never lists a hidden one as not sold", async () => {
    const { send, read } = await cafe();
    await send("a", at(10, 9), order([latte(), cake(), { name: "Latte + Cheesecake", members: ["latte", "cake"], minor: 12_000 }]));
    const data = { ...await read(at(10, 12)), menu: [["latte", "Latte", "لاتيه"], ["tea", "Tea", "شاي", 1]] as SalesData["menu"] };
    const sum = sumOf(arabicNames(data));
    expect([sum.items.get("i:latte")?.name, sum.items.get("i:cake")?.name]).toEqual(["لاتيه", "Cheesecake"]);
    expect([...sum.items.values()].find((item) => item.meal)?.name).toBe("Latte + Cheesecake");
    const both = sumOf(arabicNames({ ...data, menu: [["latte", "Latte", "لاتيه"], ["cake", "Cheesecake", "تشيز كيك"]] }));
    expect([...both.items.values()].find((item) => item.meal)?.name).toBe("لاتيه + تشيز كيك");
    expect(neverSold(data.menu, sum, "ar")).toEqual([]);
  });
});
