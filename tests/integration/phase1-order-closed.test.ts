// Covers ordering times on the guest order route (routes/pager.ts, domain/order-closed.ts) with a fixed clock: refused when
// the type is closed or stopped, the allowances, old and new guest pages, a retry and a waiter's scan while closed, and the
// D1 cost. Excludes the rule itself (tests/unit/site-order-rule.test.ts) and compiling the plan (tests/unit/order-times.test.ts).
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { clearOrderStops, ORDER_STOP_TYPES, writeOrderStops, type OrderStopType } from "../../workers/phase1-foundation/src/domain/order-stops";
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

describe("ordering times on the guest order route", () => {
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
    book = fakeOrderBook(raw);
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

  it("takes a table order in hours and for 5 minutes after closing, then refuses it with the next opening", async () => {
    await publish();
    expect((await order()).status).toBe(202);
    at(cairo("2027-01-12T23:04"));
    expect((await order()).status).toBe(202);
    const before = rows(), rung = pushes.mock.calls.length;
    at(cairo("2027-01-12T23:05"));
    const refused = await order();
    expect(refused.status).toBe(429);
    expect(refused.body).toEqual({ error: "order_limit", closed: 1, reason: "hours", opensAt: cairo("2027-01-13T09:00"),
      message: "Table orders open tomorrow at 9:00 AM. Your cart is kept." });
    expect([rows(), pushes.mock.calls.length]).toEqual([before, rung]);
    // a new page asks for its own language; an old page gets the page's
    expect((await order({ query: "?t=1&l=ar" })).body.message).toBe("الطلب داخل المكان يفتح غدًا الساعة 9:00 ص. طلبك محفوظ في السلة.");
    await publish({ extra: { language: "ar" } });
    expect((await order()).body.message).toBe("الطلب داخل المكان يفتح غدًا الساعة 9:00 ص. طلبك محفوظ في السلة.");
    expect((await order({ query: "?t=1&l=en" })).body.message).toBe("Table orders open tomorrow at 9:00 AM. Your cart is kept.");
  });

  it("keeps last night's hours open after midnight", async () => {
    await publish({ hours: week(18 * 60, 2 * 60) });
    at(cairo("2027-01-13T01:00"));
    expect((await order()).status).toBe(202);
    at(cairo("2027-01-13T02:10"));
    expect((await order()).body).toMatchObject({ reason: "hours", opensAt: cairo("2027-01-13T18:00"), message: "Table orders open at 6:00 PM. Your cart is kept." });
  });

  it("gives the opening on the clock after Egypt moves to daylight saving", async () => {
    await publish();
    // Friday 30 April 2027 starts at 01:00: nine hours from 23:30 the night before is 09:00 summer time.
    at(cairo("2027-04-29T23:30"));
    expect((await order()).body).toMatchObject({ reason: "hours", opensAt: cairo("2027-04-30T09:00", "+03:00") });
    at(cairo("2027-04-30T09:00", "+03:00"));
    expect((await order()).status).toBe(202);
  });

  it("never refuses an old page's delivery or pickup, and refuses a new page's by their own type", async () => {
    await publish();
    at(cairo("2027-01-12T23:30"));
    expect((await order({ mode: "delivery" })).status).toBe(202);
    expect((await order({ mode: "pickup" })).status).toBe(202);
    const delivery = await order({ mode: "delivery", query: "?t=1&l=en" });
    expect([delivery.status, delivery.body.reason, delivery.body.message]).toEqual([429, "hours", "Your order did not reach the shop. Delivery opens tomorrow at 9:00 AM. Your cart is kept."]);

    await publish({ times: { delivery: { kind: "always" } } });
    expect((await order({ mode: "delivery", query: "?t=1&l=en" })).status).toBe(202);
    expect((await order()).status).toBe(429);
  });

  it("judges pickup by its pickup time only, and takes a booking with no time", async () => {
    await publish();
    at(cairo("2027-01-12T23:30"));   // closed now, pickup tomorrow in hours
    expect((await order({ mode: "pickup", query: "?t=1&l=en&at=2027-01-13T12:00" })).status).toBe(202);
    expect((await order({ mode: "pickup", query: "?t=1&l=en" })).status).toBe(202);
    at(noon);   // open now, pickup after closing
    const late = await order({ mode: "pickup", query: "?t=1&l=en&at=2027-01-12T23%3A30" });
    expect(late.status).toBe(429);
    expect(late.body).toEqual({ error: "order_limit", closed: 1, reason: "pickup", opensAt: null, message: "Your order did not reach the shop. Pickup is closed at that time. Choose another time." });
    expect((await order({ mode: "pickup", query: "?t=1&l=ar&at=2027-01-12T23:30" })).body.message).toBe("طلبك لم يصل إلى المحل. الاستلام مغلق في هذا الوقت. اختر وقتًا آخر.");
    // anything that is not a time is no time
    for (const bad of ["tonight", "2027-02-30T03:00", "2027-01-12T24:00", "2027-01-12T23:30Z", "2027-01-12"]) {
      expect((await order({ mode: "pickup", query: `?t=1&l=en&at=${bad}` })).status, bad).toBe(202);
    }
  });

  it("calls a booking page's pickup a booking, as its cart does", async () => {
    await publish({ extra: { presentation: { preset: { id: "salon" } } } });
    at(noon);
    const late = (l: string) => order({ mode: "pickup", query: `?t=1&l=${l}&at=2027-01-12T23:30` });
    expect((await late("en")).body.message).toBe("Your order did not reach the shop. Booking is closed at that time. Choose another time.");
    expect((await late("ar")).body.message).toBe("طلبك لم يصل إلى المحل. الحجز مغلق في هذا الوقت. اختر وقتًا آخر.");
    await stop("pickup");
    at(noon + 120_000);
    expect((await late("en")).body.message).toBe("Your order did not reach the shop. Booking is paused for now");
  });

  it("answers a retry of an accepted order after closing, and after a stop, with its first answer", async () => {
    await publish();
    const first = await order();
    const sentBefore = pushes.mock.calls.length;
    at(cairo("2027-01-12T23:30"));
    const retry = await order({ key: first.key });
    expect([retry.status, retry.body]).toEqual([202, { accepted: true, orderId: first.key, already: true }]);
    await stop("all");
    expect((await order({ key: first.key })).status).toBe(202);
    expect(pushes.mock.calls.length).toBe(sentBefore);
  });

  it("refuses while stopped on a page no time closes, and takes orders again once turned on", async () => {
    await publish({ times: { onsite: { kind: "always" }, delivery: { kind: "always" }, pickup: { kind: "always" } } });
    at(cairo("2027-01-12T03:00"));
    expect((await order()).status).toBe(202);
    at(noon);
    await stop("dine_in", "30_minutes");
    const table = await order();   // a table order meets a stop at once
    expect(table.body).toEqual({ error: "order_limit", closed: 1, reason: "stopped", opensAt: noon + 30 * 60_000, message: "Table orders are paused until 12:30 PM" });
    expect((await order({ mode: "delivery", query: "?t=1&l=en" })).status).toBe(202);   // another type
    at(noon + 30 * 60_000);
    expect((await order()).status).toBe(202);
    await stop("all");
    expect((await order({ query: "?t=1&l=ar" })).body).toMatchObject({ reason: "stopped", opensAt: null, message: "الطلب داخل المكان متوقف مؤقتًا" });
    await clearOrderStops(raw, stopInput("all"));
    expect((await order()).status).toBe(202);
  });

  it("takes a delivery or pickup begun just before a stop, for 2 minutes", async () => {
    await publish();
    await stop("all");
    at(noon + 119_000);
    expect((await order({ mode: "delivery", query: "?t=1&l=en" })).status).toBe(202);
    expect((await order({ mode: "pickup", query: "?t=1&l=en&at=2027-01-12T13:00" })).status).toBe(202);
    at(noon + 120_000);
    expect((await order({ mode: "delivery", query: "?t=1&l=en" })).body).toMatchObject({ reason: "stopped", message: "Your order did not reach the shop. Delivery is paused for now" });
    expect((await order({ mode: "pickup", query: "?t=1&l=en&at=2027-01-12T13:00" })).body).toMatchObject({ reason: "stopped", opensAt: null });
  });

  it("takes a delivery or pickup begun just before a publish that shortened the times, for 2 minutes", async () => {
    at(cairo("2027-01-12T23:30"));
    await publish({ at: Date.now() });
    expect((await order({ mode: "delivery", query: "?t=1&l=en" })).status).toBe(202);
    expect((await order({ mode: "pickup", query: "?t=1&l=en&at=2027-01-12T23:40" })).status).toBe(202);
    expect((await order()).status).toBe(429);
    at(Date.now() + 120_000);
    expect((await order({ mode: "delivery", query: "?t=1&l=en" })).status).toBe(429);
    expect((await order({ mode: "pickup", query: "?t=1&l=en&at=2027-01-12T23:40" })).status).toBe(429);
  });

  it("accepts with a stop on an old publication, and at any time for a cafe with no hours", async () => {
    await stop("all");
    at(cairo("2027-01-12T03:00"));
    expect((await order()).status).toBe(202);   // no plan: published before order times
    expect((await order({ mode: "delivery", query: "?t=1&l=en" })).status).toBe(202);
    await clearOrderStops(raw, stopInput("all"));
    await publish({ hours: null });
    expect((await order()).status).toBe(202);
    expect((await order({ mode: "pickup", query: "?t=1&l=en&at=2027-01-12T03:00" })).status).toBe(202);
  });

  it("accepts the order when the plan or the stops cannot be read, and logs it once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await stop("all");
    for (const orderPlan of [{ on: 1 }, { on: 1, tz: "Nowhere/City", m: {} }, { on: 1, tz: "Africa/Cairo", m: { dine_in: {} } }, "closed"]) {
      await setSnapshot({ profile: { orderPlan } });
      warn.mockClear();
      expect((await order()).status, JSON.stringify(orderPlan)).toBe(202);
      expect(warn.mock.calls.filter(([name]) => name === "order_times_unreadable"), JSON.stringify(orderPlan)).toHaveLength(1);
    }
    await publish();
    at(cairo("2027-01-12T23:30"));
    // the table's CHECK keeps the text valid JSON, so unreadable here is JSON of another shape
    await raw.prepare("UPDATE page_order_stops SET stops_json='5'").run();
    warn.mockClear();
    expect((await order()).status).toBe(202);
    expect(warn.mock.calls).toEqual([["order_times_unreadable", "TypeError"]]);
  });

  it("never refuses a waiter's scan of a guest's order", async () => {
    await raw.batch([
      raw.prepare("INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('cafe',1,'now')"),
      raw.prepare(`INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','cafe-owner','owner@example.test','owner@example.test','now','now')`),
      raw.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('om','oi','cafe','owner',1,'now','now')"),
      raw.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('cafe',1,1,'now')"),
      raw.prepare("INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES ('branch',1,'now')"),
      raw.prepare("INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES ('branch','profile',1,1,'now')"),
    ]);
    const call = async (path: string, body: unknown, cookie?: string) => app.request(branch + path, { method: "POST",
      headers: { ...owner, ...(cookie ? { cookie: `nextap_counter=${cookie}` } : {}) }, body: JSON.stringify(body) }, env);
    const card = await app.request(branch + "/loyalty/settings", { method: "PUT", headers: owner, body: JSON.stringify({ enabled: true, stampsNeeded: 5,
      rewardEn: "A free drink", rewardAr: "مشروب مجاني", cooldownMinutes: 0, cashierDailyCap: 9999, groupStamps: "members" }) }, env);
    expect(card.status, await card.clone().text()).toBe(200);
    const cashier = (await (await call("/loyalty/cashiers", { name: "Mona", role: "cashier", pin: "1234" })).json() as { id: string }).id;
    await call("/loyalty/cashiers", { name: "Omar", role: "manager", pin: "9876" });
    const phone = await call("/loyalty/counter-phones", { label: "Front counter" });
    expect(phone.status, await phone.clone().text()).toBe(201);
    const cookie = /nextap_counter=([^;]+)/.exec(phone.headers.get("set-cookie") ?? "")![1]!;
    expect((await call("/counter/sign-in", { cashierId: cashier, pin: "1234" }, cookie)).status).toBe(200);

    await publish();
    await stop("all");
    at(cairo("2027-01-12T23:30"));
    const orderId = crypto.randomUUID();
    const scan = await call("/counter/orders/scan", { orderId, tableNumber: "4", items: [{ name: "Latte", quantity: 1 }], orderedAt: Date.now() }, cookie);
    expect(scan.status, await scan.clone().text()).toBe(201);
    // the guest's phone then gets through: it is the same order, already received
    expect((await order({ key: orderId })).body).toEqual({ accepted: true, orderId, already: true });
  });

  it("costs no extra D1 query: the plan and the stops come with the order's own page read", async () => {
    await publish();
    await order();   // warms the push key cache, as a live Worker has it
    const measure = async (input: Sent) => { Object.assign(cost, { calls: 0, read: 0, written: 0 }); const sent = await order(input); return { status: sent.status, ...cost }; };
    const priced = { extra: { items: [{ id: "latte", name: "Latte", quantity: 1 }] } };
    const results = { plain: await measure({}), priced: await measure(priced), stopRow: null as unknown, refused: null as unknown };
    await stop("delivery");
    results.stopRow = await measure({});
    at(cairo("2027-01-12T23:30"));
    // hours later the isolate's 60 s phone list has run out: the same one call reads it with the page, 4 more rows
    results.refused = await measure({});
    if (process.env.COST_REPORT) console.log("COST", JSON.stringify(results));
    expect(results).toEqual({ plain: { status: 202, calls: 1, read: 4, written: 0 }, priced: { status: 202, calls: 1, read: 4, written: 0 },
      stopRow: { status: 202, calls: 1, read: 5, written: 0 }, refused: { status: 429, calls: 1, read: 9, written: 0 } });
  });
});
