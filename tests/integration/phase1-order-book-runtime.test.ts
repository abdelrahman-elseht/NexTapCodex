// The guest's live connection and what each order book write costs, in the real Workers runtime (workerd, with a SQLite Durable
// Object): Node's stand-in (order-book-object-fake.ts) has no WebSockets and does not count index rows. The whole Worker runs, so the
// upgrade passes through its middleware too. Excludes the browser's side (site-order-ready) and every rule of the order book (order-book).
import { createHash, randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cardTokenValid, loyaltyCardSecret } from "../../workers/phase1-foundation/src/domain/loyalty-keys";

const src = resolve("workers/phase1-foundation/src");
const migrations = resolve("infra/cloudflare/d1/migrations");
const owner = { "content-type": "application/json", "x-local-test-owner": "live-owner", "x-local-test-owner-email": "live-owner@example.test",
  "x-owner-grant-revision": "1", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const orders = "/owner/businesses/live-business/pages/live-page/pager/orders";
const entry = `
import app from "${src}/index.ts";
export { OrderBookObject } from "${src}/order-book-object.ts";
import { DurableObject } from "cloudflare:workers";
import { OrderBook, migrateOrderBook } from "${src}/domain/order-book.ts";
import { keepWaitingTold, nextWaiting, waitingTold, waitingTooLong } from "${src}/domain/order-book-waiting.ts";
// the order book over real storage, with the rows each call writes, as Cloudflare counts them
export class Meter extends DurableObject {
  async rows(calls) {
    let written = 0;
    const exec = (query, args) => { const cursor = this.ctx.storage.sql.exec(query, ...args.map((value) => value ?? null)); const rows = cursor.toArray(); written += cursor.rowsWritten; return { rows, changed: cursor.rowsWritten }; };
    const sql = { all: async (query, ...args) => exec(query, args).rows, run: async (query, ...args) => exec(query, args).changed };
    await migrateOrderBook(sql);
    const book = new OrderBook(sql, "p"), out = [];
    for (const [method, ...args] of calls) { written = 0; await (method === "nightly" ? book.nightly({ batch: async () => [], prepare: () => ({ bind: () => ({ all: async () => ({ results: [] }) }) }) }, ...args) : book[method](...args)); out.push(written); }
    return { out, left: exec("SELECT * FROM order_book ORDER BY k", []).rows };
  }
}
// the statements of the alert for orders nobody confirmed (order-book-waiting-alert.ts), over real storage
export class WaitingMeter extends DurableObject {
  async run(now) {
    const exec = (query, args) => this.ctx.storage.sql.exec(query, ...args.map((value) => value ?? null));
    const sql = { all: async (query, ...args) => exec(query, args).toArray(), run: async (query, ...args) => { const cursor = exec(query, args); cursor.toArray(); return cursor.rowsWritten; } };
    await migrateOrderBook(sql);
    const book = new OrderBook(sql, "p");
    for (let n = 1; n <= 5; n += 1) await book.guard({ table: String(n), device: "d" + n, orderId: "w" + n, now: now - (n === 5 ? 1 : 6) * 60000 + n });
    await book.mark("w1", "done", "Mona", now);
    const told = await waitingTold(sql), found = await waitingTooLong(sql, told, now), next = await nextWaiting(sql, told, now);
    await keepWaitingTold(sql, now);
    return { told, found, next, kept: await waitingTold(sql), after: await waitingTooLong(sql, now, now), later: await nextWaiting(sql, now, now) };
  }
}
export default app;`;

let miniflare: Miniflare;
const pushes: string[] = [];
/** What the push services answer: 201 takes the message; 500 is a phone that cannot be rung. */
let pushStatus = 201;
beforeAll(async () => {
  const bundle = await build({ stdin: { contents: entry, resolveDir: resolve("."), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "neutral", mainFields: ["module", "main"],
    conditions: ["workerd", "worker", "browser"], external: ["cloudflare:*", "node:*"], target: "es2022", logLevel: "error" });
  miniflare = new Miniflare(convertV4MiniflareOptions({ script: bundle.outputFiles[0]!.text, modules: true, compatibilityDate: "2026-11-27", compatibilityFlags: ["nodejs_compat"],
    d1Databases: { DB: "order-book-runtime" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    durableObjects: { ORDER_BOOK: { className: "OrderBookObject", useSQLite: true }, METER: { className: "Meter", useSQLite: true }, WAITING: { className: "WaitingMeter", useSQLite: true } },
    ratelimits: Object.fromEntries(["PAGER_IP_LIMITER", "PAGER_PAGE_LIMITER", "PAGER_DEDUPE_LIMITER", "PAGER_PHONE_LIMITER", "PAGER_ORDER_IP_LIMITER", "PAGER_ORDER_PAGE_LIMITER"]
      .map((name, index) => [name, { namespace_id: String(index + 1), simple: { limit: 1000, period: 60 } }])),
    bindings: { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience",
      VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", VAPID_SUBJECT: "mailto:pager@example.test" },
    outboundService: (request: { url: string }) => { pushes.push(request.url); return new Response(null, { status: pushStatus }) as never; } }));
  const db = await miniflare.getD1Database("DB");
  for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
    const statements = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter((part) => part && !/^PRAGMA\s+foreign_keys/i.test(part));
    await db.batch(statements.map((statement) => db.prepare(statement)));
  }
  const fact = { label: { en: "Ready in", ar: "جاهز خلال" }, value: { en: "15 min", ar: "15 دقيقة" } };
  const snapshot = JSON.stringify({ catalog: { categories: [{ id: "c" }], products: [{ id: "latte", title: { en: "Latte" }, priceMinor: 5000, categoryIds: ["c"], details: { facts: [fact] } }] }, profile: {} });
  await db.batch([
    "INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('live-business','Live','T3',1,'now','now')",
    "INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('live-page','live-business','Main','live','main','now','now')",
    "INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('live-business',1,'now')",
    "INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('live-id','https://owner.cloudflareaccess.com','live-owner','live-owner@example.test','live-owner@example.test','now','now')",
    "INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('m','live-id','live-business','owner',1,'now','now')",
    "INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('live-business',1,1,'now')",
    "INSERT INTO loyalty_programs (business_id,enabled,stamps_needed,reward_en,reward_ar,cooldown_minutes,updated_at) VALUES ('live-business',1,2,'A free coffee','قهوة مجانية',0,'now')",
    "INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES ('live-page',1,'now')",
    "INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES ('live-page','profile',1,1,'now')",
    "INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('live','live-page','canonical','now')",
    "INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at) VALUES ('s','live-page','https://staff.example.test/s','BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4','BTBZMqHH6r4Tts7J_aSIgg','now','now')",
  ].map((statement) => db.prepare(statement)));
  await db.prepare("INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at) VALUES ('pub','live-page','live-business',1,?,'{}','l.html',?,0,'now','now')")
    .bind(snapshot, "a".repeat(64)).run();
  await db.prepare("UPDATE business_pages SET published_publication_id='pub' WHERE id='live-page'").run();
}, 60_000);
afterAll(async () => { await miniflare?.dispose(); });

type Socket = { accept(): void; send(text: string): void; close(): void; addEventListener(type: string, handler: (event: { data: string; code: number }) => void): void };
const post = async (path: string, body: unknown, headers: Record<string, string>) => miniflare.dispatchFetch(`http://cafe.test${path}`, { method: "POST", body: JSON.stringify(body), headers });
async function send(table: string, phone?: string) {
  const id = crypto.randomUUID();
  const sent = await post("/api/pager/live", { idempotencyKey: id, customerName: "Sara", tableNumber: table, ...(phone ? { phone } : {}), items: [{ id: "latte", name: "Latte", quantity: 1 }] }, { "content-type": "application/json", "cf-connecting-ip": `192.0.2.${table}` });
  expect(sent.status, await sent.clone().text()).toBe(202);
  return { id, cookie: sent.headers.get("set-cookie")!.split(";")[0]! };
}
async function live(order: { id: string; cookie: string }) {
  const answer = await miniflare.dispatchFetch("http://cafe.test/api/pager/live/live", { headers: { Upgrade: "websocket", "Sec-WebSocket-Protocol": order.id, cookie: order.cookie } });
  const socket = answer.webSocket as unknown as Socket | null;
  const heard: string[] = [];
  let closed = 0;
  socket?.addEventListener("message", (event) => { heard.push(event.data); });
  socket?.addEventListener("close", (event) => { closed = event.code; });
  socket?.accept();
  /** The next message, read as a status. */
  const next = async (count: number) => { for (let i = 0; i < 100 && heard.length < count; i += 1) await new Promise((resolve) => setTimeout(resolve, 10)); return heard[count - 1] ?? null; };
  return { answer, socket: socket!, next, heard, closed: () => closed };
}

describe("the guest's live connection in the Workers runtime", () => {
  it("brings each change the moment staff make it, and tells staff whether the page is there", async () => {
    const order = await send("1");
    const page = await live(order);
    expect([page.answer.status, page.answer.headers.get("sec-websocket-protocol")]).toEqual([101, order.id]);
    expect(JSON.parse((await page.next(1))!)).toEqual({ state: "waiting" });
    page.socket.send("ping");
    expect(await page.next(2)).toBe("pong");
    expect((await post(`${orders}/${order.id}`, { action: "ready" }, owner)).status).toBe(409);
    expect((await post(`${orders}/${order.id}`, { action: "done" }, owner)).status).toBe(204);
    // 15 minutes for the latte and the owner's 5
    expect(JSON.parse((await page.next(3))!)).toEqual({ state: "confirmed", made: expect.any(Number), in: 20 });
    expect(await (await post(`${orders}/${order.id}`, { action: "ready" }, owner)).json()).toEqual({ ready: true, told: false, open: true });
    expect(JSON.parse((await page.next(4))!)).toEqual({ state: "confirmed", made: expect.any(Number), in: 20, ready: expect.any(Number) });
    // a second tap on another staff phone tells nobody again
    expect(await (await post(`${orders}/${order.id}`, { action: "ready" }, owner)).json()).toMatchObject({ already: true });
    expect(await (await post(`${orders}/${order.id}/cancel`, {}, owner)).json()).toEqual({ cancelled: true, stampsRemoved: 0, stampsKept: 0 });
    expect(JSON.parse((await page.next(5))!)).toEqual({ state: "cancelled", by: "staff" });
    expect(page.heard).toHaveLength(5);
    page.socket.close();
    const key = await miniflare.dispatchFetch("http://cafe.test/api/pager/push-key");
    expect([(await key.arrayBuffer()).byteLength, key.headers.get("content-type")]).toEqual([65, "application/octet-stream"]);
  });

  it("tells staff the page is closed, and sends the notification the guest asked for", async () => {
    const order = await send("2");
    const guest = { "content-type": "application/json", "cf-connecting-ip": "192.0.2.2" };
    const sub = { endpoint: "https://fcm.googleapis.com/guest", keys: { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" } };
    const body = { orderId: order.id, sub, path: "/b/live", lang: "ar" };
    // only the phone that sent the order, and only a browser's own push service
    expect((await post("/api/pager/live/notify", body, { ...guest, cookie: `nx_pager=${crypto.randomUUID()}` })).status).toBe(404);
    expect((await post("/api/pager/live/notify", { ...body, sub: { ...sub, endpoint: "https://example.com/x" } }, { ...guest, cookie: order.cookie })).status).toBe(400);
    expect((await post("/api/pager/live/notify", { ...body, path: "//example.test" }, { ...guest, cookie: order.cookie })).status).toBe(400);
    expect(await (await post("/api/pager/live/notify", body, { ...guest, cookie: order.cookie })).json()).toEqual({ saved: true });
    await post(`${orders}/${order.id}`, { action: "done" }, owner);
    const page = await live(order);
    await page.next(1);
    page.socket.close();
    for (let i = 0; i < 100 && !page.closed(); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    pushes.length = 0;
    expect(await (await post(`${orders}/${order.id}`, { action: "ready" }, owner)).json()).toEqual({ ready: true, told: true, open: false });
    expect(pushes).toEqual([sub.endpoint]);
  });

  it("tells the page its stamp went back on Undo and on a staff cancel, with no request from the page", async () => {
    const confirm = async (id: string) => await (await post(`${orders}/${id}`, { action: "done", stamp: {} }, owner)).json() as { stamp: { ok: boolean; eventId: string } };
    const first = await send("4", "01012345678");
    expect((await confirm(first.id)).stamp.ok).toBe(true);
    const order = await send("5", "01012345678"), page = await live(order);
    const last = async () => { await new Promise((resolve) => setTimeout(resolve, 50)); return JSON.parse(page.heard.at(-1)!) as Record<string, unknown>; };
    await page.next(1);
    const { stamp } = await confirm(order.id);
    expect(await last()).toMatchObject({ state: "confirmed", won: true, code: expect.any(String), card: { rewardsReady: 1 } });
    expect((await post(`/owner/businesses/live-business/pages/live-page/loyalty/orders/${order.id}/undo-stamp`, { eventId: stamp.eventId }, owner)).status).toBe(200);
    expect(await last()).toEqual({ state: "confirmed", made: expect.any(Number), in: 20 });
    // stamped again by hand, then cancelled: first that it is cancelled, then that the stamp went back
    expect((await post(`/owner/businesses/live-business/pages/live-page/loyalty/orders/${order.id}/stamp`, { idempotencyKey: "by-hand-again", phone: "01012345678" }, owner)).status).toBe(201);
    expect(await last()).toMatchObject({ won: true, code: expect.any(String) });
    expect(await (await post(`${orders}/${order.id}/cancel`, {}, owner)).json()).toEqual({ cancelled: true, stampsRemoved: 1, stampsKept: 0 });
    expect(await last()).toEqual({ state: "cancelled", by: "staff" });
    expect(JSON.parse(page.heard.at(-2)!)).toEqual({ state: "cancelled", by: "staff", held: true });
    page.socket.close();
  });

  const got = (id: string, cookie: string) => post("/api/pager/live/got", { orderId: id }, { "content-type": "application/json", "cf-connecting-ip": "192.0.2.9", cookie });
  const marks = async (path = "/owner/businesses/live-business/pages/live-page/late-orders?age=60000") => await (await miniflare.dispatchFetch(`http://cafe.test${path}`, { headers: owner })).json() as { orders?: { ready: string[]; received: string[]; receivedAges?: Record<string, number>; cancelled: string[] } };

  it("gives the staff list the orders their guests cancelled, apart from ready, received and staff's own cancel", async () => {
    const waiting = await send("8"), called = await send("9");
    expect((await post("/api/pager/live/cancel", { orderId: called.id }, { "content-type": "application/json", "cf-connecting-ip": "192.0.2.9", cookie: called.cookie })).status).toBe(200);
    await post(`${orders}/${waiting.id}`, { action: "done" }, owner);
    await post(`${orders}/${waiting.id}/cancel`, {}, owner);
    const said = (await marks()).orders!;
    expect(said.cancelled).toContain(called.id);
    expect([...said.ready, ...said.received, ...said.cancelled]).not.toContain(waiting.id);
    expect([...said.ready, ...said.received]).not.toContain(called.id);
  });

  it("takes I got it over the connection or by request, once, and a later Ready rings nobody", async () => {
    const first = await send("6"), second = await send("7");
    for (const order of [first, second]) await post(`${orders}/${order.id}`, { action: "done" }, owner);
    const page = await live(first);
    await page.next(1);
    pushes.length = 0;
    page.socket.send(`got ${first.id}`);
    expect(JSON.parse((await page.next(2))!)).toEqual({ got: first.id });
    page.socket.send(`got ${first.id}`);
    expect(JSON.parse((await page.next(3))!)).toEqual({ got: first.id });
    expect((await marks()).orders!.received).toContain(first.id);
    // another phone's order, said over this connection: answered "later", and not marked
    page.socket.send(`got ${second.id}`);
    expect(JSON.parse((await page.next(4))!)).toEqual({ got: second.id, later: true });
    expect((await marks()).orders!.received).not.toContain(second.id);
    expect(await (await got(second.id, first.cookie)).json()).toEqual({ got: second.id, later: true });
    expect((await marks()).orders!.received).not.toContain(second.id);
    expect(await (await got(second.id, second.cookie)).json()).toEqual({ got: second.id });
    expect((await marks()).orders!.received).toContain(second.id);
    const unknown = crypto.randomUUID();
    expect(await (await got(unknown, "")).json()).toEqual({ got: unknown });
    expect(await (await post(`${orders}/${second.id}`, { action: "ready" }, owner)).json()).toEqual({ ready: true, told: false, open: false, already: true, received: true, receivedAge: expect.any(Number) });
    expect(pushes).toEqual([]);
    // no order book call, and no ids, without the age of an order the phone waits on
    expect((await marks("/owner/businesses/live-business/pages/live-page/late-orders")).orders).toBeUndefined();
    page.socket.send("got everything");
    for (let i = 0; i < 100 && !page.closed(); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    expect(page.closed()).toBe(1008);
  });

  it("answers a few got messages on one connection and then closes it", async () => {
    const order = await send("8");
    await post(`${orders}/${order.id}`, { action: "done" }, owner);
    const page = await live(order);
    await page.next(1);
    for (let i = 0; i < 6; i += 1) page.socket.send(`got ${order.id}`);
    for (let i = 0; i < 100 && !page.closed(); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    expect([page.heard.length, page.closed()]).toEqual([6, 1008]);
  });

  it("refuses what is not an order's connection, and keeps three for one order", async () => {
    const order = await send("3");
    expect((await miniflare.dispatchFetch("http://cafe.test/api/pager/live/live")).status).toBe(426);
    expect((await live({ id: "nope", cookie: order.cookie })).answer.status).toBe(400);
    expect((await live({ id: crypto.randomUUID(), cookie: order.cookie })).answer.status).toBe(404);
    const pages = [];
    for (let i = 0; i < 4; i += 1) { const page = await live(order); await page.next(1); pages.push(page); }
    // the oldest one was closed for the fourth, and hears nothing more
    await post(`${orders}/${order.id}`, { action: "done" }, owner);
    await Promise.all(pages.slice(1).map((page) => page.next(2)));
    expect(pages.map((page) => page.heard.length)).toEqual([1, 2, 2, 2]);
    for (const page of pages) page.socket.close();
  });
});

describe("a friend in a group order hears of their stamp", () => {
  const loyalty = "/owner/businesses/live-business/pages/live-page/loyalty/orders";
  const program = async (groupStamps: "owner" | "members", cooldown: number) => {
    const db = await miniflare.getD1Database("DB");
    await db.prepare("UPDATE loyalty_programs SET group_stamps=?,cooldown_minutes=? WHERE business_id='live-business'").bind(groupStamps, cooldown).run();
  };
  beforeAll(() => program("members", 30));
  afterAll(() => program("owner", 0));
  let n = 0;
  const number = () => `0109${String(1_000_000 + (n += 1))}`;
  /** A phone that shows codes, as group-cart.js makes them: its id is the start of the hash of what only it has, then the code's time. */
  type Phone = { proof: string; code: string };
  const phone = (at = Date.now()): Phone => {
    const own = randomBytes(16);
    return { proof: own.toString("hex"), code: `${createHash("sha256").update(own).digest("hex").slice(0, 8)}${at}` };
  };
  type Friend = Phone & { phone: string };
  const friend = (): Friend => ({ phone: number(), ...phone() });
  const later = (one: Phone) => ({ code: `${one.code.slice(0, 8)}${Date.now() + 1}` });
  /** A group order of the sender and these friends; `header`: what the guest's page says of their codes. */
  async function order(friends: Pick<Friend, "phone" | "code">[], { phone = number() as string | null, header = friends.map((one) => one.code).join() as string | null } = {}) {
    const id = crypto.randomUUID();
    const sent = await post("/api/pager/live", { idempotencyKey: id, customerName: "Sara", tableNumber: String(100 + (n += 1)), ...(phone ? { phone } : {}),
      items: [{ id: "latte", name: "Latte", quantity: friends.length + 1 }], members: friends.map((one) => ({ phone: one.phone, name: "Mona" })) },
      { "content-type": "application/json", "cf-connecting-ip": `203.0.113.${n % 250}`, ...(header ? { "x-nextap-friends": header } : {}) });
    expect(sent.status, await sent.clone().text()).toBe(202);
    return { id, phone, cookie: sent.headers.get("set-cookie")!.split(";")[0]! };
  }
  async function wait(one: Phone, ...older: string[]) { return ask(one.code, ...older, one.proof); }
  async function ask(...protocols: string[]) {
    const answer = await miniflare.dispatchFetch("http://cafe.test/api/pager/live/friend", { headers: { Upgrade: "websocket", "Sec-WebSocket-Protocol": protocols.join(", ") } });
    const socket = answer.webSocket as unknown as Socket | null, heard: string[] = [];
    let closed = 0;
    socket?.addEventListener("message", (event) => { heard.push(event.data); });
    socket?.addEventListener("close", (event) => { closed = event.code; });
    socket?.accept();
    return { answer, socket: socket!, heard, closed: () => closed };
  }
  const settle = () => new Promise((done) => setTimeout(done, 120));
  type News = { card: Record<string, unknown>; won?: true; code?: string; cardToken: string };
  /** The stamps on the card each phone was told of. */
  const counts = (heard: string[]) => heard.map((one) => (JSON.parse(one) as News).card.stamps);
  const card = async (token: string) => await (await post("/api/loyalty/card/live", { token }, { "content-type": "application/json" })).json() as Record<string, unknown>;
  const confirm = async (id: string, stamp: Record<string, unknown>) => (await (await post(`${orders}/${id}`, { action: "done", stamp }, owner)).json() as { stamp: Record<string, unknown> }).stamp;

  it("shows the friends who were stamped their own card, with a token that only reads it", async () => {
    const [mona, ali, stranger] = [friend(), friend(), phone()], sent = await order([mona, ali]);
    const [first, second, third] = [await wait(mona), await wait(ali, later(ali).code), await wait(stranger)];
    expect([first.answer.status, first.answer.headers.get("sec-websocket-protocol")]).toEqual([101, mona.code]);
    first.socket.send("ping");
    await settle();
    expect([first.heard, second.heard]).toEqual([["pong"], []]);
    // the cashier left one friend in the count: the first on the order
    expect(await confirm(sent.id, { group: 1 })).toMatchObject({ ok: true, groupStamped: 1 });
    await settle();
    const { cardToken, ...news } = JSON.parse(first.heard[1]!) as News;
    expect(news).toEqual({ card: { state: "card", stamps: 1, stampsNeeded: expect.any(Number) as number, rewardsReady: 0, rewardEn: expect.any(String) as string, rewardAr: expect.any(String) as string } });
    expect(await card(cardToken)).toEqual(news.card);
    expect([first.heard.length, first.closed()]).toEqual([2, 1000]);
    expect([second.heard, third.heard, third.closed()]).toEqual([[], [], 0]);
    for (const one of [second, third]) one.socket.close();
    // it is the token of a typed number: the counter, which takes a card's own token alone, gives no free item for it
    const works = (kinds?: Array<"card" | "view">) => cardTokenValid(loyaltyCardSecret({ APP_ENV: "local" }), "live-business", cardToken, ...(kinds ? [kinds] : []));
    expect([await works(), await works(["view"])]).toEqual([false, true]);
  });

  it("gives nothing to a phone that only scanned the code, whatever it says for itself", async () => {
    const mona = friend(), sara = phone(), sent = await order([mona]);
    for (const odd of [[mona.code], [mona.code, sara.proof], [sara.code, mona.code, sara.proof], [mona.code, mona.proof.toUpperCase()], [mona.proof]]) {
      expect((await ask(...odd)).answer.status, odd.join()).toBe(400);
    }
    await confirm(sent.id, { group: 1 });
    expect((await ask(mona.code, sara.proof)).answer.status).toBe(400);
  });

  it("counts on from the friend's earlier stamps, and brings the free item's one-time code with the stamp that fills the card, and with no other", async () => {
    const db = await miniflare.getD1Database("DB"), mona = friend();
    const { needed } = (await db.prepare("SELECT stamps_needed AS needed FROM loyalty_programs WHERE business_id='live-business'").first<{ needed: number }>())!;
    const told: News[] = [];
    for (let stamp = 1; stamp <= needed + 1; stamp += 1) {
      const one = { ...mona, ...later(mona) }, sent = await order([one]), page = await wait(one);
      await confirm(sent.id, { group: 1 });
      await settle();
      told.push(JSON.parse(page.heard[0]!) as News);
      await db.prepare("UPDATE loyalty_cards SET last_stamp_at='2026-01-01T00:00:00.000Z' WHERE business_id='live-business'").run();
    }
    expect(told.map(({ card: one, won }) => [one.stamps, one.rewardsReady, won ?? false])).toEqual(
      [...Array.from({ length: needed - 1 }, (_, index) => [index + 1, 0, false]), [0, 1, true], [1, 1, false]]);
    expect(told.map(({ code }) => code ?? null)).toEqual(told.map(({ won }) => won ? expect.stringMatching(/^[A-Za-z0-9_-]{44}$/) as string : null));
    // the friend's page asks what its code is worth, as the page of the guest who ordered does
    const { cardToken, code } = told[needed - 1]!;
    expect(await (await post("/api/loyalty/card/live", { token: cardToken, code }, { "content-type": "application/json" })).json()).toMatchObject({ rewardsReady: 1, code: true });
  });

  it("tells every friend from one Confirm, also one who comes back after it, and nobody once staff cancelled", async () => {
    const [mona, ali] = [friend(), friend()], sent = await order([mona, ali]);
    const open = await wait(mona);
    expect(await confirm(sent.id, { group: 2 })).toMatchObject({ ok: true, groupStamped: 2 });
    await settle();
    expect(counts(open.heard)).toEqual([1]);
    const late = await wait(ali);
    await settle();
    expect(counts(late.heard)).toEqual([1]);
    expect(await (await post(`${orders}/${sent.id}/cancel`, {}, owner)).json()).toEqual({ cancelled: true, stampsRemoved: 3, stampsKept: 0 });
    const after = await wait(ali);
    await settle();
    expect(after.heard).toEqual([]);
    after.socket.close();
  });

  it("forgets it on Undo, when the friend's card reads one less, and says nothing for a friend whose last stamp is too recent", async () => {
    const mona = friend(), sent = await order([mona]), page = await wait(mona);
    const { eventId } = await confirm(sent.id, { group: 1 }) as { eventId: string };
    await settle();
    const { cardToken } = JSON.parse(page.heard[0]!) as News;
    expect((await post(`${loyalty}/${sent.id}/undo-stamp`, { eventId }, owner)).status).toBe(200);
    expect((await card(cardToken)).stamps ?? 0).toBe(0);
    const undone = await wait(mona);
    await settle();
    expect(undone.heard).toEqual([]);
    undone.socket.close();
    const ali = friend();
    await confirm((await order([ali])).id, { group: 1 });
    const again = { ...ali, ...later(ali) }, soon = await wait(again);
    expect(await confirm((await order([again])).id, { group: 1 })).toMatchObject({ ok: true, groupStamped: 0 });
    await settle();
    expect(soon.heard).toEqual([]);
    soon.socket.close();
  });

  it("two friends with one number get one stamp, and the first phone hears of it", async () => {
    const mona = friend(), ali = { ...friend(), phone: mona.phone }, sent = await order([mona, ali]), pages = [await wait(mona), await wait(ali)];
    expect(await confirm(sent.id, { group: 2 })).toMatchObject({ ok: true, groupStamped: 1 });
    await settle();
    expect(pages.map((page) => counts(page.heard))).toEqual([[1], []]);
    pages[1]!.socket.close();
  });

  it("gives the free item's code to one phone alone: not to a second friend with that number, to who ordered, or to a phone that only scanned", async () => {
    const db = await miniflare.getD1Database("DB"), mona = friend();
    const { needed } = (await db.prepare("SELECT stamps_needed AS needed FROM loyalty_programs WHERE business_id='live-business'").first<{ needed: number }>())!;
    for (let stamp = 1; stamp < needed; stamp += 1) {
      await confirm((await order([{ ...mona, ...later(mona) }])).id, { group: 1 });
      await db.prepare("UPDATE loyalty_cards SET last_stamp_at='2026-01-01T00:00:00.000Z' WHERE business_id='live-business'").run();
    }
    const ali = { ...friend(), phone: mona.phone }, sent = await order([mona, ali]), pages = [await wait(mona), await wait(ali)];
    expect(await confirm(sent.id, { group: 2 })).toMatchObject({ ok: true, groupStamped: 1 });
    await settle();
    const { code } = JSON.parse(pages[0]!.heard[0]!) as News;
    expect(code).toMatch(/^[A-Za-z0-9_-]{44}$/);
    expect(pages[1]!.heard).toEqual([]);
    pages[1]!.socket.close();
    // the guest who ordered reads their own card, with nothing of the friend's
    const own = await (await post("/api/pager/live/status", { orderId: sent.id }, { "content-type": "application/json", cookie: sent.cookie })).text();
    expect(own).toContain('"card"');
    expect([own.includes(code!), own.includes('"code"')]).toEqual([false, false]);
    expect((await ask(mona.code, ali.proof)).answer.status).toBe(400);
  });

  it("still tells the friends when the guest who ordered had a stamp a short while ago, and tells staff how many they were", async () => {
    const sender = number(), mona = friend();
    await confirm((await order([], { phone: sender })).id, {});
    const sent = await order([mona], { phone: sender }), page = await wait(mona);
    expect(await confirm(sent.id, { group: 1 })).toMatchObject({ ok: false, error: "too_soon", groupStamped: 1 });
    await settle();
    expect(counts(page.heard)).toEqual([1]);
  });

  it("tells a friend stamped after Confirm, and stamps as before with no codes, too few, or odd ones", async () => {
    const mona = friend(), late = await order([mona]), page = await wait(mona);
    await confirm(late.id, { group: 0 });
    await settle();
    expect(page.heard).toEqual([]);
    expect(await (await post(`${loyalty}/${late.id}/stamp-group`, { group: 1 }, owner)).json()).toEqual({ groupStamped: 1 });
    await settle();
    expect(counts(page.heard)).toEqual([1]);
    const [ali, sara] = [friend(), friend()];
    for (const header of [null, ali.code, "-,-", `${"x".repeat(5000)},<b>`]) {
      const sent = await order([{ ...ali, phone: number() }, { ...sara, phone: number() }], { header });
      expect(await confirm(sent.id, { group: 2 }), String(header).slice(0, 20)).toMatchObject({ ok: true, groupStamped: 2 });
    }
    // one friend's page is older: the other still hears
    const one = await order([ali, sara], { header: `-,${sara.code}` }), hears = await wait(sara);
    await confirm(one.id, { group: 2 });
    await settle();
    expect(counts(hears.heard)).toEqual([1]);
  });

  it("takes only code ids, three at most, keeps two phones for one code, and closes one that says anything but ping", async () => {
    expect((await miniflare.dispatchFetch("http://cafe.test/api/pager/live/friend")).status).toBe(426);
    const mona = friend(), id = mona.code.slice(0, 8);
    for (const odd of [["01012345678"], ["abc"], [1, 2, 3, 4].map((at) => `${id}${Date.now() + at}`), [`${mona.code}0`]]) expect((await ask(...odd, mona.proof)).answer.status, odd.join()).toBe(400);
    const gone = await miniflare.dispatchFetch("http://cafe.test/api/pager/nowhere/friend", { headers: { Upgrade: "websocket", "Sec-WebSocket-Protocol": `${mona.code}, ${mona.proof}` } });
    expect(gone.status).toBe(404);
    // the oldest of three was closed for the third, and hears nothing
    const sent = await order([mona]), pages = [await wait(mona), await wait(mona), await wait(mona)];
    await confirm(sent.id, { group: 1 });
    await settle();
    expect(pages.map((page) => counts(page.heard))).toEqual([[], [1], [1]]);
    const chatty = await wait(phone());
    chatty.socket.send("stamped");
    await settle();
    expect([chatty.closed(), chatty.heard]).toEqual([1008, []]);
  });

  it("is never taken for the page of the guest who ordered: Ready still says that page is closed", async () => {
    const mona = friend(), sent = await order([mona]), page = await wait(mona);
    await confirm(sent.id, { group: 0 });
    expect(await (await post(`${orders}/${sent.id}`, { action: "ready" }, owner)).json()).toEqual({ ready: true, told: false, open: false });
    expect(page.heard).toEqual([]);
    page.socket.close();
  });
});

describe("rows each order writes, as Cloudflare counts them", () => {
  const DAY = 86_400_000, at = Date.UTC(2026, 11, 1, 12);
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const guard = (n: number, now: number) => ["guard", { table: String(n), device: `d${n}`, address: null, repeatKey: null, orderId: id(n), now, timeZone: null, claim: { key: `c${n}`, last3: "111", firstName: "Sara" }, readyInMinutes: 20 }];
  const rows = async (name: string, calls: unknown[]) => {
    const namespace = await miniflare.getDurableObjectNamespace("METER") as unknown as { get(id: unknown): { rows(calls: unknown[]): Promise<{ out: number[]; left: Array<Record<string, unknown>> }> }; idFromName(name: string): unknown };
    return namespace.get(namespace.idFromName(name)).rows(calls);
  };

  it("an order with Ready writes no more than one did before it", async () => {
    const { out } = await rows("life", [guard(1, at), ["mark", id(1), "done", "Mona", at + 60_000], ["ready", id(1), at + 900_000], ["ready", id(1), at + 950_000],
      ["nightly", at + DAY], ["nightly", at + 2 * DAY], ["prune", at + 3 * DAY]]);
    const [sent, confirmed, ready, again, , , removed] = out;
    expect({ sent, confirmed, ready, again, removed }).toEqual({ sent: 2, confirmed: 1, ready: 1, again: 0, removed: 1 });
    // two days on, a new order takes over that row: it writes 2 and nothing is left to remove
    // received is one row more, once; a second send, or staff's Ready after it, writes nothing
    const received = await rows("received", [guard(1, at), ["mark", id(1), "done", "Mona", at + 60_000], ["ready", id(1), at + 900_000],
      ["received", id(1), "d1", at + 950_000], ["received", id(1), "d1", at + 960_000], ["received", id(1), "another", at + 970_000]]);
    expect(received.out.slice(2)).toEqual([1, 1, 0, 0]);
    // a waiter's scan marks its row in the same insert: as many rows as a guest's send, and one more for received, once
    const scanned = await rows("scanned", [["takeScanned", { table: "1", device: "staff", orderId: id(1), now: at }], ["mark", id(1), "done", "Mona", at + 60_000],
      ["received", id(1), "", at + 90_000], ["received", id(1), "", at + 95_000]]);
    expect(scanned.out).toEqual([2, 1, 1, 0]);
    const unready = await rows("unready", [guard(1, at), ["mark", id(1), "done", "Mona", at + 60_000], ["received", id(1), "d1", at + 90_000], ["ready", id(1), at + 900_000]]);
    expect(unready.out.slice(2)).toEqual([1, 0]);
    const taken = await rows("taken", [guard(1, at), ["mark", id(1), "done", "Mona", at + 60_000], ["ready", id(1), at + 900_000], ["staffCancel", id(1), "Mona", 0, at + 950_000],
      ["nightly", at + DAY], ["nightly", at + 2 * DAY], guard(2, at + 2 * DAY + 60_000)]);
    expect(taken.out.at(-1)).toBe(2);
    expect(taken.left).toHaveLength(1);
    const before = sent! + confirmed! + removed!, now = taken.out.at(-1)! + confirmed! + ready!;
    expect([before, now]).toEqual([4, 4]);
    // and it is the row a new order writes, with nothing of the old one
    const plain = await rows("plain", [guard(2, at + 2 * DAY + 60_000)]);
    expect(taken.left).toEqual(plain.left);
  });

  it("a group's friends cost one row more with the codes of those stamped, and none with no codes", async () => {
    const taken = await rows("friends", [guard(1, at), ["mark", id(1), "done", "Mona", at + 60_000], ["friendsStamped", id(1), [`0a1b2c3d${at}`, `1a1b2c3d${at}`].map((code) => ({ code, news: "{}" }))], ["friendsStamped", id(1), []]]);
    expect(taken.out).toEqual([2, 1, 1, 0]);
  });

  it("a booked order writes one index row more, one row for each reminder and one for Start; an order for now writes what it did", async () => {
    const due = at + DAY, start = due - 1_800_000, booked = (n: number, now: number) => ["guard", { ...(guard(n, now)[1] as object), later: { due, start, remind: start } }];
    const now = await rows("for-now", [guard(1, at), ["mark", id(1), "done", "Mona", at + 60_000], ["ready", id(1), at + 900_000]]);
    const later = await rows("for-later", [booked(1, at), ["mark", id(1), "done", "Mona", at + 60_000], ["takeReminders", start], ["takeReminders", start + 1000], ["start", id(1), "Mona", start + 60_000], ["ready", id(1), start + 900_000]]);
    expect(now.out).toEqual([2, 1, 1]);
    expect(later.out).toEqual([3, 1, 1, 0, 1, 1]);
  });

  it("keeps a row whose day the nightly totals do not have yet, or that is not two days old", async () => {
    expect((await rows("uncounted", [guard(1, at), guard(2, at + 3 * DAY)])).left).toHaveLength(2);
    expect((await rows("young", [guard(1, at), ["nightly", at + DAY], guard(2, at + 2 * DAY - 60_000)])).left).toHaveLength(2);
  });
});

describe("the staff's live connection for an order that rang no phone", () => {
  const base = "/owner/businesses/live-business/pages/live-page";
  const origin = { origin: "http://cafe.test" };
  const guest = (table: string) => ({ "content-type": "application/json", "cf-connecting-ip": `198.51.100.${table}` });
  const order = (table: string, id = crypto.randomUUID()) => ({ idempotencyKey: id, customerName: "Sara", tableNumber: table, note: "no sugar", items: [{ id: "latte", name: "Latte", quantity: 2 }] });
  const sendOrder = async (table: string, body = order(table)) => {
    const sent = await post("/api/pager/live", body, guest(table));
    return { id: body.idempotencyKey, body, status: sent.status, answer: await sent.json() as Record<string, unknown>, cookie: sent.headers.get("set-cookie")?.split(";")[0] ?? "" };
  };
  async function connect(path: string, headers: Record<string, string>) {
    const answer = await miniflare.dispatchFetch(`http://cafe.test${path}`, { headers: { Upgrade: "websocket", ...headers } });
    const socket = answer.webSocket as unknown as Socket | null;
    const heard: Array<Record<string, unknown>> = [];
    socket?.addEventListener("message", (event) => { if (event.data !== "pong") heard.push(JSON.parse(event.data) as Record<string, unknown>); });
    socket?.accept();
    // `next` and `held`: what concerns orders that rang no phone; every new order also rings (phase1-staff-ring.test.ts)
    const held = () => heard.filter((one) => one.type !== "ring");
    const next = async (count: number) => { for (let i = 0; i < 200 && held().length < count; i += 1) await new Promise((resolve) => setTimeout(resolve, 10)); return held()[count - 1] ?? null; };
    return { status: answer.status, socket: socket!, heard, held, next, settle: () => new Promise((resolve) => setTimeout(resolve, 100)) };
  }
  const fences = "?g=1&s=1&a=1&m=1&pg=0";
  let cashier: Record<string, string> = {};
  const asCashier = () => ({ ...owner, ...cashier, ...origin });
  const asOwner = () => ({ ...owner, ...origin });

  beforeAll(async () => {
    const made = await post(`${base}/loyalty/cashiers`, { name: "Mona", role: "cashier", pin: "1234" }, owner);
    expect(made.status, await made.clone().text()).toBe(201);
    const { id } = await made.json() as { id: string };
    expect((await post(`${base}/loyalty/cashiers`, { name: "Omar", role: "manager", pin: "9876" }, owner)).status).toBe(201);
    const locked = await post(`${base}/loyalty/counter-phones`, { label: "Till" }, owner);
    expect(locked.status).toBe(201);
    cashier = { cookie: /nextap_counter=[^;]+/.exec(locked.headers.get("set-cookie")!)![0] };
    expect((await post(`${base}/counter/sign-in`, { cashierId: id, pin: "1234" }, { ...owner, ...cashier })).status).toBe(200);
  });
  afterAll(() => { pushStatus = 201; });

  it("holds nothing for an order that rang a phone, and only rings the open staff app", async () => {
    pushStatus = 201;
    const till = await connect(`${base}/counter/live`, asCashier());
    expect(till.status).toBe(101);
    expect(await till.next(1)).toEqual({ type: "hello", cashierPhone: true, open: [] });
    const sent = await sendOrder("21");
    expect([sent.status, sent.answer.unrung]).toEqual([202, undefined]);
    await till.settle();
    expect(till.heard.map((one) => one.type)).toEqual(["hello", "ring"]);
    // the order object itself answers a cashier for one order's lines (an order too big for its notification)
    const lines = await miniflare.dispatchFetch(`http://cafe.test${base}/counter/orders/${sent.id}/lines`, { headers: asCashier() });
    expect(await lines.json()).toMatchObject({ items: [{ n: "Latte", q: 2 }] });
    const again = await connect(`${base}/pager/live${fences}`, asOwner());
    expect(await again.next(1)).toEqual({ type: "hello", cashierPhone: true, open: [] });
    till.socket.close(); again.socket.close();
  });

  it("holds an unrung order, gives it to the staff apps until a cashier phone saved it, and says when it is answered", async () => {
    pushStatus = 500;
    const till = await connect(`${base}/counter/live`, asCashier());
    await till.next(1);
    const sent = await sendOrder("22");
    expect([sent.status, sent.answer.accepted, sent.answer.unrung]).toEqual([202, true, true]);
    const message = await till.next(2) as { type: string; id: string; order: Record<string, unknown> };
    expect([message.type, message.id]).toEqual(["order", sent.id]);
    expect(message.order).toMatchObject({ o: sent.id, b: "live-business", p: "live-page", table: "22", name: "Sara", note: "no sugar", items: [{ n: "Latte", q: 2 }] });
    // the same order sent again is still one order, and still unrung
    expect((await sendOrder("22", sent.body)).answer).toMatchObject({ already: true, unrung: true });
    // before any phone saved it, a second connection gets the content too
    const owners = await connect(`${base}/pager/live${fences}`, asOwner());
    expect(await owners.next(2)).toMatchObject({ type: "order", id: sent.id });
    till.socket.send(`saved ${sent.id}`);
    await till.settle();
    const later = await connect(`${base}/pager/live${fences}`, asOwner());
    expect(await later.next(1)).toMatchObject({ type: "hello", open: [{ id: sent.id }] });
    await later.settle();
    expect(later.held()).toHaveLength(1);
    expect((await post(`${base}/counter/orders/${sent.id}`, { action: "done" }, asCashier())).status).toBeLessThan(300);
    expect(await till.next(3)).toEqual({ type: "answered", id: sent.id });
    expect(await later.next(2)).toEqual({ type: "answered", id: sent.id });
    const after = await connect(`${base}/counter/live`, asCashier());
    expect(await after.next(1)).toEqual({ type: "hello", cashierPhone: true, open: [] });
    for (const one of [till, owners, later, after]) one.socket.close();
  });

  it("keeps the content for a cashier phone after the owner had it, and tells the staff when the customer cancels", async () => {
    pushStatus = 500;
    const owners = await connect(`${base}/pager/live${fences}`, asOwner());
    await owners.next(1);
    const sent = await sendOrder("23");
    await owners.next(2);
    owners.socket.close();
    // the owner had the order and did nothing; a cashier phone that connects afterwards still gets it
    const till = await connect(`${base}/counter/live`, asCashier());
    expect(await till.next(2)).toMatchObject({ type: "order", id: sent.id, order: { table: "23" } });
    expect((await post("/api/pager/live/cancel", { orderId: sent.id }, { ...guest("23"), cookie: sent.cookie })).status).toBe(200);
    expect(await till.next(3)).toEqual({ type: "answered", id: sent.id, cancelled: true });
    till.socket.close();
  });

  it("tells the open staff apps once that the customer has an order, by either way of saying it, with the id and how long ago only", async () => {
    pushStatus = 201;
    const till = await connect(`${base}/counter/live`, asCashier()), owners = await connect(`${base}/pager/live${fences}`, asOwner());
    await till.next(1); await owners.next(1);
    const over = await sendOrder("24"), request = await sendOrder("25");
    for (const one of [over, request]) expect((await post(`${orders}/${one.id}`, { action: "done" }, owner)).status).toBeLessThan(300);
    const said = () => [till, owners].map((screen) => screen.held().filter((one) => one.type === "picked"));
    const heard = async (count: number) => { for (let i = 0; i < 200 && said().some((list) => list.length < count); i += 1) await new Promise((resolve) => setTimeout(resolve, 10)); await till.settle(); };
    const page = await live(over);
    await page.next(1);
    page.socket.send(`got ${over.id}`);
    await page.next(2);
    page.socket.send(`got ${over.id}`);
    await page.next(3);
    await heard(1);
    const tap = () => post("/api/pager/live/got", { orderId: request.id }, { ...guest("25"), cookie: request.cookie });
    expect((await tap()).status).toBe(200);
    expect((await tap()).status).toBe(200);
    await heard(2);
    // exactly these three fields: nothing of the order, its name or its number
    const message = (orderId: string) => ({ type: "picked", id: orderId, age: expect.any(Number) });
    for (const list of said()) {
      expect(list).toEqual([message(over.id), message(request.id)]);
      for (const one of list) expect(Number(one.age)).toBeLessThan(10_000);
    }
    page.socket.close(); till.socket.close(); owners.socket.close();
  });

  it("refuses another site, another business or page, a phone that signed out, and a plain request", async () => {
    const status = async (path: string, headers: Record<string, string>) => (await connect(path, headers)).status;
    expect(await status(`${base}/counter/live`, { ...owner, ...cashier })).toBe(403);
    expect(await status(`${base}/counter/live`, { ...owner, ...cashier, origin: "https://evil.example" })).toBe(403);
    expect(await status(`${base}/pager/live${fences}`, { ...owner, origin: "https://evil.example" })).toBe(403);
    expect((await miniflare.dispatchFetch(`http://cafe.test${base}/counter/live`, { headers: asCashier() })).status).toBe(426);
    // no cashier cookie, another business, another page
    expect(await status(`${base}/counter/live`, asOwner())).toBe(403);
    expect(await status("/owner/businesses/other-business/pages/live-page/counter/live", asCashier())).not.toBe(101);
    expect(await status("/owner/businesses/live-business/pages/other-page/counter/live", asCashier())).not.toBe(101);
    expect(await status(`/owner/businesses/other-business/pages/live-page/pager/live${fences}`, asOwner())).not.toBe(101);
    expect(await status(`/owner/businesses/live-business/pages/other-page/pager/live${fences}`, asOwner())).not.toBe(101);
    // the same address as a plain request answers what the connection would, for an app whose connection was refused
    const asked = async (path: string, headers: Record<string, string>) => (await miniflare.dispatchFetch(`http://cafe.test${path}`, { headers })).status;
    const reading = { "x-local-test-owner": asOwner()["x-local-test-owner"]!, "x-local-test-owner-email": asOwner()["x-local-test-owner-email"]! };
    expect(await asked(`${base}/pager/live${fences}`, reading)).toBe(426);
    expect(await asked(`${base}/pager/live?g=9&s=1&a=1&m=1&pg=0`, reading)).toBe(403);
    expect(await asked(`${base}/pager/live${fences}`, {})).toBe(401);
    // somebody else's sign-in, and stale fences
    const stranger = { "x-local-test-owner": "stranger", "x-local-test-owner-email": "stranger@example.test", ...origin };
    expect(await status(`${base}/pager/live${fences}`, stranger)).not.toBe(101);
    expect(await status(`${base}/pager/live?g=9&s=1&a=1&m=1&pg=0`, asOwner())).toBe(403);
    expect((await post(`${base}/counter/sign-out`, {}, { ...owner, ...cashier })).status).toBeLessThan(300);
    expect(await status(`${base}/counter/live`, asCashier())).toBe(401);
    expect((await miniflare.dispatchFetch(`http://cafe.test${base}/counter/live`, { headers: asCashier() })).status).toBe(401);
  });
});

describe("the alert for orders nobody confirmed, on real storage", () => {
  it("finds those that waited 5 minutes once, and when to look next", async () => {
    const namespace = await miniflare.getDurableObjectNamespace("WAITING") as unknown as { idFromName(name: string): unknown; get(id: unknown): { run(now: number): Promise<unknown> } };
    const now = Date.UTC(2026, 11, 28, 10), table = (n: number) => ({ at: now - 6 * 60_000 + n, kind: "dine_in", table: String(n) });
    expect(await namespace.get(namespace.idFromName("p")).run(now)).toEqual({ told: 0, found: { count: 3, first: [table(2), table(3), table(4)] }, next: now - 60_000 + 2,
      kept: now, after: { count: 0, first: [] }, later: now + 15 * 60_000 });
  });
});
