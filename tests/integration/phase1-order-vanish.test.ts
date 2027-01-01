// Can an order the guest was told is "sent" (202) be missing from the cashier's phone? The real Worker and order book in
// workerd (tests/fixtures/cafe-worker.ts) with its clock moved on in place of waiting, and a cashier phone made of the
// app's own code (tests/fixtures/cashier-phone.ts). Each of these was a loss or a stale list before a screen was caught up as it
// connects (docs/known-issues/orders-reaching-the-cashier.md).
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { asCashier, asOwner, BUSINESS, PAGE, PAGES, startCafe, type Cafe } from "../fixtures/cafe-worker";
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

let cafe: Cafe, service: ReturnType<typeof pushService>, till: CashierPhone, show: ReturnType<typeof onScreen>;

beforeEach(async () => {
  service = pushService();
  cafe = await startCafe({ entry, outbound: service.outbound });
  till = new CashierPhone(cafe, "till", asCashier, "https://staff.example.test/s");
  await cafe.db.prepare("UPDATE pager_push_subscriptions SET p256dh=?, auth=? WHERE id='s'").bind(till.p256dh, till.authText).run();
  show = onScreen();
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
const confirm = async (id: string, headers = asCashier) =>
  expect((await cafe.post(`${PAGES}/counter/orders/${id}`, { action: "done" }, { ...headers, "x-nextap-cashier": "1" })).status).toBe(204);

describe("1 and 2: the push service accepts, the phone is away, no staff screen is connected", () => {
  it.each([6, 59])("back after %i minutes, the order is in New and rings, once", async (minutes) => {
    const order = await cafe.order("4");
    expect(order.answer).toMatchObject({ accepted: true });
    expect(order.answer).not.toHaveProperty("unrung");
    expect(service.ttls).toEqual([300]);

    await later(minutes * MINUTE);
    expect(await till.receivePushes(service)).toBe(0);
    await till.open();
    expect(till.said[0]).toMatchObject({ type: "hello", open: [], waiting: [{ id: order.id, age: expect.any(Number) }] });
    expect(await till.newTab()).toEqual([latte(order.id)]);
    expect(till.rung).toEqual([order.id]);
    await till.open();
    expect([await till.newTab(), till.rung, till.sent.filter((said) => said.startsWith("want"))]).toEqual([[latte(order.id)], [order.id], [`want ${order.id}`]]);

    await confirm(order.id);
    await till.sync();
    expect(await till.newTab()).toEqual([]);
    expect(await guestSees(order)).toMatchObject({ state: "confirmed" });
  });

  it("back after 61 minutes, the order is in New and does not ring", async () => {
    const order = await cafe.order("4");
    await later(61 * MINUTE);
    await till.open();
    expect([await till.newTab(), till.rung]).toEqual([[latte(order.id)], []]);
  });

  it("back after 2 minutes: rung as it connects, and the push service's copy adds nothing", async () => {
    const order = await cafe.order("4");
    await later(2 * MINUTE);
    await till.open();
    expect(await till.newTab()).toEqual([latte(order.id)]);
    expect(await till.receivePushes(service)).toBe(1);
    expect([await till.newTab(), till.rung]).toEqual([[latte(order.id)], [order.id]]);
  });

  it("an order the guest cancelled while the phone was away never appears", async () => {
    const order = await cafe.order("4");
    expect((await cafe.post("/api/pager/line/cancel", { orderId: order.id }, { "content-type": "application/json", cookie: order.cookie, "cf-connecting-ip": "192.0.2.4" })).status).toBe(200);
    await later(6 * MINUTE);
    await till.open();
    expect([await till.newTab(), till.rung]).toEqual([[], []]);
  });
});

describe("6: a tab hidden and shown again, its own push gone to another phone", () => {
  it("catches up on the order that came while it was hidden", async () => {
    await till.open();
    show(false);
    // nothing is connected, and this phone takes no push
    await later(MINUTE * 6);
    const order = await cafe.order("4");
    expect(await till.newTab()).toEqual([]);
    const from = till.said.length;
    show(true);
    await till.until(() => till.said.slice(from).some((message) => message.type === "hello"));
    await till.sync();
    expect([await till.newTab(), till.rung]).toEqual([[latte(order.id)], [order.id]]);
  });
});

describe("150 orders waiting", () => {
  it("all reach a phone that was away, oldest first, in parts of 10", async () => {
    const ids: string[] = [];
    for (const table of tables(150)) ids.push((await cafe.order(table)).id);
    await later(6 * MINUTE);
    await till.open();
    expect(till.rung).toEqual(ids);
    expect(byId(await till.newTab())).toEqual(byId(ids.map(latte)));
    expect(till.sent.filter((said) => said.startsWith("want")).map((said) => said.split(" ").length - 1)).toEqual(Array(15).fill(10));
  }, 120_000);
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

  it("reconnecting after 6 minutes brings all 5", async () => {
    const ids = await fiveAfterTheLineDies(61_000);
    await later(6 * MINUTE);
    await till.open();
    expect(await till.receivePushes(service)).toBe(0);
    expect(byId(await till.newTab())).toEqual(byId(ids.map(latte)));
    expect(till.rung).toEqual(ids);
  });
});

describe("4: a burst on a screen whose connection is older than 60 s", () => {
  it("20 orders at once each arrive with their lines, none twice, over the connection alone", async () => {
    await till.open();
    await later(61_000);
    const ids = (await Promise.all(tables(20).map((table) => cafe.order(table)))).map((order) => order.id);
    await till.until(() => ids.every((id) => till.rung.includes(id)));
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

  it("confirmed 6 minutes after it rang, with a newer order in between, the other phone is told and drops it", async () => {
    const old = await bothOpenAndRung();
    await later(6 * MINUTE);
    const newer = await cafe.order("5");
    await second.sync();
    await till.sync();
    await second.sync();
    await confirm(old.id);
    await second.until(() => toldAnswered(second).includes(old.id));
    await second.sync();
    expect((await second.newTab()).map((one) => one.id)).toEqual([newer.id]);
  });

  it("answered while a phone was away, it leaves that phone's New when it connects", async () => {
    const order = await bothOpenAndRung();
    second.close();
    await confirm(order.id);
    await later(6 * MINUTE);
    await second.open();
    expect(second.sent.at(-1)).toBe(`check ${order.id}`);
    expect(await second.newTab()).toEqual([]);
  });

  it("an order that rang no phone, saved by the first phone, still reaches the second with its lines", async () => {
    service.answer = 500;
    const order = await cafe.order("4");
    expect(order.answer).toMatchObject({ unrung: true });
    await later(6 * MINUTE);
    await till.open();
    expect(await till.newTab()).toEqual([latte(order.id)]);
    // the first phone's "saved" is on its way; the second's sign-in below takes far longer than it
    await till.sync();
    await second.open();
    expect(second.said[0]).toMatchObject({ type: "hello", open: [{ id: order.id }], waiting: [{ id: order.id }] });
    expect([await second.newTab(), second.rung]).toEqual([[latte(order.id)], [order.id]]);
  });

  it("an app from before the catch-up is sent what it was sent before, and is told of the answer", async () => {
    const old = new CashierPhone(cafe, "old", asCashier, "https://staff.example.test/s", true);
    const order = await cafe.order("4");
    await later(2 * MINUTE);
    await old.open();
    expect(old.said.map((message) => message.type)).toEqual(["hello", "ring"]);
    expect(old.said[0]).not.toHaveProperty("waiting");
    await later(6 * MINUTE);
    await old.open();
    expect(old.said.slice(2).map((message) => message.type)).toEqual(["hello"]);
    await confirm(order.id);
    await old.sync();
    expect([toldAnswered(old), old.sent]).toEqual([[order.id], []]);
    old.close();
  });
});
