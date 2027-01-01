// Covers an order for a later time from the guest's send to "Start making" (routes/pager.ts, domain/order-book-later.ts, order-book-object.ts,
// routes/order-made.ts) with a fixed clock: what is kept, when the page wakes to remind staff, what staff and the guest are told, and that an
// order for now is unchanged. Excludes the rule itself (tests/unit/order-later.test.ts) and the staff's screens.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { ORDER_STOP_TYPES, writeOrderStops, type OrderStopType } from "../../workers/phase1-foundation/src/domain/order-stops";
import { compileOrderPlan } from "../../workers/phase1-foundation/src/domain/order-times";
import { pagerPublicKeyCacheBust } from "../../workers/phase1-foundation/src/domain/pager-push";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { fakeOrderBook, type FakeOrderBook } from "../fixtures/order-book-object-fake";
import { forgetOrderPages } from "../../workers/phase1-foundation/src/domain/order-page-memory";

const migrations = resolve("infra/cloudflare/d1/migrations");
const branch = "/owner/businesses/cafe/pages/branch";
const owner = { "content-type": "application/json", "x-local-test-owner": "cafe-owner", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "1", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const week = (start: number, end: number) => [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: start, endMinute: end, allDay: false }));
/** A time on the café's clock in Cairo, which is UTC+2 in January. */
const cairo = (time: string, offset = "+02:00") => Date.parse(`${time}:00${offset}`);
const noon = cairo("2027-01-12T12:00");

type Sent = { mode?: "delivery" | "pickup"; query?: string; key?: string; extra?: Record<string, unknown> };

describe("an order for a later time", () => {
  let miniflare: Miniflare;
  let env: Env;
  let raw: Env["DB"];
  let book: FakeOrderBook;
  let pushes: ReturnType<typeof vi.fn>;
  let count = 0;
  const cost = { calls: 0, read: 0, written: 0 };

  /** The D1 binding with each call counted and its rows read and written added up. */
  function metered(db: Env["DB"]): Env["DB"] {
    const originals = new WeakMap<object, unknown>();
    const add = (meta: { rows_read?: number; rows_written?: number }) => { cost.read += meta.rows_read ?? 0; cost.written += meta.rows_written ?? 0; };
    type Inner = Record<string, (...args: unknown[]) => unknown>;
    const statement = (inner: Inner): unknown => {
      const proxy = new Proxy(inner, { get(target, property) {
        if (property === "bind") return (...args: unknown[]) => statement(target.bind!(...args) as Inner);
        if (property === "all" || property === "run") return async () => { const result = await target[property]!() as { meta: never }; cost.calls += 1; add(result.meta); return result; };
        if (property === "first") return async () => { const result = await target.all!() as { meta: never; results: unknown[] }; cost.calls += 1; add(result.meta); return result.results[0] ?? null; };
        const value = (target as Record<string | symbol, unknown>)[property];
        return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      } });
      originals.set(proxy, inner);
      return proxy;
    };
    return new Proxy(db, { get(target, property) {
      if (property === "prepare") return (sql: string) => statement(target.prepare(sql) as never);
      if (property === "batch") return async (statements: object[]) => {
        const results = await target.batch(statements.map((one) => originals.get(one) ?? one) as never);
        cost.calls += 1; for (const result of results) add(result.meta as never); return results; };
      const value = (target as unknown as Record<string | symbol, unknown>)[property];
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    } }) as Env["DB"];
  }

  beforeEach(async () => {
    forgetOrderPages();   // every test opens a new database with the same slugs and publication ids
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-order-closed" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    raw = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await raw.prepare(statement).run();
      }
    }
    const allow = { limit: async () => ({ success: true }) };
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", DB: metered(raw),
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
      VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", VAPID_SUBJECT: "mailto:pager@example.test",
      PAGER_IP_LIMITER: allow, PAGER_PAGE_LIMITER: allow, PAGER_DEDUPE_LIMITER: allow, PAGER_PHONE_LIMITER: allow,
      PAGER_ORDER_IP_LIMITER: allow, PAGER_ORDER_PAGE_LIMITER: allow };
    // The page's order book is the real Durable Object class, as in production, so it costs no D1 query.
    book = fakeOrderBook(raw, { VAPID_PUBLIC_KEY: env.VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY: env.VAPID_PRIVATE_KEY, VAPID_SUBJECT: env.VAPID_SUBJECT });
    env.ORDER_BOOK = book.namespace as unknown as NonNullable<Env["ORDER_BOOK"]>;
    await raw.batch([
      raw.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('cafe','Cafe','T3',1,'now','now')"),
      raw.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('main','cafe','Main','main','main','now','now')"),
      raw.prepare("INSERT INTO business_pages (id,business_id,parent_page_id,title,slug,page_kind,created_at,updated_at) VALUES ('branch','cafe','main','Branch','branch','branch','now','now')"),
      raw.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
        VALUES ('pub','branch','cafe',1,'{}','{}','cafe.html','${"a".repeat(64)}',0,'now','now')`),
      raw.prepare("UPDATE business_pages SET published_publication_id='pub' WHERE id='branch'"),
      raw.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('branch','branch','canonical','now')"),
      raw.prepare(`INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at)
        VALUES ('s1','branch','https://push.example.test/s1','BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4','BTBZMqHH6r4Tts7J_aSIgg','now','now')`),
    ]);
    pushes = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", pushes);
    pagerPublicKeyCacheBust();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(noon);
    count = 0;
  });

  afterEach(async () => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); await miniflare?.dispose(); });

  const setSnapshot = (snapshot: unknown) => {
    forgetOrderPages();   // written in place, which no publish does
    return raw.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='pub'")
      .bind(typeof snapshot === "string" ? snapshot : JSON.stringify(snapshot)).run();
  };
  /** Publishes the plan the real compile step makes of these hours. */
  async function publish(options: { hours?: ReturnType<typeof week> | null; at?: number; times?: unknown; extra?: Record<string, unknown> } = {}) {
    const hours = options.hours === undefined ? week(540, 1380) : options.hours;
    const profile = { ...northsideDemoProfile, openingWeek: undefined, openingExceptions: undefined, ...(hours ? { openingWeek: { timezone: "Africa/Cairo", intervals: hours } } : {}), ...(options.times ? { orderTimes: options.times } : {}) };
    const { plan } = compileOrderPlan(profile as unknown as typeof northsideDemoProfile, { now: new Date(options.at ?? cairo("2027-01-01T12:00")) });
    await setSnapshot({ profile: { orderPlan: plan, ...options.extra } });
  }
  const stopInput = (type: OrderStopType | "all") => ({ businessId: "cafe", pageId: "branch", type, now: new Date(), actor: { id: "test", details: {} }, also: [] });
  const stop = (type: OrderStopType | "all", duration: "30_minutes" | "until_on" = "until_on") => writeOrderStops(raw, { ...stopInput(type), duration, timezone: "Africa/Cairo", offered: ORDER_STOP_TYPES });

  /** A new guest phone's order: a table order, or a delivery or pickup one; `query` is what a new page adds to the address. */
  async function order(input: Sent = {}) {
    count += 1;
    const key = input.key ?? crypto.randomUUID();
    const body = { idempotencyKey: key, customerName: "Sara", items: [{ name: "Latte", quantity: 1 }],
      ...(input.mode ? { mode: input.mode, phone: `0101${String(1_000_000 + count)}` } : { tableNumber: String(count) }), ...input.extra };
    const response = await app.request(`/api/pager/branch${input.query ?? ""}`, { method: "POST", body: JSON.stringify(body),
      headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", cookie: `nx_pager=${crypto.randomUUID()}` } }, env);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: response.status, body: await response.json() as Record<string, any>, key };
  }
  const at = (ms: number) => vi.setSystemTime(ms);
  const rows = () => (book.objects.size ? book.query<{ n: number }>("branch", "SELECT COUNT(*) AS n FROM order_book")[0]!.n : 0);

  const later = (wall: string, more: Sent = {}) => order({ mode: "delivery", query: "?t=1&l=en&c=1", ...more, extra: { at: wall, ...more.extra } });
  const row = (id: string) => book.query<Record<string, number | string | null>>("branch", "SELECT * FROM order_book WHERE id=?", id)[0]!;
  const alarm = () => book.alarms.get("branch");
  const wake = async () => { const at = alarm()!; vi.setSystemTime(at); await book.objects.get("branch")!.alarm(); await new Promise((done) => setTimeout(done, 20)); return at; };
  const staff = async (path: string, body?: unknown) => {
    const response = await app.request(`${branch}/pager/orders/${path}`, { method: body ? "POST" : "GET", headers: owner, ...(body ? { body: JSON.stringify(body) } : {}) }, env);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: response.status, body: await response.json().catch(() => null) as Record<string, any> };
  };
  const grants = () => raw.batch([
    "INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('cafe',1,'now')",
    "INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('own','https://owner.cloudflareaccess.com','cafe-owner','owner@example.test','owner@example.test','now','now')",
    "INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('m','own','cafe','owner',1,'now','now')",
    "INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('cafe',1,1,'now')",
    "INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES ('branch',1,'now')",
    "INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES ('branch','profile',1,1,'now')",
  ].map((sql) => raw.prepare(sql)));

  it("is kept with its times, wakes the page to remind staff, and again until someone starts", async () => {
    await publish(); await grants();
    const sent = await later("2027-01-12T20:00");
    expect(sent.status).toBe(202);
    const id = sent.body.orderId as string, due = cairo("2027-01-12T20:00"), start = cairo("2027-01-12T19:30");   // 15 to make, 15 on the way
    expect(sent.body.due).toBe(due);
    expect(row(id)).toMatchObject({ due_at: due, start_at: start, remind_at: start, started_at: null });
    expect(alarm()).toBe(start);
    // confirmed early: booked, with no countdown
    at(noon + 60_000);
    expect((await staff(id, { action: "done" })).status).toBe(204);
    const device = String(row(id).device_key), view = () => book.namespace.get("branch").guestView("branch", id, device);
    expect(await view()).toMatchObject({ state: "confirmed", due, booked: true });
    expect(await view()).not.toHaveProperty("made");
    expect((await staff("later")).body).toMatchObject({ now: noon + 60_000, orders: [{ id, due, start, kind: "delivery", who: { name: "Sara" } }] });
    // time to start: one push, and the next reminder five minutes later
    pushes.mockClear();
    expect(await wake()).toBe(start);
    await vi.waitFor(() => expect(pushes).toHaveBeenCalledTimes(1));
    expect((await staff("later")).body.orders[0]).toMatchObject({ id, remind: true });
    expect(await wake()).toBe(start + 5 * 60_000);
    await vi.waitFor(() => expect(pushes).toHaveBeenCalledTimes(2));
    // started: the countdown runs from here, and nothing reminds any more
    at(start + 6 * 60_000);
    expect((await staff(id, { action: "start" })).body).toEqual({ started: true });
    expect((await staff(id, { action: "start" })).body).toEqual({ started: true, already: true });
    at(start + 8 * 60_000);
    const started = await view();
    expect(started).toMatchObject({ state: "confirmed", due, made: 2 * 60_000 });
    expect(started).not.toHaveProperty("booked");
    // still on the list, as being made, so every phone shows it in Making
    expect((await staff("later")).body.orders).toMatchObject([{ id, started: start + 6 * 60_000 }]);
    expect((await staff("later")).body.orders[0]).not.toHaveProperty("remind");
    pushes.mockClear();
    await wake();
    expect(pushes).not.toHaveBeenCalled();
  });

  it("brings a staff app every order still to confirm as it opens, days ahead too, and only counts the confirmed ones after a day", async () => {
    await publish(); await grants();
    const id = (await later("2027-01-15T20:00")).body.orderId as string;
    const opened = () => book.namespace.get("branch").booked("branch", noon + 60_000, true);
    expect(await opened()).toMatchObject({ orders: [{ id, state: "waiting" }] });
    expect(await opened()).not.toHaveProperty("more");
    at(noon + 60_000);
    expect((await staff(id, { action: "done" })).status).toBe(204);
    expect(await opened()).toMatchObject({ orders: [], more: 1 });
  });

  it("runs the nightly work at its own time, not with a reminder, and keeps the order until two days after it was due", async () => {
    await publish(); await grants();
    const plain = await order(), sent = await later("2027-01-15T20:00", { mode: "pickup" });
    const id = sent.body.orderId as string;
    const nights: string[] = [];
    for (let turn = 0; turn < 40 && alarm(); turn += 1) {
      const stamp = await wake(), left = book.query<{ id: string }>("branch", "SELECT id FROM order_book").map((one) => one.id);
      nights.push(new Date(stamp).toISOString().slice(0, 16));
      if (stamp < cairo("2027-01-17T20:00")) expect(left, nights.at(-1)).toContain(id);
      if (stamp > cairo("2027-01-15T12:00")) expect(left).not.toContain(plain.body.orderId);
    }
    // the first alarm is that night's run; the reminder is 20:00 less 15 minutes, on the 15th
    expect(nights[0]! < "2027-01-13T06").toBe(true);
    expect(nights).toContain("2027-01-15T17:45");
    // from 19:45 to half an hour past 20:00, then no more
    expect(nights.filter((time) => time.startsWith("2027-01-15T1"))).toHaveLength(10);
    expect(alarm() === undefined || book.query("branch", "SELECT 1 FROM order_book").length === 0).toBe(true);
    // ready can still be pressed days after the order came
  });

  it("goes straight to the kitchen when it is confirmed at or after its start", async () => {
    await publish(); await grants();
    const sent = await later("2027-01-12T12:20"), id = sent.body.orderId as string;
    expect(row(id).start_at).toBe(cairo("2027-01-12T11:50"));
    at(noon + 30_000);
    expect((await staff(id, { action: "done" })).status).toBe(204);
    expect(row(id).started_at).toBe(noon + 30_000);
  });

  it("can be readied and cancelled days after it came, and is never reminded of once cancelled", async () => {
    await publish(); await grants();
    const first = (await later("2027-01-15T20:00")).body.orderId as string, second = (await later("2027-01-15T21:00")).body.orderId as string;
    for (const id of [first, second]) await staff(id, { action: "done" });
    at(cairo("2027-01-15T19:31"));
    expect((await staff(`${second}/cancel`, {})).body).toMatchObject({ cancelled: true });
    expect((await staff(first, { action: "ready" })).body).toMatchObject({ ready: true });
    expect((await staff("later")).body.orders).toMatchObject([{ id: first, readyAt: Date.now() }]);
    expect(await book.namespace.get("branch").marks("branch", Date.now() - 3_600_000)).toMatchObject({ ready: [first] });
  });

  it("refuses a time outside the hours, a stopped type and what the owner turned off, and writes nothing", async () => {
    await publish();
    expect((await later("2027-01-13T03:00")).body).toMatchObject({ error: "order_limit", closed: 1, message: "Delivery is closed at that time. Choose another time." });
    expect((await later("2027-01-25T20:00")).body.why).toBe("far");
    await publish({ extra: { orderRemote: { via: "app", days: 0, trip: 15 } } });
    expect((await later("2027-01-12T20:00", { query: "?t=1&l=ar" })).body.message).toBe("التوصيل لوقت لاحق غير متاح الآن. اختر في أقرب وقت.");
    await publish(); await stop("delivery");
    expect((await later("2027-01-12T20:00")).body.why).toBe("stopped");
    expect((await order({ extra: { at: "2027-01-12T20:00" } })).status).toBe(400);
    expect(rows()).toBe(0);
  });

  it("is taken while the café is closed, and reminds as it opens", async () => {
    await publish({ hours: week(540, 1380) });
    at(cairo("2027-01-12T23:30"));
    expect((await order({ mode: "delivery", query: "?t=1&l=en" })).status).toBe(429);
    const id = (await later("2027-01-13T09:20")).body.orderId as string;
    expect(row(id)).toMatchObject({ start_at: cairo("2027-01-13T08:50"), remind_at: cairo("2027-01-13T09:00") });
  });

  it("judges a pickup for as soon as possible by this moment, as a delivery is, and one for a later time by that time", async () => {
    await publish();
    at(cairo("2027-01-12T23:30"));
    const soon = await order({ mode: "pickup", query: "?t=1&l=en&c=1" });
    expect([soon.status, soon.body.closed]).toEqual([429, 1]);
    expect((await later("2027-01-13T10:00", { mode: "pickup" })).status).toBe(202);
    at(noon);
    expect((await order({ mode: "pickup", query: "?t=1&l=en&c=1" })).status).toBe(202);
  });

  it("tells the guest when staff will start, and is off the list and the alarm once the guest cancels it", async () => {
    await publish(); await grants();
    const cookie = `nx_pager=${crypto.randomUUID()}`, headers = { "content-type": "application/json", "cf-connecting-ip": "192.0.2.11", cookie };
    const post = async (path: string, body: unknown) => (await app.request(`/api/pager/branch${path}`, { method: "POST", headers, body: JSON.stringify(body) }, env)).json() as Promise<Record<string, unknown>>;
    const id = crypto.randomUUID(), due = cairo("2027-01-12T20:00");
    await post("?t=1&l=en&c=1", { idempotencyKey: id, customerName: "Sara", mode: "pickup", phone: "01019999999", items: [{ name: "Latte", quantity: 1 }], at: "2027-01-12T20:00" });
    await staff(id, { action: "done" });
    expect(await post("/status", { orderId: id })).toMatchObject({ state: "confirmed", due, booked: true, start: due - 15 * 60_000 });
    expect(await post("/cancel", { orderId: id })).toMatchObject({ state: "cancelled" });
    expect((await staff("later")).body.orders).toEqual([]);
    expect((await staff(id, { action: "start" })).status).toBe(409);
    pushes.mockClear();
    at(due - 15 * 60_000);
    await book.objects.get("branch")!.alarm();
    expect(pushes).not.toHaveBeenCalled();
  });

  it("costs an order for now nothing more", async () => {
    await publish();
    await order(); const before = book.written.rowsWritten;
    const now = (await order({ mode: "delivery", query: "?t=1&l=en" })).body.orderId as string;
    expect(row(now)).toMatchObject({ due_at: null, start_at: null, remind_at: null });
    expect(book.written.rowsWritten - before).toBe(1);
    expect(book.query("branch", "SELECT 1 FROM order_book_meta WHERE name='full_run_at'")).toEqual([]);
  });
});
