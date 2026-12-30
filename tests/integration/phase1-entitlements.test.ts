import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import { addPageMediaReference } from "../../workers/phase1-foundation/src/domain/media";
import type { Env } from "../../workers/phase1-foundation/src/env";

const migrationDirectory = resolve("infra/cloudflare/d1/migrations");
const profile = {
  language: "en", direction: "ltr", brandName: "Plan Studio", businessName: "Plan Studio",
  logo: { src: "/logo.svg", alt: "Plan Studio" }, cover: { src: "/cover.webp", alt: "Studio" },
  location: "Toronto", openStatus: "Open", rating: "5.0", contact: { phone: "+14165550148" },
  actions: { directions: "https://maps.example.test" }, services: [], topPicks: [], testimonials: [],
  about: { heading: "About", body: "Synthetic profile." }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "/logo.svg", alt: "Plan Studio" },
};

describe("plan entitlements through local request routes", () => {
  let miniflare: Miniflare;
  let env: Env;
  const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-entitlements" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"],
      kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    const names = (await readdir(migrationDirectory)).filter((name) => name.endsWith(".sql")).sort();
    for (const name of names) {
      const migration = (await readFile(resolve(migrationDirectory, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of migration.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare("INSERT INTO staff_identities (subject, role, active, created_at, updated_at) VALUES ('test-admin', 'administrator', 1, ?, ?)")
      .bind(new Date().toISOString(), new Date().toISOString()).run();
    env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false",
      DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("missing", { status: 404 }) } as unknown as Env["ASSETS"],
    };
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await miniflare?.dispose();
  });

  async function createBusiness(tier: "T1" | "T2" | "T3", id: string): Promise<void> {
    const response = await app.request("/admin/businesses", {
      method: "POST", headers, body: JSON.stringify({ businessId: id, name: id, imagePlanTier: tier }),
    }, env);
    expect(response.status).toBe(201);
    const page = await app.request(`/admin/businesses/${id}/pages`, {
      method: "POST", headers,
      body: JSON.stringify({ pageId: `${id}-page`, title: "Profile", slug: `${id}-profile`, language: "en",
        templateId: "profile-default", initialProfile: profile }),
    }, env);
    expect(page.status).toBe(201);
  }

  it("denies T1 catalog access and writes while allowing T2 catalog workflows", async () => {
    await createBusiness("T1", "plan-t1");
    const preview = await app.request("/local/preview/plan-t1-page", { headers }, env);
    expect(preview.status).toBe(200);
    const previewHtml = await preview.text();
    expect(previewHtml).toContain('id="page-catalog" hidden');
    expect(previewHtml).toContain('id="page-cart" hidden');
    const publicationResponse = await app.request("/admin/businesses/plan-t1/pages/plan-t1-page/publish", {
      method: "POST", headers,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "publish-t1", idempotencyKey: "publish-t1" }),
    }, env);
    expect(publicationResponse.status).toBe(200);
    const publication = await env.DB.prepare(`SELECT catalog_revision, snapshot_json, manifest_json FROM page_publications
      WHERE page_id = 'plan-t1-page'`).first<{ catalog_revision: number; snapshot_json: string; manifest_json: string }>();
    expect(publication?.catalog_revision).toBe(0);
    expect(JSON.parse(publication!.snapshot_json)).toMatchObject({ catalog: null, profile: { catalogEnabled: false } });
    expect(JSON.parse(publication!.manifest_json).catalog).toBeNull();
    const path = "/admin/businesses/plan-t1/pages/plan-t1-page/catalog";
    const read = await app.request(path, { headers }, env);
    expect(read.status).toBe(403);
    expect(await read.json()).toMatchObject({ error: "catalog_not_entitled" });
    const write = await app.request(path, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, products: [] }) }, env);
    expect(write.status).toBe(403);

    await createBusiness("T2", "plan-t2");
    const t2Path = "/admin/businesses/plan-t2/pages/plan-t2-page/catalog";
    const save = await app.request(t2Path, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, products: [] }) }, env);
    expect(save.status).toBe(200);
    expect(await save.json()).toMatchObject({ revision: 2 });
  });

  it("refuses a 301st product on the staff catalog route with catalog_product_limit, as the owner route does", async () => {
    await createBusiness("T3", "plan-limit");
    const path = "/admin/businesses/plan-limit/pages/plan-limit-page/catalog";
    const products = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `item-${index + 1}`,
      productCode: `P${index + 1}`, title: { en: `Item ${index + 1}` }, options: [], priceMinor: 100, visible: true, priceVisible: true }));
    const full = await app.request(path, { method: "PUT", headers, body: JSON.stringify({ expectedRevision: 1, products: products(300) }) }, env);
    expect(full.status).toBe(200);
    const tooMany = await app.request(path, { method: "PUT", headers, body: JSON.stringify({ expectedRevision: 2, products: products(301) }) }, env);
    expect(tooMany.status).toBe(400);
    expect(await tooMany.json()).toEqual({ error: "catalog_product_limit" });
  });

  it("rejects unknown tiers during business creation", async () => {
    const response = await app.request("/admin/businesses", {
      method: "POST", headers,
      body: JSON.stringify({ businessId: "plan-invalid", name: "Invalid", imagePlanTier: "synthetic-test" }),
    }, env);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "image_plan_unconfigured" });
    const business = await env.DB.prepare("SELECT id FROM businesses WHERE id = 'plan-invalid'").first();
    expect(business).toBeNull();
  });

  it("does not expose the legacy per-click analytics collector", async () => {
    await createBusiness("T2", "analytics-plan");
    const publish = await app.request("/admin/businesses/analytics-plan/pages/analytics-plan-page/publish", {
      method: "POST", headers,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "publish-1", idempotencyKey: "publish-1" }),
    }, env);
    expect(publish.status).toBe(200);
    for (let index = 0; index < 2; index += 1) {
      const action = await app.request("/api/analytics/action", {
        method: "POST", headers,
        body: JSON.stringify({ path: "/b/analytics-plan-profile", action: "whatsapp" }),
      }, env);
      expect(action.status).toBe(404);
    }
    const aggregate = await env.DB.prepare("SELECT COUNT(*) AS count FROM profile_analytics_daily WHERE business_id = 'analytics-plan'")
      .first<{ count: number }>();
    expect(aggregate?.count).toBe(0);
  });

  it("enforces the combined per-page image cap without partially saving catalog rows", async () => {
    await createBusiness("T2", "image-cap");
    const pageId = "image-cap-page";
    const assets = Array.from({ length: 130 }, (_, index) => `asset-${index}`);
    const now = new Date().toISOString();
    await env.DB.batch(assets.map((id, index) => env.DB.prepare(`INSERT INTO media_assets
      (id, business_id, page_id, privacy, media_role, object_key, content_type, byte_length, sha256, created_at)
      VALUES (?, 'image-cap', ?, 'private', 'original', ?, 'image/avif', 1, ?, ?)`)
      .bind(id, pageId, `private/image-cap/${index}.avif`, String(index).padStart(64, "0"), now)));
    const profileUpdate = await app.request(`/admin/businesses/image-cap/pages/${pageId}/sections/profile-view`, {
      method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, content: { gallery: assets.slice(0, 30).map((mediaAssetId) => ({ mediaAssetId })) } }),
    }, env);
    expect(profileUpdate.status).toBe(200);
    // 40 more photos elsewhere on the page (a gallery holds 30): 70 before the menu, and 60 items would make it 130, over 120.
    for (const [index, id] of assets.slice(30, 70).entries()) {
      await addPageMediaReference({ DB: env.DB, PRIVATE_MEDIA: env.PRIVATE_MEDIA }, { actorId: "test-admin", businessId: "image-cap", pageId }, id, `section:extra:${index}`);
    }
    const catalogPath = `/admin/businesses/image-cap/pages/${pageId}/catalog`;
    const catalogUpdate = await app.request(catalogPath, { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, products: assets.slice(70, 130).map((imageAssetId, index) => ({
        id: `product-${index}`, productCode: `product-${index}`, title: { en: `Item ${index}`, ar: `صنف ${index}` }, options: [],
        priceMinor: null, visible: true, priceVisible: true, imageAssetId,
      })) }),
    }, env);
    expect(catalogUpdate.status).toBe(409);
    expect(await catalogUpdate.json()).toMatchObject({ error: "image_count_limit_exceeded" });
    const state = await env.DB.prepare(`SELECT pc.revision, COUNT(cp.id) AS products,
      (SELECT COUNT(DISTINCT media_asset_id) FROM page_media_references WHERE page_id = ?) AS images
      FROM page_catalogs pc LEFT JOIN catalog_products cp ON cp.page_id = pc.page_id WHERE pc.page_id = ?`)
      .bind(pageId, pageId).first<{ revision: number; products: number; images: number }>();
    expect(state).toMatchObject({ revision: 1, products: 0, images: 70 });
  });
});
