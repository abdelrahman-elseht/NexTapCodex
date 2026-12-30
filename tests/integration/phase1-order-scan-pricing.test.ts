// Owns the cashier's scan of a guest's order code being priced by the server (Job 8 items 3 and 4): the code carries names
// only, the route matches them to the published menu (domain/order-code-pricing.ts) and prices them (order-pricing.ts). A
// preview writes and rings nothing; a sold-out or unknown line stops the send (409 order_flagged) until the cashier
// confirms (confirmFlagged), and then the push carries the flags, line prices and total.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import type * as PagerPush from "../../workers/phase1-foundation/src/domain/pager-push";
import { fakeOrderBook, type FakeOrderBook } from "../fixtures/order-book-object-fake";

// Wraps the real sender so each test reads the message staff phones get.
vi.mock("../../workers/phase1-foundation/src/domain/pager-push", async (original) => {
  const real: Record<string, unknown> = await original();
  return { ...real, sendPager: vi.fn(real.sendPager as (...args: unknown[]) => unknown) };
});

const migrations = resolve("infra/cloudflare/d1/migrations");
const headers = { "content-type": "application/json", "x-local-test-owner": "scan-owner", "x-local-test-owner-email": "scan-owner@example.test",
  "x-owner-grant-revision": "1", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const page = "/owner/businesses/scan-business/pages/scan-branch";
const scanUrl = page + "/counter/orders/scan";
const receiverPublic = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const later = new Date(Date.now() + 86_400_000).toISOString();
// The published menu: Flat white repriced to 38.00 since the guest's page loaded, a sold-out Croissant, a Latte with sizes.
const catalog = { categories: [{ id: "c1" }], products: [
  { id: "flat", title: { en: "Flat white", ar: "فلات وايت" }, priceMinor: 3800, categoryIds: ["c1"],
    options: [{ title: { en: "Size", ar: "الحجم" }, values: [{ label: { en: "Small", ar: "صغير" } }, { label: { en: "Large", ar: "كبير" }, priceMinorDelta: 700 }] }] },
  { id: "latte", title: { en: "Latte" }, priceMinor: 5000, categoryIds: ["c1"], options: [
    { title: { en: "Size" }, values: [{ label: { en: "Small" } }, { label: { en: "Large" }, priceMinorDelta: 1000 }] },
    { title: { en: "Milk" }, values: [{ label: { en: "Full" } }, { label: { en: "Oat" }, priceMinorDelta: 500 }] },
    { title: { en: "Extras" }, multiple: true, values: [{ label: { en: "Extra shot" }, priceMinorDelta: 1500 }, { label: { en: "No sugar" } }] },
  ] },
  { id: "croissant", title: { en: "Croissant", ar: "كرواسون" }, priceMinor: 2400, categoryIds: ["c1"], soldOutUntilUtc: later },
  { id: "hidden-flat", title: { en: "Flat white" }, priceMinor: 100, categoryIds: ["c1"], visible: false },
  { id: "retired", title: { en: "Retired cake" }, priceMinor: 900, categoryIds: ["c1"], visible: false },
] };
const profile = { orderCharges: { onsite: { taxPercent: 14 } } };

describe("cashier scan of an order code, priced by the server", () => {
  let miniflare: Miniflare;
  let env: Env;
  let cookie: string;
  let book: FakeOrderBook;
  const call = (path: string, body?: unknown, extra: Record<string, string> = {}, method = body === undefined ? "GET" : "POST") => app.request(path, { method,
    headers: { ...headers, ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
  const scan = (body: Record<string, unknown>) => call(scanUrl, { orderId: crypto.randomUUID(), tableNumber: "4", orderedAt: Date.now(), ...body }, { cookie: `nextap_counter=${cookie}` });
  const sent = async () => vi.mocked((await import("../../workers/phase1-foundation/src/domain/pager-push")).sendPager).mock.calls.map((args) => args[2]);
  const booked = () => book.query<{ n: number }>("scan-branch", "SELECT COUNT(*) AS n FROM order_book")[0]!.n;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-order-scan-pricing" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const raw = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await raw.prepare(statement).run();
      }
    }
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", DB: raw,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
      VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", VAPID_SUBJECT: "mailto:pager@example.test" };
    book = fakeOrderBook(raw);
    env.ORDER_BOOK = book.namespace as unknown as NonNullable<Env["ORDER_BOOK"]>;
    await raw.batch([
      raw.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('scan-business','Scan','T3',1,'now','now')"),
      raw.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('scan-main','scan-business','Main','scan-main','main','now','now')"),
      raw.prepare("INSERT INTO business_pages (id,business_id,parent_page_id,title,slug,page_kind,created_at,updated_at) VALUES ('scan-branch','scan-business','scan-main','Branch','scan-branch','branch','now','now')"),
      raw.prepare("INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('scan-business',1,'now')"),
      raw.prepare(`INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('scan-owner-id','https://owner.cloudflareaccess.com','scan-owner','scan-owner@example.test','scan-owner@example.test','now','now')`),
      raw.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('m1','scan-owner-id','scan-business','owner',1,'now','now')"),
      raw.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('scan-business',1,1,'now')"),
      ...["scan-branch", "scan-main"].flatMap((pageId) => [
        raw.prepare("INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES (?,1,'now')").bind(pageId),
        raw.prepare("INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES (?,'profile',1,1,'now')").bind(pageId),
      ]),
      raw.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
        VALUES ('scan-pub','scan-branch','scan-business',1,?,'{}','scan.html','${"a".repeat(64)}',0,'now','now')`).bind(JSON.stringify({ catalog, profile })),
      raw.prepare("UPDATE business_pages SET published_publication_id='scan-pub' WHERE id='scan-branch'"),
      raw.prepare(`INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at)
        VALUES ('s1','scan-branch','https://push.example.test/s1',?,'BTBZMqHH6r4Tts7J_aSIgg','now','now')`).bind(receiverPublic),
    ]);
    book.namespace.get("scan-branch");
    await book.ready("scan-branch");
    (await import("../../workers/phase1-foundation/src/domain/pager-push")).pagerPublicKeyCacheBust();
    vi.mocked((await import("../../workers/phase1-foundation/src/domain/pager-push")).sendPager).mockClear();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 201 })));
    // cashier mode needs a manager; the scan needs the phone's lock only
    await call(page + "/loyalty/cashiers", { name: "Omar", role: "manager", pin: "9876" });
    const locked = await call(page + "/loyalty/counter-phones", { label: "Front counter" });
    if (locked.status !== 201) throw new Error(`lock ${locked.status} ${await locked.text()}`);
    cookie = /nextap_counter=([^;]+)/.exec(locked.headers.get("set-cookie") ?? "")![1]!;
  });

  afterEach(async () => { vi.unstubAllGlobals(); await miniflare?.dispose(); });

  it("previews a repriced item at the server's price, writing and ringing nothing", async () => {
    const preview = await scan({ items: [{ name: "Flat white", quantity: 2, options: ["Size: Large"] }], preview: true });
    expect(preview.status).toBe(200);
    // 2 x (38.00 + 7.00) = 90.00, tax 14% = 12.60; the hidden item with the same name is passed over
    expect(await preview.json()).toEqual({ lines: [{ name: "Flat white", quantity: 2, options: ["Size: Large"], lineMinor: 9000 }],
      totals: { subtotalMinor: 9000, serviceMinor: 0, taxMinor: 1260, deliveryFeeMinor: 0, totalMinor: 10260, currency: "EGP" }, offers: [] });
    expect(await sent()).toHaveLength(0);
    expect(booked()).toBe(0);
  });

  it("refuses a sold-out line with 409 and its flag, rings nothing, then sends it with confirmFlagged: flags and total in the push", async () => {
    const orderId = crypto.randomUUID();
    const items = [{ name: "Flat white", quantity: 1 }, { name: "Croissant", quantity: 1 }];
    const refused = await scan({ orderId, items });
    expect(refused.status).toBe(409);
    const body = await refused.json() as { error: string; lines: Array<{ problem?: string }>; totals: { totalMinor: number } };
    expect(body.error).toBe("order_flagged");
    expect(body.lines.map((line) => line.problem)).toEqual([undefined, "sold_out"]);
    expect(body.totals.totalMinor).toBe(4332);
    expect(await sent()).toHaveLength(0);
    expect(booked()).toBe(0);

    const confirmed = await scan({ orderId, items, confirmFlagged: true, expectTotalMinor: 4332 });
    expect(confirmed.status).toBe(201);
    expect(booked()).toBe(1);
    const message = (await sent()).at(-1)!;
    expect(message.items).toEqual([{ name: "Flat white", quantity: 1, minor: 3800 }, { name: "Croissant", quantity: 1, problem: "sold_out" }]);
    expect(message.prices).toMatchObject({ subtotalMinor: 3800, taxMinor: 532, totalMinor: 4332 });
    const { formatPagerPayload } = await vi.importActual<typeof PagerPush>("../../workers/phase1-foundation/src/domain/pager-push");
    expect(JSON.parse(new TextDecoder().decode(formatPagerPayload(message)))).toMatchObject({ items: [{ n: "Flat white", p: 3800 }, { n: "Croissant", x: "sold_out" }], pr: { t: 4332 } });
  });

  it("flags a line no menu item has as not_on_menu, not as gone", async () => {
    const refused = await scan({ items: [{ name: "Pizza", quantity: 1 }, { name: "Flat white", quantity: 1 }] });
    expect(refused.status).toBe(409);
    const body = await refused.json() as { lines: Array<{ name: string; problem?: string }> };
    expect(body.lines[0]).toEqual({ name: "Pizza", quantity: 1, problem: "not_on_menu" });
    expect(await sent()).toHaveLength(0);
  });

  it("keeps gone for an item the page has but no longer shows, and sends not_on_menu on to the staff phones", async () => {
    const preview = await scan({ items: [{ name: "Retired cake", quantity: 1 }, { name: "Pizza", quantity: 1 }], preview: true });
    expect((await preview.json() as { lines: Array<{ problem?: string }> }).lines.map((line) => line.problem)).toEqual(["gone", "not_on_menu"]);
    const confirmed = await scan({ items: [{ name: "Pizza", quantity: 1 }], confirmFlagged: true });
    expect(confirmed.status).toBe(201);
    expect((await sent()).at(-1)!.items).toEqual([{ name: "Pizza", quantity: 1, problem: "not_on_menu" }]);
    const { formatPagerPayload } = await vi.importActual<typeof PagerPush>("../../workers/phase1-foundation/src/domain/pager-push");
    expect(JSON.parse(new TextDecoder().decode(formatPagerPayload((await sent()).at(-1)!))).items).toEqual([{ n: "Pizza", q: 1, x: "not_on_menu" }]);
  });

  it("matches a line in Arabic, its choice too", async () => {
    const preview = await scan({ items: [{ name: "فلات وايت", quantity: 1, options: ["الحجم: كبير"] }], preview: true });
    expect((await preview.json() as { lines: unknown[] }).lines).toEqual([{ name: "Flat white", quantity: 1, options: ["الحجم: كبير"], lineMinor: 4500 }]);
  });

  it("answers 409 prices_changed when the menu changed since the card showed its total", async () => {
    const stale = await scan({ items: [{ name: "Flat white", quantity: 1 }], expectTotalMinor: 3990 });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ error: "prices_changed", totals: { totalMinor: 4332 } });
    expect(await sent()).toHaveLength(0);
  });

  it("refuses a 45-line code with its count, never sending 40 of it", async () => {
    const refused = await scan({ items: Array.from({ length: 45 }, () => ({ name: "Flat white", quantity: 1 })) });
    expect(refused.status).toBe(422);
    expect(await refused.json()).toEqual({ error: "too_many_items", count: 45, max: 40 });
    expect(await sent()).toHaveLength(0);
    expect(booked()).toBe(0);
  });

  it("stores the café's default countdown on a scanned order with no item time, the item's time when it has one, none when off", async () => {
    await env.DB.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('scan-branch','scan-branch','canonical','now')").run();
    const readyIn = [{ label: { en: "Ready in" }, value: { en: "25 min" } }];
    await env.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='scan-pub'")
      .bind(JSON.stringify({ catalog: { ...catalog, products: [...catalog.products, { id: "pizza", title: { en: "Pizza" }, priceMinor: 100, categoryIds: ["c1"], details: { facts: readyIn } }] }, profile })).run();
    // the number on the staff push and the one the guest's page is told after the confirm
    const counted = async (name: string) => {
      const orderId = crypto.randomUUID();
      expect((await scan({ orderId, items: [{ name, quantity: 1 }] })).status).toBe(201);
      const staff = (await sent()).at(-1)!.readyInMinutes;
      expect((await call(`${page}/counter/orders/${orderId}`, { action: "done" }, { cookie: `nextap_counter=${cookie}` })).status).toBe(204);
      const status = await app.request("/api/pager/scan-branch/status", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderId }) }, env);
      return { staff, guest: (await status.json() as { in?: number }).in };
    };
    expect(await counted("Flat white")).toEqual({ staff: 15, guest: 15 });
    expect(await counted("Pizza")).toEqual({ staff: 30, guest: 30 });
    await env.DB.prepare("INSERT INTO business_counter_settings (business_id,default_ready_minutes,updated_at) VALUES ('scan-business',0,'now')").run();
    expect(await counted("Flat white")).toEqual({ staff: undefined, guest: undefined });
    expect(await counted("Pizza")).toEqual({ staff: 30, guest: 30 });
  });
  it("keeps each item's options in the history, with paid extras in the money", async () => {
    const options = ["Size: Large", "Milk: Oat", "Extras: Extra shot", "Extras: No sugar"];
    expect((await scan({ items: [{ name: "Latte", quantity: 2, options }] })).status).toBe(201);
    const history = await (await call(page + "/pager/history")).json() as { orders: Array<{ sale: { items: unknown[]; prices: { subtotal: number; tax: number; total: number } } }> };
    // 2 x (50.00 + 10.00 + 5.00 + 15.00) = 160.00, tax 14% = 22.40
    // with the item's id and what each option added, for the sales totals
    expect(history.orders.map((order) => order.sale.items)).toEqual([[{ n: "Latte", q: 2, o: options, p: 16000, k: expect.any(String), om: [2000, 1000, 3000, 0] }]]);
    expect(history.orders[0]!.sale.prices).toMatchObject({ subtotal: 16000, tax: 2240, total: 18240 });
  });
});
