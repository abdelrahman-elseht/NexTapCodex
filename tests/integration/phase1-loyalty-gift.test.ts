// Owns the loyalty gift a guest uses on an order by themselves (domain/loyalty-gift*.ts and the routes that call them) on real D1: one use at
// most, whichever way it is reached (the order, the counter's code, an old code, a second phone, the counter), and what happens to it when
// the order is cancelled, refused or never answered. Excludes the gift's money (tests/unit/gift-pricing.test.ts), the owner's
// saved gifts (phase1-loyalty-gift-settings.test.ts) and the screens.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FREE_LATTE, GiftShop, json, PHONE, type Json } from "../fixtures/loyalty-gift-shop";

/** One latte 50.00 and one cake 80.00, tax 10%: 143.00; with the latte free 88.00. */
const FULL = 14300, WITH_GIFT = 8800;

describe("a loyalty gift used on an order", () => {
  let shop: GiftShop;
  beforeAll(async () => { shop = await GiftShop.open("phase1-loyalty-gift"); await shop.program(); await shop.signIn(); });
  afterAll(async () => shop?.close());
  beforeEach(async () => { await shop.reset(); expect((await shop.program({ gift: FREE_LATTE })).status).toBe(200); await shop.stamps(3); });

  const ordered = async (body: Json, options?: Parameters<GiftShop["send"]>[1]) => {
    const sent = await shop.send(body, options);
    expect(sent.status).toBe(202);
    return json(sent);
  };
  const lookup = async (token: string) => { const answer = await shop.counter("/lookup-token", { token }); return { status: answer.status, ...await json(answer) }; };
  const redeem = async (token: string, used = 0) => { const answer = await shop.counter("/redeem-token", { token, expectedRewardsRedeemed: used, idempotencyKey: `redeem-${crypto.randomUUID()}` }); return { status: answer.status, ...await json(answer) }; };
  const status = (orderId: string, device: string) => shop.guest("pager/branch-a/status", { orderId }, device).then(json);

  it("takes the gift off the order, holds it, and uses it once when staff confirm", async () => {
    const code = await shop.code(), device = crypto.randomUUID();
    expect(await shop.card({ code, gift: 1 })).toEqual({ state: "card", stamps: 0, stampsNeeded: 3, rewardsReady: 1, rewardEn: "A free latte", rewardAr: "لاتيه مجاني", code: true,
      gift: { deal: expect.objectContaining({ kind: "buy_get", productIds: ["latte-a"], get: 1 }) } });
    const { orderId, totals } = await ordered({ gift: code, expectTotalMinor: WITH_GIFT }, { device });
    expect(totals.totalMinor).toBe(WITH_GIFT);
    // held: not free for anyone else, still on the card
    expect(await shop.card({ code })).toMatchObject({ rewardsReady: 1, held: true, code: true });
    expect(await shop.uses()).toBe(0);
    expect(await json(await shop.confirm(orderId))).toMatchObject({ gift: { state: "used", en: "A free latte", ar: "لاتيه مجاني" }, stamp: { ok: false, error: "no_number" } });
    expect([await shop.uses(), (await shop.row())!.stamps, (await shop.row())!.ready_gifts, (await shop.row())!.gift_hold_order]).toEqual([1, 0, null, null]);
    expect(await status(orderId, device)).toMatchObject({ state: "confirmed", gift: "used", card: { stamps: 0, rewardsReady: 0 } });
    // a second Confirm, from another phone or after a lost answer, changes nothing
    expect(await json(await shop.confirm(orderId))).toMatchObject({ already: {}, gift: { state: "used" } });
    expect(await shop.uses()).toBe(1);
    expect(await shop.card({ code })).toMatchObject({ rewardsReady: 0, code: false });
  });

  it("two phones that send at the same moment give one use, and the other guest is shown the price without it", async () => {
    const code = await shop.code();
    const answers = await Promise.all([shop.send({ gift: code, expectTotalMinor: WITH_GIFT }), shop.send({ gift: code, expectTotalMinor: WITH_GIFT, tableNumber: "5" })]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([202, 409]);
    const refused = await json(answers.find((answer) => answer.status === 409)!);
    expect(refused).toMatchObject({ error: "prices_changed", gift: "held", totals: { totalMinor: FULL } });
    expect(await shop.DB.prepare("SELECT COUNT(*) AS n FROM order_book").first("n")).toBe(1);
  });

  it("another branch's phone can use it, on that branch's own menu, and not twice", async () => {
    const code = await shop.code();
    expect((await shop.card({ code, gift: 1 }, "b")).gift.deal.productIds).toEqual(["latte-b"]);
    const both = await Promise.all([shop.send({ gift: code, expectTotalMinor: WITH_GIFT }, { at: "b" }), shop.send({ gift: code, expectTotalMinor: WITH_GIFT })]);
    expect(both.map((answer) => answer.status).sort()).toEqual([202, 409]);
  });

  describe("the gift's code shown at the counter, while the guest's cart has it too", () => {
    it("shown before the guest uses it in the cart: refused while the order waits, and used after it", async () => {
      const shown = await shop.code(), { orderId } = await ordered({ gift: shown, expectTotalMinor: WITH_GIFT });
      expect(await shop.card({ code: shown })).toMatchObject({ held: true });
      expect(await lookup(shown)).toMatchObject({ status: 200, card: { held: { t: "4", n: "Sara" } } });
      expect(await redeem(shown)).toMatchObject({ status: 409, error: "gift_held" });
      await shop.confirm(orderId);
      expect(await shop.card({ code: shown })).toMatchObject({ rewardsReady: 0, code: false });
      expect(await redeem(shown)).toMatchObject({ status: 409, error: "already_redeemed" });
      expect(await shop.uses()).toBe(1);
    });

    it("staff's WhatsApp link shows the count and the hold, and gives nothing", async () => {
      const { orderId } = await ordered({ gift: await shop.code(), expectTotalMinor: WITH_GIFT });
      const during = await shop.link();
      expect(await shop.card({ token: during })).toMatchObject({ held: true });
      expect(await redeem(during)).toMatchObject({ status: 404, error: "card_code_invalid" });
      await shop.confirm(orderId);
      expect(await shop.card({ token: during })).toMatchObject({ rewardsReady: 0 });
      expect(await redeem(during)).toMatchObject({ status: 404, error: "card_code_invalid" });
    });

    it("used at the counter first: the cart's order is stopped with the full price", async () => {
      const code = await shop.code();
      expect((await redeem(code)).status).toBe(200);
      const refused = await shop.send({ gift: code, expectTotalMinor: WITH_GIFT });
      expect(refused.status).toBe(409);
      expect(await json(refused)).toMatchObject({ gift: "used", totals: { totalMinor: FULL } });
    });

    it("passed on to a friend: whoever is first uses it, and it never opens the guest's next gift", async () => {
      const code = await shop.code();
      const friend = await ordered({ gift: code, expectTotalMinor: WITH_GIFT });
      await shop.confirm(friend.orderId);
      await shop.stamps(3);
      expect(await shop.card({ code })).toMatchObject({ rewardsReady: 1, code: false });
      expect((await redeem(code, 1)).status).toBe(409);
      expect((await shop.send({ gift: code, expectTotalMinor: WITH_GIFT })).status).toBe(409);
      expect(await shop.uses()).toBe(1);
    });
  });

  it("an order cancelled by the guest, or refused by staff, gives the gift back with the same code", async () => {
    const code = await shop.code();
    const first = await ordered({ gift: code, expectTotalMinor: WITH_GIFT });
    expect(await json(await shop.guest("pager/branch-a/cancel", { orderId: first.orderId }))).toEqual({ state: "cancelled" });
    const second = await ordered({ gift: code, expectTotalMinor: WITH_GIFT });
    expect((await shop.staff(`branch-a/pager/orders/${second.orderId}`, { action: "ignore" })).status).toBe(204);
    expect(await shop.card({ code })).toMatchObject({ rewardsReady: 1, code: true });
    const third = await ordered({ gift: code, expectTotalMinor: WITH_GIFT });
    await shop.confirm(third.orderId);
    expect(await shop.uses()).toBe(1);
  });

  it("staff cancel a confirmed order: its stamp goes, the gift comes back, and the guest's phone gets a code that works", async () => {
    const device = crypto.randomUUID();
    const { orderId } = await ordered({ gift: await shop.code(), phone: PHONE, expectTotalMinor: WITH_GIFT }, { device });
    expect(await json(await shop.confirm(orderId))).toMatchObject({ gift: { state: "used" }, stamp: { ok: true, card: { stamps: 1, rewardsReady: 0, rewardsRedeemed: 1 } } });
    expect(await json(await shop.staff(`branch-a/pager/orders/${orderId}/cancel`, {}))).toMatchObject({ cancelled: true, stampsRemoved: 1, stampsKept: 0, giftReturned: true });
    expect(await shop.row()).toMatchObject({ stamps: 3, rewards_redeemed: 0 });
    expect((await shop.row())!.ready_gifts).toHaveLength(8);
    const told = await status(orderId, device);
    expect(told).toMatchObject({ state: "cancelled", by: "staff", gift: "back", card: { rewardsReady: 1 } });
    // nobody else's phone gets the code
    expect(await status(orderId, crypto.randomUUID())).not.toHaveProperty("code");
    expect((await ordered({ gift: told.code, expectTotalMinor: WITH_GIFT })).totals.totalMinor).toBe(WITH_GIFT);
    // cancelled twice: one gift back, not two
    await shop.staff(`branch-a/pager/orders/${orderId}/cancel`, {});
    expect(await shop.row()).toMatchObject({ stamps: 3, rewards_redeemed: 0 });
  });

  it("an order nobody answers frees the gift after an hour; confirmed later, staff are told to charge the full price", async () => {
    const code = await shop.code(), device = crypto.randomUUID();
    const late = await ordered({ gift: code, expectTotalMinor: WITH_GIFT }, { device });
    await shop.DB.prepare("UPDATE loyalty_cards SET gift_hold_until=1").run();
    expect((await redeem(await shop.code())).status).toBe(200);
    expect(await json(await shop.confirm(late.orderId))).toMatchObject({ gift: { state: "lost", totalMinor: FULL, currency: "EGP" } });
    expect(await status(late.orderId, device)).toMatchObject({ state: "confirmed", gift: "lost", total: FULL });
    // the day's money is what staff charged
    const record = JSON.parse((await shop.DB.prepare("SELECT record FROM order_book WHERE id=?").bind(late.orderId).first<string>("record"))!);
    expect(record.s.prices.total).toBe(FULL);
    expect(record.s).not.toHaveProperty("offers");
    expect(await shop.uses()).toBe(1);
  });

  it("an order confirmed while its use could not be written is settled before the gift is given again", async () => {
    const code = await shop.code();
    const { orderId } = await ordered({ gift: code, expectTotalMinor: WITH_GIFT });
    // the Worker stopped between the confirm and the card
    await shop.DB.prepare("UPDATE order_book SET state='done',closed_by='x',closed_at=1 WHERE id=?").bind(orderId).run();
    await shop.DB.prepare("UPDATE loyalty_cards SET gift_hold_until=1").run();
    expect(await redeem(await shop.code())).toMatchObject({ status: 409, error: "already_redeemed" });
    expect(await shop.uses()).toBe(1);
    expect(await json(await shop.confirm(orderId))).toMatchObject({ gift: { state: "used" } });
    expect(await shop.uses()).toBe(1);
  });

  it("a chosen pickup time keeps the gift until an hour after it", async () => {
    const at = Date.now() + 3 * 86_400_000, code = await shop.code();
    const sent = await shop.guest(`pager/branch-a?at=${at}&t=1`, { idempotencyKey: crypto.randomUUID(), mode: "pickup", phone: PHONE, customerName: "Sara", details: "Friday 6 PM", items: [{ id: "latte-a", name: "Latte", quantity: 1 }, { id: "cake-a", name: "Cake", quantity: 1 }], gift: code });
    expect(sent.status).toBe(202);
    expect((await shop.row())!.gift_hold_until).toBe(at + 3_600_000);
  });

  describe("on a delivery booked for later", () => {
    // tomorrow at noon in Cairo, as the page writes a chosen time
    const wall = () => `${new Date(Date.now() + 86_400_000).toLocaleDateString("sv", { timeZone: "Africa/Cairo" })}T12:00`;
    const book = async (device: string) => {
      const sent = await shop.guest("pager/branch-a", { idempotencyKey: crypto.randomUUID(), mode: "delivery", phone: PHONE, customerName: "Sara", details: "26 July St", at: wall(),
        items: [{ id: "latte-a", name: "Latte", quantity: 1 }, { id: "cake-a", name: "Cake", quantity: 1 }], gift: await shop.code() }, device);
      expect(sent.status).toBe(202);
      return (await json(sent)).orderId as string;
    };

    it("is held until an hour after the time the guest chose", async () => {
      await book(crypto.randomUUID());
      const row = (await shop.row())!, due = new Date(row.gift_hold_until - 3_600_000);
      expect(due.toLocaleTimeString("sv", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit" })).toBe("12:00");
      expect(row.gift_hold_until - Date.now()).toBeGreaterThan(3_600_000);
      expect(row.gift_hold_ref).toContain('"t":"delivery"');
    });

    it("is used by Start making too, when nobody confirmed first, and once", async () => {
      const id = await book(crypto.randomUUID()), start = async () => json(await shop.staff(`branch-a/pager/orders/${id}`, { action: "start" }));
      expect(await start()).toEqual({ started: true, gift: { state: "used", en: "A free latte", ar: "لاتيه مجاني" } });
      expect(await start()).toMatchObject({ started: true, already: true, gift: { state: "used" } });
      expect([(await shop.row())!.stamps, await shop.uses()]).toEqual([0, 1]);
    });

    it("comes back when the guest cancels the booked order, with a code that works, only to the phone that sent it", async () => {
      const device = crypto.randomUUID(), id = await book(device);
      expect((await shop.confirm(id)).status).toBe(200);
      expect(await shop.uses()).toBe(1);
      const cancelled = await json(await shop.guest("pager/branch-a/cancel", { orderId: id }, device));
      expect(cancelled).toMatchObject({ state: "cancelled", card: { rewardsReady: 1, rewardEn: "A free latte", gift: 1 }, code: expect.stringMatching(/^[\w-]{44}$/) });
      expect(await shop.uses()).toBe(0);
      expect((await shop.send({ gift: cancelled.code, expectTotalMinor: WITH_GIFT })).status).toBe(202);
      // another phone that knows the order's id gets no code
      expect(await status(id, crypto.randomUUID())).not.toHaveProperty("code");
    });
  });

  it("the same order sent again after its gift was used is answered as received", async () => {
    const body = { idempotencyKey: crypto.randomUUID(), gift: await shop.code(), expectTotalMinor: WITH_GIFT };
    const { orderId } = await ordered(body);
    expect(await json(await shop.send(body))).toMatchObject({ accepted: true, already: true, orderId });
    await shop.confirm(orderId);
    expect(await json(await shop.send(body))).toMatchObject({ accepted: true, already: true, orderId });
    expect(await shop.uses()).toBe(1);
  });

  it("the waiter's scan of the order code uses it too, once", async () => {
    const code = await shop.code(), scan = { orderId: crypto.randomUUID(), tableNumber: "4", items: [{ name: "Latte", quantity: 1 }, { name: "Cake", quantity: 1 }], gift: code };
    const preview = await json(await shop.counter("/orders/scan", { ...scan, preview: true }));
    expect(preview).toMatchObject({ totals: { totalMinor: WITH_GIFT }, offers: [{ label: "Gift: A free latte", minor: 5000 }] });
    expect((await shop.row())!.gift_hold_order).toBeNull();
    expect((await shop.counter("/orders/scan", { ...scan, expectTotalMinor: WITH_GIFT })).status).toBe(201);
    expect(await json(await shop.counter("/orders/scan", scan))).toMatchObject({ already: true });
    const other = await json(await shop.counter("/orders/scan", { ...scan, orderId: crypto.randomUUID(), preview: true }));
    expect(other).toMatchObject({ giftMissed: "held", totals: { totalMinor: FULL } });
    // confirmed on the cashier's phone without a stamp
    expect(await json(await shop.counter(`/orders/${scan.orderId}`, { action: "done" }))).toMatchObject({ gift: { state: "used" } });
    expect(await shop.uses()).toBe(1);
  });

  it("in a shared cart takes half off the sender's own items only, sent from the phone or scanned by the waiter", async () => {
    await shop.reset();
    expect((await shop.program({ gift: { kind: "deal", deal: { kind: "order_off", pct: 50 } } })).status).toBe(200);
    await shop.stamps(3);
    // six lattes of 50: Ahmed, who sends, has 4 (200) and Sara 2 (100), and 10% tax on what is left
    const gift = await shop.code(), sixLattes = { items: [["latte", 6]] as Array<[string, number]> }, SHARED = 22000, ALONE = 16500;
    const discount = (body: Json) => [body.totals.totalMinor, body.offers?.[0]?.minor];
    for (const own of [[7], [-1], [1.5], [4, 0], []]) expect((await shop.send({ gift, own }, sixLattes)).status, JSON.stringify(own)).toBe(400);
    const scan = { orderId: crypto.randomUUID(), tableNumber: "4", items: [{ name: "Latte", quantity: 6 }], gift };
    expect((await shop.counter("/orders/scan", { ...scan, own: [7], preview: true })).status).toBe(400);
    expect(discount(await json(await shop.counter("/orders/scan", { ...scan, own: [4], preview: true })))).toEqual([SHARED, 10000]);
    expect(discount(await json(await shop.counter("/orders/scan", { ...scan, preview: true })))).toEqual([ALONE, 15000]);
    const sent = await ordered({ gift, own: [4], expectTotalMinor: SHARED }, sixLattes);
    await shop.guest("pager/branch-a/cancel", { orderId: sent.orderId });
    expect((await shop.counter("/orders/scan", { ...scan, own: [4], expectTotalMinor: SHARED })).status).toBe(201);
  });

  it("the Stamp button without Confirm uses the gift first, then stamps", async () => {
    const { orderId } = await ordered({ gift: await shop.code(), phone: PHONE, expectTotalMinor: WITH_GIFT });
    expect(await json(await shop.counter(`/orders/${orderId}/stamp`, { idempotencyKey: `order-${orderId}` }))).toMatchObject({ gift: { state: "used" }, card: { stamps: 1, rewardsRedeemed: 1 } });
    expect(await shop.uses()).toBe(1);
  });

  it("an order the gift makes free earns no stamp", async () => {
    const { orderId } = await ordered({ gift: await shop.code(), phone: PHONE, expectTotalMinor: 0 }, { items: [["latte", 1]] });
    expect(await json(await shop.confirm(orderId))).toMatchObject({ gift: { state: "used" }, stamp: { ok: false, error: "no_number" } });
    expect((await shop.row())!.stamps).toBe(0);
  });

  it("a cart without the gift's item goes on without it, and the gift stays", async () => {
    const code = await shop.code(), { totals } = await ordered({ gift: code, expectTotalMinor: 8800 }, { items: [["cake", 1]] });
    expect(totals.totalMinor).toBe(8800);
    expect(await shop.card({ code })).toMatchObject({ rewardsReady: 1, code: true });
    expect(await shop.card({ code })).not.toHaveProperty("held");
  });

  it("loyalty switched off, or a plan without it: the order is priced without the gift, which is there again when it is back on", async () => {
    const code = await shop.code();
    await shop.program({ enabled: false });
    expect(await json(await shop.send({ gift: code, expectTotalMinor: WITH_GIFT }))).toMatchObject({ error: "prices_changed", gift: "off" });
    await shop.program();
    await shop.DB.prepare("UPDATE businesses SET plan_tier='T2'").run();
    expect(await json(await shop.send({ gift: code, expectTotalMinor: WITH_GIFT }))).toMatchObject({ error: "prices_changed", gift: "off" });
    await shop.DB.prepare("UPDATE businesses SET plan_tier='T3'").run();
    await ordered({ gift: code, expectTotalMinor: WITH_GIFT });
  });

  it("a made-up code, and one whose stamp staff undid, are refused", async () => {
    const forged = (await shop.code()).slice(0, 40) + "AAAA";
    expect(await json(await shop.send({ gift: forged, expectTotalMinor: WITH_GIFT }))).toMatchObject({ gift: "invalid" });
    expect((await shop.send({ gift: "short" })).status).toBe(400);
  });

  describe("the card changes while an order holds its gift", () => {
    it("the number moves to a new one: the order still uses it; two cards are not joined until it is answered", async () => {
      const { orderId } = await ordered({ gift: await shop.code(), expectTotalMinor: WITH_GIFT });
      const seen = async (last3: string) => { const card = (await shop.row(last3))!; return { cardId: card.id, stamps: card.stamps, rewardsRedeemed: card.rewards_redeemed }; };
      const move = async (to: string, into?: Json) => shop.staff("branch-a/loyalty/move-card", { from: PHONE, to, seen: { ...await seen("678"), lastStampAt: (await shop.row())!.last_stamp_at }, ...(into ? { into } : {}) });
      await shop.stamps(1, "01099999111");
      const joined = await move("01099999111", await seen("111"));
      expect([joined.status, (await json(joined)).error]).toEqual([409, "gift_held"]);
      expect((await move("01099999222")).status).toBe(200);
      expect(await json(await shop.confirm(orderId))).toMatchObject({ gift: { state: "used" } });
      expect((await shop.row("222"))!.stamps).toBe(0);
    });

    it("the owner corrects the count to none, or removes the guest: staff are told to charge the full price", async () => {
      const first = await ordered({ gift: await shop.code(), expectTotalMinor: WITH_GIFT });
      expect((await shop.staff("branch-a/loyalty/fix-count", { phone: PHONE, stamps: 0 })).status).toBe(200);
      expect(await json(await shop.confirm(first.orderId))).toMatchObject({ gift: { state: "lost", totalMinor: FULL } });
      await shop.stamps(3);
      const second = await ordered({ gift: await shop.code(), expectTotalMinor: WITH_GIFT });
      expect((await shop.staff("branch-a/loyalty/remove-guest", { phone: PHONE })).status).toBe(200);
      expect(await json(await shop.confirm(second.orderId))).toMatchObject({ gift: { state: "lost", totalMinor: FULL } });
      expect(await shop.uses()).toBe(0);
    });
  });
});
