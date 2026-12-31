// The money of an order with a customer's gift (put on by staff, or by the guest in their cart), once it is called off and the gift is
// back with the customer (cancelled by staff or the guest, or ignored), on real D1: the history, the sales totals, the nightly day, the
// staff's card check, the owner app's copy of the order, and two events at once (the order's stamp included).
// Excludes putting the gift on (phase1-counter-gift.test.ts, phase1-loyalty-gift.test.ts).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { giftedOrder, readGift } from "../../apps/owner/order-gift/store";
import { fromServer, type ServerOrder } from "../../apps/owner/order-history/server";
import { returnGift } from "../../workers/phase1-foundation/src/domain/loyalty-gift-hold";
import { cancelConfirmedOrder } from "../../workers/phase1-foundation/src/domain/order-staff-cancel";
import { loyaltyCardSecret } from "../../workers/phase1-foundation/src/domain/loyalty-keys";
import { OrderBook, orderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import { readPacks, storedSalesDays } from "../../workers/phase1-foundation/src/domain/order-history-store";
import { FREE_LATTE, GiftShop, json, PHONE, type Json } from "../fixtures/loyalty-gift-shop";

/** One latte 50.00 and one cake 80.00, tax 10%: 143.00; with the latte free 88.00. */
const FULL = 14300, WITH_GIFT = 8800;
const BACK = { gift: { state: "back", totalMinor: FULL, currency: "EGP" } };

describe("an order with a gift, once it is called off", () => {
  let shop: GiftShop;
  beforeAll(async () => {
    shop = await GiftShop.open("phase1-counter-gift-cancel");
    await shop.program();
    await shop.signIn();
    const omar = (await shop.DB.prepare("SELECT id FROM counter_cashiers WHERE name='Omar'").first<string>("id"))!;
    expect((await shop.counter("/sign-in", { cashierId: omar, pin: "9876" })).status).toBe(200);
  });
  afterAll(async () => shop?.close());
  beforeEach(async () => {
    await shop.reset();
    await shop.DB.batch([shop.DB.prepare("DELETE FROM page_order_records"), shop.DB.prepare("DELETE FROM page_order_days")]);
    expect((await shop.program({ gift: FREE_LATTE })).status).toBe(200);
    await shop.stamps(3);
  });
  afterEach(() => { vi.restoreAllMocks(); });

  const device = "11111111-1111-4111-8111-111111111111";
  const sent = async (body: Json = {}) => {
    const answer = await shop.send({ phone: PHONE, ...body }, { device });
    expect(answer.status).toBe(202);
    return (await json(answer)).orderId as string;
  };
  const apply = (orderId: string) => shop.counter(`/orders/${orderId}/gift`, { expectTotalMinor: WITH_GIFT });
  const applied = async (orderId: string) => { expect((await apply(orderId)).status).toBe(200); };
  const staffCancel = async (orderId: string) => shop.staff(`branch-a/pager/orders/${orderId}/cancel`, {});
  const guestCancel = async (orderId: string) => { expect((await shop.guest("pager/branch-a/cancel", { orderId }, device)).status).toBe(200); };
  const ignore = async (orderId: string) => { expect((await shop.staff(`branch-a/pager/orders/${orderId}`, { action: "ignore" })).status).toBe(204); };
  const check = async (orderId: string) => (await json(await shop.staff(`branch-a/pager/orders/${orderId}`, { action: "check" }))).order as Json;
  const listed = async (orderId: string) => ((await json(await shop.staff("branch-a/pager/history"))).orders as Json[]).find((order) => order.id === orderId)!;
  const historyDay = async () => (await json(await shop.staff("branch-a/pager/history"))).days[0] as Json;
  const salesDay = async () => (await json(await shop.staff("branch-a/pager/sales"))).days[0] as Json;
  const card = async () => (await shop.row())!;
  /** The gift is on the card once, and nothing holds or has spent it. */
  const backOnce = async (stamps = 3) => expect([(await card()).stamps, (await card()).rewards_redeemed, (await card()).gift_hold_order, await shop.uses()]).toEqual([stamps, 0, null, 0]);
  /** The night's copy in D1: the day's totals and its saved orders. */
  const night = async (orderId: string) => {
    await (orderBook(shop.env, "branch-a") as unknown as { nightly(db: unknown, now: number): Promise<unknown> }).nightly(shop.DB, Date.now() + 86_400_000);
    const [day] = await storedSalesDays(shop.DB, "branch-a", null);
    const orders = [...(await readPacks(shop.DB, "branch-a", day!.day, day!.day)).values()].flat();
    return { sales: JSON.parse(day!.sales!) as Json, order: orders.find((order) => order.id === orderId)! as Json };
  };
  const fullSale = (sale: Json) => {
    expect(sale.prices).toMatchObject({ subtotal: 13000, tax: 1300, total: FULL });
    expect([sale.offers, sale.offerIds, sale.offerMinors]).toEqual([undefined, undefined, undefined]);
    expect(sale.items).toMatchObject([{ q: 1, p: 5000 }, { q: 1, p: 8000 }]);
  };

  const BY = ["staff", "the guest's cart"] as const;
  /** A waiting order with the free latte on it, put there by either. */
  const gifted = async (by: (typeof BY)[number]) => {
    if (by === "the guest's cart") return sent({ gift: await shop.code(), expectTotalMinor: WITH_GIFT });
    const orderId = await sent();
    await applied(orderId);
    return orderId;
  };
  const OFF = [
    { name: "cancelled by staff after a Confirm", kind: "cancelled" as const, off: async (id: string) => { await shop.confirm(id, "a", null); expect((await staffCancel(id)).status).toBe(200); } },
    { name: "cancelled by staff before the gift's use was written", kind: "cancelled" as const, off: async (id: string) => { await shop.DB.prepare("UPDATE order_book SET state='done' WHERE id=?").bind(id).run(); expect((await staffCancel(id)).status).toBe(200); } },
    { name: "cancelled by the guest while it waits", kind: "cancelled" as const, off: guestCancel },
    { name: "ignored", kind: "ignored" as const, off: ignore },
  ];

  it.each(BY.flatMap((by) => OFF.map((one) => ({ ...one, by }))))("put on by $by, $name: full money everywhere, and the card check says the gift is back", async ({ by, kind, off }) => {
    const orderId = await gifted(by);
    await off(orderId);
    await backOnce();
    expect(await check(orderId)).toMatchObject({ state: kind, ...BACK });
    fullSale((await listed(orderId)).sale);
    expect(await historyDay()).toMatchObject({ orders: 1, confirmed: 0, [kind]: 1, money: {} });
    expect((await salesDay()).sales).toMatchObject({ total: {}, offers: [], lost: { [kind]: [1, { EGP: FULL }] } });
    const saved = await night(orderId);
    fullSale(saved.order.sale);
    expect(saved.sales).toMatchObject({ total: {}, offers: [], lost: { [kind]: [1, { EGP: FULL }] } });
    // a cashier's look at it names the full total too
    expect(await json(await shop.counter(`/orders/${orderId}/gift/preview`, {}))).toMatchObject({ usable: false, totalMinor: FULL });
  });

  it.each(BY)("put on by %s: corrects a day already written when the order is cancelled afterwards", async (by) => {
    const orderId = await gifted(by);
    await shop.confirm(orderId, "a", null);
    expect((await night(orderId)).sales.total).toEqual({ EGP: WITH_GIFT });
    await staffCancel(orderId);
    const saved = await night(orderId);
    fullSale(saved.order.sale);
    expect(saved.sales.lost.cancelled).toEqual([1, { EGP: FULL }]);
  });

  // the card check names a gift from the guest's cart only once it is gone from a called-off order
  it.each(BY)("put on by %s: keeps the reduced total while the gift is held or used, one ignored and then confirmed included", async (by) => {
    const orderId = await gifted(by);
    const named = (state: string) => by === "staff" ? { state, totalMinor: WITH_GIFT } : undefined;
    expect((await listed(orderId)).sale.prices.total).toBe(WITH_GIFT);
    expect((await check(orderId)).gift).toEqual(named("held") && expect.objectContaining(named("held")!));
    await ignore(orderId);
    expect((await listed(orderId)).sale.prices.total).toBe(FULL);
    await shop.confirm(orderId, "a", null);
    expect((await listed(orderId)).sale).toMatchObject({ prices: { total: WITH_GIFT }, offerMinors: [5000] });
    expect((await salesDay()).sales.total).toEqual({ EGP: WITH_GIFT });
    expect((await check(orderId)).gift).toEqual(named("used") && expect.objectContaining(named("used")!));
  });

  it.each(BY)("put on by %s: the owner app's copy from before the cancel then reads as the history does", async (by) => {
    const orderId = await gifted(by);
    const copy = async () => fromServer(await listed(orderId) as unknown as ServerOrder, "branch-a");
    const before = await copy();
    await shop.confirm(orderId, "a", null);
    await staffCancel(orderId);
    const shown = giftedOrder(before, readGift(await check(orderId)).gift, true), after = await copy();
    expect([shown.prices, shown.offers ?? [], shown.offerMinors ?? []]).toEqual([after.prices, after.offers ?? [], after.offerMinors ?? []]);
  });

  it("shows a lost gift's order at the full total", async () => {
    const orderId = await sent();
    await applied(orderId);
    await shop.DB.prepare("UPDATE loyalty_cards SET gift_hold_order='another',gift_hold_until=?").bind(Date.now() + 60_000).run();
    expect(await json(await shop.confirm(orderId, "a", null))).toMatchObject({ gift: { state: "lost", totalMinor: FULL } });
    fullSale((await listed(orderId)).sale);
    expect(await check(orderId)).toMatchObject({ gift: { state: "lost", totalMinor: FULL } });
  });

  describe("two events at once", () => {
    /** `event` runs once, just around the order book's call that `when` picks: the point where the other request lands. */
    const during = (method: "counterOrder" | "gift" | "mark" | "settleGift", when: (args: unknown[], result: unknown) => boolean, event: () => Promise<unknown>, moment: "before" | "after") => {
      // the two methods' own types differ; the wrapper passes both through as they are
      const book = OrderBook.prototype as unknown as Record<typeof method, (...args: unknown[]) => Promise<unknown>>, real = book[method];
      let done = false;
      vi.spyOn(book, method).mockImplementation(async function (this: OrderBook, ...args: unknown[]) {
        const run = async () => { done = true; await event(); };
        if (moment === "before" && !done && when(args, undefined)) await run();
        const result = await real.apply(this, args);
        if (moment === "after" && !done && when(args, result)) await run();
        return result;
      });
      return () => expect(done).toBe(true);
    };
    const cancelledWhole = async (orderId: string) => {
      vi.restoreAllMocks();
      await backOnce();
      fullSale((await listed(orderId)).sale);
      expect(await check(orderId)).toMatchObject({ state: "cancelled", ...BACK });
    };

    it.each([
      { name: "before the card is written", method: "mark" as const, moment: "after" as const },
      { name: "before the order is told", method: "settleGift" as const, moment: "before" as const },
    ])("a cart gift's order cancelled during its Confirm, $name", async ({ method, moment }) => {
      const orderId = await gifted("the guest's cart");
      const happened = during(method, (args) => args[0] === orderId && args[1] !== "back", () => staffCancel(orderId), moment);
      expect((await shop.confirm(orderId, "a", null)).status).toBeLessThan(300);
      happened();
      await cancelledWhole(orderId);
    });

    it("cancelled between the apply reading the order and spending the gift", async () => {
      const orderId = await sent();
      await shop.confirm(orderId, "a", null);
      const happened = during("counterOrder", (_args, result) => Boolean((result as { gift?: unknown } | null)?.gift), () => staffCancel(orderId), "after");
      expect((await apply(orderId)).status).toBe(409);
      happened();
      await cancelledWhole(orderId);
    });

    it("cancelled between the gift being spent and the order being told", async () => {
      const orderId = await sent();
      await shop.confirm(orderId, "a", null);
      const happened = during("settleGift", (args) => args[1] === "used", () => staffCancel(orderId), "before");
      expect((await apply(orderId)).status).toBe(409);
      happened();
      await cancelledWhole(orderId);
    });

    it("cancelled by the guest while a second tap holds the gift again", async () => {
      const orderId = await sent();
      await applied(orderId);
      let reads = 0;
      const happened = during("counterOrder", () => ++reads === 2, () => guestCancel(orderId), "after");
      expect((await apply(orderId)).status).toBe(409);
      happened();
      await backOnce();
    });

    it.each([
      { name: "before the card is written", method: "gift" as const, moment: "after" as const },
      { name: "before the order is told", method: "settleGift" as const, moment: "before" as const },
    ])("cancelled while a lapsed hold is being spent, $name", async ({ method, moment }) => {
      const orderId = await sent();
      await applied(orderId);
      // confirmed with the card never written, and the hold's hour over: the next look at the card spends it
      await shop.DB.batch([shop.DB.prepare("UPDATE order_book SET state='done' WHERE id=?").bind(orderId), shop.DB.prepare("UPDATE loyalty_cards SET gift_hold_until=?").bind(Date.now() - 1)]);
      const other = (await json(await shop.send({ phone: PHONE, tableNumber: "5" }))).orderId as string;
      const happened = during(method, (args) => args[0] === orderId, () => staffCancel(orderId), moment);
      expect((await shop.counter(`/orders/${other}/gift/preview`, {})).status).toBe(200);
      happened();
      await cancelledWhole(orderId);
    });

    it("cancel sent twice gives the gift back once", async () => {
      const orderId = await sent();
      await shop.confirm(orderId, "a", null);
      await applied(orderId);
      expect((await Promise.all([staffCancel(orderId), staffCancel(orderId)])).map((answer) => answer.status)).toEqual([200, 200]);
      await backOnce();
      fullSale((await listed(orderId)).sale);
    });

    it("gives it back once even when both cancels read the same clock time", async () => {
      const orderId = await sent();
      await shop.confirm(orderId, "a", null);
      await applied(orderId);
      const now = new Date();
      const both = await Promise.all([returnGift(shop.DB, "gift-business", orderId, now), returnGift(shop.DB, "gift-business", orderId, now)]);
      expect(both.filter(Boolean)).toHaveLength(1);
      await backOnce();
    });

    const stampedOrder = async () => {
      const orderId = await sent();
      expect(await json(await shop.confirm(orderId))).toMatchObject({ stamp: { ok: true } });
      expect((await card()).stamps).toBe(4);
      return orderId;
    };
    /** The stamps the day's totals count, and the stamps that stand in the log. */
    const counted = () => shop.DB.prepare("SELECT (SELECT SUM(stamps) FROM loyalty_daily) AS daily,(SELECT COUNT(*) FROM loyalty_events WHERE kind='stamp' AND undone_at IS NULL) AS events").first();

    it("cancel sent twice takes the order's stamp back once, even when both read the same clock time", async () => {
      const orderId = await stampedOrder();
      const now = new Date();
      const both = await Promise.all([1, 2].map(() => cancelConfirmedOrder(shop.DB, orderBook(shop.env, "branch-a"), "gift-business", orderId, "Mona", now, () => loyaltyCardSecret(shop.env))));
      expect([(await card()).stamps, await counted()]).toEqual([3, { daily: 3, events: 3 }]);
      expect(both.map((one) => [one.stampsRemoved, one.stampsKept]).sort()).toEqual([[0, 0], [1, 0]]);
    });

    it("cancelled while the cashier's apply is spending the gift: the order's stamp still comes back", async () => {
      const orderId = await stampedOrder();
      // the apply reads the order, the cancel finds no use to return, the apply spends the gift, then the cancel takes the stamp back
      const latch = () => { let open = () => {}; const reached = new Promise<void>((resolve) => { open = resolve; }); return { open, reached }; };
      const returned = latch(), spent = latch();
      let cancelling: Promise<Response> | undefined;
      const book = OrderBook.prototype as unknown as Record<"counterOrder" | "settleGift", (...args: unknown[]) => Promise<unknown>>;
      const read = book.counterOrder, settle = book.settleGift;
      vi.spyOn(book, "counterOrder").mockImplementation(async function (this: OrderBook, ...args: unknown[]) {
        const order = await read.apply(this, args);
        if (!cancelling && (order as { gift?: unknown } | null)?.gift) { cancelling = staffCancel(orderId); await returned.reached; }
        return order;
      });
      let backs = 0;
      vi.spyOn(book, "settleGift").mockImplementation(async function (this: OrderBook, ...args: unknown[]) {
        if (args[1] === "back" && !backs++) { returned.open(); await spent.reached; }
        if (args[1] === "used") { spent.open(); await cancelling; }
        return settle.apply(this, args);
      });
      expect((await apply(orderId)).status).toBe(409);
      expect(await json(await cancelling!)).toMatchObject({ stampsRemoved: 1, stampsKept: 0, giftReturned: true });
      vi.restoreAllMocks();
      await backOnce();
      expect(await counted()).toEqual({ daily: 3, events: 3 });
    });
  });
});
