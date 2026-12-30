// Covers the owner's late-order setting route: default 5, saving per business, the 1 to 240 limits at the boundary, and
// who may read or change it. Also the owner's guest-order limits route (/order-limits): defaults 3 and 2, the 1 to 20 and
// 0 to 30 bounds, and that saving one setting keeps the other, and the countdown settings route (/ready-buffer): the extra
// minutes and the time for an order with no item time, their bounds, authority and independent saves.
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
const limitsBase = "/owner/businesses/late-business/pages/late-branch/order-limits";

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
      ...["late-business", "other-business"].map((id) => DB.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES (?,?,'T3',1,'now','now')").bind(id, id)),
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
    expect(await (await app.request(base, { headers: ownerHeaders }, env)).json()).toEqual({ minutes: 5, badge: true });
    const saved = await save(1);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ minutes: 1 });
    expect(await (await app.request(base, { headers: ownerHeaders }, env)).json()).toEqual({ minutes: 1, badge: true });
    expect((await save(240)).status).toBe(200);
    expect(await (await app.request(base, { headers: ownerHeaders }, env)).json()).toEqual({ minutes: 240, badge: true });
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM business_counter_settings WHERE business_id='late-business'").first<{ n: number }>();
    expect(row?.n).toBe(1);
  });

  it("turns the Late badge off below tier 3 and keeps the saved wait for a move back up", async () => {
    expect((await save(12)).status).toBe(200);
    await env.DB.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='late-business'").run();
    expect(await (await app.request(base, { headers: ownerHeaders }, env)).json()).toEqual({ minutes: 12, badge: false });
    expect((await save(20)).status).toBe(403);
    await env.DB.prepare("UPDATE businesses SET plan_tier='T3' WHERE id='late-business'").run();
    expect(await (await app.request(base, { headers: ownerHeaders }, env)).json()).toEqual({ minutes: 12, badge: true });
  });

  it("rejects minutes outside 1 to 240, fractions, text and unknown fields, and keeps the saved value", async () => {
    await save(7);
    for (const bad of [0, 241, -3, 2.5, "5", null]) expect((await save(bad)).status).toBe(400);
    expect((await app.request(base, { method: "PUT", headers: ownerHeaders, body: JSON.stringify({ minutes: 5, extra: 1 }) }, env)).status).toBe(400);
    expect(await (await app.request(base, { headers: ownerHeaders }, env)).json()).toEqual({ minutes: 7, badge: true });
  });

  it("needs page edit on a branch of the business", async () => {
    const collaborator = { ...ownerHeaders, "x-local-test-owner": "late-collab", "x-local-test-owner-email": "late-collab@example.test" };
    expect((await app.request(base, { headers: collaborator }, env)).status).toBe(403);
    expect((await save(2, collaborator)).status).toBe(403);
    expect((await app.request(route("other-business", "other-branch"), { headers: ownerHeaders }, env)).status).toBe(403);
    expect((await app.request(route("late-business", "late-main"), { headers: ownerHeaders }, env)).status).toBe(200);
  });

  const saveLimits = (body: unknown, headers: Record<string, string> = ownerHeaders) => app.request(limitsBase, { method: "PUT", headers, body: JSON.stringify(body) }, env);
  const readLimits = async () => (await app.request(limitsBase, { headers: ownerHeaders }, env)).json();

  it("answers the default order limits until the owner saves them, then keeps them for the business", async () => {
    expect(await readLimits()).toEqual({ tableWaitingMax: 3, phoneGapMinutes: 2 });
    const saved = await saveLimits({ tableWaitingMax: 20, phoneGapMinutes: 0 });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ tableWaitingMax: 20, phoneGapMinutes: 0 });
    expect(await readLimits()).toEqual({ tableWaitingMax: 20, phoneGapMinutes: 0 });
    expect((await saveLimits({ tableWaitingMax: 1, phoneGapMinutes: 30 })).status).toBe(200);
    expect(await readLimits()).toEqual({ tableWaitingMax: 1, phoneGapMinutes: 30 });
  });

  it("saving the order limits keeps the late minutes, and saving the late minutes keeps the order limits", async () => {
    await save(9);
    await saveLimits({ tableWaitingMax: 6, phoneGapMinutes: 4 });
    expect(await (await app.request(base, { headers: ownerHeaders }, env)).json()).toEqual({ minutes: 9, badge: true });
    await save(11);
    expect(await readLimits()).toEqual({ tableWaitingMax: 6, phoneGapMinutes: 4 });
    // A first save of the limits leaves the late minutes at their default.
    await env.DB.prepare("DELETE FROM business_counter_settings").run();
    await saveLimits({ tableWaitingMax: 5, phoneGapMinutes: 1 });
    expect(await (await app.request(base, { headers: ownerHeaders }, env)).json()).toEqual({ minutes: 5, badge: true });
  });

  it("rejects order limits outside 1 to 20 and 0 to 30, fractions, text, missing and unknown fields, and keeps the saved values", async () => {
    await saveLimits({ tableWaitingMax: 4, phoneGapMinutes: 3 });
    for (const bad of [{ tableWaitingMax: 0, phoneGapMinutes: 2 }, { tableWaitingMax: 21, phoneGapMinutes: 2 }, { tableWaitingMax: 3, phoneGapMinutes: -1 },
      { tableWaitingMax: 3, phoneGapMinutes: 31 }, { tableWaitingMax: 2.5, phoneGapMinutes: 2 }, { tableWaitingMax: "3", phoneGapMinutes: 2 },
      { tableWaitingMax: 3 }, { tableWaitingMax: 3, phoneGapMinutes: 2, extra: 1 }]) expect((await saveLimits(bad)).status).toBe(400);
    expect(await readLimits()).toEqual({ tableWaitingMax: 4, phoneGapMinutes: 3 });
  });

  it("needs page edit on a branch of the business for the order limits", async () => {
    const collaborator = { ...ownerHeaders, "x-local-test-owner": "late-collab", "x-local-test-owner-email": "late-collab@example.test" };
    expect((await app.request(limitsBase, { headers: collaborator }, env)).status).toBe(403);
    expect((await saveLimits({ tableWaitingMax: 5, phoneGapMinutes: 1 }, collaborator)).status).toBe(403);
    expect((await app.request("/owner/businesses/other-business/pages/other-branch/order-limits", { headers: ownerHeaders }, env)).status).toBe(403);
    expect((await app.request("/owner/businesses/late-business/pages/late-main/order-limits", { headers: ownerHeaders }, env)).status).toBe(404);
  });

  const readyBase = "/owner/businesses/late-business/pages/late-branch/ready-buffer";
  const saveReady = (body: unknown, headers: Record<string, string> = ownerHeaders) => app.request(readyBase, { method: "PUT", headers, body: JSON.stringify(body) }, env);
  const readReady = async () => (await app.request(readyBase, { headers: ownerHeaders }, env)).json();

  it("answers 5 extra minutes and 15 for an order with no item time until saved, and each save keeps the other", async () => {
    expect(await readReady()).toEqual({ minutes: 5, defaultMinutes: 15 });
    // an owner app from before the default sends `minutes` alone, on a first save too
    expect(await (await saveReady({ minutes: 9 })).json()).toEqual({ minutes: 9 });
    expect(await readReady()).toEqual({ minutes: 9, defaultMinutes: 15 });
    expect(await (await saveReady({ defaultMinutes: 25 })).json()).toEqual({ defaultMinutes: 25 });
    expect(await readReady()).toEqual({ minutes: 9, defaultMinutes: 25 });
    await saveReady({ minutes: 0 });
    expect(await readReady()).toEqual({ minutes: 0, defaultMinutes: 25 });
    // a first save of the default alone leaves the extra minutes at theirs; 0 is off and stays off
    await env.DB.prepare("DELETE FROM business_counter_settings").run();
    await saveReady({ defaultMinutes: 0 });
    expect(await readReady()).toEqual({ minutes: 5, defaultMinutes: 0 });
    await save(9);
    await saveLimits({ tableWaitingMax: 6, phoneGapMinutes: 4 });
    expect(await readReady()).toEqual({ minutes: 5, defaultMinutes: 0 });
    await saveReady({ minutes: 7, defaultMinutes: 120 });
    expect(await readReady()).toEqual({ minutes: 7, defaultMinutes: 120 });
    expect(await readLimits()).toEqual({ tableWaitingMax: 6, phoneGapMinutes: 4 });
  });

  it("rejects countdown values outside their bounds, fractions, text, an empty body and unknown fields, and keeps the saved values", async () => {
    await saveReady({ minutes: 8, defaultMinutes: 20 });
    for (const bad of [{}, { minutes: 61 }, { minutes: -1 }, { defaultMinutes: -1 }, { defaultMinutes: 121 }, { defaultMinutes: 2.5 },
      { defaultMinutes: "20" }, { defaultMinutes: null }, { minutes: 3, defaultMinutes: 500 }, { defaultMinutes: 10, extra: 1 }]) expect((await saveReady(bad)).status).toBe(400);
    expect(await readReady()).toEqual({ minutes: 8, defaultMinutes: 20 });
  });

  it("needs page edit on a branch of the business for the countdown settings", async () => {
    const collaborator = { ...ownerHeaders, "x-local-test-owner": "late-collab", "x-local-test-owner-email": "late-collab@example.test" };
    expect((await app.request(readyBase, { headers: collaborator }, env)).status).toBe(403);
    expect((await saveReady({ defaultMinutes: 30 }, collaborator)).status).toBe(403);
    expect((await app.request("/owner/businesses/other-business/pages/other-branch/ready-buffer", { method: "PUT", headers: ownerHeaders, body: JSON.stringify({ defaultMinutes: 30 }) }, env)).status).toBe(403);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM business_counter_settings").first<{ n: number }>())?.n).toBe(0);
  });
});
