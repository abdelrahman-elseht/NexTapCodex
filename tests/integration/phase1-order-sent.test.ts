// Owns "Sent means a push service took it": a guest is told an order was sent only when at least one staff phone's push service
// accepted it, and an order one try delivered is never removed by another that failed (routes/pager.ts, routes/owner-counter.ts,
// domain/order-ring.ts, order-book-send.ts). Also a repeat's ring and its limits, Ignore after Confirm, a phone that is gone,
// the alert's lifetime and the one log line for a refused alert. The order book is the real object over node:sqlite; the push
// service is held so each test says which try ends first. A is the first try, B a repeat of the same order id while A is out.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { orderBook } from "../../workers/phase1-foundation/src/domain/order-book";
import { pagerPublicKeyCacheBust, sendPager } from "../../workers/phase1-foundation/src/domain/pager-push";
import { compileOrderPlan } from "../../workers/phase1-foundation/src/domain/order-times";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { ORDER_STOP_TYPES, writeOrderStops } from "../../workers/phase1-foundation/src/domain/order-stops";
import { fakeOrderBook, type FakeOrderBook } from "../fixtures/order-book-object-fake";

const migrations = resolve("infra/cloudflare/d1/migrations");
const owner = { "content-type": "application/json", "x-local-test-owner": "sent-owner", "x-local-test-owner-email": "sent-owner@example.test",
  "x-owner-grant-revision": "1", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const page = "/owner/businesses/sent-business/pages/sent-page";
const keys = ["BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg"] as const;
const vapid = { publicKey: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  privateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", subject: "mailto:pager@example.test" };
type Push = { url: string; ttl: string; answer: (status: number) => void };

let miniflare: Miniflare, env: Env, book: FakeOrderBook;
/** Pushes waiting for the test to answer them, when `held`; otherwise each answers `status(url)` at once. */
let queue: Push[], held: boolean, status: (url: string) => number, pushes: Array<{ url: string; ttl: string }>;
let counts: Map<string, number>, broken: boolean;

const limiter = (name: string, max: number) => ({ limit: async ({ key }: { key: string }) => {
  const count = (counts.get(`${name} ${key}`) ?? 0) + 1;
  counts.set(`${name} ${key}`, count);
  return { success: count <= max };
} });
/** The rate limiters' next window. */
const nextMinute = () => counts.clear();

beforeEach(async () => {
  queue = []; held = false; status = () => 201; pushes = []; counts = new Map(); broken = false;
  miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
    d1Databases: { DB: "phase1-order-sent" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
  const raw = await miniflare.getD1Database("DB") as unknown as Env["DB"];
  for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
    const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
    for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
      if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await raw.prepare(statement).run();
    }
  }
  await raw.batch([
    "INSERT INTO businesses (id,name,plan_tier,created_at,updated_at) VALUES ('sent-business','Sent','T4','now','now')",
    "INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('sent-page','sent-business','Main','sent','main','now','now')",
    "INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('sent','sent-page','canonical','now')",
    `INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
      VALUES ('pub','sent-page','sent-business',1,'{}','{}','s.html','${"a".repeat(64)}',0,'now','now')`,
    "UPDATE business_pages SET published_publication_id='pub' WHERE id='sent-page'",
    "INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('sent-business',1,'now')",
    "INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('sent-owner-id','https://owner.cloudflareaccess.com','sent-owner','sent-owner@example.test','sent-owner@example.test','now','now')",
    "INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('m','sent-owner-id','sent-business','owner',1,'now','now')",
    "INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('sent-business',1,1,'now')",
    "INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES ('sent-page',1,'now')",
    "INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES ('sent-page','profile',1,1,'now')",
  ].map((statement) => raw.prepare(statement)));
  const DB = new Proxy(raw, { get: (target, name) => {
    if (name === "prepare") return (query: string) => { if (broken && query.includes("pager_push_subscriptions s")) throw new Error("D1_ERROR: network connection lost"); return target.prepare(query); };
    const value = Reflect.get(target, name) as unknown;
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
  } });
  book = fakeOrderBook(raw);
  env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
    OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", DB, ORDER_BOOK: book.namespace,
    PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT"), PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA"),
    LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE"), ASSETS: { fetch: async () => new Response("not found", { status: 404 }) },
    VAPID_PUBLIC_KEY: vapid.publicKey, VAPID_PRIVATE_KEY: vapid.privateKey, VAPID_SUBJECT: vapid.subject,
    PAGER_IP_LIMITER: limiter("ip", 15), PAGER_PAGE_LIMITER: limiter("page", 30), PAGER_DEDUPE_LIMITER: limiter("dedupe", 1),
    PAGER_PHONE_LIMITER: limiter("phone", 6), PAGER_ORDER_IP_LIMITER: limiter("order-ip", 45), PAGER_ORDER_PAGE_LIMITER: limiter("order-page", 60),
  } as unknown as Env;
  book.namespace.get("sent-page");
  await book.ready("sent-page");
  vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input), ttl = (init!.headers as Record<string, string>).TTL!;
    pushes.push({ url, ttl });
    if (!held) return Promise.resolve(new Response(null, { status: status(url) }));
    return new Promise<Response>((done) => queue.push({ url, ttl, answer: (code) => done(new Response(null, { status: code })) }));
  }));
  await addPhone("s1");
});
afterEach(async () => { vi.unstubAllGlobals(); vi.restoreAllMocks(); await miniflare?.dispose(); });

async function addPhone(id: string, createdAt = "now", tables: string | null = null): Promise<void> {
  await env.DB.prepare("INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at,tables) VALUES (?,'sent-page',?,?,?,?,'now',?)")
    .bind(id, `https://push.example.test/secret-endpoint-${id}`, ...keys, createdAt, tables).run();
  pagerPublicKeyCacheBust();
}
type Guest = { cookie?: string; ip?: string };
const newGuest = (): Guest => ({ cookie: crypto.randomUUID() });
type Answer = { status: number; body: { accepted?: true; already?: true; error?: string; orderId?: string } };
async function send(id: string, guest: Guest, extra: Record<string, unknown> = {}, ctx?: unknown): Promise<Answer> {
  const response = await app.request("/api/pager/sent", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": guest.ip ?? "192.0.2.10",
    ...(guest.cookie ? { cookie: `nx_pager=${guest.cookie}` } : {}) },
    body: JSON.stringify({ idempotencyKey: id, tableNumber: "7", customerName: "Mona", items: [{ name: "Latte", quantity: 1 }], ...extra }) }, env, ctx as never);
  return { status: response.status, body: await response.json() as Answer["body"] };
}
const statuses = async (...answers: Array<Promise<Answer>>) => (await Promise.all(answers)).map((answer) => answer.status);
const orders = () => book.query<{ id: string; state: string }>("sent-page", "SELECT id,state FROM order_book WHERE state<>'blocked'");
const stub = () => orderBook(env, "sent-page");
/** Waits until `count` pushes are out and unanswered. */
const out = async (count: number) => { await vi.waitFor(() => expect(queue.length).toBeGreaterThanOrEqual(count), { timeout: 5000 }); };
/** A is out at the push service, then B (a repeat of the same id inside the minute) is out too. */
async function twoTries(id: string, guest: Guest) {
  held = true;
  const a = send(id, guest);
  await out(1);
  const b = send(id, guest);
  await out(2);
  return { a, b, endA: (code: number) => queue[0]!.answer(code), endB: (code: number) => queue[1]!.answer(code) };
}

describe("an order row whose alert never went", () => {
  it("answers 'not sent' and keeps no order when sending breaks after the row is written, and the next tap really rings", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const id = crypto.randomUUID(), guest = newGuest();
    broken = true;
    const first = await send(id, guest);
    expect([first.status, first.body.error, orders(), pushes.length]).toEqual([503, "staff_unavailable", [], 0]);
    broken = false;
    expect([(await send(id, guest)).status, pushes.length, orders()]).toEqual([202, 1, [{ id, state: "waiting" }]]);
  });

  it("rings again, with the contents of this request, a waiting order whose first try died before any push", async () => {
    const id = crypto.randomUUID(), guest = newGuest();
    // the row as a killed Worker leaves it: written, never rung, never removed
    const { deviceKey } = await import("../../workers/phase1-foundation/src/domain/pager-order-guard");
    await stub().guard({ table: "7", device: await deviceKey("sent-page", guest.cookie, ""), orderId: id });
    expect([(await send(id, guest)).status, pushes.length, orders()]).toEqual([202, 1, [{ id, state: "waiting" }]]);
  });

  it("hands the whole order (write and ring) to waitUntil, so a guest who disconnects does not stop it", async () => {
    held = true;
    const later: Array<Promise<unknown>> = [];
    const ctx = { waitUntil: (work: Promise<unknown>) => { later.push(work); }, passThroughOnException: () => {}, props: {} };
    const id = crypto.randomUUID();
    const answer = send(id, newGuest(), {}, ctx);
    await out(1);
    expect(later).toHaveLength(1);
    let ended = false;
    void later[0]!.then(() => { ended = true; });
    await new Promise((done) => setTimeout(done, 20));
    expect(ended).toBe(false);
    queue[0]!.answer(400);
    await later[0];
    expect([(await answer).status, orders()]).toEqual([503, []]);
  });
});

describe("two tries of one order id: every way they can end", () => {
  beforeEach(() => vi.spyOn(console, "warn").mockImplementation(() => undefined));

  it("B accepted while A is out, then A fails: both told sent, one waiting order", async () => {
    const id = crypto.randomUUID(), tries = await twoTries(id, newGuest());
    tries.endB(201);
    expect((await tries.b).status).toBe(202);
    tries.endA(400);
    expect([(await tries.a).status, orders()]).toEqual([202, [{ id, state: "waiting" }]]);
  });

  it("A fails and removes the order, then B is accepted: A told not sent, B told sent, the order is written again, once", async () => {
    const id = crypto.randomUUID(), tries = await twoTries(id, newGuest());
    tries.endA(400);
    expect([(await tries.a).status, orders()]).toEqual([503, []]);
    tries.endB(201);
    expect([(await tries.b).status, orders()]).toEqual([202, [{ id, state: "waiting" }]]);
  });

  it("A accepted, then B fails: A told sent, B told not sent (it cannot know of A), the order stays, and the next tap is told sent", async () => {
    const id = crypto.randomUUID(), guest = newGuest(), tries = await twoTries(id, guest);
    tries.endA(201);
    expect((await tries.a).status).toBe(202);
    tries.endB(400);
    expect([(await tries.b).status, orders()]).toEqual([503, [{ id, state: "waiting" }]]);
    held = false;
    expect([(await send(id, guest)).status, orders()]).toEqual([202, [{ id, state: "waiting" }]]);
  });

  it("B fails while A is out, then A is accepted: B told not sent, A told sent, one waiting order", async () => {
    const id = crypto.randomUUID(), tries = await twoTries(id, newGuest());
    tries.endB(400);
    expect((await tries.b).status).toBe(503);
    tries.endA(201);
    expect([(await tries.a).status, orders()]).toEqual([202, [{ id, state: "waiting" }]]);
  });

  it("B fails while A is out, then A fails: both told not sent, no order", async () => {
    const id = crypto.randomUUID(), tries = await twoTries(id, newGuest());
    tries.endB(400);
    expect((await tries.b).status).toBe(503);
    tries.endA(400);
    expect([(await tries.a).status, orders()]).toEqual([503, []]);
  });

  it("A fails, then B fails: both told not sent, no order", async () => {
    const id = crypto.randomUUID(), tries = await twoTries(id, newGuest());
    tries.endA(400);
    expect((await tries.a).status).toBe(503);
    tries.endB(400);
    expect([(await tries.b).status, orders()]).toEqual([503, []]);
  });

  it.each([["A", "B"], ["B", "A"]])("both accepted, %s first: both told sent, one order", async (first) => {
    const id = crypto.randomUUID(), tries = await twoTries(id, newGuest());
    if (first === "A") { tries.endA(201); await tries.a; tries.endB(201); } else { tries.endB(201); await tries.b; tries.endA(201); }
    expect([await statuses(tries.a, tries.b), orders()]).toEqual([[202, 202], [{ id, state: "waiting" }]]);
  });

  it("A removed, C writes the order anew while B is out, B accepted, then C fails: B and C told sent, one order", async () => {
    const id = crypto.randomUUID(), guest = newGuest(), tries = await twoTries(id, guest);
    tries.endA(400);
    await tries.a;
    const c = send(id, guest);
    await out(3);
    tries.endB(201);
    expect((await tries.b).status).toBe(202);
    queue[2]!.answer(400);
    expect([(await c).status, orders()]).toEqual([202, [{ id, state: "waiting" }]]);
  });

  it("staff confirm while A is out, then A's push fails: A told sent, the confirmed order stays", async () => {
    held = true;
    const id = crypto.randomUUID(), a = send(id, newGuest());
    await out(1);
    expect(await stub().mark(id, "done", "Omar")).toEqual({ ok: true });
    queue[0]!.answer(400);
    expect([(await a).status, orders()]).toEqual([202, [{ id, state: "done" }]]);
  });

  it("B out when staff confirm, then B fails: B told sent, nothing is changed", async () => {
    const id = crypto.randomUUID(), tries = await twoTries(id, newGuest());
    await stub().mark(id, "done", "Omar");
    tries.endB(400);
    expect([(await tries.b).status, orders()]).toEqual([202, [{ id, state: "done" }]]);
    tries.endA(201);
    expect((await tries.a).status).toBe(202);
  });
});

describe("a repeat's ring and its limits", () => {
  it("lets a guest told 'not sent' send again within the minute, never answering 'too many orders'", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const id = crypto.randomUUID(), guest = newGuest();
    status = () => 400;
    expect((await send(id, guest)).status).toBe(503);
    status = () => 201;
    expect([(await send(id, guest)).status, orders()]).toEqual([202, [{ id, state: "waiting" }]]);
  });

  it("rings one order id at most 7 times, however often and however long it is sent", async () => {
    const id = crypto.randomUUID(), guest = newGuest(), seen = new Set<number>();
    for (let minute = 0; minute < 10; minute += 1) {
      for (let i = 0; i < 20; i += 1) seen.add((await send(id, guest)).status);
      nextMinute();
    }
    expect([pushes.length, orders().length]).toEqual([7, 1]);
    expect([...seen].sort()).toEqual([202, 429]);
  });

  it("keeps the replay limit of 6 a minute on one order id", async () => {
    const id = crypto.randomUUID(), guest = newGuest(), seen: number[] = [];
    for (let i = 0; i < 10; i += 1) seen.push((await send(id, guest)).status);
    expect(seen).toEqual([202, 202, 202, 202, 202, 202, 202, 429, 429, 429]);
    expect(pushes.length).toBe(7);
  });

  it("answers a stranger's copy of a waiting order 429 inside the minute and rings no one, at any time", async () => {
    const id = crypto.randomUUID();
    await send(id, { cookie: crypto.randomUUID(), ip: "192.0.2.20" });
    const stranger = { cookie: crypto.randomUUID(), ip: "203.0.113.9" };
    expect((await send(id, stranger)).status).toBe(429);
    nextMinute();
    expect([(await send(id, stranger)).body, pushes.length]).toEqual([{ accepted: true, orderId: id, already: true }, 1]);
  });

  it.each(["done", "ignore"] as const)("never rings an order again once staff answered it (%s)", async (action) => {
    const id = crypto.randomUUID(), guest = newGuest();
    await send(id, guest);
    await stub().mark(id, action, "Omar");
    expect((await send(id, guest)).status).toBe(202);
    nextMinute();
    expect([(await send(id, guest)).body.already, pushes.length]).toEqual([true, 1]);
  });

  it("never rings a cancelled order again, and names nobody as having confirmed it", async () => {
    const id = crypto.randomUUID(), guest = newGuest();
    await send(id, guest);
    await send(id, guest);
    await stub().cancel(id);
    expect([(await send(id, guest)).status, pushes.length]).toEqual([202, 2]);
    expect(await stub().mark(id, "done", "Omar")).toEqual({ ok: true, already: { by: "", guestCancelled: true } });
  });

  it("keeps a phone whose first answer (and cookie) was lost known by its address, try after try", async () => {
    const id = crypto.randomUUID(), guest = { ip: "192.0.2.30" };
    await send(id, guest);
    const seen: number[] = [];
    for (let i = 0; i < 3; i += 1) seen.push((await send(id, guest)).status);
    nextMinute();
    const later = await app.request("/api/pager/sent", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": guest.ip },
      body: JSON.stringify({ idempotencyKey: id, tableNumber: "7", customerName: "Mona", items: [{ name: "Latte", quantity: 1 }] }) }, env);
    expect([seen, later.status, later.headers.get("set-cookie"), pushes.length]).toEqual([[202, 202, 202], 202, null, 5]);
  });

  it("rings a waiting order again after ordering closed, with the new request's contents, and still refuses a new one", async () => {
    const id = crypto.randomUUID(), guest = newGuest();
    await send(id, guest);
    const { plan } = compileOrderPlan(northsideDemoProfile, { now: new Date(), on: true });
    await env.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='pub'").bind(JSON.stringify({ profile: { orderPlan: plan } })).run();
    await writeOrderStops(env.DB, { pageId: "sent-page", businessId: "sent-business", type: "all", duration: "until_on", now: new Date(), actor: { id: "test", details: {} }, also: [],
      timezone: "Africa/Cairo", offered: ORDER_STOP_TYPES });
    nextMinute();
    const again = await send(id, guest);
    const fresh = await send(crypto.randomUUID(), newGuest());
    expect([again.status, pushes.length, orders().length, fresh.status === 202]).toEqual([202, 2, 1, false]);
  });

  it("keeps on the order the number a later ring brings, so the confirm can stamp what staff were shown", async () => {
    const settings = await app.request(`${page}/loyalty/settings`, { method: "PUT", headers: owner,
      body: JSON.stringify({ enabled: true, stampsNeeded: 5, rewardEn: "A free drink", rewardAr: "مشروب مجاني", cooldownMinutes: 0, cashierDailyCap: 9999, groupStamps: "members" }) }, env);
    expect(settings.status).toBe(200);
    const id = crypto.randomUUID(), guest = newGuest(), claim = () => book.query<{ last3: string | null }>("sent-page", "SELECT claim_last3 AS last3 FROM order_book");
    await send(id, guest);
    expect(await claim()).toEqual([{ last3: null }]);
    await send(id, guest, { phone: "01012345678" });
    expect(await claim()).toEqual([{ last3: "678" }]);
    nextMinute();
    await send(id, guest);   // a later ring without a number takes nothing away
    expect(await claim()).toEqual([{ last3: "678" }]);
  });

  it("shows the order's own time on a later ring of it", async () => {
    const real = await import("../../workers/phase1-foundation/src/domain/pager-push");
    const format = (at?: number) => JSON.parse(new TextDecoder().decode(real.formatPagerPayload({ tableNumber: "7", items: [], ...(at ? { at } : {}) }))) as { at: number };
    expect(format(1234).at).toBe(1234);
    expect(format().at).toBeGreaterThan(1_700_000_000_000);
  });
});

describe("Ignore on an order already confirmed (proof F)", () => {
  it("changes nothing and answers who confirmed it, as a second Confirm does", async () => {
    const id = crypto.randomUUID();
    await send(id, newGuest());
    await stub().mark(id, "done", "Omar");
    const answer = { ok: true, already: { by: "Omar", guestCancelled: false } };
    expect(await stub().mark(id, "ignore")).toEqual(answer);
    expect(await stub().mark(id, "done", "Sara")).toEqual(answer);
    expect([await stub().state(id), orders()]).toEqual(["confirmed", [{ id, state: "done" }]]);
    const route = await app.request(`${page}/pager/orders/${id}`, { method: "POST", headers: owner, body: JSON.stringify({ action: "ignore" }) }, env);
    expect([route.status, await route.json()]).toEqual([200, { already: { by: "Omar", guestCancelled: false } }]);
  });

  it("still ignores a waiting order, and an ignored one again", async () => {
    const id = crypto.randomUUID();
    await send(id, newGuest());
    expect([await stub().mark(id, "ignore"), await stub().mark(id, "ignore"), await stub().state(id)]).toEqual([{ ok: true }, { ok: true }, "ignored"]);
  });
});

describe("a phone that is gone (404/410)", () => {
  beforeEach(() => vi.spyOn(console, "warn").mockImplementation(() => undefined));
  const phone = (url: string) => url.split("-").pop();

  it.each([404, 410])("below tier 4 rings the next phone at once (%i), and the next order goes straight to it", async (code) => {
    await env.DB.prepare("UPDATE businesses SET plan_tier='T3'").run();
    await addPhone("s2", "z");
    status = (url) => phone(url) === "s1" ? code : 201;
    expect([(await send(crypto.randomUUID(), newGuest())).status, pushes.map((push) => phone(push.url))]).toEqual([202, ["s1", "s2"]]);
    pushes.length = 0;
    expect([(await send(crypto.randomUUID(), newGuest(), { tableNumber: "8" })).status, pushes.map((push) => phone(push.url))]).toEqual([202, ["s2"]]);
  });

  it("at tier 4 drops the kept phone list, so the next order reads it again", async () => {
    await addPhone("s2");
    status = (url) => phone(url) === "s1" ? 410 : 201;
    await send(crypto.randomUUID(), newGuest());
    await env.DB.prepare("INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at) VALUES ('s3','sent-page','https://push.example.test/x-s3',?,?,'now','now')").bind(...keys).run();
    pushes.length = 0;
    await send(crypto.randomUUID(), newGuest(), { tableNumber: "8" });
    expect(pushes.map((push) => phone(push.url)).sort()).toEqual(["s2", "s3"]);
  });

  it("keeps an order one phone took when the gone phone's row cannot be removed", async () => {
    await addPhone("s2");
    status = (url) => phone(url) === "s1" ? 410 : 201;
    const DB = env.DB;
    env = { ...env, DB: new Proxy(DB, { get: (target, name) => name === "prepare"
      ? (query: string) => { if (query.startsWith("DELETE FROM pager_push_subscriptions")) throw new Error("D1_ERROR"); return target.prepare(query); }
      : Reflect.get(target, name) as unknown }) };
    expect([(await send(crypto.randomUUID(), newGuest())).status, orders().length]).toEqual([202, 1]);
  });
});

describe("the alert's lifetime and its one log line", () => {
  const message = { tableNumber: "4", items: [{ name: "Tea", quantity: 1 }] };
  const ring = (kind?: "test" | "cancel") => sendPager(env.DB, "sent-page", { ...message, ...(kind ? { kind } : {}) }, vapid);

  it("keeps order alerts and cancel notices 30 minutes at the push service, the test ring 5", async () => {
    await ring(); await ring("cancel"); await ring("test");
    expect(pushes.map((push) => push.ttl)).toEqual(["1800", "1800", "300"]);
  });

  it("logs nothing for an accepted alert, also one accepted on its second try", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await ring();
    let calls = 0;
    status = () => calls++ ? 201 : 503;
    await ring();
    expect(warn).not.toHaveBeenCalled();
  });

  it("logs one line for a refused alert: push service host, status, whose phone, and no endpoint or content", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    status = () => 403;
    await ring();
    status = () => 503;
    await ring();
    expect(warn.mock.calls).toEqual([["pager_push_failed", "push.example.test", 403, "owner"], ["pager_push_failed", "push.example.test", 503, "owner"]]);
  });
});

describe("the waiter's scan of an order code", () => {
  let cookie: string;
  const scan = async (id: string) => {
    const response = await app.request(`${page}/counter/orders/scan`, { method: "POST", headers: { ...owner, cookie: `nextap_counter=${cookie}` },
      body: JSON.stringify({ orderId: id, tableNumber: "7", orderedAt: Date.now(), items: [{ name: "Latte", quantity: 1 }] }) }, env);
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
  beforeEach(async () => {
    const call = (path: string, body: unknown) => app.request(page + path, { method: "POST", headers: owner, body: JSON.stringify(body) }, env);
    await call("/loyalty/cashiers", { name: "Omar", role: "manager", pin: "9876" });
    const locked = await call("/loyalty/counter-phones", { label: "Front counter" });
    cookie = /nextap_counter=([^;]+)/.exec(locked.headers.get("set-cookie") ?? "")![1]!;
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("keeps no order when no phone takes it, or sending breaks, and a second scan then sends it", async () => {
    const id = crypto.randomUUID();
    status = () => 400;
    expect([(await scan(id)).status, orders()]).toEqual([503, []]);
    broken = true; pagerPublicKeyCacheBust();
    expect([(await scan(id)).status, orders()]).toEqual([503, []]);
    broken = false; status = () => 201;
    expect([(await scan(id)).status, orders()]).toEqual([201, [{ id, state: "waiting" }]]);
  });

  it("rings a waiting order again, and not once it is confirmed", async () => {
    const id = crypto.randomUUID();
    await send(id, newGuest());
    expect([(await scan(id)).body, pushes.length]).toEqual([{ sent: true }, 2]);
    await stub().mark(id, "done", "Omar");
    expect([(await scan(id)).body, pushes.length]).toEqual([{ already: true }, 2]);
  });

  it("scan fails while the guest's own try is out, guest accepted: one order; scan told not sent", async () => {
    held = true;
    const id = crypto.randomUUID(), a = send(id, newGuest());
    await out(1);
    const b = scan(id);
    await out(2);
    queue[1]!.answer(400);
    expect((await b).status).toBe(503);
    queue[0]!.answer(201);
    expect([(await a).status, orders()]).toEqual([202, [{ id, state: "waiting" }]]);
  });

  it("scan accepted while the guest's own try is out, then that fails: both told sent, one order", async () => {
    held = true;
    const id = crypto.randomUUID(), a = send(id, newGuest());
    await out(1);
    const b = scan(id);
    await out(2);
    queue[1]!.answer(201);
    expect((await b).status).toBe(201);
    queue[0]!.answer(400);
    expect([(await a).status, orders()]).toEqual([202, [{ id, state: "waiting" }]]);
  });

  it("scan accepted after the guest's own try failed and removed the order: the scanned order is written again", async () => {
    held = true;
    const id = crypto.randomUUID(), guest = newGuest(), a = send(id, guest);
    await out(1);
    const b = scan(id);
    await out(2);
    queue[0]!.answer(400);
    expect((await a).status).toBe(503);
    queue[1]!.answer(201);
    expect([(await b).status, orders()]).toEqual([201, [{ id, state: "waiting" }]]);
  });

  it("guest taps while the waiter's scan is out: the tap rings itself, and neither is told sent when both fail", async () => {
    held = true;
    const id = crypto.randomUUID(), a = scan(id);
    await out(1);
    const b = send(id, newGuest());
    await out(2);
    queue[1]!.answer(400);
    expect((await b).status).toBe(503);
    queue[0]!.answer(400);
    expect([(await a).status, orders()]).toEqual([503, []]);
  });

  it("guest taps again within the minute after the waiter's scan: rings the one order again, never 'too many orders'", async () => {
    const id = crypto.randomUUID(), guest = newGuest();
    status = () => 400;
    expect((await send(id, guest)).status).toBe(503);
    status = () => 201;
    await scan(id);
    expect([(await send(id, guest)).status, pushes.length, orders()]).toEqual([202, 3, [{ id, state: "waiting" }]]);
  });
});
