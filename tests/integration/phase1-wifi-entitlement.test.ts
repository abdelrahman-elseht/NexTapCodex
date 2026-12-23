import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";

const migrationDirectory = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "entitlement-admin" };
const profile = {
  language: "en", direction: "ltr", brandName: "Wi-Fi", businessName: "Wi-Fi", logo: { src: "/logo.svg", alt: "Wi-Fi" },
  cover: { src: "/cover.webp", alt: "Wi-Fi" }, location: "Toronto", openStatus: "Open", rating: "5.0",
  contact: { phone: "+14165550148" }, actions: { directions: "https://maps.example.test" }, services: [], topPicks: [],
  testimonials: [], about: { heading: "About", body: "Synthetic profile." }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "/logo.svg", alt: "Wi-Fi" },
  wifi: { slug: "wifi-profile", skipEnabled: false, ssid: "Guest", fields: [] },
};

describe("Wi-Fi lead business entitlement", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({
      script: "", modules: true, compatibilityDate: "2026-11-27", d1Databases: { DB: "phase1-wifi-entitlement" },
      r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false,
    }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrationDirectory)).filter((entry) => entry.endsWith(".sql")).sort()) {
      const sql = (await readFile(resolve(migrationDirectory, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of sql.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities (subject,role,active,created_at,updated_at) VALUES ('entitlement-admin','administrator',1,'now','now')`).run();
    env = {
      APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("missing", { status: 404 }) } as unknown as Env["ASSETS"],
    };
  });

  afterEach(async () => { await miniflare?.dispose(); });

  async function createBusiness(id: string): Promise<void> {
    const headers = staff;
    const business = await app.request("/admin/businesses", { method: "POST", headers,
      body: JSON.stringify({ businessId: id, name: id, imagePlanTier: "T1" }) }, env);
    expect(business.status).toBe(201);
    const page = await app.request(`/admin/businesses/${id}/pages`, { method: "POST", headers: staff,
      body: JSON.stringify({ pageId: `${id}-page`, title: "Wi-Fi page", slug: `${id}-profile`, language: "en",
        templateId: "profile-default", initialProfile: profile }) }, env);
    expect(page.status).toBe(201);
  }

  it("fails closed until an authorized, scoped business grant and keeps assignment/form state separate", async () => {
    await createBusiness("wifi-entitled");
    await createBusiness("wifi-other");
    const disabled = await app.request("/admin/businesses/wifi-entitled/wifi-leads-entitlement", { method: "PUT", headers: staff,
      body: JSON.stringify({ expectedRevision: 1, enabled: false }) }, env);
    expect(disabled.status).toBe(200);
    await env.DB.prepare("DELETE FROM staff_business_grants WHERE subject='entitlement-admin' AND business_id='wifi-other'").run();
    const headers = staff;
    const formPath = "/admin/businesses/wifi-entitled/pages/wifi-entitled-page/wifi-form";
    const formBody = { expectedRevision: 0, assigned: true, enabled: true, retentionDays: 1,
      fields: [{ name: "email", type: "email", required: true, label: "Email" }] };

    const deniedConfig = await app.request(formPath, { method: "PUT", headers, body: JSON.stringify(formBody) }, env);
    expect(deniedConfig.status).toBe(403);
    const missing = await env.DB.prepare("SELECT COUNT(*) AS count FROM wifi_forms WHERE page_id='wifi-entitled-page'")
      .first<{ count: number }>();
    expect(missing?.count).toBe(0);

    const granted = await app.request("/admin/businesses/wifi-entitled/wifi-leads-entitlement", { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 2, enabled: true }) }, env);
    expect(granted.status).toBe(200);
    expect(await granted.json()).toEqual({ revision: 3, enabled: true });

    const wrongBusiness = await app.request("/admin/businesses/wifi-other/wifi-leads-entitlement", { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 0, enabled: true }) }, env);
    expect(wrongBusiness.status).toBe(403);

    const configured = await app.request(formPath, { method: "PUT", headers, body: JSON.stringify(formBody) }, env);
    expect(configured.status).toBe(200);
    expect(await configured.json()).toMatchObject({ revision: 1, enabled: true });
    const formAndAssignment = await env.DB.prepare(`SELECT f.enabled AS formEnabled,a.assigned,e.enabled AS entitlementEnabled
      FROM wifi_forms f JOIN page_feature_assignments a ON a.page_id=f.page_id AND a.feature_id='wifi_leads'
      JOIN business_feature_entitlements e ON e.business_id='wifi-entitled' WHERE f.page_id='wifi-entitled-page'`)
      .first<{ formEnabled: number; assigned: number; entitlementEnabled: number }>();
    expect(formAndAssignment).toEqual({ formEnabled: 1, assigned: 1, entitlementEnabled: 1 });

    const published = await app.request("/admin/businesses/wifi-entitled/pages/wifi-entitled-page/publish", { method: "POST", headers,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "wifi-entitlement-publish", idempotencyKey: "wifi-entitlement-publish" }) }, env);
    expect(published.status).toBe(200);
    const publication = await env.DB.prepare("SELECT snapshot_json FROM page_publications WHERE page_id='wifi-entitled-page' ORDER BY version DESC LIMIT 1")
      .first<{ snapshot_json: string }>();
    expect(JSON.parse(publication!.snapshot_json).profile.wifi.fields).toEqual(formBody.fields);
    const wifiForm = await env.DB.prepare("SELECT id FROM wifi_forms WHERE page_id='wifi-entitled-page'").first<{ id: string }>();
    expect(JSON.parse(publication!.snapshot_json).profile.wifi.formId).toBe(wifiForm!.id);
    const liveSubmission = await app.request(`/api/wifi-forms/${wifiForm!.id}/leads`, { method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idempotencyKey: "before-revoke", values: { email: "a@example.com" } }) }, env);
    expect(liveSubmission.status).toBe(201);

    const audit = await env.DB.prepare(`SELECT operation,metadata_json FROM audit_events WHERE entity_type='business_feature_entitlement' AND operation='wifi_leads.entitlement.grant'`)
      .first<{ operation: string; metadata_json: string }>();
    expect(audit?.operation).toBe("wifi_leads.entitlement.grant");
    expect(JSON.parse(audit!.metadata_json)).toEqual({ revision: 3 });

    const staleRevoke = await app.request("/admin/businesses/wifi-entitled/wifi-leads-entitlement", { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, enabled: false }) }, env);
    expect(staleRevoke.status).toBe(409);
    const revoked = await app.request("/admin/businesses/wifi-entitled/wifi-leads-entitlement", { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 3, enabled: false }) }, env);
    expect(revoked.status).toBe(200);
    expect(await revoked.json()).toEqual({ revision: 4, enabled: false });
    const submission = await app.request(`/api/wifi-forms/${wifiForm!.id}/leads`, { method: "POST",
      headers: { "content-type": "application/json" }, body: JSON.stringify({ idempotencyKey: "revoked", values: { email: "a@example.com" } }) }, env);
    expect(submission.status).toBe(404);
  });

  it("publishes saved Wi-Fi form fields as the visitor form and validates lead values against them", async () => {
    await createBusiness("wifi-fields");
    await app.request("/admin/businesses/wifi-fields/wifi-leads-entitlement", { method: "PUT", headers: staff,
      body: JSON.stringify({ expectedRevision: 1, enabled: true }) }, env);
    const configured = await app.request("/admin/businesses/wifi-fields/pages/wifi-fields-page/wifi-form", { method: "PUT", headers: staff,
      body: JSON.stringify({ expectedRevision: 0, assigned: true, enabled: true, retentionDays: 7,
        fields: [{ name: "email", type: "email", required: true, label: "Email address" }] }) }, env);
    expect(configured.status).toBe(200);
    const published = await app.request("/admin/businesses/wifi-fields/pages/wifi-fields-page/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "wifi-fields-publish", idempotencyKey: "wifi-fields-publish" }) }, env);
    expect(published.status).toBe(200);
    const publication = await env.DB.prepare("SELECT snapshot_json FROM page_publications WHERE page_id='wifi-fields-page'")
      .first<{ snapshot_json: string }>();
    expect(JSON.parse(publication!.snapshot_json).profile.wifi.fields).toEqual([{ name: "email", type: "email", required: true, label: "Email address" }]);
    const wifiForm = await env.DB.prepare("SELECT id FROM wifi_forms WHERE page_id='wifi-fields-page'").first<{ id: string }>();
    expect(JSON.parse(publication!.snapshot_json).profile.wifi.formId).toBe(wifiForm!.id);
    const accepted = await app.request(`/api/wifi-forms/${wifiForm!.id}/leads`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ idempotencyKey: "wifi-fields-lead", values: { email: "person@example.test" } }) }, env);
    expect(accepted.status).toBe(201);
    const rejected = await app.request(`/api/wifi-forms/${wifiForm!.id}/leads`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ idempotencyKey: "wifi-fields-invalid", values: { name: "Person" } }) }, env);
    expect(rejected.status).toBe(400);
    // One address, or one form, can only send so many leads: the limiters are asked before anything is saved.
    const keys: string[] = [];
    let open = true;
    const limiter = { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: open }; } };
    env.PAGER_IP_LIMITER = limiter as unknown as NonNullable<Env["PAGER_IP_LIMITER"]>;
    env.PAGER_PAGE_LIMITER = limiter as unknown as NonNullable<Env["PAGER_PAGE_LIMITER"]>;
    const send = (key: string) => app.request(`/api/wifi-forms/${wifiForm!.id}/leads`, { method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.7" },
      body: JSON.stringify({ idempotencyKey: key, values: { email: "next@example.test" } }) }, env);
    expect((await send("wifi-limit-ok")).status).toBe(201);
    expect(keys).toEqual([`lead:198.51.100.7:${wifiForm!.id}`, `lead:${wifiForm!.id}`]);
    open = false;
    const limited = await send("wifi-limit-stop");
    expect(limited.status).toBe(429);
    expect(await limited.json()).toMatchObject({ error: "rate_limited" });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM wifi_leads").first("n")).toBe(2);
    delete env.PAGER_IP_LIMITER; delete env.PAGER_PAGE_LIMITER;
  });

  it("does not derive permission from an analytics capability or plan tier", async () => {
    await createBusiness("wifi-plan-independent");
    await env.DB.prepare("UPDATE business_feature_entitlements SET enabled=0 WHERE business_id='wifi-plan-independent'").run();
    const configure = await app.request("/admin/businesses/wifi-plan-independent/pages/wifi-plan-independent-page/wifi-form", { method: "PUT", headers: staff,
      body: JSON.stringify({ expectedRevision: 0, assigned: true, enabled: true, retentionDays: 1, fields: [] }) }, env);
    expect(configure.status).toBe(403);
    const status = await app.request("/admin/businesses/wifi-plan-independent/wifi-leads-entitlement", { headers: staff }, env);
    expect(await status.json()).toEqual({ revision: 1, enabled: false });
  });
});
