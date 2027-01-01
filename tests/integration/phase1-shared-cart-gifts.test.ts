// Owns every friend's loyalty gift on one shared order, through the real routes on real D1: each on its own person's items, held, used
// and given back on its own card, and the order's money when one of them is gone. Excludes one gift on an order
// (phase1-loyalty-gift.test.ts) and the price rules (tests/unit/gift-pricing.test.ts).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { savedOrder } from "../../workers/phase1-foundation/src/domain/order-records";
import { FREE_LATTE, GiftShop, json, PHONE, type Json } from "../fixtures/loyalty-gift-shop";

const SARA = "01099999111", OMAR = "01099999222";
/** Six lattes of 50.00, tax 10%: Ahmed, who sends, has four and Sara two. Both gifts are half off: 200 and 100 come to 150, and 165.00 with tax. */
const BOTH = 16500, AHMED_ONLY = 22000, SARA_ONLY = 27500, FULL = 33000;
const six = { items: [["latte", 6]] as Array<[string, number]> };

describe("friends' gifts in a shared cart", () => {
  let shop: GiftShop;
  beforeAll(async () => { shop = await GiftShop.open("phase1-shared-cart-gifts"); await shop.program(); await shop.signIn(); });
  afterAll(async () => shop?.close());
  const halfOff = async (...phones: string[]) => {
    await shop.reset();
    expect((await shop.program({ gift: { kind: "deal", deal: { kind: "order_off", pct: 50 } } })).status).toBe(200);
    for (const phone of phones) await shop.stamps(3, phone);
  };
  beforeEach(() => halfOff(PHONE, SARA));

  const shared = async (change: Json = {}) => ({ gift: await shop.code(), own: [4], friendGifts: [{ code: await shop.code(SARA), own: [2] }], expectTotalMinor: BOTH, ...change });
  const ordered = async (body: Json, options: Parameters<GiftShop["send"]>[1] = six) => {
    const sent = await shop.send(body, options);
    expect(sent.status, await sent.clone().text()).toBe(202);
    return json(sent);
  };
  const cards = async () => [(await shop.row())!, (await shop.row("111"))!].map((card) => ({ stamps: card.stamps, used: card.rewards_redeemed, held: card.gift_hold_order }));
  const READY = { stamps: 3, used: 0, held: null }, USED = { stamps: 0, used: 1, held: null };
  const saleOf = async (orderId: string) => savedOrder((await shop.DB.prepare("SELECT *,staff_cancelled_at AS staff,claim_stamped_at AS stamped FROM order_book WHERE id=?").bind(orderId).first<Parameters<typeof savedOrder>[0]>())!).sale!;
  const takenByAnother = async (phone: string) => shop.DB.prepare("UPDATE loyalty_cards SET gift_hold_order='another',gift_hold_until=9e15,gift_hold_ref='{}' WHERE phone_last3=?").bind(phone.slice(-3)).run();

  it("takes each half off its own person's items, and Confirm uses both, once", async () => {
    const device = crypto.randomUUID(), { orderId, totals } = await ordered(await shared(), { ...six, device });
    expect(totals).toMatchObject({ subtotalMinor: 30000, taxMinor: 1500, totalMinor: BOTH });
    expect(await cards()).toEqual([{ ...READY, held: orderId }, { ...READY, held: orderId }]);
    for (const again of [{}, { already: {} }]) expect(await json(await shop.confirm(orderId))).toMatchObject({ ...again, gift: { state: "used" } });
    expect(await cards()).toEqual([USED, USED]);
    expect(await shop.uses()).toBe(2);
    expect(await saleOf(orderId)).toMatchObject({ offers: [expect.stringMatching(/^Gift: /), expect.stringMatching(/^Gift: /)], offerMinors: [10000, 5000], prices: { subtotal: 30000, tax: 1500, total: BOTH } });
    expect(await json(await shop.guest("pager/branch-a/status", { orderId }, device))).toMatchObject({ gift: "used", card: { rewardsReady: 0 } });
  });

  it("refuses units two people would share, a friend's gift with no units said for the sender, and one with no total", async () => {
    for (const wrong of [{ own: [5] }, { own: undefined }, { own: [3, 1] }, { friendGifts: [{ code: await shop.code(SARA), own: [7] }] }, { expectTotalMinor: undefined }])
      expect((await shop.send(await shared(wrong), six)).status, JSON.stringify(wrong)).toBe(400);
  });

  it("stops the order when one friend's gift is gone, says which, holds none, and goes without it", async () => {
    await takenByAnother(SARA);
    expect(await json(await shop.send(await shared(), six))).toMatchObject({ error: "prices_changed", friendGifts: [{ at: 0, why: "held" }], totals: { totalMinor: AHMED_ONLY } });
    expect((await cards())[0]).toEqual(READY);
    await ordered({ gift: await shop.code(), own: [4], expectTotalMinor: AHMED_ONLY });
  });

  it("holds all or none when two shared orders with one friend in both are sent at once", async () => {
    await shop.stamps(3, OMAR);
    const sara = { code: await shop.code(SARA), own: [2] };
    const answers = await Promise.all([await shared(), { gift: await shop.code(OMAR), own: [4], friendGifts: [sara], expectTotalMinor: BOTH }].map((body) => shop.send(body, six)));
    expect(answers.map(({ status }) => status).sort()).toEqual([202, 409]);
    const won = (await json(answers.find(({ status }) => status === 202)!)).orderId;
    expect(await json(answers.find(({ status }) => status === 409)!)).toMatchObject({ error: "prices_changed", friendGifts: [{ at: 0, why: "held" }], totals: { totalMinor: AHMED_ONLY } });
    expect((await shop.DB.prepare("SELECT gift_hold_order AS held FROM loyalty_cards WHERE gift_hold_order IS NOT NULL").all()).results).toEqual([{ held: won }, { held: won }]);
  });

  it("gives both back when the guest cancels, staff refuse, or staff cancel after the confirm", async () => {
    const device = crypto.randomUUID(), guest = await ordered(await shared(), { ...six, device });
    expect((await shop.guest("pager/branch-a/cancel", { orderId: guest.orderId }, device)).status).toBe(200);
    expect(await cards()).toEqual([READY, READY]);
    const refused = await ordered(await shared());
    await shop.staff(`branch-a/pager/orders/${refused.orderId}`, { action: "ignore" });
    expect(await cards()).toEqual([READY, READY]);
    const confirmed = await ordered(await shared());
    await shop.confirm(confirmed.orderId);
    expect(await json(await shop.staff(`branch-a/pager/orders/${confirmed.orderId}/cancel`, {}))).toMatchObject({ cancelled: true, giftReturned: true });
    expect(await cards()).toEqual([READY, READY]);
    expect(await shop.uses()).toBe(0);
    expect((await saleOf(confirmed.orderId)).prices).toMatchObject({ tax: 3000, total: FULL });
  });

  it("answers the same order sent again, before and after the confirm, and uses nothing more", async () => {
    const body = await shared({ idempotencyKey: crypto.randomUUID() }), { orderId } = await ordered(body);
    expect(await json(await shop.send(body, six))).toMatchObject({ already: true, orderId });
    await shop.confirm(orderId);
    expect(await json(await shop.send(body, six))).toMatchObject({ already: true, orderId });
    expect(await cards()).toEqual([USED, USED]);
  });

  it("counts one card sent twice once, on the units of both", async () => {
    const code = await shop.code(), { orderId } = await ordered({ gift: code, own: [2], friendGifts: [{ code, own: [1] }, { code: await shop.code(SARA), own: [2] }], expectTotalMinor: (30000 - 7500 - 5000) * 1.1 });
    await shop.confirm(orderId);
    expect(await cards()).toEqual([USED, USED]);
  });

  it("when one gift was spent elsewhere before a late confirm, staff charge the total with the other, and the record says so", async () => {
    const { orderId } = await ordered(await shared());
    await takenByAnother(SARA);
    expect(await json(await shop.confirm(orderId))).toMatchObject({ gift: { state: "lost", totalMinor: AHMED_ONLY, currency: "EGP", tax: 2000, at: [1] } });
    expect(await saleOf(orderId)).toMatchObject({ offerMinors: [10000], prices: { subtotal: 30000, tax: 2000, total: AHMED_ONLY } });
  });

  it("a friend's gift whose use could not be written at the confirm is settled before it is given again", async () => {
    const { orderId } = await ordered(await shared());
    // the Worker stopped between the confirm and the cards, and an hour went by
    await shop.DB.prepare("UPDATE order_book SET state='done',closed_by='x',closed_at=1 WHERE id=?").bind(orderId).run();
    await shop.DB.prepare("UPDATE loyalty_cards SET gift_hold_until=1").run();
    expect((await shop.counter("/redeem-token", { token: await shop.code(SARA), expectedRewardsRedeemed: 0, idempotencyKey: `redeem-${crypto.randomUUID()}` })).status).toBe(409);
    expect(await cards()).toEqual([{ ...READY, held: orderId }, USED]);
    expect(await json(await shop.confirm(orderId))).toMatchObject({ gift: { state: "used" } });
    expect([await cards(), await shop.uses()]).toEqual([[USED, USED], 2]);
  });

  it("a friend's gift alone works on their items, and their card is never told to the phone that sent the order", async () => {
    const device = crypto.randomUUID(), { orderId } = await ordered({ friendGifts: [{ code: await shop.code(SARA), own: [2] }], expectTotalMinor: SARA_ONLY }, { ...six, device });
    await shop.stamps(3, SARA);
    await shop.confirm(orderId);
    expect((await cards())[1]).toMatchObject({ stamps: 3, used: 1 });
    const told = await json(await shop.guest("pager/branch-a/status", { orderId }, device));
    expect([told.state, told.card, told.code, told.gift]).toEqual(["confirmed", undefined, undefined, undefined]);
  });

  it("the waiter's scan takes them too, and names the one that is gone", async () => {
    const scan: Json = { orderId: crypto.randomUUID(), tableNumber: "4", items: [{ name: "Latte", quantity: 6 }], ...await shared({ expectTotalMinor: undefined }) };
    expect(await json(await shop.counter("/orders/scan", { ...scan, preview: true }))).toMatchObject({ totals: { totalMinor: BOTH }, offers: [{ minor: 10000 }, { minor: 5000 }] });
    expect((await shop.counter("/orders/scan", { ...scan, expectTotalMinor: BOTH })).status).toBe(201);
    await shop.confirm(scan.orderId);
    expect(await cards()).toEqual([USED, USED]);
    expect(await json(await shop.counter("/orders/scan", { ...scan, orderId: crypto.randomUUID(), preview: true }))).toMatchObject({ giftMissed: "used", friendGifts: [{ at: 0, why: "used" }], totals: { totalMinor: FULL } });
  });

  it("an order the gifts make free earns no stamp, for the sender or a friend", async () => {
    await shop.reset();
    await shop.program({ gift: FREE_LATTE, groupStamps: "members" });
    for (const phone of [PHONE, SARA]) await shop.stamps(3, phone);
    const { orderId } = await ordered({ ...await shared({ own: [1], expectTotalMinor: 0 }), friendGifts: [{ code: await shop.code(SARA), own: [1] }], phone: PHONE, members: [{ phone: SARA, name: "Sara" }] }, { items: [["latte", 2]] });
    expect(await json(await shop.confirm(orderId, "a", { group: 1 }))).toMatchObject({ gift: { state: "used" }, stamp: { ok: false, error: "no_number" } });
    expect((await cards()).map(({ stamps }) => stamps)).toEqual([0, 0]);
  });
});
