// The guest's live connection and what each order book write costs, in the real Workers runtime (workerd, with a SQLite Durable
// Object): Node's stand-in (order-book-object-fake.ts) has no WebSockets and does not count index rows. The whole Worker runs, so the
// upgrade passes through its middleware too. Excludes the browser's side (site-order-ready) and every rule of the order book (order-book).
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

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
// the order book over real storage, with the rows each call writes, as Cloudflare counts them
export class Meter extends DurableObject {
  async rows(calls) {
    let written = 0;
    const exec = (query, args) => { const cursor = this.ctx.storage.sql.exec(query, ...args.map((value) => value ?? null)); const rows = cursor.toArray(); written += cursor.rowsWritten; return { rows, changed: cursor.rowsWritten }; };
    const sql = { all: async (query, ...args) => exec(query, args).rows, run: async (query, ...args) => exec(query, args).changed };
    await migrateOrderBook(sql);
    const book = new OrderBook(sql, "p", "a Worker secret of 32 characters"), out = [];
    for (const [method, ...args] of calls) { written = 0; await (method === "nightly" ? book.nightly({ batch: async () => [], prepare: () => ({ bind: () => ({}) }) }, ...args) : book[method](...args)); out.push(written); }
    return { out, left: exec("SELECT * FROM order_book ORDER BY k", []).rows };
  }
}
export default app;`;

let miniflare: Miniflare;
const pushes: string[] = [];
beforeAll(async () => {
  const bundle = await build({ stdin: { contents: entry, resolveDir: resolve("."), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "neutral", mainFields: ["module", "main"],
    conditions: ["workerd", "worker", "browser"], external: ["cloudflare:*", "node:*"], target: "es2022", logLevel: "error" });
  miniflare = new Miniflare(convertV4MiniflareOptions({ script: bundle.outputFiles[0]!.text, modules: true, compatibilityDate: "2026-11-27", compatibilityFlags: ["nodejs_compat"],
    d1Databases: { DB: "order-book-runtime" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    durableObjects: { ORDER_BOOK: { className: "OrderBookObject", useSQLite: true }, METER: { className: "Meter", useSQLite: true } },
    ratelimits: Object.fromEntries(["PAGER_IP_LIMITER", "PAGER_PAGE_LIMITER", "PAGER_DEDUPE_LIMITER", "PAGER_PHONE_LIMITER", "PAGER_ORDER_IP_LIMITER", "PAGER_ORDER_PAGE_LIMITER"]
      .map((name, index) => [name, { namespace_id: String(index + 1), simple: { limit: 1000, period: 60 } }])),
    bindings: { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience",
      VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", VAPID_SUBJECT: "mailto:pager@example.test" },
    outboundService: (request: { url: string }) => { pushes.push(request.url); return new Response(null, { status: 201 }) as never; } }));
  const db = await miniflare.getD1Database("DB");
  for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
    const statements = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter((part) => part && !/^PRAGMA\s+foreign_keys/i.test(part));
    await db.batch(statements.map((statement) => db.prepare(statement)));
  }
  const fact = { label: { en: "Ready in", ar: "جاهز خلال" }, value: { en: "15 min", ar: "15 دقيقة" } };
  const snapshot = JSON.stringify({ catalog: { categories: [{ id: "c" }], products: [{ id: "latte", title: { en: "Latte" }, priceMinor: 5000, categoryIds: ["c"], details: { facts: [fact] } }] }, profile: {} });
  await db.batch([
    "INSERT INTO businesses (id,name,plan_tier,created_at,updated_at) VALUES ('live-business','Live','T4','now','now')",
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
  const marks = async (path = "/owner/businesses/live-business/pages/live-page/late-orders?age=60000") => await (await miniflare.dispatchFetch(`http://cafe.test${path}`, { headers: owner })).json() as { orders?: { ready: string[]; received: string[]; cancelled: string[] } };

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
    expect(await (await post(`${orders}/${second.id}`, { action: "ready" }, owner)).json()).toEqual({ ready: true, told: false, open: false, already: true, received: true });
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

  const push = new TextEncoder().encode(JSON.stringify({ note: "n".repeat(4000) }));
  const kept = (n: number, now: number) => ["guard", { ...(guard(n, now)[1] as object), push }];
  const hour = 3_600_000, start = Math.ceil(at / hour) * hour;

  it("keeps the order's contents for one key row in an hour, and empties them in the write that answers it", async () => {
    const { out, left } = await rows("kept", [kept(1, start), ["mark", id(1), "done", "Mona", start + 1], kept(2, start + 2), ["mark", id(2), "ignore", "", start + 3],
      kept(3, start + 4), ["cancel", id(3), start + 5], kept(4, start + 6), ["confirm", id(4), "Mona", 0, "now", start + 7], kept(5, start + 8), ["finishStamp", id(5), "Mona", start + 9]]);
    // the first order of the hour also makes the hour's key (the first ever: the row and its name's index)
    expect(out).toEqual([4, 1, 2, 1, 2, 1, 2, 1, 2, 1]);
    expect(left.map((row) => row.contents)).toEqual([null, null, null, null, null]);
  });

  it("writes nothing for orders nobody answers: 50 over three hours cost three key writes, and the nightly run one", async () => {
    const times = Array.from({ length: 50 }, (_, i) => start + i * 216_000);
    const calls = (order: (n: number, now: number) => unknown) => [...times.map((now, i) => order(i + 1, now)),
      ["marks", start + 3 * hour, { have: [], mine: null, covered: null }, start + 3 * hour], ["nightly", start + DAY]];
    const plain = await rows("fifty-bare", calls(guard)), sealed = await rows("fifty-kept", calls(kept));
    const extra = sealed.out.map((written, i) => written - plain.out[i]!);
    // the first order of each hour (0, 17 and 34), and the nightly run that drops the last key
    expect(extra.flatMap((more, i) => more ? [[i, more]] : [])).toEqual([[0, 2], [17, 1], [34, 1], [51, 1]]);
    expect(sealed.out.slice(1, 17)).toEqual(Array(16).fill(2));
    expect(sealed.left.every((row) => typeof row.contents === "string")).toBe(true);
  });

  it("keeps a row whose day the nightly totals do not have yet, or that is not two days old", async () => {
    expect((await rows("uncounted", [guard(1, at), guard(2, at + 3 * DAY)])).left).toHaveLength(2);
    expect((await rows("young", [guard(1, at), ["nightly", at + DAY], guard(2, at + 2 * DAY - 60_000)])).left).toHaveLength(2);
  });
});
