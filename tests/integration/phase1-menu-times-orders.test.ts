// Orders sent straight to the server for an item outside its menu time (routes/pager.ts, and the cashier's scan in owner-counter.ts), as an old
// page or a changed phone could: a breakfast that ends at 12:00, for now, for later, with a deal, a gift, an extra and a scanned code; and that
// an order costs no more database reads with menu times than without. The rule itself is tests/unit/menu-times.test.ts.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FREE_LATTE, GiftShop, json, type Json } from "../fixtures/loyalty-gift-shop";

const cairo = (wall: string) => Date.parse(`${wall}:00+02:00`);
const at = (wall: string) => vi.setSystemTime(cairo(`2027-01-12T${wall}`)); // a Tuesday
const breakfast = { id: "b", name: { en: "Breakfast", ar: "الفطور" }, hours: [[480, 720]] };

let shop: GiftShop;
let calls = 0;
/** The latte is breakfast only; the cake is all day and can have a latte added; one deal has both. */
async function publish(times: boolean) {
  const row = await shop.DB.prepare("SELECT snapshot_json AS s FROM page_publications WHERE id='pub-a'").first<{ s: string }>();
  const snapshot = JSON.parse(row!.s) as Json;
  const { catalog } = snapshot;
  delete catalog.menuTimes;
  catalog.products = catalog.products.map((product: Json) => ({ ...product, times: product.id === "latte-a" && times ? ["b"] : undefined,
    ...(product.id === "cake-a" ? { options: [{ id: "x", title: { en: "Add" }, selection: "multi", max: 1, values: [{ label: { en: "Latte" }, productId: "latte-a" }] }] } : {}) }));
  catalog.offers = [{ productIds: ["latte-a", "cake-a"], title: "Morning deal", priceMinor: 9000, endsAtUtc: "2099-01-01T00:00:00Z" }];
  await shop.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='pub-a'").bind(JSON.stringify({ ...snapshot, catalog: { ...catalog, ...(times ? { menuTimes: [breakfast] } : {}) } })).run();
}
const send = async (change: Json = {}, items: Array<[string, number]> = [["latte", 1]]) => { const response = await shop.send(change, { items }); return { status: response.status, body: await json(response) }; };
const refused = (body: Json = {}) => ({ status: 429, body: { error: "not_orderable", reason: "off_time", ...body } });

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("09:00");
  shop = await GiftShop.open("menu-times-orders");
  await shop.signIn();
  const { prepare, batch } = shop.DB;
  shop.env.DB = new Proxy(shop.DB, { get: (db, name) => name === "prepare" ? (sql: string) => { calls += 1; return prepare.call(db, sql); } : name === "batch" ? batch.bind(db)
    : typeof db[name as never] === "function" ? (db[name as never] as () => unknown).bind(db) : db[name as never] });
});
beforeEach(async () => { at("09:00"); await shop.reset(); await publish(true); });
afterEach(() => vi.restoreAllMocks());
afterAll(async () => { vi.useRealTimers(); await shop?.close(); });

describe("orders outside a menu time", () => {
  it("takes breakfast until 12:14 and refuses it at 12:16, with the item, its time and when it is next on", async () => {
    at("12:14");
    expect(await send()).toMatchObject({ status: 202 });
    at("12:16");
    const answer = await send();
    expect(answer).toMatchObject(refused({ off: [{ name: "latte", time: "Breakfast", next: "2027-01-13T08:00" }] }));
    expect(answer.body.message).toBe("Not served now: latte (Breakfast, starts tomorrow at 8:00 AM). Remove it from your order, then send it again.");
    expect(await send({}, [["cake", 1]])).toMatchObject({ status: 202 });
  });
  it("refuses it from a page that sends its total, and from one that sends no item ids", async () => {
    at("12:16");
    expect(await send({ expectTotalMinor: 0 }, [["latte", 1], ["cake", 1]])).toMatchObject(refused());
    const bare = await shop.send({ items: [{ name: "Latte", quantity: 1 }] });
    expect({ status: bare.status, body: await json(bare) }).toMatchObject(refused({ off: [{ name: "Latte" }] }));
    expect((await shop.send({ items: [{ name: "Cake", quantity: 1 }] })).status).toBe(202);
  });
  it("answers an order it already has as received, though its item is off by now", async () => {
    at("12:14");
    const idempotencyKey = crypto.randomUUID();
    expect((await send({ idempotencyKey })).status).toBe(202);
    at("12:20");
    expect(await send({ idempotencyKey })).toMatchObject({ status: 202, body: { already: true } });
  });
  it("judges an order for later by the time the guest picked", async () => {
    at("13:00");
    const later = (wall: string) => send({ mode: "pickup", phone: "01012345678", tableNumber: undefined, at: wall });
    expect(await later("2027-01-13T09:00")).toMatchObject({ status: 202 });
    const missed = await later("2027-01-13T12:10");
    expect(missed).toMatchObject(refused());
    expect(missed.body.message).toContain("Not served at the time you chose");
  });
  it("refuses a meal deal and an extra with the item in them", async () => {
    at("12:16");
    const deal = await shop.send({ items: [{ id: "__bundle_offer_0", name: "Morning deal", quantity: 1 }] });
    expect({ status: deal.status, body: await json(deal) }).toMatchObject(refused({ off: [{ name: "Morning deal", time: "Breakfast" }] }));
    const extra = await shop.send({ items: [{ id: "cake-a", name: "Cake", quantity: 1, options: ["Add: Latte"] }] });
    expect({ status: extra.status, body: await json(extra) }).toMatchObject(refused({ off: [{ name: "Cake", choice: "Add: Latte" }] }));
    at("11:00");
    expect((await shop.send({ items: [{ id: "__bundle_offer_0", name: "Morning deal", quantity: 1 }] })).status).toBe(202);
  });
  it("does not use a loyalty gift on an item that is off, and keeps it", async () => {
    expect((await shop.program({ gift: FREE_LATTE })).status).toBeLessThan(300);
    await shop.stamps(3);
    const gift = await shop.code();
    at("12:16");
    expect(await send({ gift }, [["latte", 1], ["cake", 1]])).toMatchObject(refused());
    expect((await shop.row())!.stamps).toBe(3);
    at("12:10");
    expect(await send({ gift }, [["latte", 1], ["cake", 1]])).toMatchObject({ status: 202, body: { totals: { totalMinor: 8800 } } });
  });
  it("judges a scanned code by the minute it was made, and marks a late one for staff instead of refusing it", async () => {
    const scan = async (made: string, change: Json = {}) => { const response = await shop.counter("/orders/scan", { orderId: crypto.randomUUID(), tableNumber: "4", orderedAt: cairo(`2027-01-12T${made}`), items: [{ name: "Latte", quantity: 1 }, { name: "Cake", quantity: 1 }], ...change });
      return { status: response.status, body: await json(response) }; };
    at("12:40");
    expect(await scan("11:55")).toMatchObject({ status: 201, body: { lines: [{ lineMinor: 5000 }, { lineMinor: 8000 }] } });
    expect(await scan("12:30")).toMatchObject({ status: 409, body: { error: "order_flagged", lines: [{ problem: "off_time" }, { lineMinor: 8000 }] } });
    expect(await scan("12:30", { confirmFlagged: true })).toMatchObject({ status: 201 });
  });
  it("follows the plan: below tier 3 everything is served all day", async () => {
    await shop.DB.prepare("UPDATE businesses SET plan_tier='T2'").run();
    at("15:00");
    expect(await send()).toMatchObject({ status: 202 });
  });
  it("asks the database as often with menu times as without", async () => {
    const cost = async () => { calls = 0; expect((await send({}, [["latte", 1], ["cake", 1]])).status).toBe(202); return calls; };
    await cost(); // the first order of all makes what later ones find
    const withTimes = await cost();
    await publish(false);
    expect(withTimes).toBe(await cost());
  });
});
