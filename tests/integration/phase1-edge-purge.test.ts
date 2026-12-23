// Guard for the one-day edge time (owner decision 2026-12-16): the CDN keeps a guest page file a day, so every code path
// that writes or removes one must purge its URLs, and a failed purge must be retried by the cron. Each step below drives one
// path through the real routes (or the cron) and asserts the purge list sent to Cloudflare. Excludes the static host's file
// contents (phase1-static-host.test.ts) and the version file's behaviour (phase1-menu-version.test.ts).
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app, { scheduled } from "../../workers/phase1-foundation/src/index";
import { SCHEDULE_CATALOG_CRON } from "../../workers/phase1-foundation/src/cron-schedules";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { sha256Hex } from "../../workers/phase1-foundation/src/domain/digests";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0", "x-owner-page-publish-module-revision": "1" };
const ORIGIN = "https://nextap.example";
const ONE_DAY = "public, max-age=60, s-maxage=86400";
const page = "/admin/businesses/eb/pages/ep";

describe("every change to a cached guest file purges its URLs", () => {
  let miniflare: Miniflare;
  let env: Env;
  let DB: Env["DB"];
  let bucket: Env["PUBLIC_OUTPUT"];
  let calls: string[][] = [];
  let failPurge = false;

  beforeEach(async () => {
    calls = [];
    failPurge = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (!String(input).includes("/purge_cache")) return new Response("{}", { status: 200 });
      if (failPurge) return new Response("{}", { status: 500 });
      calls.push((JSON.parse(String((init as RequestInit).body)) as { files: string[] }).files);
      return new Response("{}", { status: 200 });
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-edge-purge" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'now','now')").run();
    await DB.prepare("INSERT INTO staff_slug_capabilities (subject, granted_by, granted_at) VALUES ('test-admin','test-admin','2026-11-30T00:00:00Z')").run();
    bucket = await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"];
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB, PUBLIC_OUTPUT: bucket,
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience",
      PUBLIC_PROFILE_ORIGIN: ORIGIN, CACHE_PURGE_ZONE_ID: "a".repeat(32), CACHE_PURGE_API_TOKEN: "token" };
    await send("/admin/businesses", "POST", { businessId: "eb", name: "Edge business", imagePlanTier: "T2" });
    await send("/admin/businesses/eb/pages", "POST", { pageId: "ep", title: "Main", slug: "edge", language: "en",
      templateId: "profile-default", initialProfile: northsideDemoProfile });
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om','oi','eb','owner',3,'now','now')`),
      DB.prepare("UPDATE business_pages SET business_type_preset_id='restaurant' WHERE id='ep'"),
    ]);
  });

  afterEach(async () => { vi.restoreAllMocks(); await miniflare?.dispose(); });

  const send = (path: string, method = "GET", body?: unknown, headers: Record<string, string> = staff) =>
    app.request(path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
  const ok = async (response: Response | Promise<Response>, statuses: number[] = [200, 204]) => {
    const awaited = await response;
    expect(statuses, await awaited.clone().text()).toContain(awaited.status);
    return awaited;
  };
  const num = async (sql: string) => (await DB.prepare(sql).first<{ n: number }>())!.n;
  const draftRevision = () => num("SELECT draft_revision AS n FROM business_pages WHERE id='ep'");
  const purged = () => calls.flat();
  /** The four URLs every page sync purges for a slug: the page, its free-item page, its waiter page and its version file. */
  const pageUrls = (slug: string) => ["", "/free", "/waiter", "/v"].map((suffix) => `${ORIGIN}/b/${slug}${suffix}`);
  const expectPurged = (urls: string[]) => expect(purged()).toEqual(expect.arrayContaining(urls));
  const publish = async (id: string) => (await (await ok(send(`${page}/publish`, "POST", { expectedDraftRevision: await draftRevision(),
    operationId: id, idempotencyKey: id }))).json()) as { publicationId: string; version: number };
  const cron = async (at: number) => {
    const waits: Promise<unknown>[] = [];
    await scheduled({ scheduledTime: at, cron: SCHEDULE_CATALOG_CRON, noRetry() {} }, env,
      { waitUntil: (promise: Promise<unknown>) => { waits.push(promise); }, passThroughOnException() {} } as never);
    await Promise.all(waits);
  };
  const saveCatalog = async (price: number) => {
    const revision = await num("SELECT revision AS n FROM page_catalogs WHERE page_id='ep'").catch(() => 1);
    await ok(send(`${page}/catalog`, "PUT", { expectedRevision: revision, products: [{ id: "latte", productCode: "latte",
      title: { en: "Latte", ar: "لاتيه" }, options: [], priceMinor: price, visible: true, priceVisible: true }] }));
    return num("SELECT revision AS n FROM page_catalogs WHERE page_id='ep'");
  };
  const schedule = async (id: string, kind: string, draft: unknown, times: { startsAtUtc?: string; endsAtUtc?: string } = {}) => {
    const saved = await (await ok(send(`${page}/schedules/${id}`, "PUT", { kind, expectedRevision: 0, expectedGeneration: 0, timezone: "UTC",
      allDay: false, ...times, draft, idempotencyKey: `save-${id}` }))).json() as { revision: number; generation: number };
    const published = await (await ok(send(`${page}/schedules/${id}/publish`, "POST", { expectedRevision: saved.revision,
      expectedGeneration: saved.generation, operationId: `publish-${id}`, idempotencyKey: `publish-${id}` }))).json() as
      { revision?: number; generation?: number; schedule?: { revision: number; generation: number } };
    return published.schedule ?? { revision: published.revision!, generation: published.generation! };
  };

  it("purges the right URLs for each path that writes or removes a cached guest file", async () => {
    // Catalog: the stable reference catalogs/<pageId>/current.json (kept a day) is purged each time it is written.
    const firstRevision = await saveCatalog(100);
    await ok(send(`${page}/catalog/publish`, "POST", { expectedRevision: firstRevision }));
    expectPurged([`${ORIGIN}/catalogs/ep/current.json`]);
    expect((await bucket.head("catalogs/ep/current.json"))!.httpMetadata?.cacheControl).toBe(ONE_DAY);

    // Staff publish: the page, free, waiter and version files, and the shared not-found page the first publish writes.
    calls = [];
    const first = await publish("edge-1");
    expectPurged([...pageUrls("edge"), `${ORIGIN}/b/404.html`]);
    for (const key of ["b/edge", "b/404.html"]) expect((await bucket.head(key))!.httpMetadata?.cacheControl, key).toBe(ONE_DAY);
    expect((await bucket.head("b/edge/free"))!.httpMetadata?.cacheControl).toBe(ONE_DAY);
    expect((await bucket.head("b/edge/v"))!.httpMetadata?.cacheControl).toBe("public, max-age=0, s-maxage=86400");

    // Owner publish.
    calls = [];
    await ok(send("/owner/businesses/eb/pages/ep/publish", "POST", { expectedDraftRevision: await draftRevision(),
      operationId: "edge-owner", idempotencyKey: "edge-owner" }, owner));
    expectPurged(pageUrls("edge"));

    // Owner "Sold out today": a republish of the live page.
    calls = [];
    await ok(send("/owner/businesses/eb/pages/ep/catalog/products/latte/sold-out", "PUT", { soldOut: true, idempotencyKey: "edge-sold" }, owner));
    expectPurged(pageUrls("edge"));

    // Staff tier change: every live page of the business is republished.
    calls = [];
    const tier = await (await ok(send("/admin/businesses/eb/plan-tier"))).json() as { revision: number };
    await ok(send("/admin/businesses/eb/plan-tier", "PUT", { tier: 3, reason: "Edge purge test", expectedRevision: tier.revision }));
    expectPurged(pageUrls("edge"));

    // Scheduled offer start and end (the cron publishes the live content with the offer, then without it).
    const startAt = new Date(Date.now() + 120_000).toISOString();
    const endAt = new Date(Date.now() + 240_000).toISOString();
    await schedule("offer", "offer", { productIds: ["latte"], discount: { type: "percent", value: 20 } }, { startsAtUtc: startAt, endsAtUtc: endAt });
    calls = [];
    await cron(Date.parse(startAt));
    expectPurged(pageUrls("edge"));
    calls = [];
    await cron(Date.parse(endAt));
    expectPurged(pageUrls("edge"));

    // Cancelling a live schedule republishes the page without it.
    const weekly = await schedule("weekly", "weekly_hours", [{ weekday: 1, startMinute: 540, endMinute: 1020, allDay: false }]);
    calls = [];
    await ok(send(`${page}/schedules/weekly/cancel`, "POST", { expectedRevision: weekly.revision, expectedGeneration: weekly.generation,
      idempotencyKey: "edge-cancel" }));
    expectPurged(pageUrls("edge"));

    // Availability: unavailable, takedown and available again each purge (the files are deleted or written back). The version
    // file is gone after the first, so only the three page addresses are purged for takedown.
    for (const [state, id] of [["unavailable", "a1"], ["takedown", "a2"], ["available", "a3"]] as const) {
      calls = [];
      await ok(send(`${page}/availability`, "POST", { state, reason: "edge test", operationId: id, idempotencyKey: id }));
      expectPurged(state === "takedown" ? pageUrls("edge").slice(0, 3) : pageUrls("edge"));
    }
    expect(await bucket.head("b/edge")).not.toBeNull();

    // Page archive and restore (a branch page: the main page can only go with its business, below).
    const branch = await (await ok(send("/admin/businesses/eb/branches", "POST", { parentPageId: "ep", title: "Branch", slug: "edge-branch",
      language: "en", templateId: "profile-default", initialProfile: northsideDemoProfile }, staff), [201])).json() as { pageId: string };
    for (const action of ["archive", "restore"]) {
      calls = [];
      const revision = await num(`SELECT revision AS n FROM business_pages WHERE id='${branch.pageId}'`);
      await ok(send(`/admin/businesses/eb/pages/${branch.pageId}/${action}`, "POST", { expectedRevision: revision, reason: "edge test" }));
      expectPurged(pageUrls("edge-branch").slice(0, 3));
    }

    // Business archive and restore (staff): every page of the business.
    for (const action of ["archive", "restore"]) {
      calls = [];
      const revision = await num("SELECT revision AS n FROM businesses WHERE id='eb'");
      await ok(send(`/admin/businesses/eb/${action}`, "POST", { expectedRevision: revision, reason: "edge test" }));
      expectPurged(pageUrls("edge"));
    }

    // Rollback to the first publication.
    calls = [];
    const current = await num("SELECT publication_version AS n FROM business_pages WHERE id='ep'");
    await ok(send(`${page}/rollback`, "POST", { publicationId: first.publicationId, expectedVersion: current,
      operationId: "edge-back", idempotencyKey: "edge-back" }));
    expectPurged(pageUrls("edge"));

    // Slug rename by staff: the old slug (now an alias) and the new one.
    calls = [];
    await ok(send(`${page}/slug`, "POST", { slug: "edge-two", expectedRevision: await draftRevision() }));
    expectPurged([...pageUrls("edge"), ...pageUrls("edge-two")]);

    // Slug change request approved by staff.
    await DB.prepare(`INSERT INTO slug_change_requests(id,page_id,business_id,requester_id,proposed_slug,reason,created_at)
      VALUES ('sr1','ep','eb','owner-1','edge-three','Requested by owner','2026-12-01T00:00:00Z')`).run();
    calls = [];
    await ok(send("/admin/businesses/eb/slug-change-requests/sr1/decision", "POST",
      { decision: "approved", reason: "Verified", expectedRevision: await draftRevision() }));
    expectPurged([...pageUrls("edge"), ...pageUrls("edge-two"), ...pageUrls("edge-three")]);

    // Second-language page: written with its own version file, then removed again when the switch goes off.
    const bilingual = { ...northsideDemoProfile, languageSwitch: true, i18n: { ar: { businessName: "إيدج" } } };
    await ok(send(`${page}/sections/profile-view`, "PUT", { expectedRevision: await draftRevision(), content: bilingual }));
    calls = [];
    await publish("edge-bi");
    expectPurged([...pageUrls("edge-three"), `${ORIGIN}/b/edge-three/ar`, `${ORIGIN}/b/edge-three/ar/v`]);
    expect((await bucket.head("b/edge-three/ar"))!.httpMetadata?.cacheControl).toBe(ONE_DAY);
    await ok(send(`${page}/sections/profile-view`, "PUT", { expectedRevision: await draftRevision(), content: { ...bilingual, languageSwitch: false } }));
    calls = [];
    await publish("edge-mono");
    expect(await bucket.head("b/edge-three/ar")).toBeNull();
    expectPurged([`${ORIGIN}/b/edge-three/ar`, `${ORIGIN}/b/edge-three/ar/v`]);

    // Catalog rollback rewrites the reference too.
    const secondRevision = await saveCatalog(200);
    await ok(send(`${page}/catalog/publish`, "POST", { expectedRevision: secondRevision }));
    calls = [];
    await ok(send(`${page}/catalog/rollback`, "POST", { expectedPublishedRevision: secondRevision, targetRevision: firstRevision }));
    expectPurged([`${ORIGIN}/catalogs/ep/current.json`]);
  });

  it("a page written under the old 60-second policy is written again and purged at its next sync", async () => {
    await publish("edge-1");
    const stored = (await bucket.get("b/edge"))!;
    await bucket.put("b/edge", await stored.arrayBuffer(), { httpMetadata: { contentType: "text/html; charset=utf-8", cacheControl: "public, max-age=60, s-maxage=60" },
      customMetadata: stored.customMetadata ?? {} });
    calls = [];
    await DB.prepare("INSERT INTO static_page_sync (page_id, queued_at) VALUES ('ep', '2026-01-01T00:00:00.000Z')").run();
    await cron(Date.now());
    expect((await bucket.head("b/edge"))!.httpMetadata?.cacheControl).toBe(ONE_DAY);
    expectPurged(pageUrls("edge"));
  });

  it("a purge that fails keeps the queue row and the cron purges again; the same for the catalog reference", async () => {
    failPurge = true;
    await publish("edge-1");
    expect(purged()).toEqual([]);
    expect(await num("SELECT COUNT(*) AS n FROM static_page_sync")).toBe(1);
    failPurge = false;
    await DB.prepare("UPDATE static_page_sync SET queued_at='2026-01-01T00:00:00.000Z'").run();
    await cron(Date.now());
    expectPurged(pageUrls("edge"));
    expect(await num("SELECT COUNT(*) AS n FROM static_page_sync")).toBe(0);

    failPurge = true;
    const revision = await saveCatalog(100);
    const published = await send(`${page}/catalog/publish`, "POST", { expectedRevision: revision });
    expect(published.status).toBe(202);
    expect(await num("SELECT COUNT(*) AS n FROM catalog_reference_reconciliation")).toBe(1);
    failPurge = false;
    calls = [];
    await cron(Date.now());
    expectPurged([`${ORIGIN}/catalogs/ep/current.json`]);
    expect(await num("SELECT COUNT(*) AS n FROM catalog_reference_reconciliation")).toBe(0);
  });

  it("shared plain-named files keep the one-day time, are purged when they change, and a failed purge is tried again", async () => {
    // A fresh copy of the module, because it remembers which shared files it already checked.
    vi.resetModules();
    const host = await import("../../workers/phase1-foundation/src/domain/public-static-host");
    expect(host.SHARED_STATIC_FILES.filter((file) => file.cacheControl.includes("s-maxage=60"))).toEqual([]);
    const files = new Map<string, Uint8Array>(host.SHARED_STATIC_FILES.map((file, index) => [file.path, new TextEncoder().encode(`// shared file ${index}`)]));
    const source = async (path: string) => files.get(path) ?? null;
    const target = { ...env, PUBLIC_OUTPUT: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PUBLIC_OUTPUT"] };
    failPurge = true;
    await expect(host.storeSharedStaticFiles(target, source)).rejects.toThrow("cache_purge_failed_500");
    failPurge = false;
    // R2 already holds the files, but the purge that failed is still owed.
    await host.storeSharedStaticFiles(target, source);
    expect(purged()).toEqual(expect.arrayContaining([`${ORIGIN}/profile-assets/waiter.js`, `${ORIGIN}/b/404.html`]));
    expect((await target.PUBLIC_OUTPUT.head("profile-assets/waiter.js"))!.httpMetadata?.cacheControl).toBe(ONE_DAY);
    calls = [];
    await host.storeSharedStaticFiles(target, source);
    expect(purged()).toEqual([]);
    // A copy stored under an older cache policy is written again even though its bytes did not change.
    const bytes = new TextEncoder().encode("x") as Uint8Array<ArrayBuffer>;
    const hash = await sha256Hex(bytes);
    expect(await host.putStaticOnce(target.PUBLIC_OUTPUT, "probe.js", bytes, hash, "text/javascript", "public, max-age=60, s-maxage=60")).toBe(true);
    expect(await host.putStaticOnce(target.PUBLIC_OUTPUT, "probe.js", bytes, hash, "text/javascript", ONE_DAY)).toBe(true);
    expect(await host.putStaticOnce(target.PUBLIC_OUTPUT, "probe.js", bytes, hash, "text/javascript", ONE_DAY)).toBe(false);
  });
});
