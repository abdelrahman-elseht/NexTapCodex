import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";

const migrationsDirectory = resolve("infra/cloudflare/d1/migrations");
const profile = {
  language: "en", direction: "ltr", brandName: "Security Studio", businessName: "Security Studio",
  logo: { src: "/logo.svg", alt: "Security Studio" }, cover: { src: "/cover.webp", alt: "Studio" },
  location: "Toronto", openStatus: "Open", rating: "5.0", contact: { phone: "+14165550148" },
  actions: { directions: "https://maps.example.test" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Synthetic private profile content." }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "/logo.svg", alt: "Security Studio" },
};

describe("Phase 1 security route boundaries", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-security-routes" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"],
      kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    const migrationNames = (await readdir(migrationsDirectory)).filter((name) => name.endsWith(".sql")).sort();
    for (const name of migrationNames) {
      const migration = (await readFile(join(migrationsDirectory, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z'),
             ('test-reader', 'auditor', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z'),
             ('test-auditor', 'auditor', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("asset not found", { status: 404 }) } as unknown as Env["ASSETS"],
    } satisfies Env;
  });

  afterEach(async () => miniflare?.dispose());

  it("refuses writes to the staff and owner apps from another site's page, and keeps their answers out of other sites' frames", async () => {
    const write = (extra: Record<string, string>) => app.request("http://staff.example.test/admin/businesses", {
      method: "POST", headers: { "content-type": "text/plain", "x-local-test-staff": "test-admin", ...extra },
      body: JSON.stringify({ businessId: "cross-site-business", name: "Cross Site", imagePlanTier: "T2" }),
    }, env);
    for (const extra of [{ "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }, { origin: "https://evil.example.test" }]) {
      const refused = await write(extra);
      expect(refused.status).toBe(403);
      expect(await refused.json()).toEqual({ error: "cross_site_request" });
    }
    const ownerWrite = await app.request("http://owner.example.test/owner/sign-out", { method: "POST", headers: { "sec-fetch-site": "cross-site" } }, env);
    expect(ownerWrite.status).toBe(403);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM businesses WHERE id = 'cross-site-business'").first("n")).toBe(0);
    const sameOrigin = await write({ "sec-fetch-site": "same-origin", origin: "http://staff.example.test" });
    expect(sameOrigin.status).toBe(201);
    expect(sameOrigin.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    const read = await app.request("http://staff.example.test/admin/businesses", { headers: { "x-local-test-staff": "test-admin", "sec-fetch-site": "cross-site" } }, env);
    expect(read.status).not.toBe(403);
  });

  async function createFixtureBusiness(): Promise<void> {
    const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
    const business = await app.request("/admin/businesses", {
      method: "POST", headers,
      body: JSON.stringify({ businessId: "security-business", name: "Security Studio", imagePlanTier: "T2" }),
    }, env);
    expect(business.status).toBe(201);
    const page = await app.request("/admin/businesses/security-business/pages", {
      method: "POST", headers,
      body: JSON.stringify({ pageId: "security-page", title: "Security Profile", slug: "security-profile", language: "en", templateId: "profile-default", initialProfile: profile }),
    }, env);
    expect(page.status).toBe(201);
  }

  it("answers a second main page with 409 instead of a server error", async () => {
    await createFixtureBusiness();
    const second = await app.request("/admin/businesses/security-business/pages", {
      method: "POST", headers: { "content-type": "application/json", "x-local-test-staff": "test-admin" },
      body: JSON.stringify({ pageId: "security-page-2", title: "Again", slug: "security-again", language: "en", templateId: "profile-default", initialProfile: profile }),
    }, env);
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ error: "main_page_exists" });
    const slug = await env.DB.prepare("SELECT 1 AS found FROM slug_registry WHERE slug='security-again'").first();
    expect(slug).toBeNull();
  });

  it("renders the local preview of a draft that misses newer profile fields", async () => {
    await createFixtureBusiness();
    const older = Object.fromEntries(Object.entries(profile).filter(([key]) => !["payments", "faqs", "branches"].includes(key)));
    await env.DB.prepare("UPDATE page_sections SET content_json=? WHERE page_id='security-page'").bind(JSON.stringify(older)).run();
    const preview = await app.request("/local/preview/security-page", { headers: { "x-local-test-staff": "test-admin" } }, env);
    expect(preview.status).toBe(200);
  });

  it("requires a page-business grant for local preview while allowing a granted reader", async () => {
    await createFixtureBusiness();
    const readerHeaders = { "x-local-test-staff": "test-reader" };
    const denied = await app.request("/local/preview/security-page", { headers: readerHeaders }, env);
    expect(denied.status).toBe(403);

    await env.DB.prepare(`INSERT INTO staff_business_grants (subject, business_id, granted_by, created_at)
      VALUES ('test-reader', 'security-business', 'test-admin', '2026-11-30T00:00:00Z')`).run();
    const allowed = await app.request("/local/preview/security-page", { headers: readerHeaders }, env);
    expect(allowed.status).toBe(200);
    expect(await allowed.text()).toContain("Synthetic private profile content.");
  });

  it("enforces write capability separately from business grants without changing drafts", async () => {
    await createFixtureBusiness();
    await env.DB.prepare(`INSERT INTO staff_business_grants (subject, business_id, granted_by, created_at)
      VALUES ('test-auditor', 'security-business', 'test-admin', '2026-11-30T00:00:00Z')`).run();
    const before = await env.DB.prepare("SELECT draft_revision FROM business_pages WHERE id = 'security-page'")
      .first<{ draft_revision: number }>();

    const response = await app.request("/admin/businesses/security-business/pages/security-page/sections/profile-view", {
      method: "PUT",
      headers: { "content-type": "application/json", "x-local-test-staff": "test-auditor" },
      body: JSON.stringify({ expectedRevision: 1, content: { ...profile, about: { heading: "Changed", body: "Unauthorized" } } }),
    }, env);
    expect(response.status).toBe(403);
    expect(await env.DB.prepare("SELECT draft_revision FROM business_pages WHERE id = 'security-page'")
      .first<{ draft_revision: number }>()).toEqual(before);
    expect(JSON.parse((await env.DB.prepare(`SELECT content_json FROM page_sections
      WHERE page_id = 'security-page' AND section_kind = 'profile-view'`).first<{ content_json: string }>())!.content_json))
      .toEqual(profile);
  });

  it("rejects a page ID from another business before reading any tap totals", async () => {
    await createFixtureBusiness();
    const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
    await app.request("/admin/businesses", { method: "POST", headers,
      body: JSON.stringify({ businessId: "other-business", name: "Other Studio", imagePlanTier: "T2" }) }, env);
    await app.request("/admin/businesses/other-business/pages", { method: "POST", headers,
      body: JSON.stringify({ pageId: "other-page", title: "Other", slug: "other-profile", language: "en", templateId: "profile-default", initialProfile: profile }) }, env);
    await env.DB.prepare(`INSERT INTO page_tap_days(page_id,day,kind,item_id,taps,updated_at)
      VALUES ('other-page','2026-11-05','a','phone',9,'2026-11-06')`).run();

    const response = await app.request("/admin/businesses/security-business/pages/other-page/tracking/report?fromUtcDay=2026-11-01&throughUtcDay=2026-11-30", {
      headers: { "x-local-test-staff": "test-admin" },
    }, env);

    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("phone");
  });

  it("reports the page's own nightly tap totals with Pro, with 0 for buttons nobody tapped, and nothing without it", async () => {
    await createFixtureBusiness();
    const notInPlan = await app.request("/admin/businesses/security-business/pages/security-page/tracking/report?fromUtcDay=2026-11-01&throughUtcDay=2026-11-30", {
      headers: { "x-local-test-staff": "test-admin" },
    }, env);
    expect(await notInPlan.json()).toMatchObject({ status: "not_in_plan", requiredTier: 1, requiredPro: true });
    await env.DB.prepare("UPDATE businesses SET plan_pro=1 WHERE id='security-business'").run();
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO page_tap_days(page_id,day,kind,item_id,taps,updated_at) VALUES
        ('security-page','2026-11-03','a','phone',2,'x'),('security-page','2026-11-04','a','phone',3,'x'),
        ('security-page','2026-10-31','a','phone',50,'x')`),
      env.DB.prepare(`INSERT INTO tap_rollup_days(time_zone,day,rows,finished_at) VALUES ('Africa/Cairo','2026-11-04',1,'x')`),
    ]);
    const response = await app.request("/admin/businesses/security-business/pages/security-page/tracking/report?fromUtcDay=2026-11-01&throughUtcDay=2026-11-30", {
      headers: { "x-local-test-staff": "test-admin" },
    }, env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ businessId: "security-business", pageId: "security-page",
      trackingSource: "nextap-tap-counter", status: "available", countedThrough: "2026-11-04",
      report: { actions: [{ action: "phone", count: 5 }, { action: "directions", count: 0 }, { action: "catalog", count: 0 }], products: [] },
      // day by day for the staff screen: only days with taps, inside the range
      days: [{ day: "2026-11-03", counts: [{ key: "action:phone", count: 2 }] }, { day: "2026-11-04", counts: [{ key: "action:phone", count: 3 }] }] });
  });

  it("reports missing public delivery settings: production answers 503, staging stays 200 until its hostname exists", async () => {
    const base = { PUBLIC_PROFILE_ORIGIN: undefined, CACHE_PURGE_ZONE_ID: undefined, CACHE_PURGE_API_TOKEN: undefined };
    const missing = { publicOrigin: "missing", cacheZone: "missing", purgeToken: "missing" };
    const production = await app.request("/health", {}, { ...env, ...base, APP_ENV: "production" });
    expect(production.status).toBe(503);
    expect(await production.json()).toMatchObject({ status: "degraded", publicDelivery: missing });
    const staging = await app.request("/health", {}, { ...env, ...base, APP_ENV: "staging" });
    expect(staging.status).toBe(200);
    expect(await staging.json()).toMatchObject({ status: "degraded", environment: "staging", publicDelivery: missing });
    const ready = await app.request("/health", {}, { ...env, APP_ENV: "production", PUBLIC_PROFILE_ORIGIN: "https://nextap.example",
      CACHE_PURGE_ZONE_ID: "0123456789abcdef0123456789abcdef", CACHE_PURGE_API_TOKEN: "synthetic-purge-token" });
    expect(ready.status).toBe(200);
    const readyText = await ready.text();
    expect(JSON.parse(readyText)).toMatchObject({ status: "ok", publicDelivery: { publicOrigin: "ok", cacheZone: "ok", purgeToken: "ok" } });
    expect(readyText).not.toContain("synthetic-purge-token");
    const local = await (await app.request("/health", {}, env)).json() as Record<string, unknown>;
    expect(local.publicDelivery).toBeUndefined();
  });

  it("keeps health and enabled diagnostics free of secrets and object keys", async () => {
    const internalKey = "private/security-business/security-page/internal-object-key.avif";
    await env.PRIVATE_MEDIA.put(internalKey, "credential-value-that-must-not-leak");
    await env.LOOKUP_CACHE.put("internal-kv-object-key", "credential-value-that-must-not-leak");
    const health = await app.request("/health", {}, env);
    expect(health.status).toBe(200);
    const healthText = await health.text();
    expect(healthText).not.toMatch(/credential-value-that-must-not-leak|internal-object-key|internal-kv-object-key|PRIVATE_MEDIA|LOOKUP_CACHE/);

    env.DIAGNOSTICS_ENABLED = "true";
    const diagnostics = await app.request("/diagnostics", {
      headers: { "x-local-test-staff": "test-admin", authorization: "Bearer synthetic-sensitive-token" },
    }, env);
    expect(diagnostics.status).toBe(200);
    const diagnosticsText = await diagnostics.text();
    expect(diagnosticsText).not.toMatch(/synthetic-sensitive-token|credential-value-that-must-not-leak|internal-object-key|internal-kv-object-key|private\/security-business|PRIVATE_MEDIA|LOOKUP_CACHE/);
  });
});
