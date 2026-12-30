// Owns saving what a full card earns (PUT /loyalty/settings, domain/loyalty-program-save.ts, loyalty-gift.ts) on real D1: a gift that works on
// orders, gifts guests already earned keeping what they were when it changes, an older owner app that knows nothing of gifts, Undo, refusals and the
// audit row. Excludes using a gift (phase1-loyalty-gift.test.ts) and its money (tests/unit/gift-pricing.test.ts).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FREE_LATTE, GiftShop, json, PHONE, type Json } from "../fixtures/loyalty-gift-shop";

const FREE_CAKE = { kind: "deal", deal: { kind: "buy_get", productIds: ["cake-a"], buy: 0, get: 1 } };
const HALF_OFF = { kind: "deal", deal: { kind: "order_off", pct: 50 }, maxMinor: 4000 };

describe("the owner's loyalty gift", () => {
  let shop: GiftShop;
  beforeAll(async () => { shop = await GiftShop.open("phase1-loyalty-gift-settings"); await shop.program(); await shop.signIn(); });
  afterAll(async () => shop?.close());
  beforeEach(async () => { await shop.reset(); await shop.DB.prepare("DELETE FROM audit_events").run(); expect((await shop.program()).status).toBe(200); });

  const settings = () => Promise.resolve(shop.staff("branch-a/loyalty/settings")).then(json);
  const saved = async (change: Json) => { const answer = await shop.program(change); expect(answer.status).toBe(200); return json(answer); };
  const gifts = async () => (await shop.DB.prepare("SELECT name_en FROM loyalty_gifts ORDER BY rowid").all<{ name_en: string }>()).results.map((row) => row.name_en);
  const list = async () => ((await shop.row())?.ready_gifts as string | null)?.length ?? 0;

  it("stands beside the program, with the names of its items", async () => {
    expect(await settings()).toMatchObject({ gift: null, program: { rewardEn: "A free latte" } });
    const answer = await saved({ gift: FREE_LATTE });
    expect(answer.gift).toEqual({ v: 1, ...FREE_LATTE, items: [{ id: "latte-a", code: "P0", en: "Latte", ar: "لاتيه" }] });
    const read = await settings();
    expect(read.gift).toEqual(answer.gift);
    // an older owner app sends the whole program back, and is refused for anything it does not know
    expect(Object.keys(read.program)).not.toContain("giftId");
    expect(Object.keys(read.program)).not.toContain("gift");
    expect((await shop.staff("branch-a/loyalty/settings", { ...read.program, stampsNeeded: 4 }, "PUT")).status).toBe(200);
    expect((await settings()).gift).toEqual(answer.gift);
  });

  it("a gift earned before the first one that works in the cart stays the words it was", async () => {
    await shop.stamps(3);
    expect(await list()).toBe(0);
    await saved({ gift: FREE_CAKE, rewardEn: "A free cake", rewardAr: "كيك مجاني" });
    expect(await gifts()).toEqual(["A free latte", "A free cake"]);
    expect(await list()).toBe(8);
    const code = await shop.code();
    const card = await shop.card({ code, gift: 1 });
    expect(card).toMatchObject({ rewardEn: "A free latte", rewardsReady: 1 });
    expect(card).not.toHaveProperty("gift");
    // the next one it earns is the new gift; the older one is used first
    await shop.stamps(3);
    expect(await list()).toBe(16);
    const shown = await shop.code();
    expect((await shop.counter("/redeem-token", { token: shown, expectedRewardsRedeemed: 0, idempotencyKey: "redeem-old-gift-0001" })).status).toBeLessThan(300);
    expect(await shop.card({ code: await shop.code(), gift: 1 })).toMatchObject({ rewardEn: "A free cake", rewardsReady: 1, gift: { deal: expect.objectContaining({ productIds: ["cake-a"] }) } });
  });

  it("changing the gift changes the next ones only", async () => {
    await saved({ gift: FREE_LATTE });
    await shop.stamps(3);
    await saved({ gift: HALF_OFF, rewardEn: "50% off an order", rewardAr: "خصم 50% على طلب" });
    const code = await shop.code();
    expect(await shop.card({ code, gift: 1 })).toMatchObject({ rewardEn: "A free latte", gift: { deal: expect.objectContaining({ kind: "buy_get" }) } });
    const sent = await shop.send({ gift: code, expectTotalMinor: 8800 });
    expect(sent.status).toBe(202);
  });

  it("an older owner app: other settings keep the gift, and new words are a gift staff give", async () => {
    const { gift } = await saved({ gift: FREE_LATTE });
    expect((await saved({ stampsNeeded: 5 })).gift).toEqual(gift);
    expect(await gifts()).toEqual(["A free latte", "A free latte"]);
    expect((await saved({ stampsNeeded: 5, rewardEn: "A free tea", rewardAr: "شاي مجاني" })).gift).toEqual({ v: 1, kind: "text" });
    expect(await gifts()).toEqual(["A free latte", "A free latte", "A free tea"]);
  });

  it("Undo sends the saved gift back; saving the same again adds nothing", async () => {
    const { gift } = await saved({ gift: FREE_LATTE });
    await saved({ gift: { ...FREE_LATTE, alone: true } });
    expect((await saved({ gift })).gift).toEqual(gift);
    const rows = (await gifts()).length;
    await saved({ gift });
    expect((await gifts()).length).toBe(rows);
  });

  it("a business whose gift was only ever words keeps no gift rows", async () => {
    await saved({ rewardEn: "A free tea", rewardAr: "شاي مجاني" });
    await saved({ gift: { kind: "text" } });
    expect(await gifts()).toEqual([]);
    expect((await settings()).gift).toBeNull();
  });

  it("refuses a gift that is not one, or an item not on this menu, and saves nothing", async () => {
    for (const gift of [{ kind: "cash" }, { ...FREE_LATTE, deal: { ...FREE_LATTE.deal, productIds: ["gone"] } }, { ...FREE_LATTE, deal: { ...FREE_LATTE.deal, productIds: ["latte-b"] } }, { ...HALF_OFF, extra: 1 },
      { kind: "combo", ids: ["latte-a", "gone"], priceMinor: 9000 }]) {
      const answer = await shop.program({ gift, stampsNeeded: 9 });
      expect(answer.status).toBe(422);
      expect(JSON.stringify(await answer.json())).toContain("invalid_gift");
    }
    expect(await gifts()).toEqual([]);
    expect((await settings()).program.stampsNeeded).toBe(3);
  });

  it("writes who changed it, with no customer's number, and nothing for a save that changes nothing", async () => {
    await shop.stamps(3);
    await shop.DB.prepare("DELETE FROM audit_events").run();
    await saved({ gift: FREE_LATTE });
    await saved({ gift: FREE_LATTE });
    const rows = (await shop.DB.prepare("SELECT metadata_json FROM audit_events WHERE operation='loyalty_program_changed'").all<{ metadata_json: string }>()).results;
    expect(rows).toHaveLength(1);
    expect(JSON.parse(rows[0]!.metadata_json)).toMatchObject({ by: "owner", after: { giftId: expect.stringMatching(/^[a-z0-9]{8}$/) } });
    expect(rows[0]!.metadata_json).not.toContain(PHONE);
  });

  it("switching stamps off keeps a ready gift but pauses it", async () => {
    await saved({ gift: FREE_LATTE });
    await shop.stamps(3);
    const code = await shop.code();
    await saved({ enabled: false });
    expect(await json(await shop.send({ gift: code, expectTotalMinor: 8800 }))).toMatchObject({ error: "prices_changed", gift: "off" });
    await saved({ enabled: true });
    expect((await shop.send({ gift: code, expectTotalMinor: 8800 })).status).toBe(202);
  });
});
