// Profile QR routes: the owner's per-branch Share details and staff's QR look settings (tests for docs/business-owner-staff-screens-design.md Share profile).
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { DEFAULT_QR_STYLE } from "../../workers/phase1-foundation/src/domain/qr-style";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const auditor = { "content-type": "application/json", "x-local-test-staff": "test-auditor" };
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const style = { colors: ["#112233", "#445566", "#778899"], direction: "vertical", logo: "none", logoSize: 5, logoShape: "circle" };

describe("profile QR: owner Share per branch and staff QR look", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-profile-qr" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES
      ('test-admin','administrator',1,'now','now'), ('test-auditor','auditor',1,'now','now')`).run();
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience" };
    await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "nb", name: "New business", imagePlanTier: "T2" }) }, env);
    await app.request("/admin/businesses/nb/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np", title: "Main", slug: "main", language: "en",
      templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
    const branch = await app.request("/admin/businesses/nb/branches", { method: "POST", headers: staff, body: JSON.stringify({ parentPageId: "np",
      title: "Downtown", slug: "downtown", language: "en", templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
    expect(branch.status).toBe(201);
    await DB.batch([
      DB.prepare(`INSERT INTO staff_business_grants(subject,business_id,granted_by,created_at) VALUES ('test-auditor','nb','test-admin','now')`),
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om','oi','nb','owner',3,'now','now')`),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  async function branchId() {
    return (await env.DB.prepare("SELECT id FROM business_pages WHERE slug='downtown'").first<{ id: string }>())!.id;
  }

  it("gives each branch its own canonical /b/ address with the default look", async () => {
    const main = await app.request("/owner/businesses/nb/pages/np/share", { headers: owner }, env);
    expect(main.status).toBe(200);
    expect(main.headers.get("cache-control")).toBe("private, no-store");
    expect(await main.json()).toEqual({ businessName: "New business", style: DEFAULT_QR_STYLE, logoFile: null,
      page: { pageId: "np", pageKind: "main", title: "Main", slug: "main", url: "/b/main", live: false } });
    // a page NexTap turned off says so in the same read, so the owner is not told to publish it
    await env.DB.prepare("UPDATE business_pages SET availability_state='unavailable' WHERE id='np'").run();
    expect(await (await app.request("/owner/businesses/nb/pages/np/share", { headers: owner }, env)).json()).toMatchObject({ page: { live: false, turnedOff: true } });
    await env.DB.prepare("UPDATE business_pages SET availability_state='available' WHERE id='np'").run();
    // no published page, so no waiter page to hand out
    expect(await (await app.request("/owner/businesses/nb/pages/np/share?waiter", { headers: owner }, env)).json()).toMatchObject({ waiterUrl: null });
    const branch = await app.request(`/owner/businesses/nb/pages/${await branchId()}/share`, { headers: owner }, env);
    expect(branch.status).toBe(200);
    expect(await branch.json()).toMatchObject({ page: { pageKind: "branch", title: "Downtown", url: "/b/downtown" } });
    const stranger = await app.request("/owner/businesses/nb/pages/np/share", { headers: { ...owner, "x-local-test-owner": "someone-else",
      "x-local-test-owner-email": "someone@example.test" } }, env);
    expect(stranger.status).toBe(403);
  });

  it("uses the public origin outside local and lets only staff editors change the look", async () => {
    const remote = { ...env, APP_ENV: "staging", PUBLIC_PROFILE_ORIGIN: "https://nextap.example" } as Env;
    const { canonicalProfileUrl } = await import("../../workers/phase1-foundation/src/domain/qr-share");
    expect(canonicalProfileUrl(remote, "downtown")).toBe("https://nextap.example/b/downtown");
    expect(canonicalProfileUrl({ APP_ENV: "staging" }, "downtown")).toBeNull();

    const read = await app.request("/admin/businesses/nb/qr", { headers: staff }, env);
    expect(read.status).toBe(200);
    const before = await read.json() as { revision: number; style: unknown; pages: Array<{ slug: string; url: string }> };
    expect(before.style).toEqual(DEFAULT_QR_STYLE);
    expect(before.pages.map((page) => page.url)).toEqual(["/b/main", "/b/downtown"]);

    const denied = await app.request("/admin/businesses/nb/qr-style", { method: "PUT", headers: auditor,
      body: JSON.stringify({ expectedRevision: before.revision, qrStyle: style }) }, env);
    expect(denied.status).toBe(403);
    const invalid = await app.request("/admin/businesses/nb/qr-style", { method: "PUT", headers: staff,
      body: JSON.stringify({ expectedRevision: before.revision, qrStyle: { ...style, logoSize: 9 } }) }, env);
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ error: "invalid_qr_style" });

    const saved = await app.request("/admin/businesses/nb/qr-style", { method: "PUT", headers: staff,
      body: JSON.stringify({ expectedRevision: before.revision, qrStyle: style }) }, env);
    expect(saved.status).toBe(200);
    const after = await saved.json() as { revision: number; style: unknown };
    expect(after).toEqual({ style, revision: before.revision + 1 });
    const stale = await app.request("/admin/businesses/nb/qr-style", { method: "PUT", headers: staff,
      body: JSON.stringify({ expectedRevision: before.revision, qrStyle: null }) }, env);
    expect(stale.status).toBe(409);
    const ownerView = await app.request("/owner/businesses/nb/pages/np/share", { headers: owner }, env);
    expect((await ownerView.json() as { style: unknown }).style).toEqual(style);

    const reset = await app.request("/admin/businesses/nb/qr-style", { method: "PUT", headers: staff,
      body: JSON.stringify({ expectedRevision: after.revision, qrStyle: null }) }, env);
    expect(await reset.json()).toEqual({ style: DEFAULT_QR_STYLE, revision: after.revision + 1 });
    const stored = await env.DB.prepare("SELECT qr_style_json FROM business_brand_settings WHERE business_id='nb'").first<{ qr_style_json: string | null }>();
    expect(stored?.qr_style_json).toBeNull();
    const audit = await env.DB.prepare("SELECT COUNT(*) AS count FROM audit_events WHERE operation='business.qr_style.update' AND business_id='nb'").first<{ count: number }>();
    expect(audit?.count).toBe(2);

    expect((await app.request("/admin/businesses/nb/brand/logo", { headers: staff }, env)).status).toBe(404);
  });
});
