// The staff's open screens ring as an order comes, in the real Workers runtime, through the real routes: also when the push
// is delivered, as the push would ring them (sections, "table orders only", booked orders), and nothing comes back once the
// order is answered. The order book's side is tests/unit/staff-ring.test.ts, the app's in tests/unit/
// counter-ring.test.ts and owner-order-history.test.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asCashier, asOwner, PAGE, PAGES, startCafe, type Cafe, type Heard } from "../fixtures/cafe-worker";

let cafe: Cafe;
beforeAll(async () => { cafe = await startCafe(); }, 60_000);
afterAll(async () => { await cafe?.miniflare.dispose(); });
beforeEach(async () => {
  cafe.state.pushStatus = 201;
  await cafe.db.prepare("UPDATE counter_cashiers SET tables=NULL").run();
});

const till = () => cafe.connect(`${PAGES}/counter/live`, asCashier);
const owners = (device = "") => cafe.connect(`${PAGES}/pager/live?g=1&s=1&a=1&m=1&pg=0&d=${device}`, asOwner);
const ringFor = (id: string) => (message: Heard) => message.type === "ring" && message.id === id;
const confirm = (id: string) => cafe.post(`${PAGES}/counter/orders/${id}`, { action: "done" }, { ...asCashier, "x-nextap-cashier": "1" });
/** Lets anything already on its way arrive: a later order's ring is heard after an earlier one's. */
const settled = async (screen: Awaited<ReturnType<typeof till>>) => { const last = await cafe.order("90"); expect(await screen.find(ringFor(last.id))).toBeTruthy(); };

describe("an order whose push was delivered", () => {
  it("reaches the open cashier and owner screens at once, and is not one that rang no phone", async () => {
    const screens = [await till(), await owners()];
    const before = cafe.pushes.length, order = await cafe.order("4");
    expect(cafe.pushes.length).toBeGreaterThan(before);
    expect(order.answer).not.toHaveProperty("unrung");
    for (const screen of screens) {
      expect(await screen.find(ringFor(order.id))).toMatchObject({ order: { o: order.id, table: "4", name: "Sara", items: [{ n: "Latte", q: 1 }] } });
      expect(screen.heard.find((said) => said.type === "order")).toBeUndefined();
    }
    const later = await till();
    expect(await later.find((said) => said.type === "hello")).toMatchObject({ open: [] });
    // one that just connected, or signed in again, gets it too
    expect(await later.find(ringFor(order.id))).toBeTruthy();
    expect((await confirm(order.id)).status).toBe(204);
    for (const screen of [...screens, later]) {
      expect(await screen.find((said) => said.type === "answered" && said.id === order.id)).toBeTruthy();
      screen.socket.close();
    }
    const after = await till();
    await settled(after);
    expect(after.heard.filter((said) => said.id === order.id)).toEqual([]);
    after.socket.close();
  });

  it("does not come back after the guest cancelled it", async () => {
    const screen = await till(), order = await cafe.order("5");
    expect(await screen.find(ringFor(order.id))).toBeTruthy();
    expect((await cafe.post("/api/pager/line/cancel", { orderId: order.id }, { "content-type": "application/json", cookie: order.cookie, "cf-connecting-ip": "192.0.2.5" })).status).toBe(200);
    expect(await screen.find((said) => said.type === "answered" && said.id === order.id)).toMatchObject({ cancelled: true });
    const next = await till();
    await settled(next);
    expect(next.heard.filter((said) => said.id === order.id)).toEqual([]);
    screen.socket.close(); next.socket.close();
  });

  it("rings a waiter's screen for their own tables only, as the push does", async () => {
    await cafe.db.prepare("UPDATE counter_cashiers SET tables='1-3'").run();
    const waiter = await till(), owner = await owners();
    const theirs = await cafe.order("2"), others = await cafe.order("7");
    expect(await waiter.find(ringFor(theirs.id))).toBeTruthy();
    expect(await owner.find(ringFor(others.id))).toBeTruthy();
    // the owner's screen has both; the waiter's, table 2 only
    expect(waiter.heard.filter((said) => said.type === "ring").map((said) => said.id)).toEqual([theirs.id]);
    waiter.socket.close(); owner.socket.close();
  });
});

describe("what else rings", () => {
  it("says when the owner rings for table orders only, and never rings for a booked order", async () => {
    await cafe.db.prepare(`INSERT INTO page_counter_settings (page_id,ring_remote,updated_at) VALUES ('${PAGE}',0,'now')`).run();
    const screen = await till();
    const send = async (extra: Record<string, unknown>, query = "") => {
      const id = crypto.randomUUID();
      const sent = await cafe.post(`/api/pager/line${query}`, { idempotencyKey: id, customerName: "Ali", phone: `0101234567${Math.floor(Math.random() * 10)}`, items: [{ id: "latte", name: "Latte", quantity: 1 }], ...extra },
        { "content-type": "application/json", "cf-connecting-ip": "192.0.2.44" });
      expect(sent.status, await sent.clone().text()).toBe(202);
      return id;
    };
    const pickup = await send({ mode: "pickup", details: "in 20 minutes" });
    expect(await screen.find(ringFor(pickup))).toMatchObject({ order: { m: "pickup", q: 1 } });
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const booked = await send({ mode: "pickup", at: `${tomorrow}T12:00` }, "?t=1&l=en&c=1");
    await settled(screen);
    expect(screen.heard.filter((said) => said.type === "ring" && said.id === booked)).toEqual([]);
    // it was taken as booked, so the screen hears it on its list of booked orders
    expect(screen.heard.find((said) => said.type === "later")).toBeTruthy();
    await cafe.db.prepare("DELETE FROM page_counter_settings").run();
    screen.socket.close();
  });

  it("still holds an order no phone was rung for, and rings it on the open screen", async () => {
    cafe.state.pushStatus = 500;
    const screen = await till(), order = await cafe.order("8");
    expect(order.answer).toMatchObject({ unrung: true });
    expect(await screen.find(ringFor(order.id))).toBeTruthy();
    expect(await screen.find((said) => said.type === "order" && said.id === order.id)).toBeTruthy();
    screen.socket.close();
  });
});
