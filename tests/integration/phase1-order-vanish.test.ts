// Can an order the guest was told is "sent" (202) be missing from the cashier's phone? The real Worker and order book in
// workerd (tests/fixtures/cafe-worker.ts) with its clock moved on in place of waiting, and a cashier phone made of the
// app's own code (tests/fixtures/cashier-phone.ts). A test named "today: ..." records a loss or a stale list as it is now:
// when the behaviour is fixed it fails, and its expectations are then turned round.
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { asCashier, asOwner, BUSINESS, FENCES, PAGE, PAGES, startCafe, type Cafe } from "../fixtures/cafe-worker";
import { CashierPhone, onScreen, pushService } from "../fixtures/cashier-phone";

const MINUTE = 60_000;
const src = resolve("workers/phase1-foundation/src");
/** The app with a clock the test can move on (the Worker and its order book share it). */
const entry = `import app from "${src}/index.ts";
export { OrderBookObject } from "${src}/order-book-object.ts";
const real = Date.now.bind(Date); let ahead = 0; Date.now = () => real() + ahead;
export default { scheduled: app.scheduled, fetch(request, env, ctx) {
  const url = new URL(request.url);
  if (url.pathname !== "/__test/ahead") return app.fetch(request, env, ctx);
  ahead += Number(url.searchParams.get("ms")); return new Response(String(Date.now()));
} };`;

let cafe: Cafe, service: ReturnType<typeof pushService>, till: CashierPhone;

beforeEach(async () => {
  service = pushService();
  cafe = await startCafe({ entry, outbound: service.outbound });
  till = new CashierPhone(cafe, "till", asCashier, "https://staff.example.test/s");
  await cafe.db.prepare("UPDATE pager_push_subscriptions SET p256dh=?, auth=? WHERE id='s'").bind(till.p256dh, till.authText).run();
  onScreen();
}, 60_000);
afterEach(async () => { till.close(); vi.unstubAllGlobals(); await cafe.miniflare.dispose(); });

async function later(ms: number): Promise<void> {
  const answer = await cafe.miniflare.dispatchFetch(`http://cafe.test/__test/ahead?ms=${ms}`);
  service.ahead += ms;
  expect(Math.abs(Number(await answer.text()) - service.now())).toBeLessThan(5_000);
}
const latte = (id: string) => ({ id, items: ["1 Latte"] });
const byId = (list: Array<{ id: string }>) => [...list].sort((a, b) => a.id.localeCompare(b.id));
const tables = (count: number) => Array.from({ length: count }, (_, i) => String(i + 1));
const guestSees = async (order: { id: string; cookie: string }) =>
  (await cafe.post("/api/pager/line/status", { orderId: order.id }, { "content-type": "application/json", cookie: order.cookie, "cf-connecting-ip": "192.0.2.200" })).json();
async function ownerHistory(): Promise<Array<{ id: string; state: string; sale?: { items: Array<{ n: string }> } }>> {
  const answer = await cafe.miniflare.dispatchFetch(`http://cafe.test${PAGES}/pager/history`, { headers: { ...asOwner, ...FENCES } });
  expect(answer.status).toBe(200);
  return ((await answer.json()) as { orders: Array<{ id: string; state: string; sale?: { items: Array<{ n: string }> } }> }).orders;
}
const confirm = async (id: string, headers = asCashier) =>
  expect((await cafe.post(`${PAGES}/counter/orders/${id}`, { action: "done" }, { ...headers, "x-nextap-cashier": "1" })).status).toBe(204);

describe("1 and 2: the push service accepts, the phone is away, no staff screen is connected", () => {
  it("today: back after 6 minutes, the order is lost to the cashier; only the owner's History has it", async () => {
    const order = await cafe.order("4");
    expect(order.answer).toMatchObject({ accepted: true });
    expect(order.answer).not.toHaveProperty("unrung");
    expect(service.ttls).toEqual([300]);

    await later(6 * MINUTE);
    expect(await till.receivePushes(service)).toBe(0);
    await till.open();
    expect(till.said).toEqual([expect.objectContaining({ type: "hello", open: [] })]);
    expect(await till.newTab()).toEqual([]);

    // the guest is still told to wait; the waiter scanning the guest's order code is told "already" and nothing rings
    expect(await guestSees(order)).toMatchObject({ state: "waiting" });
    const scan = await cafe.post(`${PAGES}/counter/orders/scan`, { orderId: order.id, tableNumber: "4", customerName: "Sara", items: [{ name: "Latte", quantity: 1 }] }, { ...asCashier, "x-nextap-cashier": "1" });
    expect(await scan.json()).toEqual({ already: true });
    await till.sync();
    expect(await till.newTab()).toEqual([]);
    expect(await ownerHistory()).toEqual([expect.objectContaining({ id: order.id, state: "waiting", sale: expect.objectContaining({ items: [expect.objectContaining({ n: "Latte" })] }) })]);
  });

  it("back after 2 minutes: the server keeps nothing for the screen, so only the push service's copy brings it, once", async () => {
    const order = await cafe.order("4");
    await later(2 * MINUTE);
    await till.open();
    expect(await till.newTab()).toEqual([]);
    expect(await till.receivePushes(service)).toBe(1);
    expect(await till.newTab()).toEqual([latte(order.id)]);
  });
});

describe("3: a connected screen's line dies silently, then 5 orders come", () => {
  async function fiveAfterTheLineDies(connectionAge: number) {
    await till.open();
    await later(connectionAge);
    till.lineDies();
    const ids: string[] = [];
    for (const table of tables(5)) ids.push((await cafe.order(table)).id);
    expect(await till.newTab()).toEqual([]);
    return ids;
  }

  it.each([["just opened", 0], ["older than 60 s", 61_000]])("reconnecting after 1 minute (connection %s) brings all 5 with their lines, once each, the pushes too", async (_, age) => {
    const ids = await fiveAfterTheLineDies(age);
    await later(MINUTE);
    await till.open();
    expect(byId(await till.newTab())).toEqual(byId(ids.map(latte)));
    expect(await till.receivePushes(service)).toBe(5);
    expect(byId(await till.newTab())).toEqual(byId(ids.map(latte)));
  });

  it("today: reconnecting after 6 minutes, all 5 are lost to the cashier", async () => {
    const ids = await fiveAfterTheLineDies(61_000);
    await later(6 * MINUTE);
    await till.open();
    expect(await till.receivePushes(service)).toBe(0);
    expect(await till.newTab()).toEqual([]);
    expect((await ownerHistory()).map((order) => order.id).sort()).toEqual([...ids].sort());
  });
});

describe("4: a burst on a screen whose connection is older than 60 s", () => {
  it("20 orders at once each arrive with their lines, none twice, over the connection alone", async () => {
    await till.open();
    await later(61_000);
    const ids = (await Promise.all(tables(20).map((table) => cafe.order(table)))).map((order) => order.id);
    await till.until(() => ids.every((id) => till.said.some((message) => message.type === "ring" && message.id === id)));
    await till.sync();
    expect(till.closes).toContain(4001);
    expect(byId(await till.newTab())).toEqual(byId(ids.map(latte)));
  });
});

describe("5: the push service does not take the order", () => {
  it.each([500, 429, "silent"] as const)("push answered %s: held, and a screen that connects 6 minutes later gets it once", async (answer) => {
    service.answer = answer;
    const order = await cafe.order("4");
    expect(order.answer).toMatchObject({ accepted: true, unrung: true });
    await later(6 * MINUTE);
    await till.open();
    expect(await till.newTab()).toEqual([latte(order.id)]);
    await till.open();
    expect(till.said.filter((message) => message.type === "order")).toHaveLength(1);
    expect(await till.newTab()).toEqual([latte(order.id)]);
  });
});

describe("6: two cashier phones", () => {
  const token = "d".repeat(43);
  const asSecond = { ...asOwner, cookie: `${asOwner.cookie}; nextap_counter=${token}` };
  let second: CashierPhone;
  beforeEach(async () => {
    second = new CashierPhone(cafe, "second", asSecond, "https://staff.example.test/s2");
    await cafe.db.batch([
      `INSERT INTO counter_cashiers (id,business_id,name,role,pin_salt,pin_hash,created_at,updated_at) VALUES ('omar','${BUSINESS}','Omar','cashier','${"0".repeat(32)}','${"0".repeat(64)}','now','now')`,
      `INSERT INTO counter_locks (token_hash,id,business_id,page_id,identity_id,label,cashier_id,created_at) VALUES ('${createHash("sha256").update(token).digest("hex")}','lock2','${BUSINESS}','${PAGE}','line-id','Till 2','omar','now')`,
      `INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,counter_lock_id,created_at,updated_at) VALUES ('s2','${PAGE}','${second.endpoint}','${second.p256dh}','${second.authText}','lock2','now','now')`,
    ].map((statement) => cafe.db.prepare(statement)));
  });
  afterEach(() => { second.close(); });

  const toldAnswered = (phone: CashierPhone) => phone.said.filter((message) => message.type === "answered").map((message) => message.id);
  async function bothOpenAndRung() {
    await till.open();
    await second.open();
    const order = await cafe.order("4");
    await till.sync();
    await second.sync();
    for (const phone of [till, second]) expect(await phone.newTab()).toEqual([latte(order.id)]);
    return order;
  }

  it("both have it; neither is told to drop it until one confirms, and then the other is told", async () => {
    const order = await bothOpenAndRung();
    expect(toldAnswered(second)).toEqual([]);
    await confirm(order.id);
    await second.sync();
    expect(toldAnswered(second)).toEqual([order.id]);
  });

  it("today: confirmed 6 minutes after it rang, with a newer order in between, the other phone is never told and still lists it", async () => {
    const old = await bothOpenAndRung();
    await later(6 * MINUTE);
    const newer = await cafe.order("5");
    await second.sync();
    await till.sync();
    await second.sync();
    await confirm(old.id);
    await confirm(newer.id);
    await second.until(() => toldAnswered(second).includes(newer.id));
    expect(toldAnswered(second)).toEqual([newer.id]);
    expect((await second.newTab()).map((one) => one.id)).toContain(old.id);
    // nor on reconnecting
    await second.open();
    expect(toldAnswered(second)).toEqual([newer.id]);
  });

  it("today: an order that rang no phone is given to the first phone that saves it, and the other never gets its lines", async () => {
    service.answer = 500;
    const order = await cafe.order("4");
    expect(order.answer).toMatchObject({ unrung: true });
    await till.open();
    expect(await till.newTab()).toEqual([latte(order.id)]);
    // the first phone's "saved" is on its way; the second's sign-in below takes far longer than it
    await till.sync();
    await second.open();
    expect(second.said).toEqual([expect.objectContaining({ type: "hello", open: [expect.objectContaining({ id: order.id })] })]);
    expect(await second.newTab()).toEqual([]);
  });
});
