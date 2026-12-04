import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";

const migrations = resolve("infra/cloudflare/d1/migrations");
const ownerHeaders = {
  "content-type": "application/json",
  "x-local-test-owner": "owner-subject",
  "x-local-test-owner-email": "Owner@example.test",
  "x-owner-grant-revision": "3",
  "x-owner-service-revision": "2",
  "x-owner-assignment-revision": "4",
  "x-owner-module-revision": "6",
  "x-owner-page-grant-revision": "0",
};

describe("owner-facing feature routes", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-owner-feature-routes" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"],
      kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false",
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"] };
    await DB.batch([
      DB.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES ('owner-business','Owner business','now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('owner-page','owner-business','Owner page','owner-page','main','now','now')"),
      DB.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='owner-business'"),
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('owner-identity','https://owner.cloudflareaccess.com','owner-subject','Owner@example.test','Owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('owner-membership','owner-identity','owner-business','owner',3,'now','now')`),
      DB.prepare("INSERT INTO owner_service_settings(business_id,enabled,grant_revision,updated_at) VALUES ('owner-business',1,2,'now')"),
      DB.prepare("INSERT INTO owner_page_assignment_state(page_id,revision,updated_at) VALUES ('owner-page',4,'now')"),
      ...[["profile", 5], ["analytics", 6], ["catalog", 7], ["wifi_leads", 8]].map(([module, revision]) =>
        DB.prepare(`INSERT INTO owner_page_module_assignments(page_id,module_id,assigned,revision,updated_at) VALUES ('owner-page',?,?,?,'now')`)
          .bind(module, 1, revision)),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  it("requires owner identity, business membership, module assignment, and fresh authorization revisions", async () => {
    const path = "/owner/businesses/owner-business/pages/owner-page/tracking";
    expect((await app.request(path, {}, env)).status).toBe(401);
    expect((await app.request(path, { headers: { "x-local-test-staff": "staff-subject" } }, env)).status).toBe(401);
    expect((await app.request("/owner/businesses/other-business/pages/owner-page/tracking", { headers: ownerHeaders }, env)).status).toBe(403);

    const staleModule = { ...ownerHeaders, "x-owner-module-revision": "5" };
    expect((await app.request(path, { headers: staleModule }, env)).status).toBe(403);
    const saved = await app.request(path, { method: "PUT", headers: ownerHeaders,
      body: JSON.stringify({ expectedRevision: 0, actions: ["whatsapp"], productIds: [] }) }, env);
    expect(saved.status).toBe(200);
    expect(saved.headers.get("x-owner-module-revision")).toBe("6");
    expect(await saved.json()).toMatchObject({ revision: 1, actions: ["whatsapp"], productIds: [] });

    const staleDataRevision = await app.request(path, { method: "PUT", headers: ownerHeaders,
      body: JSON.stringify({ expectedRevision: 0, actions: ["phone"], productIds: [] }) }, env);
    expect(staleDataRevision.status).toBe(409);
  });

  it("supports scoped URL requests and catalog definitions without granting direct slug changes", async () => {
    const profileHeaders = { ...ownerHeaders, "x-owner-module-revision": "5" };
    const urlRequest = await app.request("/owner/businesses/owner-business/pages/owner-page/slug-change-requests", {
      method: "POST", headers: profileHeaders, body: JSON.stringify({ proposedSlug: "new-owner-page", reason: "Rebranding" }),
    }, env);
    expect(urlRequest.status).toBe(201);
    expect(await env.DB.prepare("SELECT slug FROM business_pages WHERE id='owner-page'").first()).toMatchObject({ slug: "owner-page" });
    expect((await app.request("/owner/businesses/owner-business/pages/owner-page/slug-change-requests", { headers: profileHeaders }, env)).status).toBe(200);
    expect((await app.request("/owner/businesses/owner-business/pages/owner-page/slug", { method: "POST", headers: profileHeaders,
      body: JSON.stringify({ slug: "changed-directly", expectedRevision: 1 }) }, env)).status).toBe(404);

    const catalogHeaders = { ...ownerHeaders, "x-owner-module-revision": "7" };
    const group = await app.request("/owner/businesses/owner-business/pages/owner-page/catalog/option-groups/size", {
      method: "PUT", headers: catalogHeaders,
      body: JSON.stringify({ name: "Size", options: [{ value: "small", label: { en: "Small", ar: "صغير" } }] }),
    }, env);
    expect(group.status).toBe(204);
    const field = await app.request("/owner/businesses/owner-business/pages/owner-page/catalog/custom-fields/size-field", {
      method: "PUT", headers: catalogHeaders,
      body: JSON.stringify({ fieldKey: "size", label: { en: "Size", ar: "المقاس" }, valueType: "select", optionGroupId: "size", required: false }),
    }, env);
    expect(field.status).toBe(204);
    const definitions = await app.request("/owner/businesses/owner-business/pages/owner-page/catalog/definitions", { headers: catalogHeaders }, env);
    expect(await definitions.json()).toMatchObject({
      optionGroups: [{ id: "size", options: [{ value: "small" }] }],
      customFields: [{ id: "size-field", fieldKey: "size", optionGroupId: "size", required: false }],
    });
  });

  it("keeps owner lead reads, exports, deletes, and audit records within the authorized page", async () => {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO wifi_forms(id,page_id,enabled,retention_days,fields_json,updated_at)
        VALUES ('owner-form','owner-page',1,7,'[{"name":"email","type":"email","required":true,"label":"Email"}]','now')`),
      env.DB.prepare("INSERT INTO page_feature_assignments(page_id,feature_id,assigned,updated_at) VALUES ('owner-page','wifi_leads',1,'now')"),
      env.DB.prepare(`INSERT INTO wifi_leads(id,page_id,form_id,idempotency_key,values_json,created_at,expires_at)
        VALUES ('owner-lead','owner-page','owner-form','owner-key','{"email":"private@example.test"}','now','2099-01-01')`),
    ]);
    const leadHeaders = { ...ownerHeaders, "x-owner-module-revision": "8" };
    const listed = await app.request("/owner/businesses/owner-business/pages/owner-page/leads", { headers: leadHeaders }, env);
    expect(await listed.json()).toMatchObject({ leads: [{ id: "owner-lead", values: { email: "private@example.test" } }] });
    const exported = await app.request("/owner/businesses/owner-business/pages/owner-page/leads.csv", { headers: leadHeaders }, env);
    expect(await exported.text()).toContain("private@example.test");
    const deleted = await app.request("/owner/businesses/owner-business/pages/owner-page/leads/owner-lead", {
      method: "DELETE", headers: leadHeaders,
    }, env);
    expect(deleted.status).toBe(204);
    const audits = await env.DB.prepare(`SELECT actor_id,operation,metadata_json FROM audit_events WHERE entity_type='wifi_lead_access' ORDER BY operation`)
      .all<{ actor_id: string; operation: string; metadata_json: string }>();
    expect(audits.results).toHaveLength(3);
    expect(audits.results?.every((row) => row.actor_id === "owner-identity")).toBe(true);
    expect(JSON.stringify(audits.results)).not.toContain("private@example.test");
  });
});
