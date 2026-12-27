import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import { contentPrint } from "../../workers/phase1-foundation/src/domain/content-print";
import { updateSection } from "../../workers/phase1-foundation/src/domain/drafts";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { safeRequestPath } from "../../workers/phase1-foundation/src/security/redaction";

const migrationsDirectory = resolve("infra/cloudflare/d1/migrations");
const authHeaders = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const profile = {
  language: "en", direction: "ltr", brandName: "Test Studio", businessName: "Test Studio",
  logo: { src: "/logo.svg", alt: "Test Studio" }, cover: { src: "/cover.webp", alt: "Studio" },
  location: "Toronto", openStatus: "Open", rating: "5.0", contact: { phone: "+14165550148" },
  actions: { directions: "https://maps.example.test" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "A synthetic profile." }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "/logo.svg", alt: "Test Studio" },
};

describe("Phase 1 Worker runtime boundary", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({
      script: "",
      modules: true,
      compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-runtime" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"],
      kvNamespaces: ["LOOKUP_CACHE"],
      cache: false,
    }));
    const DB = await miniflare.getD1Database("DB");
    const migrationNames = (await readdir(migrationsDirectory)).filter((name) => name.endsWith(".sql")).sort();
    for (const name of migrationNames) {
      const migration = (await readFile(join(migrationsDirectory, name), "utf8"))
        .replace(/^\s*--.*$/gm, "");
      for (const statement of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities (subject, role, active, created_at, updated_at)
      VALUES ('test-admin', 'administrator', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z'),
             ('test-auditor', 'auditor', 1, '2026-11-30T00:00:00Z', '2026-11-30T00:00:00Z')`).run();
    env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT"),
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA"),
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE"),
      ASSETS: { fetch: async () => new Response("asset not found", { status: 404 }) },
    } as unknown as Env;
  });

  afterEach(async () => {
    await miniflare?.dispose();
  });

  it("gives the local site preview the demo page's pager target only when LOCAL_DEMO_PAGE_SLUG is set", async () => {
    // Without a target the preview's on-site orders never reach the pager and always show the "not sent" receipt.
    const withoutSlug = await (await app.request("/local/preview/site", { headers: authHeaders }, env)).text();
    expect(withoutSlug).toContain('"publicPageSlug":null');
    const demoEnv = { ...env, LOCAL_DEMO_PAGE_SLUG: "synthetic-profile" } as Env;
    const preview = await app.request("/local/preview/site", { headers: authHeaders }, demoEnv);
    expect(preview.status).toBe(200);
    expect(await preview.text()).toContain('"publicPageSlug":"synthetic-profile"');
  });

  it("shows the local demo's hours as a weekly schedule, grouped, with ?hours=weekly", async () => {
    const sample = await (await app.request("/local/preview/site", { headers: authHeaders }, env)).text();
    expect(sample).toContain("MON — FRI");
    const weekly = await (await app.request("/local/preview/site?hours=weekly", { headers: authHeaders }, env)).text();
    expect(weekly).toContain('class="day">Mon – Fri</span><span dir="auto" class="time">07:00–18:00</span>');
    expect(weekly).toContain('class="day">Saturday</span>');
    expect(weekly).not.toContain("MON — FRI");
    const arabic = await (await app.request("/local/preview/site?lang=ar&hours=weekly", { headers: authHeaders }, env)).text();
    expect(arabic).toContain("الاثنين – الجمعة");
  });

  it("creates, edits, previews, and publishes a granted synthetic business profile", async () => {
    const noIdentity = await app.request("/admin/businesses", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}),
    }, env);
    expect(noIdentity.status).toBe(401);

    const createdBusiness = await app.request("/admin/businesses", {
      method: "POST", headers: authHeaders,
      body: JSON.stringify({ businessId: "biz-runtime-001", name: "Runtime Studio", imagePlanTier: "T2" }),
    }, env);
    expect(createdBusiness.status).toBe(201);
    expect(await createdBusiness.json()).toEqual({ businessId: "biz-runtime-001" });

    const deniedCrossBusiness = await app.request("/admin/businesses/ungranted-business/pages", {
      method: "POST", headers: authHeaders,
      body: JSON.stringify({ pageId: "page-denied", title: "Denied", slug: "denied", language: "en", templateId: "profile-default", initialProfile: profile }),
    }, env);
    expect(deniedCrossBusiness.status).toBe(403);

    const deniedCapability = await app.request("/admin/businesses/biz-runtime-001/pages", {
      method: "POST", headers: { ...authHeaders, "x-local-test-staff": "test-auditor" },
      body: JSON.stringify({ pageId: "page-denied", title: "Denied", slug: "denied", language: "en", templateId: "profile-default", initialProfile: profile }),
    }, env);
    expect(deniedCapability.status).toBe(403);

    await env.DB.prepare(`INSERT INTO staff_business_grants (subject, business_id, granted_by, created_at)
      VALUES ('test-auditor', 'biz-runtime-001', 'test-admin', '2026-11-30T00:00:00Z')`).run();
    const grantedButUnauthorized = await app.request("/admin/businesses/biz-runtime-001/pages", {
      method: "POST", headers: { ...authHeaders, "x-local-test-staff": "test-auditor" },
      body: JSON.stringify({ pageId: "page-denied", title: "Denied", slug: "denied", language: "en", templateId: "profile-default", initialProfile: profile }),
    }, env);
    expect(grantedButUnauthorized.status).toBe(403);

    const stagingEnv = { ...env, APP_ENV: "staging" } as Env;
    const localHeaderOutsideLocal = await app.request("/admin/businesses", {
      method: "POST", headers: authHeaders,
      body: JSON.stringify({ businessId: "biz-staging-denied", name: "Denied", imagePlanTier: "T2" }),
    }, stagingEnv);
    expect(localHeaderOutsideLocal.status).toBe(401);

    const disabledDiagnostics = await app.request("/diagnostics", { headers: authHeaders }, env);
    expect(disabledDiagnostics.status).toBe(404);

    const enabledEnv = { ...env, DIAGNOSTICS_ENABLED: "true" } as Env;
    const diagnostics = await app.request("/diagnostics", { headers: authHeaders }, enabledEnv);
    expect(diagnostics.status).toBe(200);
    expect(await diagnostics.json()).toMatchObject({ environment: "local", requestPath: "/diagnostics" });
    expect(safeRequestPath("/local/live/c/private-card-token")).toBe("/local/live/c/[REDACTED]");

    const invalidBody = await app.request("/admin/businesses/biz-runtime-001/pages", {
      method: "POST", headers: authHeaders, body: "{invalid",
    }, env);
    expect(invalidBody.status).toBe(400);
    expect(await invalidBody.json()).toEqual({ error: "invalid_request" });

    const wrongMethod = await app.request("/admin/businesses/biz-runtime-001/pages", {
      method: "GET", headers: authHeaders,
    }, env);
    expect(wrongMethod.status).toBe(404);

    const createdPage = await app.request("/admin/businesses/biz-runtime-001/pages", {
      method: "POST", headers: authHeaders,
      body: JSON.stringify({ pageId: "page-runtime-001", title: "Runtime Profile", slug: "runtime-profile", language: "en", templateId: "profile-default", initialProfile: profile }),
    }, env);
    expect(createdPage.status).toBe(201);
    expect(await createdPage.json()).toEqual({ pageId: "page-runtime-001" });

    const secondBusiness = await app.request("/admin/businesses", {
      method: "POST", headers: authHeaders,
      body: JSON.stringify({ businessId: "biz-runtime-002", name: "Second Runtime Studio", imagePlanTier: "T2" }),
    }, env);
    expect(secondBusiness.status).toBe(201);
    const secondPage = await app.request("/admin/businesses/biz-runtime-002/pages", {
      method: "POST", headers: authHeaders,
      body: JSON.stringify({ pageId: "page-runtime-002", title: "Second Profile", slug: "second-profile", language: "en", templateId: "profile-default", initialProfile: profile }),
    }, env);
    expect(secondPage.status).toBe(201);
    await env.DB.prepare("DELETE FROM staff_business_grants WHERE subject = 'test-admin' AND business_id = 'biz-runtime-002'").run();
    const previewWithoutBusinessGrant = await app.request("/local/preview/page-runtime-002", { headers: authHeaders }, env);
    expect(previewWithoutBusinessGrant.status).toBe(403);

    const firstPreview = await app.request("/local/preview/page-runtime-001", { headers: authHeaders }, env);
    expect(firstPreview.status).toBe(200);
    expect(await firstPreview.text()).toContain("A synthetic profile.");

    const editedProfile = { ...profile, about: { heading: "About", body: "Updated through the Worker API." } };
    const edited = await app.request("/admin/businesses/biz-runtime-001/pages/page-runtime-001/sections/profile-view", {
      method: "PUT", headers: authHeaders,
      body: JSON.stringify({ expectedRevision: 1, content: editedProfile }),
    }, env);
    expect(edited.status).toBe(200);
    expect(await edited.json()).toEqual({ revision: 2 });

    const editedPreview = await app.request("/local/preview/page-runtime-001", { headers: authHeaders }, env);
    expect(await editedPreview.text()).toContain("Updated through the Worker API.");

    // A save sent as the page closes follows one that had not answered (apps/owner saves-on-way.ts): taken when that one is
    // what is stored, refused after anyone else's save.
    const following = (after: string[], content: unknown) => updateSection(env.DB, { businessId: "biz-runtime-001", pageId: "page-runtime-001",
      sectionKind: "profile-view", content, expectedRevision: 1, after, actorId: "test-admin" });
    await expect(following([contentPrint(profile)], profile)).rejects.toMatchObject({ code: "revision_conflict" });
    await expect(following([contentPrint(editedProfile)], editedProfile)).resolves.toBe(3);
    const putBack = await app.request("/admin/businesses/biz-runtime-001/pages/page-runtime-001/sections/profile-view", {
      method: "PUT", headers: authHeaders, body: JSON.stringify({ expectedRevision: 3, content: editedProfile }),
    }, env);
    expect(putBack.status).toBe(200);

    const published = await app.request("/admin/businesses/biz-runtime-001/pages/page-runtime-001/publish", {
      method: "POST", headers: authHeaders,
      body: JSON.stringify({ expectedDraftRevision: 4, operationId: "publish-runtime-001", idempotencyKey: "publish-runtime-001" }),
    }, env);
    expect(published.status).toBe(200);
    const publication = await published.json() as { version: number; htmlKey: string; manifestKey: string };
    expect(publication.version).toBe(1);
    const output = await env.PUBLIC_OUTPUT.get(publication.htmlKey);
    expect(output).not.toBeNull();
    expect(await output!.text()).toContain("Updated through the Worker API.");
    expect(await env.PUBLIC_OUTPUT.get(publication.manifestKey)).not.toBeNull();

    const liveProfile = await app.request("/local/live/b/runtime-profile", {}, env);
    expect(liveProfile.status).toBe(200);
    expect(await liveProfile.text()).toContain("Updated through the Worker API.");

    const privateMediaRoute = await app.request("/local/live/media/source-media-id.avif", {}, env);
    expect(privateMediaRoute.status).toBe(404);
  });
});
