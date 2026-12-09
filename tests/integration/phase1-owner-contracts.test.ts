import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";

const migrations = resolve("infra/cloudflare/d1/migrations");
const profile = { language: "en", direction: "ltr", brandName: "Owner Test", businessName: "Owner Test", logo: { src: "/logo.svg", alt: "Owner Test" },
  cover: { src: "/cover.webp", alt: "Owner Test" }, location: "Toronto", openStatus: "Open", rating: "5", contact: { phone: "+14165550148", whatsapp: "https://wa.me/14165550148" },
  actions: { directions: "https://maps.example.test", reviews: "https://reviews.example.test" }, services: [], topPicks: [], testimonials: [], about: { heading: "About", body: "Test" },
  gallery: [], socialLinks: [], openingHours: [], branches: [], faqs: [], payments: [], footerLogo: { src: "/logo.svg", alt: "Owner Test" } };

describe("Phase 1 owner service contracts", () => {
  let miniflare: Miniflare;
  let env: Env;
  const admin = { "content-type": "application/json", "x-local-test-staff": "test-admin" };

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-owner-contracts" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities(subject,role,active,created_at,updated_at)
      VALUES ('test-admin','administrator',1,'2026-11-30','2026-11-30'),('test-auditor','auditor',1,'2026-11-30','2026-11-30')`).run();
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"] };
  });

  afterEach(async () => miniflare?.dispose());

  it("provisions owner access and the independent Wi-Fi entitlement for a new business", async () => {
    const created = await app.request("/admin/businesses", { method: "POST", headers: admin,
      body: JSON.stringify({ businessId: "new-owner-business", name: "New business", imagePlanTier: "T1" }) }, env);
    expect(created.status).toBe(201);
    expect(await env.DB.prepare("SELECT enabled FROM owner_service_settings WHERE business_id='new-owner-business'").first()).toMatchObject({ enabled: 1 });
    expect(await env.DB.prepare("SELECT enabled,revision FROM business_feature_entitlements WHERE business_id='new-owner-business' AND feature_id='wifi_leads'").first())
      .toMatchObject({ enabled: 1, revision: 1 });
  });

  async function createBusiness(businessId: string, pageId: string, slug: string, tier: "T1" | "T2" = "T2", parentPageId?: string, initialProfile: unknown = profile) {
    if (!parentPageId) {
      const response = await app.request("/admin/businesses", { method: "POST", headers: admin,
        body: JSON.stringify({ businessId, name: businessId, imagePlanTier: tier }) }, env);
      expect(response.status).toBe(201);
    }
    const response = await app.request(`/admin/businesses/${businessId}/pages`, { method: "POST", headers: admin,
      body: JSON.stringify({ pageId, ...(parentPageId ? { parentPageId } : {}), title: pageId, slug, language: "en",
        templateId: "profile-default", initialProfile }) }, env);
    expect(response.status).toBe(201);
  }

  it("enforces combined tier caps and keeps branch settings isolated", async () => {
    await createBusiness("tracking-business", "tracking-main", "tracking-main");
    await createBusiness("tracking-business", "tracking-branch", "tracking-branch", "T2", "tracking-main");
    const products = (prefix: string, count: number) => Array.from({ length: count }, (_, index) => ({
      id: `${prefix}-${index}`, productCode: `${prefix}-${index}`, title: { en: `Product ${index}`, ar: `منتج ${index}` },
      options: [], priceMinor: 100, visible: true, priceVisible: true,
    }));
    for (const [pageId, items] of [["tracking-main", products("main-item", 6)], ["tracking-branch", products("branch-item", 3)]] as const) {
      const response = await app.request(`/admin/businesses/tracking-business/pages/${pageId}/catalog`, { method: "PUT", headers: admin,
        body: JSON.stringify({ expectedRevision: 1, products: items }) }, env);
      expect(response.status).toBe(200);
    }
    const main = await app.request("/admin/businesses/tracking-business/pages/tracking-main/tracking", { method: "PUT", headers: admin,
      body: JSON.stringify({ expectedRevision: 0, actions: ["whatsapp", "phone", "directions", "reviews", "catalog"],
        productIds: products("main-item", 5).map((product) => product.id) }) }, env);
    expect(main.status).toBe(200);
    const overflow = await app.request("/admin/businesses/tracking-business/pages/tracking-main/tracking", { method: "PUT", headers: admin,
      body: JSON.stringify({ expectedRevision: 1, actions: ["whatsapp", "phone", "directions", "reviews", "catalog"],
        productIds: products("main-item", 6).map((product) => product.id) }) }, env);
    expect(overflow.status).toBe(400);
    const branch = await app.request("/admin/businesses/tracking-business/pages/tracking-branch/tracking", { method: "PUT", headers: admin,
      body: JSON.stringify({ expectedRevision: 0, actions: ["phone"], productIds: ["branch-item-0", "branch-item-1"] }) }, env);
    expect(branch.status).toBe(200);
    expect(await (await app.request("/admin/businesses/tracking-business/pages/tracking-main/tracking", { headers: admin }, env)).json())
      .toMatchObject({ actions: ["whatsapp", "phone", "directions", "reviews", "catalog"], productIds: products("main-item", 5).map((product) => product.id) });
    expect(await (await app.request("/admin/businesses/tracking-business/pages/tracking-branch/tracking", { headers: admin }, env)).json())
      .toMatchObject({ actions: ["phone"], productIds: ["branch-item-0", "branch-item-1"] });

    await createBusiness("tier-one", "tier-one-page", "tier-one-page", "T1");
    const exact = await app.request("/admin/businesses/tier-one/pages/tier-one-page/tracking", { method: "PUT", headers: admin,
      body: JSON.stringify({ expectedRevision: 0, actions: ["whatsapp", "phone", "directions"], productIds: [] }) }, env);
    expect(exact.status).toBe(200);
    const over = await app.request("/admin/businesses/tier-one/pages/tier-one-page/tracking", { method: "PUT", headers: admin,
      body: JSON.stringify({ expectedRevision: 1, actions: ["whatsapp", "phone", "directions", "reviews"], productIds: [] }) }, env);
    expect(over.status).toBe(400);
  });

  it("rejects malformed Vodafone Cash wallet numbers at the section API boundary", async () => {
    await createBusiness("vf-business", "vf-page", "vf-profile", "T2", undefined, { ...profile,
      payments: [{ src: "/vodafone.svg", alt: "Vodafone Cash" }] });
    const invalid = await app.request("/admin/businesses/vf-business/pages/vf-page/vodafone-cash", { method: "PUT", headers: admin,
      body: JSON.stringify({ expectedRevision: 1, number: "01999999999" }) }, env);
    expect(invalid.status).toBe(400);
    const valid = await app.request("/admin/businesses/vf-business/pages/vf-page/vodafone-cash", { method: "PUT", headers: admin,
      body: JSON.stringify({ expectedRevision: 1, number: "01004060919" }) }, env);
    expect(valid.status).toBe(200);
  });

  it("keeps Wi-Fi submission idempotent, shortens retention, and audits without submitted values", async () => {
    await createBusiness("wifi-business", "wifi-page", "wifi-profile");
    const entitlement = await app.request("/admin/businesses/wifi-business/wifi-leads-entitlement", { headers: admin }, env);
    expect(await entitlement.json()).toEqual({ revision: 1, enabled: true });
    const configured = await app.request("/admin/businesses/wifi-business/pages/wifi-page/wifi-form", { method: "PUT", headers: admin,
      body: JSON.stringify({ expectedRevision: 0, assigned: true, enabled: true, retentionDays: 7,
        fields: [{ name: "email", type: "email", required: true, label: "Email" }] }) }, env);
    expect(configured.status).toBe(200);
    const published = await app.request("/admin/businesses/wifi-business/pages/wifi-page/publish", { method: "POST", headers: admin,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "wifi-publish", idempotencyKey: "wifi-publish" }) }, env);
    expect(published.status).toBe(200);
    expect((await env.DB.prepare("SELECT COUNT(*) AS count FROM wifi_leads WHERE page_id='wifi-page'").first<{ count: number }>())?.count)
      .toBe(0);

    const wifiForm = await env.DB.prepare("SELECT id FROM wifi_forms WHERE page_id='wifi-page'").first<{ id: string }>();
    const submission = () => app.request(`/api/wifi-forms/${wifiForm!.id}/leads`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ idempotencyKey: "same-submit", values: { email: "visitor@example.test" } }) }, env);
    const first = await submission();
    const replay = await submission();
    expect(first.status).toBe(201);
    expect(replay.status).toBe(200);
    expect(await first.json()).toMatchObject({ created: true });
    expect(await replay.json()).toMatchObject({ created: false });
    expect((await env.DB.prepare("SELECT id FROM wifi_leads WHERE page_id='wifi-page'").all()).results).toHaveLength(1);

    const retention = await app.request("/admin/businesses/wifi-business/pages/wifi-page/wifi-form", { method: "PUT", headers: admin,
      body: JSON.stringify({ expectedRevision: 1, assigned: true, enabled: true, retentionDays: 1,
        fields: [{ name: "email", type: "email", required: true, label: "Email" }] }) }, env);
    expect(retention.status).toBe(200);
    const tooLong = await app.request("/admin/businesses/wifi-business/pages/wifi-page/wifi-form", { method: "PUT", headers: admin,
      body: JSON.stringify({ expectedRevision: 2, assigned: true, enabled: true, retentionDays: 8,
        fields: [{ name: "email", type: "email", required: true, label: "Email" }] }) }, env);
    expect(tooLong.status).toBe(400);
    const shortLead = await app.request(`/api/wifi-forms/${wifiForm!.id}/leads`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ idempotencyKey: "short-submit", values: { email: "private@example.test" } }) }, env);
    expect(shortLead.status).toBe(201);
    const stored = await env.DB.prepare("SELECT expires_at FROM wifi_leads WHERE idempotency_key='short-submit'")
      .first<{ expires_at: string }>();
    const cleanup = await app.request("/admin/businesses/wifi-business/pages/wifi-page/leads", { headers: admin }, env);
    expect(cleanup.status).toBe(200);
    const csv = await app.request("/admin/businesses/wifi-business/pages/wifi-page/leads.csv", { headers: admin }, env);
    expect(csv.status).toBe(200);
    const audits = await env.DB.prepare("SELECT metadata_json FROM audit_events WHERE operation LIKE 'wifi_lead.%'").all<{ metadata_json: string }>();
    expect(JSON.stringify(audits.results)).not.toContain("private@example.test");
    expect(JSON.stringify(audits.results)).not.toContain("visitor@example.test");

    const { expireWifiLeads } = await import("../../workers/phase1-foundation/src/domain/owner-features");
    expect(await expireWifiLeads(env.DB, new Date(new Date(stored!.expires_at).getTime() - 1).toISOString())).toBe(0);
    expect(await expireWifiLeads(env.DB, stored!.expires_at)).toBe(1);
    const expiredCsv = await app.request("/admin/businesses/wifi-business/pages/wifi-page/leads.csv", { headers: admin }, env);
    expect(await expiredCsv.text()).not.toContain("private@example.test");
    const deleted = await app.request("/admin/businesses/wifi-business/pages/wifi-page/leads", { method: "GET", headers: admin }, env);
    expect((await deleted.json() as { leads: unknown[] }).leads).toHaveLength(1);
    const leadId = (await env.DB.prepare("SELECT id FROM wifi_leads WHERE page_id='wifi-page'").first<{ id: string }>())!.id;
    const remove = await app.request(`/admin/businesses/wifi-business/pages/wifi-page/leads/${leadId}`, { method: "DELETE", headers: admin }, env);
    expect(remove.status).toBe(204);
  });

  it("requires slug-review capability and preserves the old canonical as an alias", async () => {
    await createBusiness("slug-business", "slug-page", "old-profile");
    const request = await app.request("/admin/businesses/slug-business/pages/slug-page/slug-change-requests", { method: "POST", headers: admin,
      body: JSON.stringify({ proposedSlug: "new-profile", reason: "Business name changed" }) }, env);
    expect(request.status).toBe(201);
    const requestBody = await request.json() as { id: string };
    const denied = await app.request(`/admin/businesses/slug-business/slug-change-requests/${requestBody.id}/decision`, { method: "POST", headers: admin,
      body: JSON.stringify({ decision: "approved", reason: "Approved", expectedRevision: 1 }) }, env);
    expect(denied.status).toBe(403);
    await env.DB.prepare(`INSERT INTO staff_slug_capabilities(subject,granted_by,granted_at)
      VALUES ('test-admin','test-admin','2026-11-30')`).run();
    const approved = await app.request(`/admin/businesses/slug-business/slug-change-requests/${requestBody.id}/decision`, { method: "POST", headers: admin,
      body: JSON.stringify({ decision: "approved", reason: "Approved", expectedRevision: 1 }) }, env);
    expect(approved.status).toBe(200);
    expect(await env.DB.prepare("SELECT slug,kind FROM slug_registry WHERE page_id='slug-page' ORDER BY kind")
      .all()).toMatchObject({ results: [{ slug: "old-profile", kind: "alias" }, { slug: "new-profile", kind: "canonical" }] });
  });

  it("grants the seeded local test administrator slug review", async () => {
    const seed = (await readFile(resolve("tests/fixtures/phase1-d1/seed.sql"), "utf8")).replace(/^\s*--.*$/gm, "");
    for (const statement of seed.split(";").map((part) => part.trim()).filter(Boolean)) await env.DB.prepare(statement).run();

    const request = await app.request("/admin/businesses/biz-test-001/pages/page-test-001/slug-change-requests", {
      method: "POST", headers: admin, body: JSON.stringify({ proposedSlug: "reviewed-profile", reason: "Local fixture workflow" }),
    }, env);
    expect(request.status).toBe(201);
    const requestBody = await request.json() as { id: string };
    const approved = await app.request(`/admin/businesses/biz-test-001/slug-change-requests/${requestBody.id}/decision`, {
      method: "POST", headers: admin, body: JSON.stringify({ decision: "approved", reason: "Local fixture approval", expectedRevision: 1 }),
    }, env);
    expect(approved.status).toBe(200);
    expect(await env.DB.prepare("SELECT slug FROM business_pages WHERE id='page-test-001'").first<{ slug: string }>())
      .toEqual({ slug: "reviewed-profile" });
  });
});
