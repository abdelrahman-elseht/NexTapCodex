// An order that comes while the page's phone list can't be read still rings every open staff screen, and one that connects later is
// named it (domain/staff-ring.ts): in the real Workers runtime, through the real routes, with D1 refusing that one read.
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asCashier, PAGES, startCafe, type Cafe, type Heard } from "../fixtures/cafe-worker";

const src = resolve("workers/phase1-foundation/src");
/** The Worker with a switch: "/refuse-phone-list" forgets the held list and makes D1 refuse the next read of it by page, also
 * when the list came with the page and was let go while the order was read. */
const entry = `import app from "${src}/index.ts";
import { pagerPublicKeyCacheBust } from "${src}/domain/pager-push.ts";
export { OrderBookObject } from "${src}/order-book-object.ts";
let refuse = false;
export default { fetch(request, env, ctx) {
  if (new URL(request.url).pathname === "/refuse-phone-list") { refuse = true; pagerPublicKeyCacheBust(); return new Response("ok"); }
  const DB = {
    prepare: (sql) => refuse && sql.includes("FROM pager_push_subscriptions s") && sql.includes("s.page_id=?")
      ? { bind: () => ({ all: async () => { refuse = false; throw new Error("D1 DB is overloaded"); } }) } : env.DB.prepare(sql),
    batch: async (statements) => { const results = await env.DB.batch(statements); if (refuse) pagerPublicKeyCacheBust(); return results; },
  };
  return app.fetch(request, { ...env, DB }, ctx);
} };`;

let cafe: Cafe;
beforeAll(async () => { cafe = await startCafe({ entry }); }, 60_000);
afterAll(async () => { await cafe?.miniflare.dispose(); });

const till = () => cafe.connect(`${PAGES}/counter/live?c=1`, asCashier);
const refusePhoneList = () => cafe.post("/refuse-phone-list", {}, {});
const ringFor = (id: string) => (message: Heard) => message.type === "ring" && message.id === id;

describe("an order while the page's phone list can't be read", () => {
  it("is accepted, rings the open screen, and rings one that connects later", async () => {
    const screen = await till();
    await refusePhoneList();
    const order = await cafe.order("4");   // throws unless the answer is 202
    expect(order.answer).not.toHaveProperty("unrung");   // the push, which read the list again, went
    expect(await screen.find(ringFor(order.id))).toMatchObject({ order: { o: order.id, table: "4" } });
    const later = await till();
    expect(await later.find(ringFor(order.id))).toBeTruthy();
    screen.socket.close(); later.socket.close();
  });

  it("does the same for an order a waiter scans in", async () => {
    const screen = await till(), id = crypto.randomUUID();
    await refusePhoneList();
    const scanned = await cafe.post(`${PAGES}/counter/orders/scan`, { orderId: id, tableNumber: "7", customerName: "Ali", items: [{ name: "Latte", quantity: 1 }] },
      { ...asCashier, "x-nextap-cashier": "1" });
    expect(scanned.status, await scanned.clone().text()).toBe(201);
    expect(await screen.find(ringFor(id))).toMatchObject({ order: { o: id, table: "7" } });
    const later = await till();
    expect(await later.find(ringFor(id))).toBeTruthy();
    screen.socket.close(); later.socket.close();
  });
});
