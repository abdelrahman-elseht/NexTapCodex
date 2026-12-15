import { readFile, readdir } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app, { scheduled } from "../../workers/phase1-foundation/src/index";
import { SCHEDULE_CATALOG_CRON } from "../../workers/phase1-foundation/src/cron-schedules";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { opaqueAvif } from "../fixtures/phase1-d1/avif-fixtures";

// A busy five-minute run: many scheduled offers start at once on pages whose live photos went missing from the public bucket, and every
// page's static copy is queued for repair. Cloudflare's free plan refuses the 1,001st subrequest of an invocation; the
// platform stand-in below does the same, so the test shows what the run does at the limit.

const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const publicFolder = new URL("../../workers/phase1-foundation/public", import.meta.url);
const PAGES = 12;
const PHOTOS_PER_PAGE = 12;
const PLATFORM_LIMIT = 1_000;
const measureOnly = Boolean(process.env.NEXTAP_CRON_MEASURE_ONLY);
const profile = {
  language: "en", direction: "ltr", brandName: "Busy", businessName: "Busy",
  logo: { src: "logo.svg", alt: "Busy" }, cover: { src: "cover.webp", alt: "Cover" },
  location: "Local", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
  actions: { directions: "https://example.test/map" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Busy" }, gallery: [] as unknown[], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "logo.svg", alt: "Busy" },
};

interface Platform { active: boolean; calls: number; refused: number; byKind: Record<string, number> }

/** Stand-in for Cloudflare's per-invocation count: every D1 query or batch and every R2/fetcher call while a cron runs. */
function platformCounted<T extends object>(target: T, platform: Platform, kind: string): T {
  const count = (name: string) => {
    if (!platform.active) return;
    if (platform.calls >= PLATFORM_LIMIT) { platform.refused += 1; throw new Error("Too many subrequests."); }
    platform.calls += 1;
    platform.byKind[`${kind}.${name}`] = (platform.byKind[`${kind}.${name}`] ?? 0) + 1;
  };
  const statement = (inner: object): object => new Proxy(inner, { get(object, key) {
    const value = Reflect.get(object, key, object) as unknown;
    if (typeof value !== "function") return value;
    return (...args: unknown[]) => {
      if (key === "bind") return statement((value as (...a: unknown[]) => object).apply(object, args));
      if (["first", "all", "run", "raw"].includes(String(key))) count("query");
      return (value as (...a: unknown[]) => unknown).apply(object, args);
    };
  } });
  const raw = new WeakMap<object, object>();
  return new Proxy(target, { get(object, key) {
    const value = Reflect.get(object, key, object) as unknown;
    if (typeof value !== "function") return value;
    return (...args: unknown[]) => {
      if (kind === "d1" && key === "prepare") {
        const real = (value as (...a: unknown[]) => object).apply(object, args);
        const wrapped = statement(real);
        raw.set(wrapped, real);
        return wrapped;
      }
      if (kind === "d1" && key === "batch") {
        count("batch");
        return (value as (s: object[]) => unknown).call(object, (args[0] as object[]).map((item) => raw.get(item) ?? item));
      }
      if (kind !== "d1") count(String(key));
      return (value as (...a: unknown[]) => unknown).apply(object, args);
    };
  } });
}

describe("cron run near the subrequest limit", () => {
  let runtime: Miniflare | undefined;
  afterEach(async () => { await runtime?.dispose(); });

  it("stops before the limit, leaves no work stuck, and finishes the rest on later runs without doing any twice", async () => {
    runtime = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "cron-budget" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const rawDb = await runtime.getD1Database("DB");
    for (const name of (await readdir("infra/cloudflare/d1/migrations")).filter((file) => file.endsWith(".sql")).sort()) {
      const source = await readFile(`infra/cloudflare/d1/migrations/${name}`, "utf8");
      for (const sql of source.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(sql)) await rawDb.prepare(sql).run();
      }
    }
    await rawDb.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    await rawDb.prepare("INSERT INTO staff_slug_capabilities (subject, granted_by, granted_at) VALUES ('test-admin', 'test-admin', '2026-11-30T00:00:00Z')").run();
    const ASSETS = { fetch: async (input: string) => {
      try { return new Response(await readFile(new URL(`.${new URL(input).pathname}`, `${publicFolder.href}/`))); }
      catch { return new Response("missing", { status: 404 }); }
    } };
    const platform: Platform = { active: false, calls: 0, refused: 0, byKind: {} };
    const rawPublic = await runtime.getR2Bucket("PUBLIC_OUTPUT");
    const env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      DB: platformCounted(rawDb, platform, "d1"), PUBLIC_OUTPUT: platformCounted(rawPublic, platform, "public"),
      PRIVATE_MEDIA: platformCounted(await runtime.getR2Bucket("PRIVATE_MEDIA"), platform, "private"),
      LOOKUP_CACHE: await runtime.getKVNamespace("LOOKUP_CACHE"), ASSETS: platformCounted(ASSETS, platform, "assets"),
    } as unknown as Env;
    const request = (path: string, method = "GET", body?: unknown) => app.request(path, {
      method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }, env);
    const avif = Uint8Array.from(atob(opaqueAvif), (character) => character.charCodeAt(0));
    let serial = 0;

    const startAt = new Date(Date.now() + 120_000).toISOString();
    const endAt = new Date(Date.now() + 86_400_000).toISOString();
    for (let page = 0; page < PAGES; page += 1) {
      const pageId = `page-${page}`;
      const base = `/admin/businesses/busy-${page}/pages/${pageId}`;
      // One page per business (a business's second page is a branch, with its own rules).
      expect((await request("/admin/businesses", "POST", { businessId: `busy-${page}`, name: `Busy ${page}`, imagePlanTier: "T2" })).status).toBe(201);
      const created = await request(`/admin/businesses/busy-${page}/pages`, "POST", {
        pageId, title: pageId, slug: `busy-${page}`, language: "en", templateId: "profile-default", initialProfile: profile,
      });
      expect(created.status, `${page} ${await created.clone().text()}`).toBe(201);
      expect((await request(`${base}/publish`, "POST", { expectedDraftRevision: 1, operationId: `p${page}`, idempotencyKey: `p${page}` })).status).toBe(200);
      // New photos, published (a scheduled publish puts the live version back up, never the owner's unpublished draft).
      const ids: string[] = [];
      for (let photo = 0; photo < PHOTOS_PER_PAGE; photo += 1) {
        const bytes = avif.slice();
        bytes[bytes.byteLength - 1] = (bytes[bytes.byteLength - 1]! + ++serial) & 0xff;
        bytes[bytes.byteLength - 2] = (bytes[bytes.byteLength - 2]! + (serial >> 8)) & 0xff;
        const uploaded = await app.request(`${base}/media`, { method: "PUT", headers: { ...headers, "content-type": "image/avif" }, body: bytes }, env);
        expect(uploaded.status).toBe(201);
        ids.push((await uploaded.json() as { id: string }).id);
      }
      expect((await request(`${base}/sections/profile-view`, "PUT", { expectedRevision: 1, content: {
        ...profile, gallery: ids.map((id, index) => ({ src: "", alt: `Photo ${index}`, mediaAssetId: id })),
      } })).status).toBe(200);
      expect((await request(`${base}/publish`, "POST", { expectedDraftRevision: 2, operationId: `q${page}`, idempotencyKey: `q${page}` })).status).toBe(200);
      const saved = await request(`${base}/schedules/offer-${page}`, "PUT", {
        kind: "announcement", expectedRevision: 0, expectedGeneration: 0, timezone: "UTC", allDay: false,
        startsAtUtc: startAt, endsAtUtc: endAt, draft: { en: `Notice ${page}`, ar: "تنويه" }, idempotencyKey: `save-${page}`,
      });
      expect(saved.status).toBe(200);
      const schedule = await saved.json() as { revision: number; generation: number };
      expect((await request(`${base}/schedules/offer-${page}/publish`, "POST", {
        expectedRevision: schedule.revision, expectedGeneration: schedule.generation,
        operationId: `sp-${page}`, idempotencyKey: `sp-${page}`,
      })).status).toBe(200);
    }
    // The live photos go missing from the public bucket (as after an outage), so each scheduled publish copies them again.
    for (let listed = await rawPublic.list({ prefix: "media/" }); listed.objects.length; listed = await rawPublic.list({ prefix: "media/" })) {
      await rawPublic.delete(listed.objects.map((object) => object.key));
    }
    // Every page's static copy is also queued for the repair (as after an outage).
    await rawDb.prepare("INSERT INTO static_page_sync (page_id, queued_at) SELECT id, '2026-01-01T00:00:00Z' FROM business_pages WHERE true ON CONFLICT(page_id) DO UPDATE SET queued_at = excluded.queued_at").run();

    const workStates = async () => (await rawDb.prepare(`SELECT state, COUNT(*) AS n FROM page_schedule_work
      WHERE transition = 'start' GROUP BY state ORDER BY state`).all<{ state: string; n: number }>()).results;
    const runs: Array<{ calls: number; refused: number; byKind: Record<string, number>; work: unknown; staticQueued: number }> = [];
    for (let run = 0; run < 8; run += 1) {
      Object.assign(platform, { active: true, calls: 0, refused: 0, byKind: {} });
      const promises: Promise<unknown>[] = [];
      await scheduled({ scheduledTime: Date.parse(startAt) + run * 300_000, cron: SCHEDULE_CATALOG_CRON, noRetry() {} }, env, {
        waitUntil(promise: Promise<unknown>) { promises.push(promise); }, passThroughOnException() {},
      } as never);
      await Promise.allSettled(promises);
      platform.active = false;
      const staticQueued = (await rawDb.prepare("SELECT COUNT(*) AS n FROM static_page_sync").first<{ n: number }>())!.n;
      runs.push({ calls: platform.calls, refused: platform.refused, byKind: { ...platform.byKind }, work: await workStates(), staticQueued });
      const pending = (await workStates()).filter((row) => row.state !== "completed").reduce((sum, row) => sum + row.n, 0);
      if (pending === 0 && staticQueued === 0) break;
    }
    const publications = (await rawDb.prepare(`SELECT page_id, COUNT(*) AS n FROM page_publications GROUP BY page_id`).all<{ n: number }>()).results;
    if (process.env.NEXTAP_PRINT_COUNTS || measureOnly) process.stderr.write(`${JSON.stringify({ runs, publications })}\n`);
    if (measureOnly) return;

    // No run reaches the platform limit, and none is refused a call.
    for (const run of runs) {
      expect(run.refused).toBe(0);
      expect(run.calls).toBeLessThanOrEqual(900);
    }
    // The first run stopped early, so the work took more than one run.
    expect(runs.length).toBeGreaterThan(1);
    // All work is done, none is left claimed, none failed, and every page was published exactly once by the cron.
    expect(await workStates()).toEqual([{ state: "completed", n: PAGES }]);
    expect(runs.at(-1)!.staticQueued).toBe(0);
    expect(publications).toHaveLength(PAGES);
    for (const row of publications) expect(row.n).toBe(3); // two owner publishes, then one by the cron
    // Each live page links only to photos the public bucket holds.
    for (let page = 0; page < PAGES; page += 1) {
      const html = await (await rawPublic.get(`b/busy-${page}`))!.text();
      expect(html).toContain(`Notice ${page}`);
      const media = [...new Set([...html.matchAll(/\/media\/([A-Za-z0-9_%.-]+\.avif)/g)].map((match) => `media/${match[1]}`))];
      expect(media).toHaveLength(PHOTOS_PER_PAGE);
      for (const key of media) expect(await rawPublic.head(key), key).not.toBeNull();
    }
  }, 300_000);
});
