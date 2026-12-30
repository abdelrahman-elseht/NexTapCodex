// Covers the order plan through the Worker: every publish, whoever makes it, and every page refresh after a deploy compile the
// opening hours into it, the order route then refuses a closed page's orders, and the page data carries the snapshot's plan
// without its publish time. Excludes the compile rules (tests/unit/order-times.test.ts) and the order route's answers
// (phase1-order-closed.test.ts).
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { brotliCompressSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app, { scheduled } from "../../workers/phase1-foundation/src/index";
import { SCHEDULE_CATALOG_CRON } from "../../workers/phase1-foundation/src/cron-schedules";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { siteOrderRule } from "../../workers/phase1-foundation/src/domain/order-rule";
import { pagerPublicKeyCacheBust } from "../../workers/phase1-foundation/src/domain/pager-push";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { fakeOrderBook } from "../fixtures/order-book-object-fake";
import type * as OrderTimes from "../../workers/phase1-foundation/src/domain/order-times";

/** On while a page is published as the code before 2026-12-30 did it: no times in the plan of a live page. */
const oldRule = vi.hoisted(() => ({ on: false }));
vi.mock("../../workers/phase1-foundation/src/domain/order-times", async (original) => {
  const real = await original<typeof OrderTimes>();
  return { ...real, compileOrderPlan: (...args: Parameters<typeof real.compileOrderPlan>) => {
    const made = real.compileOrderPlan(...args);
    return oldRule.on ? { ...made, plan: { ...made.plan, m: {} } } : made;
  } };
});

const migrations = resolve("infra/cloudflare/d1/migrations");
const publicFolder = new URL("../../workers/phase1-foundation/public/", import.meta.url);
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0", "x-owner-page-publish-module-revision": "1" };
const admin = "/admin/businesses/nb/pages/np";
const mine = "/owner/businesses/nb/pages/np";
const week = (start: number, end: number) => [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: start, endMinute: end, allDay: false }));
const profile = { ...northsideDemoProfile, wifi: undefined,
  // Overlapping special dates, so the two identical publishes below cover their order too.
  openingExceptions: [{ from: "2099-03-01", to: "2099-03-30", hours: [{ startMinute: 1080, endMinute: 120 }] }, { from: "2099-03-10", to: "2099-03-10", hours: [] }], openingWeek: { timezone: "Africa/Cairo", intervals: week(540, 1380) } };

type Plan = { on: number; tz: string; at?: number; m: Record<string, { w: number[][]; x: unknown[]; own?: 1 }>; o?: [number, number, string] };

describe("ordering times on publish", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-order-times" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'now','now')").run();
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience" };
    await ok("/admin/businesses", "POST", { businessId: "nb", name: "New business", imagePlanTier: "T2" });
    await ok("/admin/businesses/nb/pages", "POST", { pageId: "np", title: "Main", slug: "main", language: "en",
      templateId: "profile-default", initialProfile: profile });
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om','oi','nb','owner',3,'now','now')`),
      DB.prepare("UPDATE business_pages SET business_type_preset_id='restaurant' WHERE id='np'"),
    ]);
    await ok(`${admin}/catalog`, "PUT", { expectedRevision: 1, products: [{ id: "latte", productCode: "latte", title: { en: "Latte", ar: "لاتيه" },
      options: [], priceMinor: 100, visible: true, priceVisible: true }] });
    await ok(`${admin}/catalog/publish`, "POST", { expectedRevision: 2 });
    await ok(`${admin}/publish`, "POST", { expectedDraftRevision: 1, operationId: "staff-1", idempotencyKey: "staff-1" });
  });

  afterEach(async () => { oldRule.on = false; vi.useRealTimers(); vi.unstubAllGlobals(); await miniflare?.dispose(); });

  async function ok(path: string, method: string, body: unknown, headers: Record<string, string> = staff) {
    const response = await app.request(path, { method, headers, body: JSON.stringify(body) }, env);
    expect(response.status, `${path} ${await response.clone().text()}`).toBeLessThan(300);
    return response.json() as Promise<Record<string, unknown>>;
  }
  const revision = async () => (await env.DB.prepare("SELECT draft_revision AS r FROM business_pages WHERE id='np'").first<{ r: number }>())!.r;
  const soldOut = (soldOutNow: boolean, key: string) => ok(`${mine}/catalog/products/latte/sold-out`, "PUT", { soldOut: soldOutNow, idempotencyKey: key }, owner);
  const ownerPublish = async (key: string) => ok(`${mine}/publish`, "POST", { expectedDraftRevision: await revision(), operationId: key, idempotencyKey: key }, owner);
  const saveProfile = async (content: unknown) => ok(`${admin}/sections/profile-view`, "PUT", { content, expectedRevision: await revision() });

  /** The live publication: its snapshot, and the page as a guest gets it. */
  async function live() {
    const row = await env.DB.prepare(`SELECT pub.snapshot_json AS snapshot FROM business_pages p
      JOIN page_publications pub ON pub.id = p.published_publication_id WHERE p.id='np'`).first<{ snapshot: string }>();
    const snapshot = JSON.parse(row!.snapshot) as { profile: { orderPlan: Plan } };
    const html = await (await app.request("/local/live/b/main", {}, env)).text();
    const data = JSON.parse(html.match(/<script type="application\/json" id="nextap-site-data">([\s\S]*?)<\/script>/)![1]!) as
      { settings: { times: Plan }; v: string };
    const { at, ...plan } = snapshot.profile.orderPlan;
    // The order route reads the snapshot and the phone the page: the same plan.
    expect(data.settings.times).toEqual(plan);
    expect(at).toBeGreaterThan(0);
    return { plan: snapshot.profile.orderPlan, times: data.settings.times, version: data.v, html };
  }

  const every = week(540, 1380).map((day) => [day.weekday, 540, 1380]);
  /** A time on the café's clock in Cairo, which is UTC+2 in January. */
  const cairo = (time: string) => Date.parse(`${time}:00+02:00`);
  const staffPublish = async (key: string) => ok(`${admin}/publish`, "POST", { expectedDraftRevision: await revision(), operationId: key, idempotencyKey: key });

  /** What the order route needs beyond publishing: live orders (tier 2 and up), the order book, push keys and limiters. */
  async function takesOrders() {
    const allow = { limit: async () => ({ success: true }) };
    Object.assign(env, { VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
      VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", VAPID_SUBJECT: "mailto:pager@example.test",
      PAGER_IP_LIMITER: allow, PAGER_PAGE_LIMITER: allow, PAGER_DEDUPE_LIMITER: allow, PAGER_PHONE_LIMITER: allow,
      PAGER_ORDER_IP_LIMITER: allow, PAGER_ORDER_PAGE_LIMITER: allow });
    env.ORDER_BOOK = fakeOrderBook(env.DB).namespace as unknown as NonNullable<Env["ORDER_BOOK"]>;
    await env.DB.batch([
      env.DB.prepare("UPDATE businesses SET plan_tier='T3', plan_pro=1 WHERE id='nb'"),
      env.DB.prepare(`INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at)
        VALUES ('s1','np','https://push.example.test/s1','BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4','BTBZMqHH6r4Tts7J_aSIgg','now','now')`),
    ]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 201 })));
    pagerPublicKeyCacheBust();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(cairo("2027-01-12T01:00"));
  }

  let sent = 0;
  async function order(mode: "dine_in" | "pickup" | "delivery", at?: string) {
    sent += 1;
    const body = { idempotencyKey: crypto.randomUUID(), customerName: "Sara", items: [{ name: "Latte", quantity: 1 }],
      ...(mode === "dine_in" ? { tableNumber: String(sent) } : { mode, phone: `0101${1_000_000 + sent}` }), ...(at ? { at } : {}) };
    // c=1: the cashier app confirms; a pickup with no time is wanted as soon as possible.
    const response = await app.request("/api/pager/main?t=1&l=en&c=1", { method: "POST", body: JSON.stringify(body),
      headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10", cookie: `nx_pager=${crypto.randomUUID()}` } }, env);
    return { status: response.status, body: await response.json() as { reason?: string; opensAt?: number } };
  }

  /** Every order for now is refused until the café opens; one booked for an open time goes. */
  async function refusesUntilOpening() {
    vi.setSystemTime(cairo("2027-01-12T02:38"));
    for (const mode of ["dine_in", "pickup", "delivery"] as const) {
      expect(await order(mode), mode).toMatchObject({ status: 429, body: { reason: "hours", opensAt: cairo("2027-01-12T09:00") } });
    }
    expect((await order("delivery", "2027-01-12T12:00")).status).toBe(202);
    expect((await order("pickup", "2027-01-12T12:00")).status).toBe(202);
    // The guest page's cart asks the same rule of the plan it carries: blocked now, with the opening to say.
    expect(siteOrderRule((await live()).times as never, null, "dine_in", Date.now())).toMatchObject({ ok: false, why: "hours", from: cairo("2027-01-12T09:00") });
  }

  it("is on from the first publish, so a page only staff published refuses orders while closed", async () => {
    await takesOrders();
    await staffPublish("staff-again");
    expect((await live()).times.m.dine_in!.w).toEqual(every);
    await refusesUntilOpening();
  });

  it("turns a live page's hours on at the refresh after a deploy, and rewrites only a page whose plan changed", async () => {
    await takesOrders();
    env.ASSETS = { fetch: async (address: string) => new Response(new Uint8Array(await readFile(new URL(`.${new URL(address).pathname}`, publicFolder)))) } as unknown as Env["ASSETS"];
    oldRule.on = true;
    await staffPublish("staff-old");
    const before = await live();
    expect(before.times.m).toEqual({});
    vi.setSystemTime(cairo("2027-01-12T02:00"));
    expect((await order("dine_in")).status).toBe(202); // the fault: closed, yet taken
    oldRule.on = false;   // the deploy

    const refresh = () => ok("/admin/page-refresh", "POST", { firstPageId: "np" }) as Promise<{ run: { refreshed: number; unchanged: number } }>;
    expect((await refresh()).run).toMatchObject({ refreshed: 1, unchanged: 0 });
    const after = await live();
    expect(after.times.m.dine_in!.w).toEqual(every);
    expect(after.plan.m).toEqual(after.times.m);
    expect(after.plan.at).toBe(before.plan.at);
    await refusesUntilOpening();

    await env.DB.prepare("UPDATE page_refresh_runs SET state='done'").run();
    expect((await refresh()).run).toMatchObject({ refreshed: 0, unchanged: 1 });
    expect((await live()).html).toBe(after.html);
  });

  it.each(["a publish by staff", "a page refresh after a deploy"])("keeps the owner's own choice per order type through %s", async (by) => {
    await takesOrders();
    env.ASSETS = { fetch: async (address: string) => new Response(new Uint8Array(await readFile(new URL(`.${new URL(address).pathname}`, publicFolder)))) } as unknown as Env["ASSETS"];
    // dine-in has no stored choice; delivery has its own times (midnight to 03:00); pickup is always on
    await saveProfile({ ...profile, orderTimes: { delivery: { kind: "own", week: week(0, 180) }, pickup: { kind: "always" } } });
    oldRule.on = by.startsWith("a page refresh");
    await staffPublish("staff-choice");
    if (oldRule.on) {
      oldRule.on = false;   // the deploy
      expect((await ok("/admin/page-refresh", "POST", { firstPageId: "np" }) as { run: { refreshed: number } }).run.refreshed).toBe(1);
    }
    const plan = (await live()).plan;
    // always on keeps only the café's closed dates; its own times are kept as written
    expect([plan.m.pickup!.w[0], plan.m.delivery!.own, plan.m.delivery!.w[0]]).toEqual([[0, 0, 1440], 1, [0, 0, 180]]);

    // the café is closed by its opening hours
    vi.setSystemTime(cairo("2027-01-12T02:38"));
    expect((await order("pickup")).status, "always on").toBe(202);
    expect((await order("delivery")).status, "its own times, open").toBe(202);
    expect(await order("dine_in"), "no stored choice").toMatchObject({ status: 429, body: { reason: "hours", opensAt: cairo("2027-01-12T09:00") } });
    // the café is open: a type with its own times is still shut
    vi.setSystemTime(cairo("2027-01-12T10:00"));
    expect((await order("dine_in")).status).toBe(202);
    expect(await order("delivery"), "its own times, shut").toMatchObject({ status: 429, body: { reason: "hours", opensAt: cairo("2027-01-13T00:00") } });
  });

  it("keeps a page with no opening hours open always", async () => {
    await takesOrders();
    await saveProfile({ ...profile, openingWeek: undefined, openingExceptions: undefined, openingHours: [] });
    await staffPublish("staff-none");
    expect((await live()).times.m).toEqual({});
    vi.setSystemTime(cairo("2027-01-12T02:38"));
    for (const mode of ["dine_in", "pickup", "delivery"] as const) expect((await order(mode)).status, mode).toBe(202);
  });

  it("publishes new hours only from a publish of the draft", async () => {
    await saveProfile({ ...profile, orderTimes: { delivery: { kind: "hours", open: 30, close: -30 } } });
    await ownerPublish("owner-1");
    const first = await live();
    expect(first.times.m.dine_in!.w).toEqual(every);
    expect(first.times.m.delivery!.w[0]).toEqual([0, 570, 1350]);

    await ownerPublish("owner-2");
    const second = await live();
    expect(second.version).toBe(first.version);
    expect(second.html).toBe(first.html);

    // An unpublished draft of new hours is not published by "sold out", and the plan stays on.
    await saveProfile({ ...profile, openingWeek: { timezone: "Africa/Cairo", intervals: week(600, 1320) } });
    await soldOut(false, "sold-2");
    expect((await live()).times.m.delivery!.w[0]).toEqual([0, 570, 1350]);
    await staffPublish("staff-2");
    expect((await live()).times.m.delivery!.w[0]).toEqual([0, 600, 1320]);
  });

  it("compiles again from a weekly hours schedule, and carries a live closed schedule's end until it ends", async () => {
    await ownerPublish("owner-1");
    const publishSchedule = async (id: string, kind: string, draft: unknown, dates: Record<string, string> = {}) => {
      const saved = await ok(`${admin}/schedules/${id}`, "PUT", { kind, expectedRevision: 0, expectedGeneration: 0, timezone: "UTC",
        allDay: false, draft, idempotencyKey: `save-${id}`, ...dates });
      await ok(`${admin}/schedules/${id}/publish`, "POST", { expectedRevision: saved.revision, expectedGeneration: saved.generation,
        operationId: `publish-${id}`, idempotencyKey: `publish-${id}` });
    };
    await publishSchedule("weekly", "weekly_hours", [{ weekday: 1, startMinute: 420, endMinute: 1080, allDay: false }]);
    expect((await live()).times.m.delivery!.w).toEqual([[1, 420, 1080]]);

    const starts = Date.now() + 3_600_000;
    const ends = starts + 3_600_000;
    await publishSchedule("closed", "availability_override", { state: "closed" },
      { startsAtUtc: new Date(starts).toISOString(), endsAtUtc: new Date(ends).toISOString() });
    const cron = async (scheduledTime: number) => {
      const running: Promise<unknown>[] = [];
      await scheduled({ scheduledTime, cron: SCHEDULE_CATALOG_CRON, noRetry() {} }, env,
        { waitUntil(promise: Promise<unknown>) { running.push(promise); }, passThroughOnException() {} } as never);
      await Promise.all(running);
    };
    await cron(starts + 1000);
    const during = await live();
    expect(during.times.o).toEqual([0, ends, expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)]);

    await cron(ends + 1000);
    const after = await live();
    expect(after.times.o).toBeUndefined();
    expect(after.times.m.delivery!.w).toEqual([[1, 420, 1080]]);
  });

  it("saves the order types and their times in one draft write, keeps them for an older app, and refuses bad values", async () => {
    const read = async () => (await app.request(`${mine}/order-modes`, { headers: owner }, env)).json() as Promise<Record<string, unknown>>;
    const save = async (body: Record<string, unknown>) => app.request(`${mine}/order-modes`, { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: await revision(), ...body }) }, env);
    const first = await read();
    // A live page follows its hours already, whoever published it.
    expect(first).toMatchObject({ orderTimes: {}, followsTimes: true, ordering: true, liveOrders: true, booking: false, timezone: "Africa/Cairo",
      hours: { openingWeek: profile.openingWeek, openingExceptions: profile.openingExceptions } });

    const times = { delivery: { kind: "hours", open: 30, close: -30 }, pickup: { kind: "own", week: week(600, 900) }, onsite: { kind: "always" } };
    const before = await revision();
    const saved = await save({ orderModes: ["onsite", "delivery"], orderTimes: times });
    expect(await saved.json()).toEqual({ draftRevision: before + 1, orderModes: ["onsite", "delivery"], orderTimes: times, orderRemote: { via: "app", days: 7, trip: 15 } });
    expect(await revision()).toBe(before + 1);

    // A page of the app from before the times sends the types alone: the times stay.
    expect((await save({ orderModes: ["delivery", "pickup"] })).status).toBe(200);
    expect(await read()).toMatchObject({ orderModes: ["pickup", "delivery"], orderTimes: times });

    const kept = await revision();
    for (const bad of [{ delivery: { kind: "hours", open: 121, close: 0 } }, { delivery: { kind: "off" } }, { table: { kind: "always" } }, []]) {
      const refused = await save({ orderModes: ["onsite"], orderTimes: bad });
      expect([refused.status, await refused.json()]).toMatchObject([422, { error: "invalid_order_times" }]);
    }
    // Neither half of a refused save is written.
    expect(await revision()).toBe(kept);
    expect(await read()).toMatchObject({ orderModes: ["pickup", "delivery"], orderTimes: times });
    expect((await save({ orderModes: [], orderTimes: times })).status).toBe(422);

    await ownerPublish("owner-1");
    expect((await live()).times.m.delivery!.w[0]).toEqual([0, 570, 1350]);
    expect((await live()).times.m.pickup).toMatchObject({ own: 1 });
    // Only a page not live yet does not: the notice before its first Publish.
    await env.DB.prepare("UPDATE business_pages SET published_publication_id=NULL WHERE id='np'").run();
    expect((await read()).followsTimes).toBe(false);
  });

  it("adds little to a normal cafe's page", async () => {
    await ownerPublish("owner-1");
    const { html, times } = await live();
    const without = html.replace(`,"times":${JSON.stringify(times)}`, "");
    const added = { raw: Buffer.byteLength(html) - Buffer.byteLength(without), brotli: brotliCompressSync(html).length - brotliCompressSync(without).length };
    console.log(JSON.stringify(added));
    expect(added.raw).toBeGreaterThan(0);
    expect(added.brotli).toBeLessThan(150);
  });
});
