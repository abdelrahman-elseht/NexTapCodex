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

  it("rejects a page ID from another business before calling the analytics provider", async () => {
    await createFixtureBusiness();
    const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
    await app.request("/admin/businesses", { method: "POST", headers,
      body: JSON.stringify({ businessId: "other-business", name: "Other Studio", imagePlanTier: "T2" }) }, env);
    await app.request("/admin/businesses/other-business/pages", { method: "POST", headers,
      body: JSON.stringify({ pageId: "other-page", title: "Other", slug: "other-profile", language: "en", templateId: "profile-default", initialProfile: profile }) }, env);
    let providerCalls = 0;
    env.GA4_REPORTS = { fetch: async () => { providerCalls += 1; return Response.json({ rows: [] }); } } as unknown as NonNullable<Env["GA4_REPORTS"]>;

    const response = await app.request("/admin/businesses/security-business/pages/other-page/tracking/report?fromUtcDay=2026-11-01&throughUtcDay=2026-11-30", {
      headers: { "x-local-test-staff": "test-admin" },
    }, env);

    expect(response.status).toBe(404);
    expect(providerCalls).toBe(0);
  });

  it("labels branch report sources and returns only complete page-scoped GA4 data", async () => {
    await createFixtureBusiness();
    let query: Record<string, unknown> | undefined;
    env.GA4_REPORTS = { fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      query = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return Response.json({ status: "available", complete: true, actions: [{ action: "phone", count: 2 }], products: [] });
    } } as unknown as NonNullable<Env["GA4_REPORTS"]>;
    await env.DB.prepare(`INSERT INTO page_tracking_settings(page_id,revision,selected_actions_json,selected_product_ids_json,updated_at)
      VALUES ('security-page',1,'["phone"]','[]','2026-11-30')`).run();
    const response = await app.request("/admin/businesses/security-business/pages/security-page/tracking/report?fromUtcDay=2026-11-01&throughUtcDay=2026-11-30", {
      headers: { "x-local-test-staff": "test-admin" },
    }, env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ businessId: "security-business", pageId: "security-page",
      viewsSource: "cloudflare-web-analytics", trackingSource: "ga4-data-api", status: "available",
      report: { actions: [{ action: "phone", count: 2 }], products: [] } });
    expect(query).toEqual({ businessId: "security-business", pageId: "security-page", fromUtcDay: "2026-11-01",
      throughUtcDay: "2026-11-30", actions: ["phone"], productIds: [] });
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
