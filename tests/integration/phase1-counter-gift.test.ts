// Owns the signed-in cashier putting a customer's ready gift on an order already sent (domain/loyalty-gift-counter.ts and
// routes/owner-counter-gift.ts) on real D1: which orders may take one, that the order then reads exactly as one sent with the gift, one use
// whatever is tapped at once, and the gift going back with a cancel. Excludes the guest's own use (phase1-loyalty-gift.test.ts) and the screens.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FREE_LATTE, GiftShop, json, PHONE, type Json } from "../fixtures/loyalty-gift-shop";
import { forgetOrderPages } from "../../workers/phase1-foundation/src/domain/order-page-memory";

/** One latte 50.00 and one cake 80.00, tax 10%: 143.00; with the latte free 88.00. */
const FULL = 14300, WITH_GIFT = 8800;
const HALF_OFF = { kind: "deal", deal: { kind: "order_off", pct: 50 }, maxMinor: 4000 };
const PAIR = { kind: "combo", ids: ["latte-a", "cake-a"], priceMinor: 9000 };
const FREE_DELIVERY = { kind: "deal", deal: { kind: "free_delivery" } };

describe("the cashier uses a customer's gift on their order", () => {
  let shop: GiftShop, published: string, omar: string;
  beforeAll(async () => {
    shop = await GiftShop.open("phase1-counter-gift");
    await shop.program();
    await shop.signIn();
    // a manager puts a gift on directly; a cashier's ways are phase1-loyalty-gift-approval.test.ts
    omar = (await shop.DB.prepare("SELECT id FROM counter_cashiers WHERE name='Omar'").first<string>("id"))!;
    expect((await shop.counter("/sign-in", { cashierId: omar, pin: "9876" })).status).toBe(200);
    published = (await shop.DB.prepare("SELECT snapshot_json AS s FROM page_publications WHERE id='pub-a'").first<string>("s"))!;
  });
  afterAll(async () => shop?.close());
  beforeEach(async () => {
    await shop.reset();
    await republish(() => undefined);
    expect((await shop.program({ gift: FREE_LATTE })).status).toBe(200);
    await shop.stamps(3);
  });

  /** The first branch's published page, changed. */
  async function republish(change: (page: Json) => void) {
    const page = JSON.parse(published) as Json;
    change(page);
    await shop.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='pub-a'").bind(JSON.stringify(page)).run();
    forgetOrderPages();
  }
  const sent = async (body: Json = {}, options?: Parameters<GiftShop["send"]>[1]) => {
    const answer = await shop.send({ phone: PHONE, ...body }, options);
    expect(answer.status).toBe(202);
    return (await json(answer)).orderId as string;
  };
  const answer = async (response: Response) => ({ status: response.status, body: await json(response) });
  const preview = async (orderId: string) => answer(await shop.counter(`/orders/${orderId}/gift/preview`, {}));
  const apply = async (orderId: string, expectTotalMinor = WITH_GIFT) => answer(await shop.counter(`/orders/${orderId}/gift`, { expectTotalMinor }));
  const row = async (orderId: string) => (await shop.DB.prepare("SELECT * FROM order_book WHERE id=?").bind(orderId).first<Json>())!;
  const sale = async (orderId: string) => JSON.parse((await row(orderId)).record).s as Json;
  const money = async (orderId: string) => {
    const { offers, offerIds, offerMinors, prices } = await sale(orderId);
    return { offers, offerIds, offerMinors, prices, stampTotal: (await row(orderId)).stamp_total_minor };
  };
  const card = async () => (await shop.row())!;
  const holds = async () => (await card()).gift_hold_order as string | null;
  const cancel = (orderId: string) => shop.staff(`branch-a/pager/orders/${orderId}/cancel`, {});
  const status = (orderId: string, device: string) => shop.guest("pager/branch-a/status", { orderId }, device).then(json);

  // service 12% (and on a delivery a 20.00 fee), then tax 14% on both; the cafe's offer takes 10% off. m: the gift's own amount.
  const ALL = { taxPercent: 14, servicePercent: 12 }, TEN_OFF = { id: "ten", on: true, kind: "order_off", pct: 10 };
  const DELIVERY = { mode: "delivery", tableNumber: undefined, details: "12 Nile St" };
  it.each([
    // 130 - 50 = 80; + 9.60 + 12.544 = 102.14
    { name: "a free item", gift: FREE_LATTE, total: 10214, itemsOff: 5000 },
    // half of 130 is 65, at most 40: 90 + 10.80 + 14.112 = 114.91
    { name: "a percent with a limit", gift: HALF_OFF, total: 11491, itemsOff: 4000 },
    // two items for 90 instead of 130
    { name: "a set price", gift: PAIR, total: 11491, itemsOff: 4000 },
    // 130 - 13 = 117, half is 58.50, at most 40: 77 + 9.24 + 12.0736 = 98.31; the offer still takes its 13
    { name: "a percent beside an offer", gift: HALF_OFF, deals: [TEN_OFF], total: 9831, itemsOff: 4000 },
    // the offer now has only the 80 cake: 8, not 13, so 50 is not what the order's discount grew by
    { name: "a free item that leaves an offer less", gift: FREE_LATTE, deals: [TEN_OFF], total: 9193, itemsOff: undefined },
    // 90 instead of 117: the offer's 13 is gone
    { name: "a gift that replaces the offers", gift: { ...HALF_OFF, alone: true }, deals: [TEN_OFF], total: 11491, itemsOff: undefined },
    { name: "free delivery", gift: FREE_DELIVERY, order: DELIVERY, total: 16598, itemsOff: undefined },
    // 80 + 9.60 + 12.544 + the fee 20
    { name: "a free item on a delivery", gift: FREE_LATTE, order: DELIVERY, total: 12214, itemsOff: 5000 },
  ])("says what $name took off before service and tax, only when that is exact", async ({ gift, deals, order, total, itemsOff }) => {
    await shop.reset();
    await republish((page) => { page.profile.orderCharges = { onsite: ALL, delivery: { ...ALL, deliveryFeeMinor: 2000 } }; page.profile.orderDeals = deals ?? []; });
    expect((await shop.program({ gift })).status).toBe(200);
    await shop.stamps(3);
    const orderId = await sent(order), check = async () => (await json(await shop.staff(`branch-a/pager/orders/${orderId}`, { action: "check" }))).order.gift as Json;
    const applied = await apply(orderId, total), shown = [applied.body.itemsOffMinor];
    expect(applied).toMatchObject({ status: 200, body: { totalMinor: total } });
    shown.push((await check()).itemsOffMinor);
    expect((await shop.confirm(orderId, "a", null)).status).toBe(200);
    shown.push((await check()).itemsOffMinor);
    expect(shown).toEqual([itemsOff, itemsOff, itemsOff]);
    expect((await cancel(orderId)).status).toBe(200);
    expect(await check()).not.toHaveProperty("itemsOffMinor");
  });

  describe.each([
    { name: "a free item", gift: FREE_LATTE, total: WITH_GIFT, order: {} },
    { name: "a part off the whole order, with its limit", gift: HALF_OFF, total: 9900, order: {} },
    { name: "a set price for two items", gift: PAIR, total: 9900, order: {} },
    { name: "free delivery", gift: FREE_DELIVERY, total: 13000, order: { mode: "delivery", tableNumber: undefined, details: "12 Nile St" } },
  ])("$name", ({ gift, total, order }) => {
    beforeEach(async () => {
      await shop.reset();
      await republish((page) => { page.profile.orderCharges.delivery = { deliveryFeeMinor: 2000 }; });
      expect((await shop.program({ gift })).status).toBe(200);
      await shop.stamps(3);
    });
    /** The same order sent by the guest with the gift in their cart: what staff's apply must come out equal to. */
    const asSent = async () => {
      await shop.stamps(3);
      return money(await sent({ ...order, tableNumber: "tableNumber" in order ? undefined : "9", gift: await shop.code(), expectTotalMinor: total }));
    };

    it("is held on a new order, spent by Confirm, and leaves it as an order sent with it", async () => {
      const orderId = await sent(order);
      const seen = await preview(orderId);
      expect(seen.body).toMatchObject({ usable: true, withGiftMinor: total, offMinor: seen.body.totalMinor - total, currency: "EGP" });
      expect([await holds(), (await row(orderId)).gift]).toEqual([null, null]);
      expect(await apply(orderId, total)).toMatchObject({ status: 200, body: { applied: true, state: "held", totalMinor: total, beforeMinor: seen.body.totalMinor, offMinor: seen.body.offMinor } });
      expect([await holds(), await shop.uses()]).toEqual([orderId, 0]);
      expect(await json(await shop.confirm(orderId, "a", null))).toMatchObject({ gift: { state: "used" } });
      expect([await shop.uses(), await holds()]).toEqual([1, null]);
      const applied = await money(orderId);
      expect(applied).toEqual(await asSent());
      expect(applied.prices.total).toBe(total);
    });

    it("is spent at once on a confirmed order, and leaves it the same way", async () => {
      const orderId = await sent(order);
      await shop.confirm(orderId, "a", null);
      expect(await apply(orderId, total)).toMatchObject({ status: 200, body: { applied: true, state: "used", totalMinor: total } });
      expect([await shop.uses(), await holds(), (await card()).stamps]).toEqual([1, null, 0]);
      expect(await shop.DB.prepare("SELECT cashier_name FROM loyalty_events WHERE kind='redeem'").first("cashier_name")).toBe("Omar");
      expect(await money(orderId)).toEqual(await asSent());
    });
  });

  it("answers a second tap, and two phones at the same moment, with one use", async () => {
    const orderId = await sent();
    const both = await Promise.all([apply(orderId), apply(orderId)]);
    expect(both.map((one) => [one.status, one.body.state])).toEqual([[200, "held"], [200, "held"]]);
    expect(await apply(orderId)).toMatchObject({ status: 200, body: { already: true, state: "held", totalMinor: WITH_GIFT } });
    await shop.confirm(orderId, "a", null);
    expect(await apply(orderId)).toMatchObject({ status: 200, body: { already: true, state: "used" } });
    expect([await shop.uses(), (await card()).stamps]).toEqual([1, 0]);
    expect(await preview(orderId)).toMatchObject({ body: { usable: false, reason: "has_gift", totalMinor: WITH_GIFT } });
  });

  it("spends one gift when two phones apply to a confirmed order at once", async () => {
    await shop.stamps(3);
    const orderId = await sent();
    await shop.confirm(orderId, "a", null);
    const both = await Promise.all([apply(orderId), apply(orderId)]);
    expect(both.map((one) => [one.status, one.body.state])).toEqual([[200, "used"], [200, "used"]]);
    expect([await shop.uses(), (await card()).stamps]).toEqual([1, 3]);
    expect((await sale(orderId)).prices.total).toBe(WITH_GIFT);
  });

  it("finishes on the next tap what an earlier one wrote but did not spend", async () => {
    const orderId = await sent();
    await apply(orderId);
    // confirmed, with the card never written: as when the Worker stopped between the two
    await shop.DB.prepare("UPDATE order_book SET state='done' WHERE id=?").bind(orderId).run();
    expect(await apply(orderId)).toMatchObject({ status: 200, body: { already: true, state: "used" } });
    expect([await shop.uses(), await holds()]).toEqual([1, null]);
  });

  it("leaves a lapsed hold that another order took to the first order's Confirm, which says what to charge", async () => {
    const first = await sent();
    await apply(first);
    await shop.DB.prepare("UPDATE loyalty_cards SET gift_hold_until=?").bind(Date.now() - 1).run();
    const second = await sent({ tableNumber: "5" });
    expect((await apply(second)).status).toBe(200);
    expect(await apply(first)).toMatchObject({ status: 409, body: { error: "has_gift" } });
    expect(await json(await shop.confirm(first, "a", null))).toMatchObject({ gift: { state: "lost", totalMinor: FULL } });
    expect([(await sale(first)).prices.total, await holds()]).toEqual([FULL, second]);
    expect(await shop.uses()).toBe(0);
  });

  it("is refused while another order holds the gift, and one of two orders tapped together gets it", async () => {
    const first = await sent(), second = await sent({ tableNumber: "5" });
    const both = await Promise.all([apply(first), apply(second)]);
    expect(both.map((one) => one.status).sort()).toEqual([200, 409]);
    const [won, lost] = both[0]!.status === 200 ? [first, second] : [second, first];
    expect(both.find((one) => one.status === 409)!.body).toMatchObject({ error: "held", usable: false, totalMinor: FULL });
    expect([await holds(), (await row(lost)).gift, (await sale(lost)).prices.total, (await sale(won)).prices.total]).toEqual([won, null, FULL, WITH_GIFT]);
    expect((await preview(lost)).body).toMatchObject({ usable: false, reason: "held" });
  });

  it("and the guest's own cart sending the gift at the same moment give one use", async () => {
    const orderId = await sent(), code = await shop.code();
    const [counter, cart] = await Promise.all([apply(orderId), shop.send({ gift: code, expectTotalMinor: WITH_GIFT, tableNumber: "6" })]);
    expect([counter.status === 200, cart.status === 202].filter(Boolean)).toHaveLength(1);
    if (counter.status !== 200) expect([(await row(orderId)).gift, (await sale(orderId)).prices.total]).toEqual([null, FULL]);
  });

  it("refuses a total the cashier did not see, with the fresh preview and nothing held", async () => {
    const orderId = await sent();
    expect(await apply(orderId, WITH_GIFT + 1)).toMatchObject({ status: 409, body: { error: "prices_changed", usable: true, withGiftMinor: WITH_GIFT, totalMinor: FULL } });
    expect([await holds(), (await row(orderId)).gift, await shop.uses()]).toEqual([null, null, 0]);
  });

  describe("an order that is cancelled or refused gives the gift back", () => {
    it("by staff after the confirm, with the order's stamp taken back too", async () => {
      const orderId = await sent();
      expect(await json(await shop.confirm(orderId))).toMatchObject({ stamp: { ok: true } });
      expect((await card()).stamps).toBe(4);
      expect(await apply(orderId)).toMatchObject({ status: 200, body: { state: "used" } });
      expect((await card()).stamps).toBe(1);
      expect(await json(await cancel(orderId))).toMatchObject({ stampsRemoved: 1, stampsKept: 0, giftReturned: true });
      expect([(await card()).stamps, (await card()).rewards_redeemed, await shop.uses()]).toEqual([3, 0, 0]);
      expect((await preview(orderId)).body).toMatchObject({ usable: false, reason: "order_cancelled" });
    });

    it("by staff when it was applied before the Confirm that stamped it", async () => {
      const orderId = await sent();
      await apply(orderId);
      expect(await json(await shop.confirm(orderId))).toMatchObject({ gift: { state: "used" }, stamp: { ok: true } });
      expect((await card()).stamps).toBe(1);
      expect(await json(await cancel(orderId))).toMatchObject({ stampsRemoved: 1, stampsKept: 0, giftReturned: true });
      expect([(await card()).stamps, await shop.uses()]).toEqual([3, 0]);
    });

    it("by the guest, or by staff ignoring it, while it waits", async () => {
      const device = crypto.randomUUID(), orderId = await sent({}, { device });
      await apply(orderId);
      expect((await shop.guest("pager/branch-a/cancel", { orderId }, device)).status).toBe(200);
      expect(await holds()).toBe(null);
      const ignored = await sent({ tableNumber: "5" });
      await apply(ignored);
      await shop.staff(`branch-a/pager/orders/${ignored}`, { action: "ignore" });
      expect([await holds(), await shop.uses()]).toEqual([null, 0]);
      expect((await preview(ignored)).body).toMatchObject({ usable: false, reason: "order_ignored" });
    });
  });

  describe("a gift won by the order's own stamp", () => {
    beforeEach(async () => { await shop.reset(); expect((await shop.program({ gift: FREE_LATTE })).status).toBe(200); });

    it("is not for that order", async () => {
      await shop.stamps(2);
      const orderId = await sent();
      expect(await json(await shop.confirm(orderId))).toMatchObject({ stamp: { ok: true } });
      expect((await preview(orderId)).body).toMatchObject({ usable: false, reason: "earned_here" });
      expect(await apply(orderId)).toMatchObject({ status: 409, body: { error: "earned_here" } });
      expect(await shop.uses()).toBe(0);
    });

    it("leaves an older gift usable on it, until that one is given", async () => {
      await shop.stamps(5);
      const orderId = await sent(), other = await sent({ tableNumber: "5" });
      await shop.confirm(orderId);
      expect((await preview(orderId)).body).toMatchObject({ usable: true, withGiftMinor: WITH_GIFT, stamped: true });
      expect((await shop.counter("/redeem", { phone: PHONE, expectedRewardsRedeemed: 0, idempotencyKey: `redeem-${crypto.randomUUID()}` })).status).toBe(200);
      expect((await preview(orderId)).body).toMatchObject({ usable: false, reason: "earned_here" });
      expect((await preview(other)).body).toMatchObject({ usable: true });
    });
  });

  it("is refused when the order has nothing for it, or the page's offers already do as much", async () => {
    const cake = await sent({}, { items: [["cake", 1]] });
    expect((await preview(cake)).body).toMatchObject({ usable: false, reason: "no_effect", totalMinor: 8800 });
    await republish((page) => { page.profile.orderDeals = [{ id: "latte-on-us", on: true, kind: "buy_get", productIds: ["latte-a"], buy: 0, get: 1 }]; });
    const offered = await sent({ tableNumber: "5" });
    expect(await apply(offered)).toMatchObject({ status: 409, body: { error: "no_effect" } });
    expect([await holds(), (await row(offered)).gift]).toEqual([null, null]);
  });

  it("keeps the page's offers on the order beside the gift", async () => {
    await republish((page) => { page.profile.orderDeals = [{ id: "cake-ten", on: true, kind: "buy_get", productIds: ["cake-a"], buy: 0, get: 1, pct: 10 }]; });
    const orderId = await sent();
    const before = (await sale(orderId)).offers as string[];
    const seen = (await preview(orderId)).body;
    expect(seen).toMatchObject({ usable: true, totalMinor: 13420, withGiftMinor: 7920 });
    expect((await apply(orderId, 7920)).status).toBe(200);
    expect((await sale(orderId))).toMatchObject({ offerIds: ["loyalty-gift", "cake-ten"], offers: ["Gift: A free latte", ...before] });
    expect(before).toHaveLength(1);
  });

  it("says a gift of words only is given by hand", async () => {
    await shop.reset();
    expect((await shop.program({ gift: { kind: "text" } })).status).toBe(200);
    await shop.stamps(3);
    const orderId = await sent();
    expect((await preview(orderId)).body).toEqual({ usable: false, reason: "by_hand", gift: { en: "A free latte", ar: "لاتيه مجاني" }, totalMinor: FULL, currency: "EGP" });
    expect(await apply(orderId, FULL)).toMatchObject({ status: 409, body: { error: "by_hand" } });
    expect(await shop.uses()).toBe(0);
  });

  it("is refused on a group order", async () => {
    expect((await shop.program({ gift: FREE_LATTE, groupStamps: "members" })).status).toBe(200);
    const orderId = await sent({ members: [{ phone: "01099999999", name: "Ali" }] });
    expect((await preview(orderId)).body).toMatchObject({ usable: false, reason: "group_order" });
    expect(await apply(orderId)).toMatchObject({ status: 409, body: { error: "group_order" } });
  });

  it("prices the order as it was accepted, whatever the menu's prices are now", async () => {
    const orderId = await sent();
    await republish((page) => { page.catalog.products[0].priceMinor = 9000; });
    expect((await preview(orderId)).body).toMatchObject({ usable: true, totalMinor: FULL, withGiftMinor: WITH_GIFT });
  });

  it("is refused when the order's record cannot be priced, or the page's charges changed since", async () => {
    const orderId = await sent();
    await republish((page) => { page.profile.orderCharges.onsite.taxPercent = 14; });
    expect((await preview(orderId)).body).toMatchObject({ usable: false, reason: "rules_changed" });
    await republish(() => undefined);
    const record = JSON.parse((await row(orderId)).record) as Json;
    delete record.s.prices;
    await shop.DB.prepare("UPDATE order_book SET record=? WHERE id=?").bind(JSON.stringify(record), orderId).run();
    expect((await preview(orderId)).body).toMatchObject({ usable: false, reason: "unpriced" });
    await shop.DB.prepare("UPDATE order_book SET record=NULL WHERE id=?").bind(orderId).run();
    expect(await apply(orderId)).toMatchObject({ status: 409, body: { error: "unpriced" } });
    expect(await holds()).toBe(null);
  });

  it("says which order cannot take one: no number, no card, no gift yet, with its guest, too old, loyalty off", async () => {
    const reason = async (orderId: string) => (await preview(orderId)).body.reason as string;
    expect(await reason(await sent({ phone: undefined }))).toBe("no_number");
    expect(await reason(await sent({ phone: "01055555555", tableNumber: "5" }))).toBe("no_card");
    await shop.stamps(1, "01066666666");
    expect(await reason(await sent({ phone: "01066666666", tableNumber: "6" }))).toBe("no_gift");
    const orderId = await sent({ tableNumber: "7" });
    await shop.DB.prepare("UPDATE order_book SET guest_got_at=? WHERE id=?").bind(Date.now(), orderId).run();
    expect(await reason(orderId)).toBe("order_closed");
    await shop.DB.prepare("UPDATE order_book SET guest_got_at=NULL,created_at=? WHERE id=?").bind(Date.now() - 25 * 3_600_000, orderId).run();
    expect(await reason(orderId)).toBe("too_old");
    await shop.DB.prepare("UPDATE order_book SET created_at=? WHERE id=?").bind(Date.now(), orderId).run();
    await shop.program({ enabled: false });
    expect(await reason(orderId)).toBe("off");
  });

  it("does not reach another page's order or counter, and needs a signed-in cashier on a plan with loyalty", async () => {
    const elsewhere = await sent({}, { at: "b" });
    expect((await preview(elsewhere)).status).toBe(200);
    expect((await preview(elsewhere)).body).toEqual({ usable: false, reason: "order_not_found" });
    expect(await apply(elsewhere)).toMatchObject({ status: 404, body: { error: "order_not_found" } });
    const orderId = await sent();
    const other = await shop.staff(`branch-a/counter/orders/${orderId}/gift`.replace("branch-a", "main"), { expectTotalMinor: WITH_GIFT }, "POST", true);
    expect(other.status).toBeGreaterThanOrEqual(400);
    const noPhone = await shop.staff(`branch-a/counter/orders/${orderId}/gift`, { expectTotalMinor: WITH_GIFT }, "POST");
    expect(noPhone.status).toBeGreaterThanOrEqual(400);
    await shop.DB.prepare("UPDATE businesses SET plan_tier='T1'").run();
    expect(await apply(orderId)).toMatchObject({ status: 403, body: { error: "feature_not_entitled" } });
    await shop.DB.prepare("UPDATE businesses SET plan_tier='T3'").run();
    expect((await shop.counter("/sign-out", {})).status).toBeLessThan(300);
    expect((await apply(orderId)).status).toBe(401);
    expect((await preview(orderId)).status).toBe(401);
    expect([await holds(), await shop.uses(), (await row(orderId)).gift]).toEqual([null, 0, null]);
    expect((await shop.counter("/sign-in", { cashierId: omar, pin: "9876" })).status).toBe(200);
  });

  it("refuses a card or a number named in the request", async () => {
    const orderId = await sent({ phone: undefined });
    expect((await shop.counter(`/orders/${orderId}/gift`, { expectTotalMinor: WITH_GIFT, phone: PHONE })).status).toBe(400);
    expect((await shop.counter(`/orders/${orderId}/gift/preview`, { phone: PHONE })).status).toBe(400);
  });

  it("shows the guest the new total while it stands, without giving their phone a gift code", async () => {
    const device = crypto.randomUUID(), orderId = await sent({}, { device });
    await apply(orderId);
    const applied = { total: WITH_GIFT, currency: "EGP", en: "A free latte", ar: "لاتيه مجاني" };
    expect(await status(orderId, device)).toEqual({ state: "waiting", applied });
    await shop.confirm(orderId);
    const after = await status(orderId, device);
    expect(after).toMatchObject({ state: "confirmed", gift: "used", applied, card: { stamps: 1, rewardsReady: 0 } });
    expect(after.code).toBeUndefined();
    await cancel(orderId);
    expect((await status(orderId, device)).applied).toBeUndefined();
  });

  it("makes an order the gift covers wholly a free one, which earns no stamp", async () => {
    const orderId = await sent({}, { items: [["latte", 1]] });
    expect((await preview(orderId)).body).toMatchObject({ usable: true, totalMinor: 5500, withGiftMinor: 0 });
    expect((await apply(orderId, 0)).status).toBe(200);
    expect([(await row(orderId)).claim_key, (await row(orderId)).stamp_total_minor]).toEqual([null, 0]);
    expect(await json(await shop.confirm(orderId))).toMatchObject({ gift: { state: "used" }, stamp: { ok: false, error: "no_number" } });
  });
});
