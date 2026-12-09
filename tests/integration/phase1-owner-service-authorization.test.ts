import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { saveTrackingSettings, trackingSelectionForPublication } from "../../workers/phase1-foundation/src/domain/owner-features";

const migrations = resolve("infra/cloudflare/d1/migrations");
const profile = { language: "en", direction: "ltr", brandName: "Owner Test", businessName: "Owner Test", logo: { src: "/logo.svg", alt: "Owner Test" },
  cover: { src: "/cover.webp", alt: "Owner Test" }, location: "Toronto", openStatus: "Open", rating: "5", contact: { phone: "+14165550148", whatsapp: "https://wa.me/14165550148" },
  actions: { directions: "https://maps.example.test", reviews: "https://reviews.example.test" }, services: [], topPicks: [], testimonials: [], about: { heading: "About", body: "Test" },
  gallery: [], socialLinks: [], openingHours: [], branches: [], faqs: [], payments: [], footerLogo: { src: "/logo.svg", alt: "Owner Test" } };

describe("owner-service Wi-Fi API safety", () => {
  let miniflare: Miniflare;
  let env: Env;
  const admin = { "content-type": "application/json", "x-local-test-staff": "lead-admin" };

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-owner-service-auth" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"] };
    await env.DB.prepare(`INSERT INTO staff_identities(subject,role,active,created_at,updated_at)
      VALUES ('lead-admin','administrator',1,'2026-11-30','2026-11-30')`).run();
  });

  afterEach(async () => miniflare?.dispose());

  async function createPage(businessId: string, pageId: string, slug: string, parentPageId?: string) {
    if (!parentPageId) await app.request("/admin/businesses", { method: "POST", headers: admin,
      body: JSON.stringify({ businessId, name: businessId, imagePlanTier: "T2" }) }, env);
    return app.request(`/admin/businesses/${businessId}/pages`, { method: "POST", headers: admin,
      body: JSON.stringify({ pageId, ...(parentPageId ? { parentPageId } : {}), title: pageId, slug, language: "en",
        templateId: "profile-default", initialProfile: profile }) }, env);
  }

  async function configureAndPublish(pageId: string, slug: string) {
    const configured = await app.request(`/admin/businesses/leads/pages/${pageId}/wifi-form`, { method: "PUT", headers: admin,
      body: JSON.stringify({ expectedRevision: 0, assigned: true, enabled: true, retentionDays: 7,
        fields: [{ name: "email", type: "email", required: true, label: "Email" }] }) }, env);
    expect(configured.status).toBe(200);
    const published = await app.request(`/admin/businesses/leads/pages/${pageId}/publish`, { method: "POST", headers: admin,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: `publish-${pageId}`, idempotencyKey: `publish-${pageId}` }) }, env);
    expect(published.status).toBe(200);
    return { slug };
  }

  async function grantWifiLeadsEntitlement(businessId: string) {
    const status = await app.request(`/admin/businesses/${businessId}/wifi-leads-entitlement`, { headers: admin }, env);
    expect(status.status).toBe(200);
    expect(await status.json()).toEqual({ revision: 1, enabled: true });
  }

  it("validates field types and returns one receipt for concurrent retries", async () => {
    expect((await createPage("leads", "leads-main", "leads-main")).status).toBe(201);
    await grantWifiLeadsEntitlement("leads");
    await configureAndPublish("leads-main", "leads-main");
    const form = await env.DB.prepare("SELECT id FROM wifi_forms WHERE page_id='leads-main'").first<{ id: string }>();
    const submit = (email: string) => app.request(`/api/wifi-forms/${form!.id}/leads`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ idempotencyKey: "same-key", values: { email } }) }, env);
    expect((await submit("not-an-email")).status).toBe(400);
    const responses = await Promise.all([submit("visitor@example.test"), submit("visitor@example.test")]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 201]);
    const receipts = await Promise.all(responses.map((response) => response.json() as Promise<{ id: string; created: boolean }>));
    expect(new Set(receipts.map((receipt) => receipt.id)).size).toBe(1);
    expect(receipts.filter((receipt) => receipt.created)).toHaveLength(1);
    expect((await env.DB.prepare("SELECT COUNT(*) AS count FROM wifi_leads WHERE page_id='leads-main'").first<{ count: number }>())?.count).toBe(1);
  });

  it("searches matches beyond the newest page and keeps lead access branch-scoped and auditable", async () => {
    expect((await createPage("leads", "leads-main", "leads-main")).status).toBe(201);
    expect((await createPage("leads", "leads-branch", "leads-branch", "leads-main")).status).toBe(201);
    await grantWifiLeadsEntitlement("leads");
    await configureAndPublish("leads-main", "leads-main");
    await configureAndPublish("leads-branch", "leads-branch");
    const form = await env.DB.prepare("SELECT id FROM wifi_forms WHERE page_id='leads-main'").first<{ id: string }>();
    const writes = Array.from({ length: 60 }, (_, index) => env.DB.prepare(`INSERT INTO wifi_leads
      (id,page_id,form_id,idempotency_key,values_json,created_at,expires_at) VALUES (?,?,?,?,?,?,?)`)
      .bind(`lead-${index}`, "leads-main", form!.id, `key-${index}`, JSON.stringify({ email: index === 0 ? "needle@example.test" : `new-${index}@example.test` }),
        new Date(Date.now() - index * 1000).toISOString(), new Date(Date.now() + 86400000).toISOString()));
    await env.DB.batch(writes);
    const search = await app.request("/admin/businesses/leads/pages/leads-main/leads?search=needle", { headers: admin }, env);
    expect(search.status).toBe(200);
    expect(await search.json()).toMatchObject({ leads: [{ id: "lead-0", values: { email: "needle@example.test" } }] });
    const crossBranch = await app.request("/admin/businesses/leads/pages/leads-branch/leads", { headers: admin }, env);
    expect(await crossBranch.json()).toMatchObject({ leads: [] });
    const deniedPage = await app.request("/admin/businesses/leads/pages/leads-branch/leads/lead-0", { method: "DELETE", headers: admin }, env);
    expect(deniedPage.status).toBe(404);
    const deleted = await app.request("/admin/businesses/leads/pages/leads-main/leads/lead-0", { method: "DELETE", headers: admin }, env);
    expect(deleted.status).toBe(204);
    const audit = await env.DB.prepare("SELECT operation,metadata_json FROM audit_events WHERE operation='wifi_lead.delete'").first<{ operation: string; metadata_json: string }>();
    expect(audit).toMatchObject({ operation: "wifi_lead.delete" });
    expect(audit?.metadata_json).toContain("lead-0");
    expect(audit?.metadata_json).not.toContain("needle@example.test");
  });

  it("enforces exact combined tracking caps for every tier and trims a saved selection after downgrade", async () => {
    const cases = [
      { tier: "T1", cap: 3, actions: ["whatsapp", "phone", "directions"] },
      { tier: "T2", cap: 10, actions: ["whatsapp", "phone", "directions", "reviews", "catalog"] },
      { tier: "T3", cap: 25, actions: ["whatsapp", "phone", "directions", "reviews", "catalog"] },
      { tier: "T4", cap: 80, actions: ["whatsapp", "phone", "directions", "reviews", "catalog"] },
    ] as const;
    for (const { tier, cap, actions } of cases) {
      const businessId = `tracking-${tier}`;
      const pageId = `${businessId}-page`;
      expect((await app.request("/admin/businesses", { method: "POST", headers: admin,
        body: JSON.stringify({ businessId, name: businessId, imagePlanTier: tier }) }, env)).status).toBe(201);
      expect((await app.request(`/admin/businesses/${businessId}/pages`, { method: "POST", headers: admin,
        body: JSON.stringify({ pageId, title: pageId, slug: pageId, language: "en", templateId: "profile-default", initialProfile: profile }) }, env)).status).toBe(201);
      const productIds = Array.from({ length: cap - actions.length }, (_, index) => `${businessId}-product-${index}`);
      if (productIds.length) await env.DB.batch(productIds.map((id, position) => env.DB.prepare(`INSERT INTO catalog_products
        (id,page_id,product_code,title_json,options_json,price_minor,visible,price_visible,position) VALUES(?,?,?,?,?,100,1,1,?)`)
        .bind(id, pageId, id, JSON.stringify({ en: id, ar: id }), "[]", position)));
      const valid = await saveTrackingSettings(env.DB, { businessId, pageId, expectedRevision: 0,
        actions: [...actions], productIds, updatedAt: new Date().toISOString() });
      expect(valid.actions.length + valid.productIds.length).toBe(cap);
      await expect(saveTrackingSettings(env.DB, { businessId, pageId, expectedRevision: 1,
        actions: [...actions], productIds: [...productIds, `${businessId}-overflow`], updatedAt: new Date().toISOString() }))
        .rejects.toMatchObject({ code: "tracking_selection_limit", status: 400 });
      if (tier === "T4") {
        await env.DB.prepare("UPDATE businesses SET plan_tier='T1' WHERE id=?").bind(businessId).run();
        expect(await trackingSelectionForPublication(env.DB, { businessId, pageId, eligibleProductIds: productIds }))
          .toEqual({ actions: ["whatsapp", "phone", "directions"], productIds: [] });
      }
    }
  });
});
