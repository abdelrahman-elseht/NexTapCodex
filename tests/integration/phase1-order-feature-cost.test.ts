// Owns the D1 and order-book cost of three order features (owner request 2026-12-14): group stamps, the waiter scanning a guest's order
// code, and the guest cancelling a waiting order. Each request runs against a café with two days of orders, and every D1
// call is metered from D1's own meta (rows read and rows written, index rows included). The budgets below are the
// measured figures; a change that writes more fails here. Cost table: docs/REBUILD_EXECUTION_PLAN.md (Phase 3, Cost).
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { pruneLoyaltyEvents } from "../../workers/phase1-foundation/src/domain/loyalty";
import { loyaltyCardSecret, loyaltyPhoneSecret, normalizePhone, phoneKey } from "../../workers/phase1-foundation/src/domain/loyalty-keys";
import { cardCode, winCode } from "../../workers/phase1-foundation/src/domain/loyalty-win";
import { pagerPublicKeyCacheBust } from "../../workers/phase1-foundation/src/domain/pager-push";
import { fakeOrderBook, type FakeOrderBook } from "../fixtures/order-book-object-fake";
import { forgetOrderPages } from "../../workers/phase1-foundation/src/domain/order-page-memory";

const migrations = resolve("infra/cloudflare/d1/migrations");
const headers = { "content-type": "application/json", "x-local-test-owner": "cost-owner", "x-local-test-owner-email": "cost-owner@example.test",
  "x-owner-grant-revision": "1", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const page = "/owner/businesses/cost-business/pages/cost-branch";
const counter = page + "/counter";
const receiverPublic = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";

type Tally = { read: number; written: number; calls: number };
const tally: Tally = { read: 0, written: 0, calls: 0 };
const add = (meta: { rows_read?: number; rows_written?: number } | undefined) => { tally.read += meta?.rows_read ?? 0; tally.written += meta?.rows_written ?? 0; };

/** The D1 binding with every call's meta added to `tally` (first() reads through all(), which carries the meta). */
function metered(db: Env["DB"]): Env["DB"] {
  const originals = new WeakMap<object, unknown>();
  const statement = (inner: Record<string, (...args: unknown[]) => unknown>): unknown => {
    const proxy = new Proxy(inner, { get(target, property) {
      if (property === "bind") return (...args: unknown[]) => statement(target.bind!(...args) as Record<string, (...args: unknown[]) => unknown>);
      if (property === "all" || property === "run") return async () => { const result = await target[property]!() as { meta: Tally }; tally.calls += 1; add(result.meta as never); return result; };
      if (property === "first") return async (column?: string) => { const result = await target.all!() as { meta: never; results: Array<Record<string, unknown>> }; tally.calls += 1; add(result.meta);
        const row = result.results[0]; return row === undefined ? null : column ? row[column] ?? null : row; };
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
      tally.calls += 1; for (const result of results) add(result.meta as never); return results; };
    const value = (target as unknown as Record<string | symbol, unknown>)[property];
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
  } }) as Env["DB"];
}

describe("D1 cost of group stamps, the waiter's scan and the guest's cancel", () => {
  let miniflare: Miniflare;
  let env: Env;
  let raw: Env["DB"];
  let cookie: string;
  let book: FakeOrderBook;

  const call = (path: string, body?: unknown, extra: Record<string, string> = {}, method = body === undefined ? "GET" : "POST") => app.request(path, { method,
    headers: { ...headers, ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
  const staff = (path: string, body: unknown) => call(path, body, { cookie: `nextap_counter=${cookie}` });
  const guest = (path: string, body: unknown) => app.request(path, { method: "POST", body: JSON.stringify(body),
    headers: { "content-type": "application/json", "cf-connecting-ip": `192.0.2.${Math.floor(Math.random() * 200)}`, cookie: `nx_pager=${crypto.randomUUID()}` } }, env);
  const order = (body: Record<string, unknown>) => guest("/api/pager/cost-branch", { idempotencyKey: crypto.randomUUID(), customerName: "Sara", ...body });
  /** Rows read and written in D1 by one request (or any work), from D1's meta, and rows written in the order book. */
  async function measure<T>(work: () => T | Promise<T>): Promise<Tally & { book: number; value: Awaited<T> }> {
    tally.read = 0; tally.written = 0; tally.calls = 0;
    forgetOrderPages();   // budgets are of a Worker that remembers nothing yet: the most a request can cost
    const before = book.written.rowsWritten;
    const value = await work();
    return { ...tally, book: book.written.rowsWritten - before, value: value as Awaited<T> };
  }
  const members = (count: number) => Array.from({ length: count }, (_, i) => ({ phone: `0102${String(1000000 + i)}`, name: `Guest${i}` }));

  beforeEach(async () => {
    forgetOrderPages();   // every test opens a new database with the same slugs and publication ids
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-order-feature-cost" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    raw = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await raw.prepare(statement).run();
      }
    }
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", DB: metered(raw),
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
      VAPID_PRIVATE_KEY: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", VAPID_SUBJECT: "mailto:pager@example.test",
      PAGER_IP_LIMITER: { limit: async () => ({ success: true }) }, PAGER_PAGE_LIMITER: { limit: async () => ({ success: true }) },
      PAGER_DEDUPE_LIMITER: { limit: async () => ({ success: true }) }, PAGER_PHONE_LIMITER: { limit: async () => ({ success: true }) },
      PAGER_ORDER_IP_LIMITER: { limit: async () => ({ success: true }) }, PAGER_ORDER_PAGE_LIMITER: { limit: async () => ({ success: true }) } };
    // The page's order book is the real Durable Object class on Node's SQLite; its writes are counted apart from D1's.
    book = fakeOrderBook(raw);
    env.ORDER_BOOK = book.namespace as unknown as NonNullable<Env["ORDER_BOOK"]>;
    await raw.batch([
      raw.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('cost-business','Cost','T3',1,'now','now')"),
      raw.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('cost-main','cost-business','Main','cost-main','main','now','now')"),
      raw.prepare("INSERT INTO business_pages (id,business_id,parent_page_id,title,slug,page_kind,created_at,updated_at) VALUES ('cost-branch','cost-business','cost-main','Branch','cost-branch','branch','now','now')"),
      raw.prepare("INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('cost-business',1,'now')"),
      raw.prepare(`INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('cost-owner-id','https://owner.cloudflareaccess.com','cost-owner','cost-owner@example.test','cost-owner@example.test','now','now')`),
      raw.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('m1','cost-owner-id','cost-business','owner',1,'now','now')"),
      raw.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('cost-business',1,1,'now')"),
      ...["cost-branch", "cost-main"].flatMap((pageId) => [
        raw.prepare("INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES (?,1,'now')").bind(pageId),
        raw.prepare("INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES (?,'profile',1,1,'now')").bind(pageId),
      ]),
      raw.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
        VALUES ('cost-pub','cost-branch','cost-business',1,'{}','{}','cost.html','${"a".repeat(64)}',0,'now','now')`),
      raw.prepare("UPDATE business_pages SET published_publication_id='cost-pub' WHERE id='cost-branch'"),
      raw.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('cost-branch','cost-branch','canonical','now'),('cost-main','cost-main','canonical','now')"),
      raw.prepare(`INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at)
        VALUES ('s1','cost-branch','https://push.example.test/s1',?,'BTBZMqHH6r4Tts7J_aSIgg','now','now')`).bind(receiverPublic),
    ]);
    // Two days of a busy café: 1,200 closed orders on 40 tables, so every lookup reads a realistic table.
    const now = Date.now();
    book.namespace.get("cost-branch");
    await book.ready("cost-branch");
    for (let i = 0; i < 1200; i += 1) {
      book.query("cost-branch", `INSERT INTO order_book (id,page_id,table_key,device_key,state,created_at,ip_key) VALUES (?,'cost-branch',?,?,'done',?,?)`,
        crypto.randomUUID(), String(i % 40 + 1), i.toString(16).padStart(32, "0"), now - i * 140_000, (i % 300).toString(16).padStart(32, "a"));
    }
    pagerPublicKeyCacheBust();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 201 })));
    // Loyalty on, 'members' group stamps, a cashier signed in on this phone.
    expect((await call(page + "/loyalty/settings", { enabled: true, stampsNeeded: 5, rewardEn: "A free drink", rewardAr: "مشروب مجاني",
      cooldownMinutes: 0, cashierDailyCap: 9999, groupStamps: "members" }, {}, "PUT")).status).toBe(200);
    const mona = (await (await call(page + "/loyalty/cashiers", { name: "Mona", role: "cashier", pin: "1234" })).json() as { id: string }).id;
    await call(page + "/loyalty/cashiers", { name: "Omar", role: "manager", pin: "9876" });
    const locked = await call(page + "/loyalty/counter-phones", { label: "Front counter" });
    if (locked.status !== 201) throw new Error(`lock ${locked.status} ${await locked.text()}`);
    cookie = /nextap_counter=([^;]+)/.exec(locked.headers.get("set-cookie") ?? "")![1]!;
    expect((await staff(counter + "/sign-in", { cashierId: mona, pin: "1234" })).status).toBe(200);
    // Warm the isolate's push-key cache as a live Worker would have it.
    await order({ tableNumber: "40", items: [{ name: "Water", quantity: 1 }] });
  });

  afterEach(async () => { vi.unstubAllGlobals(); await miniflare?.dispose(); });

  const lastOrder = async () => book.query<{ id: string }>("cost-branch", "SELECT id FROM order_book ORDER BY k DESC LIMIT 1")[0]!.id;
  const report: string[] = [];
  const line = (name: string, cost: Tally & { book?: number }) => {
    report.push(`${name}: D1 ${cost.read} read, ${cost.written} written, ${cost.calls} calls; order book ${cost.book ?? 0} written`); };

  it("measures each path", async () => {
    // A plain table order with the guest's number, then its one-tap stamp: the base every feature is compared with.
    const sent = await measure(() => order({ tableNumber: "4", phone: "01011111111", items: [{ name: "Latte", quantity: 3 }] }));
    expect(sent.value.status).toBe(202);
    line("order with number", sent);
    const id = await lastOrder();
    const stamped = await measure(() => staff(`${counter}/orders/${id}/stamp`, { idempotencyKey: "cost-0001" }));
    expect(stamped.value.status).toBe(201);
    line("one-tap stamp (owner only)", stamped);

    // The same order from a group of 3 (the sender and 2 friends who added a number), stamped for all 3.
    const groupSent = await measure(() => order({ tableNumber: "5", phone: "01022222222", items: [{ name: "Latte", quantity: 3 }], members: members(2) }));
    expect(groupSent.value.status).toBe(202);
    line("group order, 2 friends", groupSent);
    const groupId = await lastOrder();
    const groupStamped = await measure(() => staff(`${counter}/orders/${groupId}/stamp`, { idempotencyKey: "cost-0002", group: 2 }));
    expect(groupStamped.value.status).toBe(201);
    expect((await groupStamped.value.json() as { groupStamped: number }).groupStamped).toBe(2);
    line("group stamp, 2 friends approved", groupStamped);

    // The waiter scans an order code: new (the guest's phone could not send it), then the same code again.
    const code = { orderId: crypto.randomUUID(), tableNumber: "6", customerName: "Omar", phone: "01033333333", items: [{ name: "Latte", quantity: 1 }] };
    const scanned = await measure(() => staff(counter + "/orders/scan", code));
    if (scanned.value.status !== 201) throw new Error(`scan ${scanned.value.status} ${await scanned.value.text()}`);
    line("waiter scan, new order", scanned);
    const again = await measure(() => staff(counter + "/orders/scan", code));
    expect(await again.value.json()).toEqual({ already: true });
    line("waiter scan, already received", again);
    // a code older than 3 hours is refused before anything is read or written (owner, Dec 15: the time limit)
    const stale = await staff(counter + "/orders/scan", { ...code, orderId: crypto.randomUUID(), orderedAt: Date.now() - 4 * 86_400_000 });
    expect(stale.status).toBe(422);
    expect(await stale.json()).toEqual({ error: "order_code_too_old" });
    // a code from a phone whose clock is a day ahead says so (job 7)
    const ahead = await staff(counter + "/orders/scan", { ...code, orderId: crypto.randomUUID(), orderedAt: Date.now() + 86_400_000 });
    expect(await ahead.json()).toEqual({ error: "order_code_ahead" });

    // The guest cancels a waiting group order with claims; a second cancel is refused.
    const doomed = await order({ tableNumber: "7", phone: "01044444444", items: [{ name: "Latte", quantity: 2 }], members: members(1) });
    expect(doomed.status).toBe(202);
    const doomedId = await lastOrder();
    const cancel = await measure(() => guest("/api/pager/cost-branch/cancel", { orderId: doomedId }));
    expect(await cancel.value.json()).toEqual({ state: "cancelled" });
    line("guest cancel (with 2 stamp claims)", cancel);
    const plainId = (await (await order({ tableNumber: "8", items: [{ name: "Tea", quantity: 1 }] })).json() as { orderId: string }).orderId;
    line("guest cancel (no claims)", await measure(() => guest("/api/pager/cost-branch/cancel", { orderId: plainId })));
    const refused = await measure(() => guest("/api/pager/cost-branch/cancel", { orderId: doomedId }));
    expect(refused.value.status).toBe(409);
    line("guest cancel refused", refused);
    // Staff confirming an order (what a cancel takes the place of).
    const confirmId = (await (await order({ tableNumber: "9", items: [{ name: "Tea", quantity: 1 }] })).json() as { orderId: string }).orderId;
    line("staff confirm", await measure(() => staff(`${counter}/orders/${confirmId}`, { action: "done" })));

    // The cleanup later: the stamp claims of the orders above (2 days on).
    line("claims cleanup", await measure(() => pruneLoyaltyEvents(env.DB, new Date(Date.now() + 3 * 86_400_000))));
    // Budgets in rows written (measured 2026-12-14, with the order check in the page's Durable Object): an order, a scan
    // and a cancel write nothing in D1 and one row in the order book; a group order writes no more than a plain one; a
    // stamp writes the cards and events in D1 and takes the claim in the book; each group friend adds a card and an event.
    if (process.env.COST_REPORT) await writeFile(process.env.COST_REPORT, report.join("\n") + "\n");
    expect([sent.written, groupSent.written, scanned.written, again.written, cancel.written, refused.written]).toEqual([0, 0, 0, 0, 0, 0]);
    expect([sent.book, groupSent.book, scanned.book, again.book, cancel.book, refused.book]).toEqual([1, 1, 1, 0, 1, 0]);
    expect(stamped.written).toBeLessThanOrEqual(9);
    expect(stamped.book).toBeLessThanOrEqual(2);
    expect(groupStamped.written - stamped.written).toBeLessThanOrEqual(16);
  });

  it("Confirm with the stamp writes no more than the Stamp tap did, and the guest hears the count with no read of the card (owner, Dec 22)", async () => {
    const number = { phone: "01055555555", items: [{ name: "Latte", quantity: 1 }] };
    // the first stamp makes the card; both measured ones are a guest who has one
    await order({ tableNumber: "20", ...number });
    await staff(`${counter}/orders/${await lastOrder()}/stamp`, { idempotencyKey: "cost-0100" });
    await order({ tableNumber: "21", ...number });
    const before = await measure(async () => staff(`${counter}/orders/${await lastOrder()}/stamp`, { idempotencyKey: "cost-0101" }));
    await order({ tableNumber: "22", ...number });
    const id = await lastOrder();
    const waiting = await measure(() => guest("/api/pager/cost-branch/status", { orderId: id }));
    const confirmed = await measure(() => staff(`${counter}/orders/${id}`, { action: "done", stamp: {} }));
    const answer = await confirmed.value.json() as { stamp: { ok: boolean; eventId: string; card: { stamps: number } } };
    expect(answer.stamp).toMatchObject({ ok: true, card: { stamps: 3 } });
    const told = await measure(() => guest("/api/pager/cost-branch/status", { orderId: id }));
    expect(await told.value.json()).toMatchObject({ state: "confirmed", card: { stamps: 3 } });
    line("Stamp tap (before)", before);
    line("Confirm with the stamp", confirmed);
    line("guest status check, waiting", waiting);
    line("guest status check, with the stamp", told);
    // what the count cost before: the card read again by the guest's page, up to three times an order
    const { cardToken } = await (await order({ tableNumber: "23", ...number })).json() as { cardToken: string };
    const cardRead = await measure(() => guest("/api/loyalty/card/cost-branch", { token: cardToken }));
    line("guest card read (before, up to 3 an order)", cardRead);
    // the same read asked by a page that keeps a one-time code: once each time a guest with a free item ready comes back, and on Show my code
    const { business_id: business, card_id: cardId } = (await env.DB.prepare("SELECT business_id,card_id FROM loyalty_events WHERE id=?").bind(answer.stamp.eventId).first<{ business_id: string; card_id: string }>())!;
    const code = await winCode(loyaltyCardSecret(env), business, cardId, answer.stamp.eventId, 0);
    const codeRead = await measure(() => guest("/api/loyalty/card/cost-branch", { token: cardToken, code }));
    expect(await codeRead.value.json()).toHaveProperty("code");
    line("guest card read with a one-time code", codeRead);
    line("Undo stamp", await measure(() => staff(`${counter}/orders/${id}/undo-stamp`, { eventId: answer.stamp.eventId })));
    await order({ tableNumber: "24", items: number.items });
    const plain = await measure(async () => staff(`${counter}/orders/${await lastOrder()}`, { action: "done", stamp: {} }));
    expect(await plain.value.json()).toEqual({ stamp: { ok: false, error: "no_number" } });
    line("Confirm, no number to stamp", plain);
    if (process.env.COST_REPORT) await writeFile(process.env.COST_REPORT, report.join("\n") + "\n");
    expect(confirmed.written).toBeLessThanOrEqual(before.written);
    expect(confirmed.book).toBeLessThanOrEqual(before.book);
    expect(confirmed.calls).toBeLessThanOrEqual(before.calls);
    expect([told.read, told.written, told.calls, told.book]).toEqual([waiting.read, 0, waiting.calls, 0]);
    expect([codeRead.calls, codeRead.written, codeRead.book]).toEqual([cardRead.calls, 0, 0]);
    expect(codeRead.read - cardRead.read).toBeLessThanOrEqual(1);
    expect([plain.written, plain.book]).toEqual([0, 1]);
  });

  it("Ready and staff cancel write nothing in D1 but the stamp's return, and Ready takes one call to the order book (owner, Dec 22)", async () => {
    const { orderId } = await (await order({ tableNumber: "30", items: [{ name: "Tea", quantity: 1 }] })).json() as { orderId: string };
    await staff(`${counter}/orders/${orderId}`, { action: "done" });
    const ready = await measure(() => staff(`${counter}/orders/${orderId}`, { action: "ready" }));
    expect(await ready.value.json()).toEqual({ ready: true, told: false, open: false });
    line("Ready", ready);
    // no more D1 than a plain confirm, whose checks of the phone and the plan are the same
    const { orderId: other } = await (await order({ tableNumber: "31", items: [{ name: "Tea", quantity: 1 }] })).json() as { orderId: string };
    const confirm = await measure(() => staff(`${counter}/orders/${other}`, { action: "done" }));
    expect([ready.read, ready.written, ready.calls, ready.book]).toEqual([confirm.read, 0, confirm.calls, 1]);
    line("staff cancel, no stamp", await measure(() => staff(`${counter}/orders/${other}/cancel`, {})));
    await order({ tableNumber: "32", phone: "01066666666", items: [{ name: "Tea", quantity: 1 }] });
    const stamped = await lastOrder();
    await staff(`${counter}/orders/${stamped}`, { action: "done", stamp: {} });
    const cancel = await measure(() => staff(`${counter}/orders/${stamped}/cancel`, {}));
    expect(await cancel.value.json()).toEqual({ cancelled: true, stampsRemoved: 1, stampsKept: 0 });
    line("staff cancel, with its stamp", cancel);
    if (process.env.COST_REPORT) await writeFile(process.env.COST_REPORT, report.join("\n") + "\n");
    expect(cancel.written).toBeLessThanOrEqual(9);
    expect(cancel.book).toBeLessThanOrEqual(2);
  });

  it("a delivery in the cashier app costs what a table order does, and a booked one adds one Start press (its index row and its alarm are the object's: phase1-order-book-runtime)", async () => {
    const remote = (body: Record<string, unknown> = {}) => order({ mode: "delivery", phone: `0109${Math.floor(1e6 + Math.random() * 8e6)}`, details: "26 July St", items: [{ name: "Tea", quantity: 1 }], ...body });
    const table = await measure(() => order({ tableNumber: "38", phone: "01077777701", items: [{ name: "Tea", quantity: 1 }] }));
    const now = await measure(() => remote());
    expect([now.value.status, now.read, now.written, now.calls, now.book]).toEqual([202, table.read, 0, table.calls, 1]);
    line("delivery, as soon as possible", now);
    // tomorrow at noon, the café's clock
    const at = `${new Date(Date.now() + 86_400_000).toLocaleDateString("sv", { timeZone: "Africa/Cairo" })}T12:00`;
    const booked = await measure(() => remote({ at }));
    expect([booked.value.status, booked.read, booked.written, booked.calls]).toEqual([202, now.read, 0, now.calls]);
    const id = (await booked.value.json() as { orderId: string }).orderId;
    line("delivery, booked for tomorrow", booked);
    const confirm = await measure(() => staff(`${counter}/orders/${id}`, { action: "done" }));
    const start = await measure(() => staff(`${counter}/orders/${id}`, { action: "start" }));
    expect(await start.value.json()).toEqual({ started: true });
    expect([start.read, start.written, start.calls]).toEqual([confirm.read, 0, confirm.calls]);
    line("booked: Confirm", confirm);
    line("booked: Start making", start);
    const list = await measure(() => call(`${counter}/orders/later`, undefined, { cookie: `nextap_counter=${cookie}` }));
    expect([list.written, list.book]).toEqual([0, 0]);
    line("booked: the Later tab's list", list);
    if (process.env.COST_REPORT) await writeFile(process.env.COST_REPORT, report.join("\n") + "\n");
    expect(booked.book).toBeLessThanOrEqual(4);
    expect(start.book).toBeLessThanOrEqual(3);
  });

  it("I got it costs one D1 read and one order book row by request, and the staff list's marks no more D1 than the late read it rides on", async () => {
    const phone = crypto.randomUUID(), orderId = crypto.randomUUID();
    const from = { "content-type": "application/json", "cf-connecting-ip": "192.0.2.250", cookie: `nx_pager=${phone}` };
    const at = (path: string, body: unknown) => app.request(path, { method: "POST", body: JSON.stringify(body), headers: from }, env);
    expect((await at("/api/pager/cost-branch", { idempotencyKey: orderId, customerName: "Sara", tableNumber: "33", items: [{ name: "Tea", quantity: 1 }] })).status).toBe(202);
    await staff(`${counter}/orders/${orderId}`, { action: "done" });
    const tap = await measure(() => at("/api/pager/cost-branch/got", { orderId }));
    const again = await measure(() => at("/api/pager/cost-branch/got", { orderId }));
    const late = await measure(() => call(counter + "/late-orders", undefined, { cookie: `nextap_counter=${cookie}` }));
    const asked = await measure(() => call(counter + "/late-orders?age=600000", undefined, { cookie: `nextap_counter=${cookie}` }));
    const ownerLate = await measure(() => call(page + "/late-orders"));
    const ownerAsked = await measure(() => call(page + "/late-orders?age=600000"));
    const said = { ready: [], received: [orderId], receivedAges: { [orderId]: expect.any(Number) }, cancelled: [] };
    expect(((await asked.value.json()) as { orders: unknown }).orders).toEqual(said);
    expect(((await ownerAsked.value.json()) as { orders: unknown }).orders).toEqual(said);
    for (const [name, cost] of Object.entries({ "I got it by request": tap, "the same again": again, "late read": late, "late read with the list's marks": asked, "owner late read": ownerLate, "owner late read with marks": ownerAsked })) line(name, cost);
    if (process.env.COST_REPORT) await writeFile(process.env.COST_REPORT, report.join("\n") + "\n");
    expect([tap.read, tap.written, tap.calls, tap.book, again.book]).toEqual([1, 0, 1, 1, 0]);
    expect([asked.read, asked.written, asked.calls, asked.book]).toEqual([late.read, 0, late.calls, 0]);
    expect([ownerAsked.read, ownerAsked.written, ownerAsked.calls, ownerAsked.book]).toEqual([ownerLate.read, 0, ownerLate.calls, 0]);
  });

  it("records I got it for an order a waiter scanned in, from a phone that never sent one, and writes it once", async () => {
    const orderId = crypto.randomUUID();
    const scanned = await staff(counter + "/orders/scan", { orderId, tableNumber: "34", customerName: "Sara", items: [{ name: "Tea", quantity: 1 }] });
    expect(scanned.status, await scanned.clone().text()).toBe(201);
    const bare = () => app.request("/api/pager/cost-branch/got", { method: "POST", body: JSON.stringify({ orderId }),
      headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.251" } }, env);
    // not confirmed yet: kept by the phone, nothing written
    expect(await (await bare()).json()).toEqual({ got: orderId, later: true });
    await staff(`${counter}/orders/${orderId}`, { action: "done" });
    await staff(`${counter}/orders/${orderId}`, { action: "ready" });
    const tap = await measure(bare), again = await measure(bare);
    expect([await tap.value.json(), tap.written, tap.book, again.book]).toEqual([{ got: orderId }, 0, 1, 0]);
    expect(book.query("cost-branch", "SELECT scanned,guest_got_at IS NOT NULL AS got FROM order_book WHERE id=?", orderId)).toEqual([{ scanned: 1, got: 1 }]);
  });

  it("an unsent order's page hears of a waiter's scan by the status check alone: one D1 read, no write, and only by its id", async () => {
    const orderId = crypto.randomUUID();
    const from = { "content-type": "application/json", "cf-connecting-ip": "192.0.2.252" };
    // the guest's phone never reached the café, so it has no order cookie
    const post = (path: string, body: unknown, headers: Record<string, string> = from) => app.request(`/api/pager/cost-branch${path}`, { method: "POST", body: JSON.stringify(body), headers }, env);
    const missing = await measure(() => post("/status", { orderId }));
    expect([missing.value.status, missing.read, missing.written, missing.book]).toEqual([404, 1, 0, 0]);
    const items = [{ name: "Tea", quantity: 1 }];
    expect((await staff(counter + "/orders/scan", { orderId, tableNumber: "35", customerName: "Sara", items })).status).toBe(201);
    const found = await measure(() => post("/status", { orderId }));
    expect([await found.value.json(), found.read, found.written, found.book]).toEqual([{ state: "waiting" }, 1, 0, 0]);
    line("unsent order's ask, not there yet", missing);
    line("unsent order's ask, after the scan", found);
    if (process.env.COST_REPORT) await writeFile(process.env.COST_REPORT, report.join("\n") + "\n");
    // the guest's own Confirm with the same id, after the scan: one order, and nobody is rung again
    const again = await post("", { idempotencyKey: orderId, customerName: "Sara", tableNumber: "35", items });
    expect([again.status, await again.json()]).toEqual([202, { accepted: true, orderId, already: true }]);
    expect(book.query("cost-branch", "SELECT COUNT(*) AS n FROM order_book WHERE id=?", orderId)).toEqual([{ n: 1 }]);
    // another guest's id answers nothing about it
    expect((await post("/status", { orderId: crypto.randomUUID() })).status).toBe(404);
    // "Ring me" from that phone: a scanned order takes it, as it takes "I got it"
    const sub = { endpoint: "https://fcm.googleapis.com/scanned", keys: { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" } };
    const notify = { orderId, sub, path: "/b/cost-branch", lang: "en" };
    expect(await (await post("/notify", notify)).json()).toEqual({ saved: true });
    // and the guest's cancel closes it, so a second scan says so
    expect(await (await post("/cancel", { orderId })).json()).toEqual({ state: "cancelled" });
    expect(await (await staff(counter + "/orders/scan", { orderId, tableNumber: "35", items })).json()).toEqual({ already: true, cancelled: true });
    // an order a phone sent itself still takes a subscription from that phone only
    const sent = crypto.randomUUID(), phone = crypto.randomUUID();
    expect((await post("", { idempotencyKey: sent, customerName: "Sara", tableNumber: "36", items }, { ...from, cookie: `nx_pager=${phone}` })).status).toBe(202);
    expect((await post("/notify", { ...notify, orderId: sent })).status).toBe(404);
    expect((await post("/notify", { ...notify, orderId: sent }, { ...from, cookie: `nx_pager=${crypto.randomUUID()}` })).status).toBe(404);
  });

  it("prices an order from the published menu with at most one more row read, no more calls and no writes", async () => {
    // owner decision 2026-12-16 (about $0.36 a month): the published page's prices come in the order's own page read
    const catalog = { categories: [{ id: "c1" }], products: Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, title: { en: `Item ${i}`, ar: `صنف ${i}` }, priceMinor: 2500 + i, categoryIds: ["c1"],
      options: [{ title: { en: "Size" }, values: [{ label: { en: "Large" }, priceMinorDelta: 500 }] }] })) };
    const profile = { orderCharges: { onsite: { taxPercent: 14, servicePercent: 12 } }, orderDeals: [{ id: "ten", kind: "order_off", on: true, pct: 10 }] };
    await env.DB.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='cost-pub'").bind(JSON.stringify({ catalog, profile })).run();
    forgetOrderPages();
    const lines = (withIds: boolean) => Array.from({ length: 12 }, (_, i) => ({ ...(withIds ? { id: `p${i}` } : {}), name: `Item ${i}`, quantity: 2, options: ["Size: Large"] }));
    const plain = await measure(() => order({ tableNumber: "11", items: lines(false) }));
    const priced = await measure(() => order({ tableNumber: "12", items: lines(true) }));
    expect([plain.value.status, priced.value.status]).toEqual([202, 202]);
    line("order, unpriced (old guest page)", plain);
    line("order, priced from the published menu", priced);
    if (process.env.COST_REPORT) await writeFile(process.env.COST_REPORT, report.join("\n") + "\n");
    expect(priced.read - plain.read).toBeLessThanOrEqual(1);
    expect([priced.calls, priced.written, priced.book]).toEqual([plain.calls, 0, 1]);
  });

  it("a loyalty gift on an order costs one hold when it is sent, and the Confirm no more than giving it at the counter", async () => {
    const menu = { catalog: { categories: [{ id: "c1", title: { en: "Drinks" } }], products: [{ id: "p1", title: { en: "Latte" }, priceMinor: 5000, categoryIds: ["c1"] }, { id: "p2", title: { en: "Cake" }, priceMinor: 8000, categoryIds: ["c1"] }] }, profile: {} };
    const gift = { v: 1, kind: "deal", deal: { kind: "buy_get", productIds: ["p1"], buy: 0, get: 1 }, items: [{ id: "p1", en: "Latte", ar: "Latte" }] };
    await raw.batch([raw.prepare("UPDATE page_publications SET snapshot_json=? WHERE id='cost-pub'").bind(JSON.stringify(menu)),
      raw.prepare("INSERT INTO loyalty_gifts (id,business_id,name_en,name_ar,gift_json,created_at) VALUES ('gift0001','cost-business','A free latte','A free latte',?,'now')").bind(JSON.stringify(gift)),
      raw.prepare("UPDATE loyalty_programs SET gift_id='gift0001'")]);
    forgetOrderPages();
    const stampsOf = async (phone: string) => { for (let n = 0; n < 5; n += 1) expect((await staff(counter + "/stamp", { phone, idempotencyKey: `gift-${phone}-${n}` })).status).toBe(201); };
    // the code the guest's own phone holds after its PIN
    const codeOf = async (phone: string) => {
      const card = (await raw.prepare("SELECT id FROM loyalty_cards WHERE phone_key=?").bind(await phoneKey(loyaltyPhoneSecret(env), "cost-business", normalizePhone(phone)!)).first<{ id: string }>())!;
      return cardCode(loyaltyCardSecret(env), "cost-business", card.id, 0);
    };
    await stampsOf("01077777777"); await stampsOf("01088888888");
    const lines = [{ id: "p1", name: "Latte", quantity: 1 }, { id: "p2", name: "Cake", quantity: 1 }];
    const plain = await measure(() => order({ tableNumber: "14", items: lines, expectTotalMinor: 13000 }));
    const plainConfirm = await measure(async () => staff(`${counter}/orders/${await lastOrder()}`, { action: "done" }));
    const shown = await codeOf("01077777777");
    const sent = await measure(() => order({ tableNumber: "15", items: lines, gift: shown, expectTotalMinor: 8000 }));
    expect([plain.value.status, sent.value.status]).toEqual([202, 202]);
    const used = await measure(async () => staff(`${counter}/orders/${await lastOrder()}`, { action: "done" }));
    expect(await used.value.json()).toMatchObject({ gift: { state: "used" } });
    const given = await measure(async () => staff(counter + "/redeem-token", { token: await codeOf("01088888888"), expectedRewardsRedeemed: 0, idempotencyKey: "gift-given-0001" }));
    expect(given.value.status).toBeLessThan(300);
    await stampsOf("01099999999");
    const held = await codeOf("01099999999"), phone = { "content-type": "application/json", "cf-connecting-ip": "192.0.2.253", cookie: `nx_pager=${crypto.randomUUID()}` }, orderId = crypto.randomUUID();
    const post = (path: string, body: unknown) => app.request(`/api/pager/cost-branch${path}`, { method: "POST", body: JSON.stringify(body), headers: phone }, env);
    expect((await post("", { idempotencyKey: orderId, customerName: "Sara", tableNumber: "16", items: lines, gift: held, expectTotalMinor: 8000 })).status).toBe(202);
    const cancel = await measure(() => post("/cancel", { orderId }));
    expect(cancel.value.status).toBe(200);
    for (const [name, cost] of Object.entries({ "order, no gift": plain, "order with a gift": sent, "Confirm, no gift": plainConfirm, "Confirm that uses a gift": used, "gift given at the counter": given, "guest cancel, gift goes back": cancel })) line(name, cost);
    if (process.env.COST_REPORT) await writeFile(process.env.COST_REPORT, report.join("\n") + "\n");
    expect([plain.written, plainConfirm.written]).toEqual([0, 0]);
    expect([sent.written, sent.book, cancel.written]).toEqual([1, 1, 1]);
    expect(used.written).toBeLessThanOrEqual(given.written + 1);
    expect(used.book).toBeLessThanOrEqual(2);
  });
});
