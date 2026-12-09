import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const ownerPath = "/owner/businesses/nb/pages/np";

describe("new business owner access", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-owner-access-bootstrap" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare("INSERT INTO staff_identities(subject,role,active,created_at,updated_at) VALUES ('test-admin','administrator',1,'now','now')").run();
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience",
      INVITATION_TOKEN_ENCRYPTION_KEY: "local-token-key", OWNER_INVITATION_URL_TEMPLATE: "https://owner.example/invite/{{token}}",
      RESEND_API_KEY: "re_test", RESEND_FROM: "NexTap <noreply@example.test>" };
    await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "nb", name: "New business", imagePlanTier: "T2" }) }, env);
    await app.request("/admin/businesses/nb/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np", title: "Main", slug: "main", language: "en",
      templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
  });

  afterEach(async () => miniflare?.dispose());

  it("creates the owner invitation on a new business at grant revision 1", async () => {
    const response = await app.request("/admin/businesses/nb/owner-invitations", {
      method: "POST", headers: { ...staff, "x-expected-grant-revision": "1", "idempotency-key": "invite-new-business" },
      body: JSON.stringify({ email: "owner@example.test" }),
    }, env);
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ grantRevision: 2 });
  });

  it("seeds the owner app's grant and service fences from discovery so Wi-Fi setup is not refused", async () => {
    await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "nb2", name: "Second business", imagePlanTier: "T2" }) }, env);
    await app.request("/admin/businesses/nb2/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np2", title: "Main", slug: "main-2", language: "en",
      templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      // An invited owner's membership sits above revision 1; the owner app starts at 1 and cannot know the real value otherwise.
      env.DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om','oi','nb','owner',3,'now','now')`),
      env.DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om2','oi','nb2','owner',5,'now','now')`),
    ]);
    const ownerHeaders = { "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
      "x-owner-grant-revision": "1", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
      "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0", "x-owner-wifi-form-module-revision": "1" };

    const stale = await app.request(`${ownerPath}/wifi-form`, { headers: ownerHeaders }, env);
    expect(stale.status).toBe(403);
    expect(await stale.json()).toEqual({ error: "stale_revision" });

    const discovery = await app.request("/owner/discovery", { headers: { "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test" } }, env);
    expect(discovery.status).toBe(200);
    expect(discovery.headers.get("x-owner-grant-revision")).toBeNull();
    // Every listed business carries its own fences, so owners of several businesses can send current values too.
    const body = await discovery.clone().json() as { businesses: Array<{ businessId: string; fences?: unknown }> };
    expect(body.businesses).toHaveLength(2);
    expect(body.businesses.find((business) => business.businessId === "nb")?.fences).toEqual({ grantRevision: 3, serviceRevision: 1 });
    expect(body.businesses.find((business) => business.businessId === "nb2")?.fences).toEqual({ grantRevision: 5, serviceRevision: 1 });

    const wifi = await app.request(`${ownerPath}/wifi-form`, { headers: { ...ownerHeaders, "x-owner-grant-revision": "3" } }, env);
    expect(wifi.status).toBe(200);
    expect(await wifi.json()).toMatchObject({ entitled: true });
    const secondWifi = await app.request("/owner/businesses/nb2/pages/np2/wifi-form", {
      headers: { ...ownerHeaders, "x-owner-grant-revision": "5" },
    }, env);
    expect(secondWifi.status).toBe(200);
    expect(await secondWifi.json()).toMatchObject({ entitled: true });
  });
});
