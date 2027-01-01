// Owns who may spend a customer's gift (owner, Dec 30): a signed-in manager, or the customer themselves, by the one-time code of
// their own phone or by their PIN typed there when a cashier asks (domain/loyalty-gift-ask.ts, loyalty-gift-counter.ts, loyalty-win.ts)
// on real D1. Excludes what putting a gift on an order does to it (phase1-counter-gift.test.ts), the PIN's own rules
// (phase1-loyalty-pin.test.ts), the live connections (tests/unit/gift-ask-live.test.ts) and the screens.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cardToken, loyaltyCardSecret, loyaltyPhoneSecret, phoneKey } from "../../workers/phase1-foundation/src/domain/loyalty-keys";
import { winCode } from "../../workers/phase1-foundation/src/domain/loyalty-win";
import app from "../../workers/phase1-foundation/src/index";
import { FREE_LATTE, GiftShop, json, PHONE, type Json } from "../fixtures/loyalty-gift-shop";
import { forgetOrderPages } from "../../workers/phase1-foundation/src/domain/order-page-memory";

/** One latte 50.00 and one cake 80.00, tax 10%: 143.00; with the latte free 88.00. */
const FULL = 14300, WITH_GIFT = 8800, PIN = "2580", OTHER = "01198765432";
const HALF_OFF = { kind: "deal", deal: { kind: "order_off", pct: 50 }, maxMinor: 4000 };

describe("who may spend a customer's gift", () => {
  let shop: GiftShop, mona: string, omar: string, published: string;
  beforeAll(async () => {
    shop = await GiftShop.open("phase1-loyalty-gift-approval");
    await shop.program(); await shop.signIn();
    const id = async (name: string) => (await shop.DB.prepare("SELECT id FROM counter_cashiers WHERE name=?").bind(name).first<string>("id"))!;
    [mona, omar] = [await id("Mona"), await id("Omar")];
    published = (await shop.DB.prepare("SELECT snapshot_json AS s FROM page_publications WHERE id='pub-a'").first<string>("s"))!;
  });
  afterAll(async () => shop?.close());
  beforeEach(async () => {
    await shop.reset();
    await shop.DB.batch([shop.DB.prepare("DELETE FROM loyalty_pin_tries"), shop.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='pub-a'").bind(published)]);
    forgetOrderPages();
    await shop.program({ gift: FREE_LATTE });
    await asCashier();
  });
  afterEach(() => vi.useRealTimers());

  const asCashier = () => shop.counter("/sign-in", { cashierId: mona, pin: "1234" });
  const asManager = () => shop.counter("/sign-in", { cashierId: omar, pin: "9876" });
  const signedOut = () => shop.counter("/sign-out", {});
  const answer = async (response: Response | Promise<Response>): Promise<Json> => { const got = await response; return { status: got.status, ...await json(got) }; };
  const pinCall = (call: string, body: Json) => answer(shop.guest(`loyalty/pin/branch-a/${call}`, body));
  let tables = 0;
  /** A table order with the number, from a phone of its own. */
  const sent = async (body: Json = {}) => {
    const device = crypto.randomUUID(), got = await json(await shop.send({ phone: PHONE, tableNumber: String(1 + (tables += 1) % 9), ...body }, { device }));
    return { orderId: got.orderId as string, token: got.cardToken as string, device };
  };
  type Order = Awaited<ReturnType<typeof sent>>;
  /** A card with a ready gift whose customer had set a PIN. */
  const withPin = async (phone = PHONE) => {
    await shop.stamps(1, phone);
    expect(await pinCall("set", { token: (await sent({ phone })).token, pin: PIN })).toMatchObject({ saved: true });
    await shop.stamps(2, phone);
  };
  const ask = (order: Order, expectTotalMinor = WITH_GIFT) => answer(shop.counter(`/orders/${order.orderId}/gift/ask`, { expectTotalMinor }));
  const takeBack = (order: Order) => answer(shop.counter(`/orders/${order.orderId}/gift/ask`, { cancel: true }));
  const use = (order: Order, body: Json = { pin: PIN }, device = order.device) => answer(shop.guest("loyalty/pin/branch-a/use", { orderId: order.orderId, ...body }, device));
  const apply = (order: Order, body: Json = {}) => answer(shop.counter(`/orders/${order.orderId}/gift`, { expectTotalMinor: WITH_GIFT, ...body }));
  const status = (order: Order, device = order.device) => answer(shop.guest("pager/branch-a/status", { orderId: order.orderId }, device));
  /** What a staff card reads on opening. */
  const card = async (order: Order) => (await json(await shop.staff(`branch-a/pager/orders/${order.orderId}`, { action: "check" }))).order as Json;
  const spent = async () => [await shop.uses(), (await shop.row())!.gift_hold_order as string | null];
  const UNTOUCHED = [0, null];
  const by = async () => shop.DB.prepare("SELECT cashier_name FROM loyalty_events WHERE kind='redeem'").first<string>("cashier_name");
  const redeem = (used = 0) => answer(shop.counter("/redeem", { phone: PHONE, expectedRewardsRedeemed: used, idempotencyKey: `redeem-${crypto.randomUUID()}` }));
  const redeemToken = (token: string, used = 0) => answer(shop.counter("/redeem-token", { token, expectedRewardsRedeemed: used, idempotencyKey: `redeem-${crypto.randomUUID()}` }));
  const cardId = async () => (await shop.row())!.id as string;

  describe("by the number alone", () => {
    beforeEach(async () => { await shop.stamps(3); });

    it("is a manager's only, recorded by name", async () => {
      expect(await redeem()).toMatchObject({ status: 403, error: "customer_needed" });
      await signedOut();
      expect(await redeem()).toMatchObject({ status: 403, error: "customer_needed" });
      // the owner's own session is no counter phone
      expect((await shop.staff("branch-a/counter/redeem", { phone: PHONE, expectedRewardsRedeemed: 0, idempotencyKey: `redeem-${crypto.randomUUID()}` })).status).toBe(403);
      expect(await spent()).toEqual(UNTOUCHED);
      await asManager();
      expect(await redeem()).toMatchObject({ status: 200 });
      expect([await shop.uses(), await by()]).toEqual([1, "Omar"]);
    });
  });

  describe("by what staff could hold", () => {
    /** Every token and code staff have or had: none of them spends. */
    const held = async () => {
      const secret = loyaltyCardSecret(shop.env), key = await phoneKey(loyaltyPhoneSecret(shop.env), "gift-business", PHONE);
      const shared = await winCode(secret, "gift-business", await cardId(), "00000000-0000-0000-0000-000000000000", 0);
      return { link: await shop.link(), lasting: await cardToken(secret, "gift-business", key), view: await cardToken(secret, "gift-business", key, "view"),
        order: (await sent()).token, oldLink: shared + "A".repeat(20), oldCode: shared };
    };

    it("is refused at the counter, in a cart, in a scanned order and on an order", async () => {
      await shop.stamps(3);
      const proofs = await held(), order = await sent();
      expect(proofs.link).toBe(proofs.view);
      for (const [name, token] of Object.entries(proofs)) {
        expect(await redeemToken(token), name).toMatchObject({ status: 404, error: "card_code_invalid" });
        expect(await answer(shop.counter("/lookup-token", { token })), name).toMatchObject({ status: 404, error: "card_code_invalid" });
        expect(await apply(order, { code: token }), name).toMatchObject({ status: 404, error: "card_code_invalid" });
      }
      const cart = await shop.send({ gift: proofs.oldCode, expectTotalMinor: WITH_GIFT, tableNumber: "11" });
      expect(cart.status).toBe(409);
      const scanned = await json(await shop.counter("/orders/scan", { orderId: crypto.randomUUID(), tableNumber: "2", preview: true, gift: proofs.oldCode,
        items: [{ name: "Latte", quantity: 1 }, { name: "Cake", quantity: 1 }] }));
      expect(scanned).toMatchObject({ totals: { totalMinor: FULL } });
      expect(scanned.giftMissed).toBeDefined();
      expect(await spent()).toEqual(UNTOUCHED);
    });

    it("still opens the card", async () => {
      await shop.stamps(3);
      for (const [name, token] of Object.entries(await held()).filter(([name]) => !name.startsWith("old"))) {
        expect(await shop.card({ token }), name).toMatchObject({ state: "card", rewardsReady: 1 });
      }
    });
  });

  describe("by the code of the customer's phone", () => {
    const unlocked = async () => (await pinCall("unlock", { phone: PHONE, pin: PIN })).code as string;

    it("is what a right PIN answers, taken at the counter by a cashier", async () => {
      await withPin();
      const code = await unlocked();
      await signedOut();
      expect(await redeemToken(code)).toMatchObject({ status: 401 });
      await asCashier();
      expect(await redeemToken(code)).toMatchObject({ status: 200 });
      expect([await shop.uses(), await by()]).toEqual([1, "Mona"]);
    });

    it("works in a cart and in a scanned order", async () => {
      await withPin();
      const code = await unlocked();
      const scanned = await json(await shop.counter("/orders/scan", { orderId: crypto.randomUUID(), tableNumber: "2", preview: true, gift: code,
        items: [{ name: "Latte", quantity: 1 }, { name: "Cake", quantity: 1 }] }));
      expect(scanned).toMatchObject({ totals: { totalMinor: WITH_GIFT } });
      expect((await shop.send({ gift: code, expectTotalMinor: WITH_GIFT, tableNumber: "11" })).status).toBe(202);
      expect((await spent())[1]).not.toBeNull();
    });

    it("lets a cashier put the gift on an order, only for that order's card and only while unused", async () => {
      await shop.stamps(6);
      await shop.stamps(3, OTHER);
      const order = await sent();
      expect(await apply(order)).toMatchObject({ status: 403, error: "customer_needed" });
      expect(await apply(order, { code: await shop.code(OTHER) })).toMatchObject({ status: 404, error: "card_code_invalid" });
      const first = await shop.code();
      expect((await redeemToken(first)).status).toBe(200);
      expect(await apply(order, { code: first })).toMatchObject({ status: 404, error: "card_code_invalid" });
      expect(await apply(order, { code: await shop.code() })).toMatchObject({ status: 200, applied: true, state: "held" });
      // a second tap on the same order needs nothing more
      expect(await apply(order)).toMatchObject({ status: 200, already: true });
    });
  });

  describe("on an order", () => {
    it("is put on by a signed-in manager directly, and by nobody signed in not at all", async () => {
      await shop.stamps(3);
      const order = await sent();
      await signedOut();
      expect(await apply(order)).toMatchObject({ status: 401 });
      expect(await ask(order)).toMatchObject({ status: 401 });
      expect(await spent()).toEqual(UNTOUCHED);
      await asManager();
      expect(await apply(order)).toMatchObject({ status: 200, state: "held" });
      expect(await card(order)).toMatchObject({ gift: { state: "held", totalMinor: WITH_GIFT, currency: "EGP" } });
    });
  });

  describe("asked by a cashier", () => {
    beforeEach(async () => { await withPin(); });
    const asked = { en: "A free latte", ar: "لاتيه مجاني", totalMinor: FULL, withGiftMinor: WITH_GIFT, currency: "EGP", until: expect.any(Number) };

    it("holds nothing, and is told to the order's own phone and the staff's card", async () => {
      const order = await sent();
      expect(await ask(order)).toEqual({ status: 200, giftAsk: { ...asked, by: "Mona", state: "waiting" } });
      expect(await spent()).toEqual(UNTOUCHED);
      expect(await status(order)).toMatchObject({ state: "waiting", giftAsk: asked });
      expect((await status(order, crypto.randomUUID())).giftAsk).toBeUndefined();
      expect(await card(order)).toMatchObject({ state: "waiting", giftAsk: { state: "waiting", by: "Mona" } });
    });

    it.each([
      { name: "a waiting order", confirmed: false, state: "held" },
      { name: "a confirmed order", confirmed: true, state: "used" },
    ])("is put on by the customer's PIN in the cashier's name, on $name", async ({ confirmed, state }) => {
      const order = await sent();
      if (confirmed) await shop.confirm(order.orderId, "a", null);
      expect((await ask(order)).status).toBe(200);
      expect(await use(order)).toEqual({ status: 200, applied: true, state, gift: { en: "A free latte", ar: "لاتيه مجاني" }, totalMinor: WITH_GIFT, currency: "EGP" });
      expect(await status(order)).toMatchObject({ applied: { total: WITH_GIFT } });
      expect((await status(order)).giftAsk).toBeUndefined();
      expect(await card(order)).toMatchObject({ gift: { state, totalMinor: WITH_GIFT }, giftAsk: { state: "done" } });
      expect(await use(order)).toMatchObject({ status: 409, error: "no_ask" });
      if (!confirmed) await shop.confirm(order.orderId, "a", null);
      expect([await shop.uses(), await by()]).toEqual([1, "Mona"]);
    });

    it("waits through a wrong PIN and the lock, of which staff are told nothing", async () => {
      const order = await sent();
      await ask(order);
      for (let tries = 0; tries < 4; tries += 1) expect(await use(order, { pin: "1357" })).toMatchObject({ status: 403, error: "wrong_pin" });
      expect(await use(order, { pin: "1357" })).toMatchObject({ error: expect.stringMatching(/wrong_pin|pin_locked/) });
      expect(await use(order)).toMatchObject({ status: 429, error: "pin_locked" });
      expect(await card(order)).toMatchObject({ giftAsk: { state: "waiting" } });
      expect(JSON.stringify(await card(order))).not.toMatch(/pin|lock/i);
      expect(await spent()).toEqual(UNTOUCHED);
    });

    it("answers a card with no PIN like a wrong one", async () => {
      await shop.stamps(3, OTHER);
      const order = await sent({ phone: OTHER });
      expect((await ask(order)).status).toBe(200);
      expect(await use(order)).toMatchObject({ status: 403, error: "wrong_pin" });
      expect(await card(order)).toMatchObject({ giftAsk: { state: "waiting" } });
    });

    it("is answered only by the phone that sent the order", async () => {
      const order = await sent();
      await ask(order);
      expect(await use(order, { pin: PIN }, crypto.randomUUID())).toMatchObject({ status: 404, error: "not_found" });
      expect(await use(order, { decline: true }, crypto.randomUUID())).toMatchObject({ status: 404, error: "not_found" });
      expect(await use(order, { pin: PIN }, "no-cookie" as Order["device"])).toMatchObject({ status: 404, error: "not_found" });
      expect(await use(order, { pin: PIN, phone: OTHER })).toMatchObject({ status: 400 });
      expect(await card(order)).toMatchObject({ giftAsk: { state: "waiting" } });
      expect(await spent()).toEqual(UNTOUCHED);
    });

    it("lapses after ten minutes", async () => {
      const order = await sent();
      await ask(order);
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(Date.now() + 10 * 60_000 + 1000);
      expect(await use(order)).toMatchObject({ status: 409, error: "no_ask" });
      expect((await status(order)).giftAsk).toBeUndefined();
      expect(await card(order)).toMatchObject({ giftAsk: { state: "expired" } });
      expect(await spent()).toEqual(UNTOUCHED);
    });

    it("is replaced by a new one, and recorded under whoever asked last", async () => {
      const order = await sent();
      await ask(order);
      await asManager();
      expect(await ask(order)).toMatchObject({ giftAsk: { by: "Omar", state: "waiting" } });
      expect((await use(order)).status).toBe(200);
      await shop.confirm(order.orderId, "a", null);
      expect(await by()).toBe("Omar");
    });

    it("can be taken back by the cashier", async () => {
      const order = await sent();
      await ask(order);
      expect(await takeBack(order)).toEqual({ status: 200, cancelled: true });
      expect((await status(order)).giftAsk).toBeUndefined();
      expect(await use(order)).toMatchObject({ status: 409, error: "no_ask" });
      expect(await takeBack(order)).toEqual({ status: 200, cancelled: false });
    });

    it("can be declined, once", async () => {
      const order = await sent();
      await ask(order);
      expect(await use(order, { decline: true })).toEqual({ status: 200, declined: true });
      expect((await status(order)).giftAsk).toBeUndefined();
      expect(await card(order)).toMatchObject({ giftAsk: { state: "declined" } });
      expect(await use(order)).toMatchObject({ status: 409, error: "no_ask" });
      expect(await takeBack(order)).toMatchObject({ cancelled: false });
      expect(await spent()).toEqual(UNTOUCHED);
    });

    it.each([
      { name: "the PIN twice", second: { pin: PIN } },
      { name: "the PIN and a no", second: { decline: true } },
    ])("takes one of two answers sent at once: $name", async ({ second }) => {
      const order = await sent();
      await ask(order);
      const both = await Promise.all([use(order), use(order, second)]);
      expect(both.map((one) => one.status).sort()).toEqual([200, 409]);
      expect(both.find((one) => one.status === 409)!.error).toBe("no_ask");
      const declined = both.some((one) => one.declined === true);
      expect((await spent())[1]).toBe(declined ? null : order.orderId);
      expect(await card(order)).toMatchObject({ giftAsk: { state: declined ? "declined" : "done" } });
    });

    it("ends with its reason when the price can no longer be what was asked", async () => {
      // the gift used next is another one: the latte goes to someone else first, and half off is left
      await shop.program({ gift: HALF_OFF });
      await shop.stamps(3);
      const order = await sent();
      expect((await ask(order)).status).toBe(200);
      await asManager();
      expect((await redeem()).status).toBe(200);
      expect(await use(order)).toMatchObject({ status: 409, error: "prices_changed" });
      expect(await card(order)).toMatchObject({ giftAsk: { state: "refused", reason: "prices_changed" } });
      expect((await status(order)).giftAsk).toBeUndefined();
      expect([await shop.uses(), (await shop.row())!.gift_hold_order]).toEqual([1, null]);
    });

    it("ends with its reason when the page's charges changed", async () => {
      const order = await sent();
      await ask(order);
      const page = JSON.parse(published) as Json;
      page.profile.orderCharges.onsite.taxPercent = 14;
      await shop.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='pub-a'").bind(JSON.stringify(page)).run();
      forgetOrderPages();
      expect(await use(order)).toMatchObject({ status: 409, error: "rules_changed" });
      expect(await card(order)).toMatchObject({ giftAsk: { state: "refused", reason: "rules_changed" } });
      expect(await spent()).toEqual(UNTOUCHED);
    });

    it.each([
      { name: "the guest", cancel: (order: Order) => shop.guest("pager/branch-a/cancel", { orderId: order.orderId }, order.device), error: "order_cancelled" },
      { name: "staff, as fake", cancel: (order: Order) => shop.staff(`branch-a/pager/orders/${order.orderId}`, { action: "ignore" }), error: "order_ignored" },
    ])("ends when the order was cancelled meanwhile by $name", async ({ cancel, error }) => {
      const order = await sent();
      await ask(order);
      expect((await cancel(order)).status).toBeLessThan(300);
      expect(await use(order)).toMatchObject({ status: 409, error });
      expect((await status(order)).giftAsk).toBeUndefined();
      expect(await spent()).toEqual(UNTOUCHED);
    });

    it("runs the preview's rules first", async () => {
      const order = await sent();
      expect(await ask(order, WITH_GIFT + 1)).toMatchObject({ status: 409, error: "prices_changed", usable: true, withGiftMinor: WITH_GIFT });
      expect(await ask(await sent({ phone: undefined }))).toMatchObject({ status: 409, error: "no_number", usable: false });
      expect(await ask({ ...order, orderId: crypto.randomUUID() })).toMatchObject({ status: 404, error: "order_not_found" });
      await asManager();
      await apply(order);
      expect(await ask(order)).toMatchObject({ status: 409, error: "has_gift" });
    });

    it("refuses another site, as the other PIN calls, and keeps no answer", async () => {
      const order = await sent();
      await ask(order);
      const foreign = await app.request("/api/loyalty/pin/branch-a/use", { method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": "cross-site", cookie: `nx_pager=${order.device}` }, body: JSON.stringify({ orderId: order.orderId, pin: PIN }) }, shop.env);
      expect([foreign.status, foreign.headers.get("cache-control")]).toEqual([403, "private, no-store"]);
      expect(await spent()).toEqual(UNTOUCHED);
    });
  });

  describe("the first PIN, with the token staff can get", () => {
    it("is not set by the card link, before or after a manager's clear; the order's token sets it", async () => {
      await shop.stamps(1);
      const link = await shop.link();
      expect(await pinCall("set", { token: link, pin: PIN })).toMatchObject({ status: 403, error: "ask_manager" });
      await asManager();
      await answer(shop.counter("/pin-reset", { phone: PHONE }));
      expect(await pinCall("set", { token: link, pin: PIN })).toMatchObject({ status: 403, error: "ask_manager" });
      expect(await shop.DB.prepare("SELECT COUNT(*) AS n FROM loyalty_pins WHERE pin_hash IS NOT NULL").first("n")).toBe(0);
      expect(await pinCall("set", { token: (await sent()).token, pin: PIN })).toMatchObject({ saved: true });
    });
  });
});
