// Owns the kept contents of an unanswered order (owner, Dec 24), in the real Workers runtime: the whole order is on its own row
// only encrypted, it is emptied by every way an order is answered and after 60 minutes, and the late-orders read gives it back
// only to a phone that may see that table (domain/order-content.ts, order-waiting.ts, order-book-waiting.ts). Excludes what the
// staff app does with it, and every other rule of the order book (order-book, phase1-order-sent).
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const src = resolve("workers/phase1-foundation/src");
const migrations = resolve("infra/cloudflare/d1/migrations");
// The test reaches into the object's own storage: to read the rows as they are, to make an order older, and to run its alarm.
const entry = `
import app from "${src}/index.ts";
import { OrderBookObject as Book } from "${src}/order-book-object.ts";
export class OrderBookObject extends Book {
  async fetch(request) {
    const host = new URL(request.url).hostname;
    if (host === "rows") { const { query, args } = await request.json(); return Response.json(this.ctx.storage.sql.exec(query, ...args).toArray()); }
    if (host === "alarm") { await this.alarm(); return new Response(); }
    return super.fetch(request);
  }
}
export default app;`;

const owner = { "content-type": "application/json", "x-local-test-owner": "kept-owner", "x-local-test-owner-email": "kept-owner@example.test",
  "x-owner-grant-revision": "1", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const base = "/owner/businesses/kept-business/pages/kept-page";
const counter = base + "/counter";

// The staff phone's own push keys, so a test can open the push and compare it with what the read gives back.
const receiver = createECDH("prime256v1");
receiver.generateKeys();
const receiverAuth = randomBytes(16);
const p256dh = receiver.getPublicKey().toString("base64url"), auth = receiverAuth.toString("base64url");
function openPush(body: Buffer): Record<string, unknown> {
  const salt = body.subarray(0, 16), sender = body.subarray(21, 21 + body[20]!), cipher = body.subarray(21 + body[20]!);
  const hkdf = (key: Buffer, with_: Buffer, info: Buffer, length: number) => Buffer.from(hkdfSync("sha256", key, with_, info, length));
  const prk = hkdf(receiver.computeSecret(sender), receiverAuth, Buffer.concat([Buffer.from("WebPush: info\0"), receiver.getPublicKey(), sender]), 32);
  const decipher = createDecipheriv("aes-128-gcm", hkdf(prk, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16), hkdf(prk, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  decipher.setAuthTag(cipher.subarray(-16));
  return JSON.parse(Buffer.concat([decipher.update(cipher.subarray(0, -16)), decipher.final()]).subarray(0, -1).toString()) as Record<string, unknown>;
}

let miniflare: Miniflare;
const pushes: Buffer[] = [];
let pushStatus = 201;
beforeAll(async () => {
  const bundle = await build({ stdin: { contents: entry, resolveDir: resolve("."), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "neutral", mainFields: ["module", "main"],
    conditions: ["workerd", "worker", "browser"], external: ["cloudflare:*", "node:*"], target: "es2022", logLevel: "error" });
  miniflare = new Miniflare(convertV4MiniflareOptions({ script: bundle.outputFiles[0]!.text, modules: true, compatibilityDate: "2026-11-27", compatibilityFlags: ["nodejs_compat"],
    d1Databases: { DB: "order-contents" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    durableObjects: { ORDER_BOOK: { className: "OrderBookObject", useSQLite: true } },
    ratelimits: Object.fromEntries(["PAGER_IP_LIMITER", "PAGER_PAGE_LIMITER", "PAGER_DEDUPE_LIMITER", "PAGER_PHONE_LIMITER", "PAGER_ORDER_IP_LIMITER", "PAGER_ORDER_PAGE_LIMITER"]
      .map((name, index) => [name, { namespace_id: String(index + 1), simple: { limit: 1000, period: 60 } }])),
    bindings: { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience",
      VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", VAPID_SUBJECT: "mailto:pager@example.test" },
    outboundService: async (request: { arrayBuffer(): Promise<ArrayBuffer> }) => { pushes.push(Buffer.from(await request.arrayBuffer())); return new Response(null, { status: pushStatus }) as never; } }));
  const db = await miniflare.getD1Database("DB");
  for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
    const statements = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter((part) => part && !/^PRAGMA\s+foreign_keys/i.test(part));
    await db.batch(statements.map((statement) => db.prepare(statement)));
  }
  await db.batch([
    "INSERT INTO businesses (id,name,plan_tier,created_at,updated_at) VALUES ('kept-business','Kept','T4','now','now')",
    "INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('kept-page','kept-business','Main','kept','main','now','now')",
    "INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('kept-business',1,'now')",
    "INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('kept-id','https://owner.cloudflareaccess.com','kept-owner','kept-owner@example.test','kept-owner@example.test','now','now')",
    "INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('m','kept-id','kept-business','owner',1,'now','now')",
    "INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('kept-business',1,1,'now')",
    "INSERT INTO loyalty_programs (business_id,enabled,stamps_needed,reward_en,reward_ar,cooldown_minutes,updated_at) VALUES ('kept-business',1,5,'A free coffee','قهوة مجانية',0,'now')",
    "INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES ('kept-page',1,'now')",
    "INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES ('kept-page','profile',1,1,'now')",
    "INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('kept','kept-page','canonical','now')",
    `INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
      VALUES ('pub','kept-page','kept-business',1,'{}','{}','k.html','${"a".repeat(64)}',0,'now','now')`,
    "UPDATE business_pages SET published_publication_id='pub' WHERE id='kept-page'",
  ].map((statement) => db.prepare(statement)));
}, 60_000);
afterAll(async () => { await miniflare?.dispose(); });

async function addPhone(id: string, tables: string | null): Promise<void> {
  const db = await miniflare.getD1Database("DB");
  await db.prepare("INSERT OR REPLACE INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at,tables) VALUES (?,'kept-page',?,?,?,'now','now',?)")
    .bind(id, `https://push.example.test/${id}`, p256dh, auth, tables).run();
}
const call = (path: string, body?: unknown, headers: Record<string, string> = owner) => miniflare.dispatchFetch(`http://cafe.test${path}`,
  { method: body === undefined ? "GET" : "POST", headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
async function reach(host: string, body?: unknown) {
  const namespace = await miniflare.getDurableObjectNamespace("ORDER_BOOK") as unknown as { get(id: unknown): { fetch(url: string, init: unknown): Promise<Response> }; idFromName(name: string): unknown };
  return namespace.get(namespace.idFromName("kept-page")).fetch(`http://${host}/`, { method: "POST", body: JSON.stringify(body ?? {}) });
}
const sql = async <T = Record<string, unknown>>(query: string, ...args: unknown[]) => await (await reach("rows", { query, args })).json() as T[];
const contentsOf = async (id: string) => (await sql<{ contents: string | null }>("SELECT contents FROM order_book WHERE id=?", id))[0]?.contents ?? null;
/** The order as if it came this long ago. */
const age = (id: string, ms: number) => sql("UPDATE order_book SET created_at=created_at-?,k=k-? WHERE id=?", ms, ms * 1000, id);

let ip = 0;
async function send(body: Record<string, unknown> = {}, extra: Record<string, string> = {}, path = "/api/pager/kept") {
  const id = (body.idempotencyKey as string | undefined) ?? crypto.randomUUID();
  ip += 1;
  const sent = await call(path, { tableNumber: "5", customerName: "Sara Magdy", items: [{ name: "Cappuccino grande", quantity: 2, options: ["Oat milk"] }], ...body, idempotencyKey: id },
    { "content-type": "application/json", "cf-connecting-ip": `192.0.2.${ip % 250}`, ...extra });
  return { id, status: sent.status, cookie: sent.headers.get("set-cookie")?.split(";")[0] ?? "" };
}
type Entry = { id: string; at: number; table?: string; m?: string; payload?: Record<string, unknown> & { items: Array<{ n: string; q: number }> } };
type Late = { orders?: { ready: string[]; received: string[]; cancelled: string[]; waiting?: Entry[] } };
const late = async (query: string, headers = owner, path = base) => await (await call(`${path}/late-orders${query}`, undefined, headers)).json() as Late;
const waiting = async (have: string[] = []) => (await late(`?have=${have.join(",")}`)).orders!.waiting!;
const ids = async (entries: Promise<Entry[]>) => (await entries).map((entry) => entry.id);
const answer = (id: string, action: "done" | "ignore", stamp = false) => call(`${base}/pager/orders/${id}`, { action, ...(stamp ? { stamp: {} } : {}) });

beforeEach(async () => {
  const db = await miniflare.getD1Database("DB");
  await db.prepare("DELETE FROM pager_push_subscriptions").run();
  await addPhone("all", null);
  // the book exists from here on, and starts each test empty
  await late("?have=");
  await sql("DELETE FROM order_book");
  pushes.length = 0;
  pushStatus = 201;
});

describe("an unanswered order's kept contents", () => {
  it("holds nothing readable on the row, and is not on the guest's answer", async () => {
    const order = await send({ mode: "delivery", tableNumber: undefined, phone: "01012345678", details: "12 Tahrir Street", building: "Floor 3", instructions: "Ring the bell", note: "Extra hot" });
    expect(order.status).toBe(202);
    const raw = JSON.stringify(await sql("SELECT * FROM order_book"));
    expect(await contentsOf(order.id)).toEqual(expect.any(String));
    // the first name alone is on the row already, with a number and loyalty on: the order's stamp claim
    for (const readable of ["Sara Magdy", "Magdy", "01012345678", "Tahrir", "Floor 3", "Ring the bell", "Extra hot", "Cappuccino", "Oat milk"]) expect(raw).not.toContain(readable);
    const status = await (await call("/api/pager/kept/status", { orderId: order.id }, { "content-type": "application/json", "cf-connecting-ip": "192.0.2.1", cookie: order.cookie })).json();
    expect(status).toEqual({ state: "waiting" });
  });

  it("gives a phone without a copy the order as its push carried it, and nothing to one that has it or asks for none", async () => {
    const order = await send({ note: "Extra hot" });
    const push = openPush(pushes[0]!);
    const [entry] = await waiting();
    const at = entry!.at;
    expect(entry).toEqual({ id: order.id, at, table: "5", payload: { ...push, at } });
    expect(Math.abs((push.at as number) - at)).toBeLessThan(5000);
    expect(await waiting([order.id])).toEqual([]);
    expect((await late("")).orders).toBeUndefined();
    expect((await late("?age=60000")).orders).toEqual({ ready: [], received: [], cancelled: [] });
  });

  it("gives back whole a long Arabic order that the push had to cut", async () => {
    const items = Array.from({ length: 40 }, (_, i) => ({ name: `قهوة تركي مظبوط كبيرة رقم ${i}`, quantity: 2, options: ["بدون سكر خالص", "حليب لوز زيادة"] }));
    const order = await send({ items });
    expect(order.status).toBe(202);
    const push = openPush(pushes[0]!) as { truncated?: number; items: unknown[] };
    expect(push.truncated).toBeGreaterThan(0);
    const [entry] = await waiting();
    expect(entry!.payload).not.toHaveProperty("truncated");
    expect(entry!.payload!.items).toEqual(items.map((item) => ({ n: item.name, q: 2, o: item.options })));
  });

  it("is emptied by confirm, ignore, the guest's cancel and a confirm with the stamp", async () => {
    const confirmed = await send({ tableNumber: "1" }), ignored = await send({ tableNumber: "2" }), cancelled = await send({ tableNumber: "3" }), stamped = await send({ tableNumber: "4", phone: "01012345678" });
    expect((await answer(confirmed.id, "done")).status).toBe(204);
    expect((await answer(ignored.id, "ignore")).status).toBe(204);
    expect((await call("/api/pager/kept/cancel", { orderId: cancelled.id }, { "content-type": "application/json", "cf-connecting-ip": "192.0.2.3", cookie: cancelled.cookie })).status).toBe(200);
    expect(await (await answer(stamped.id, "done", true)).json()).toMatchObject({ stamp: { ok: true } });
    for (const order of [confirmed, ignored, cancelled, stamped]) expect(await contentsOf(order.id)).toBeNull();
    expect(await waiting()).toEqual([]);
  });

  it("is emptied by the stamp given from the order's card", async () => {
    const order = await send({ phone: "01012345678" });
    expect((await call(`${base}/loyalty/orders/${order.id}/stamp`, { idempotencyKey: "kept-stamp-1", phone: "01012345678" })).status).toBe(201);
    expect([await contentsOf(order.id), await waiting()]).toEqual([null, []]);
  });

  it("goes with the order when no phone takes its alert", async () => {
    pushStatus = 500;
    const order = await send();
    expect(order.status).toBe(503);
    expect(await sql("SELECT * FROM order_book")).toEqual([]);
  });

  it("rings again with the later request's contents", async () => {
    const first = await send({ note: "first" });
    await send({ idempotencyKey: first.id, note: "second" }, { cookie: first.cookie });
    const [entry] = await waiting();
    expect(entry!.payload).toMatchObject({ note: "second", o: first.id });
  });

  it("returns nothing 60 minutes on, and the next read, order or nightly run empties the row", async () => {
    const order = await send();
    await age(order.id, 59 * 60_000);
    expect(await ids(waiting())).toEqual([order.id]);
    await age(order.id, 2 * 60_000);
    expect(await waiting()).toEqual([]);
    expect(await contentsOf(order.id)).toBeNull();

    const second = await send({ tableNumber: "6" });
    await age(second.id, 61 * 60_000);
    const next = await send({ tableNumber: "7" });
    expect(await contentsOf(second.id)).toBeNull();
    expect(await contentsOf(next.id)).toEqual(expect.any(String));

    await age(next.id, 5 * 3_600_000);
    await reach("alarm");
    expect(await contentsOf(next.id)).toBeNull();
    expect(await sql("SELECT id FROM order_book WHERE contents IS NOT NULL")).toEqual([]);
  });

  it("gives nothing for contents that were changed, or moved from another order", async () => {
    const one = await send({ tableNumber: "1" }), two = await send({ tableNumber: "2" }), three = await send({ tableNumber: "3" });
    const kept = (await contentsOf(one.id))!;
    await sql("UPDATE order_book SET contents=? WHERE id=?", kept, two.id);
    await sql("UPDATE order_book SET contents=? WHERE id=?", kept.slice(0, 40) + (kept[40] === "A" ? "B" : "A") + kept.slice(41), one.id);
    await sql("UPDATE order_book SET contents='00not-a-ciphertext' WHERE id=?", three.id);
    expect(await waiting()).toEqual([one, two, three].map((order, i) => ({ id: order.id, at: expect.any(Number), table: String(i + 1) })));
  });

  it("gives each owner phone only its section, and a removed phone nothing", async () => {
    await (await miniflare.getD1Database("DB")).prepare("DELETE FROM pager_push_subscriptions").run();
    await addPhone("near", "1-3");
    await addPhone("far", "7-9");
    const mine = await send({ tableNumber: "2" }), theirs = await send({ tableNumber: "8" }), nobodys = await send({ tableNumber: "12" });
    const delivery = await send({ mode: "delivery", tableNumber: undefined, phone: "01099999999" });
    const seen = async (query: string) => (await late(`?have=${query}`)).orders?.waiting?.map((entry) => entry.id);
    expect(await seen("&device=near")).toEqual([mine.id, nobodys.id, delivery.id]);
    expect(await seen("&device=far")).toEqual([theirs.id, nobodys.id, delivery.id]);
    expect((await late("?have=&device=near")).orders!.waiting![2]).toMatchObject({ m: "delivery" });
    // a phone that was removed, or one that cannot be told apart while the page has sections
    expect(await seen("&device=removed")).toBeUndefined();
    expect(await seen("")).toBeUndefined();
    expect((await late("?age=60000&have=&device=removed")).orders).toEqual({ ready: [], received: [], cancelled: [] });
  });

  it("gives a signed-in waiter the tables they cover, and a signed-out or removed cashier phone nothing", async () => {
    const loyalty = base + "/loyalty";
    const mona = (await (await call(loyalty + "/cashiers", { name: "Mona", role: "cashier", pin: "1234", tables: "1-3" })).json() as { id: string }).id;
    await call(loyalty + "/cashiers", { name: "Omar", role: "manager", pin: "9876" });
    const locked = await call(loyalty + "/counter-phones", { label: "Floor" });
    const lock = (await locked.clone().json() as { id: string }).id;
    const staff = { ...owner, cookie: `nextap_counter=${/nextap_counter=([^;]+)/.exec(locked.headers.get("set-cookie")!)![1]}` };
    await addPhone("far", "7-9");
    await (await miniflare.getD1Database("DB")).prepare("DELETE FROM pager_push_subscriptions WHERE id='all'").run();
    const mine = await send({ tableNumber: "2" }), theirs = await send({ tableNumber: "8" });
    const seen = async () => (await late("?have=", staff, counter)).orders?.waiting?.map((entry) => entry.id);
    expect(await seen()).toBeUndefined();
    expect((await call(counter + "/sign-in", { cashierId: mona, pin: "1234" }, staff)).status).toBe(200);
    expect(await seen()).toEqual([mine.id]);
    expect(await seen()).not.toContain(theirs.id);
    await call(counter + "/sign-out", {}, staff);
    expect(await seen()).toBeUndefined();
    await call(counter + "/sign-in", { cashierId: mona, pin: "1234" }, staff);
    expect((await miniflare.dispatchFetch(`http://cafe.test${loyalty}/counter-phones/${lock}`, { method: "DELETE", headers: owner })).status).toBeLessThan(300);
    expect((await call(`${counter}/late-orders?have=`, undefined, staff)).status).toBe(403);
  });

  it("keeps the sender check an owner Worker of the release before asks for", async () => {
    const order = await send();
    const [row] = await sql<{ device_key: string }>("SELECT device_key FROM order_book WHERE id=?", order.id);
    const namespace = await miniflare.getDurableObjectNamespace("ORDER_BOOK") as unknown as { get(id: unknown): { sentBy(page: string, id: string, by: unknown): Promise<boolean> }; idFromName(name: string): unknown };
    const stub = namespace.get(namespace.idFromName("kept-page"));
    expect([await stub.sentBy("kept-page", order.id, { device: row!.device_key }), await stub.sentBy("kept-page", order.id, { device: "0".repeat(32) })]).toEqual([true, false]);
  });
});
