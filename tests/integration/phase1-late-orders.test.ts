// Covers the owner's late-order setting route: default 5, saving per business, the 1 to 60 limits at the boundary, and
// who may read or change it.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";

const migrations = resolve("infra/cloudflare/d1/migrations");
const ownerHeaders = { "content-type": "application/json", "x-local-test-owner": "late-owner",
  "x-local-test-owner-email": "late-owner@example.test", "x-owner-grant-revision": "1",
  "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1",
  "x-owner-page-grant-revision": "0" };
const route = (business: string, page: string) => `/owner/businesses/${business}/pages/${page}/late-orders`;
const base = route("late-business", "late-branch");

describe("owner late-order setting", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-late-orders" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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
      ...["late-business", "other-business"].map((id) => DB.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES (?,?,'now','now')").bind(id, id)),
      DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('late-main','late-business','Main','late-main','main','now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,parent_page_id,title,slug,page_kind,created_at,updated_at) VALUES ('late-branch','late-business','late-main','Branch','late-branch','branch','now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('other-main','other-business','Other main','other-main','main','now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,parent_page_id,title,slug,page_kind,created_at,updated_at) VALUES ('other-branch','other-business','other-main','Other branch','other-branch','branch','now','now')"),
      ...["late-business", "other-business"].map((businessId) => DB.prepare("INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES (?,1,'now')").bind(businessId)),
      DB.prepare("INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('late-owner-id','https://owner.cloudflareaccess.com','late-owner','late-owner@example.test','late-owner@example.test','now','now')"),
      DB.prepare("INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('late-collab-id','https://owner.cloudflareaccess.com','late-collab','late-collab@example.test','late-collab@example.test','now','now')"),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('late-owner-member','late-owner-id','late-business','owner',1,'now','now')"),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('late-collab-member','late-collab-id','late-business','staff',1,'now','now')"),
      DB.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('late-business',1,1,'now')"),
      ...["late-branch", "late-main", "other-branch"].flatMap((pageId) => [
        DB.prepare("INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES (?,1,'now')").bind(pageId),
        DB.prepare("INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES (?,'profile',1,1,'now')").bind(pageId),
      ]),
      DB.prepare("INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES ('late-collab-member','late-business','late-branch','page:read',1,1,'now')"),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  const save = (minutes: unknown, headers: Record<string, string> = ownerHeaders) => app.request(base, { method: "PUT", headers, body: JSON.stringify({ minutes }) }, env);

  it("answers 5 until the owner saves a value, then keeps it for the business", async () => {
    expect(await (await app.request(base, { headers: ownerHeaders }, env)).json()).toEqual({ minutes: 5 });
    const saved = await save(1);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ minutes: 1 });
    expect(await (await app.request(base, { headers: ownerHeaders }, env)).json()).toEqual({ minutes: 1 });
    expect((await save(60)).status).toBe(200);
    expect(await (await app.request(base, { headers: ownerHeaders }, env)).json()).toEqual({ minutes: 60 });
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM business_counter_settings WHERE business_id='late-business'").first<{ n: number }>();
    expect(row?.n).toBe(1);
  });

  it("rejects minutes outside 1 to 60, fractions, text and unknown fields, and keeps the saved value", async () => {
    await save(7);
    for (const bad of [0, 61, -3, 2.5, "5", null]) expect((await save(bad)).status).toBe(400);
    expect((await app.request(base, { method: "PUT", headers: ownerHeaders, body: JSON.stringify({ minutes: 5, extra: 1 }) }, env)).status).toBe(400);
    expect(await (await app.request(base, { headers: ownerHeaders }, env)).json()).toEqual({ minutes: 7 });
  });

  it("needs page edit on a branch of the business", async () => {
    const collaborator = { ...ownerHeaders, "x-local-test-owner": "late-collab", "x-local-test-owner-email": "late-collab@example.test" };
    expect((await app.request(base, { headers: collaborator }, env)).status).toBe(403);
    expect((await save(2, collaborator)).status).toBe(403);
    expect((await app.request(route("other-business", "other-branch"), { headers: ownerHeaders }, env)).status).toBe(403);
    expect((await app.request(route("late-business", "late-main"), { headers: ownerHeaders }, env)).status).toBe(404);
  });
});
