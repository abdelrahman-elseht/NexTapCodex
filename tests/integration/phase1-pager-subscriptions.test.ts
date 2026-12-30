import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";

const migrations = resolve("infra/cloudflare/d1/migrations");
const ownerHeaders = { "content-type": "application/json", "x-local-test-owner": "pager-owner",
  "x-local-test-owner-email": "pager-owner@example.test", "x-owner-grant-revision": "1",
  "x-owner-service-revision": "1", "x-owner-assignment-revision": "1", "x-owner-module-revision": "1",
  "x-owner-page-grant-revision": "0" };
const base = "/owner/businesses/pager-business/pages/pager-branch/pager/subscriptions";

describe("owner pager subscriptions", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-pager-subscriptions" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"],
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
      ...["pager-business", "other-business"].map((id) => DB.prepare("INSERT INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES (?,?,'T3',1,'now','now')").bind(id, id)),
      DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('pager-main','pager-business','Main','pager-main','main','now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,parent_page_id,title,slug,page_kind,created_at,updated_at) VALUES ('pager-branch','pager-business','pager-main','Branch','pager-branch','branch','now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('other-main','other-business','Other main','other-main','main','now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,parent_page_id,title,slug,page_kind,created_at,updated_at) VALUES ('other-branch','other-business','other-main','Other branch','other-branch','branch','now','now')"),
      ...["pager-business", "other-business"].map((businessId) => DB.prepare("INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES (?,1,'now')").bind(businessId)),
      DB.prepare("INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('pager-owner-id','https://owner.cloudflareaccess.com','pager-owner','pager-owner@example.test','pager-owner@example.test','now','now')"),
      DB.prepare("INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('pager-collab-id','https://owner.cloudflareaccess.com','pager-collab','pager-collab@example.test','pager-collab@example.test','now','now')"),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('pager-owner-member','pager-owner-id','pager-business','owner',1,'now','now')"),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('pager-collab-member','pager-collab-id','pager-business','staff',1,'now','now')"),
      DB.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('pager-business',1,1,'now')"),
      ...["pager-branch", "pager-main", "other-branch"].flatMap((pageId) => [
        DB.prepare("INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES (?,1,'now')").bind(pageId),
        DB.prepare("INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES (?,'profile',1,1,'now')").bind(pageId),
      ]),
      DB.prepare("INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES ('pager-collab-member','pager-business','pager-branch','page:read',1,1,'now')"),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  it("lists, connects, updates, and disconnects without exposing endpoint keys", async () => {
    const empty = await app.request(base, { headers: ownerHeaders }, env);
    expect(empty.status).toBe(200);
    expect(await empty.json()).toEqual({ subscriptions: [], tableCount: null, counterRingRemote: true, vapidPublicKey: null });
    const body = { endpoint: "https://push.example.test/device", keys: { p256dh: "abc_DEF-123", auth: "secret_123" } };
    const created = await app.request(base, { method: "POST", headers: ownerHeaders, body: JSON.stringify(body) }, env);
    expect(created.status).toBe(201);
    const { id } = await created.json() as { id: string };
    const updated = await app.request(base, { method: "POST", headers: ownerHeaders,
      body: JSON.stringify({ ...body, keys: { p256dh: "updated", auth: "updated" } }) }, env);
    expect(updated.status).toBe(200);
    expect(await updated.json()).toEqual({ id });
    env.VAPID_PUBLIC_KEY = "configured-vapid-public-key";
    env.VAPID_PRIVATE_KEY = "private-key-sentinel";
    const listed = await app.request(base, { headers: ownerHeaders }, env);
    const listing = await listed.json() as { subscriptions: Array<Record<string, unknown>> };
    expect(listing).toHaveProperty("vapidPublicKey", "configured-vapid-public-key");
    expect(listing.subscriptions).toHaveLength(1);
    expect(listing.subscriptions[0]).toEqual({ id, createdAt: expect.any(String), label: null, tables: null });
    const listingText = JSON.stringify(listing);
    expect(listingText).not.toContain(body.endpoint);
    expect(listingText).not.toContain(body.keys.p256dh);
    expect(listingText).not.toContain(body.keys.auth);
    expect(listingText).not.toContain(env.VAPID_PRIVATE_KEY);
    const deleted = await app.request(`${base}/${id}`, { method: "DELETE", headers: ownerHeaders }, env);
    const deletedAgain = await app.request(`${base}/${id}`, { method: "DELETE", headers: ownerHeaders }, env);
    expect(deleted.status).toBe(204);
    expect(deletedAgain.status).toBe(204);
  });

  it("marks the phones the plan never rings, by the rule sending uses", async () => {
    const add = (id: string, createdAt: string) => env.DB.prepare(`INSERT INTO pager_push_subscriptions (id,page_id,endpoint,p256dh,auth,created_at,updated_at)
      VALUES (?,'pager-branch',?,'key','auth',?,?)`).bind(id, `https://push.example.test/${id}`, createdAt, createdAt).run();
    await add("b-second", "2026-01-02T00:00:00.000Z");
    await add("a-third", "2026-01-03T00:00:00.000Z");
    await add("c-first", "2026-01-01T00:00:00.000Z");
    const quiet = async () => ((await (await app.request(base, { headers: ownerHeaders }, env)).json()) as { subscriptions: Array<{ id: string; quiet?: boolean }> })
      .subscriptions.map((phone) => [phone.id, phone.quiet === true]);
    expect(await quiet()).toEqual([["c-first", false], ["b-second", false], ["a-third", false]]);
    await env.DB.prepare("UPDATE businesses SET plan_tier='T2' WHERE id='pager-business'").run();
    expect(await quiet()).toEqual([["c-first", false], ["b-second", true], ["a-third", true]]);
  });

  it("connects phones from tier 2, one phone below tier 3, and waiter sections only on tier 3", async () => {
    const tier = (planTier: string) => env.DB.prepare("UPDATE businesses SET plan_tier=? WHERE id='pager-business'").bind(planTier).run();
    const connect = (device: string) => app.request(base, { method: "POST", headers: ownerHeaders,
      body: JSON.stringify({ endpoint: `https://push.example.test/${device}`, keys: { p256dh: "abc_DEF-123", auth: "secret_123" } }) }, env);
    await tier("T1");
    // the phone list stays readable, so the owner app can show the lock; connecting a phone needs tier 2
    expect((await app.request(base, { headers: ownerHeaders }, env)).status).toBe(200);
    const below = await connect("first");
    expect(below.status).toBe(403);
    expect(await below.json()).toEqual({ error: "feature_not_entitled", feature: "cashierRing", requiredTier: 2 });
    // the number of tables comes with the pager (owner, Dec 24): refused on tier 1, saved on tier 2
    const count = () => app.request(base.replace("subscriptions", "settings"), { method: "PUT", headers: ownerHeaders, body: JSON.stringify({ tableCount: 8 }) }, env);
    expect((await count()).status).toBe(403);
    await tier("T2");
    expect((await count()).status).toBe(200);
    const first = await connect("first");
    expect(first.status).toBe(201);
    const { id } = await first.json() as { id: string };
    expect((await connect("first")).status).toBe(200);
    const second = await connect("second");
    expect(second.status).toBe(403);
    expect(await second.json()).toEqual({ error: "feature_not_entitled", feature: "staffExtras", requiredTier: 3 });
    const patch = (body: unknown) => app.request(`${base}/${id}`, { method: "PATCH", headers: ownerHeaders, body: JSON.stringify(body) }, env);
    expect((await patch({ label: "Counter", tables: null })).status).toBe(200);
    expect((await patch({ label: "Counter", tables: "1-3" })).status).toBe(403);
    await tier("T3");
    expect((await connect("second")).status).toBe(201);
    expect((await patch({ label: "Counter", tables: "1-3" })).status).toBe(200);
    // below tier 3 the owner app renames a phone with its name alone, and its saved section stays for a move back up (Dec 15)
    await tier("T2");
    expect((await patch({ label: "Front" })).status).toBe(200);
    expect(await env.DB.prepare("SELECT label, tables FROM pager_push_subscriptions WHERE id=?").bind(id).first()).toEqual({ label: "Front", tables: "1-3" });
    // tier 1 has no cashier ring, so editing a phone is refused there (the owner app hides Edit)
    await tier("T1");
    expect((await patch({ label: "Counter" })).status).toBe(403);
    // removing a phone stays open on every tier, so a café that moved down can clear its phones
    expect((await app.request(`${base}/${id}`, { method: "DELETE", headers: ownerHeaders }, env)).status).toBe(204);
  });

  it("requires page edit and a branch belonging to the requested business", async () => {
    const collaborator = { ...ownerHeaders, "x-local-test-owner": "pager-collab", "x-local-test-owner-email": "pager-collab@example.test" };
    expect((await app.request(base, { headers: collaborator }, env)).status).toBe(403);
    expect((await app.request(base.replace("pager-business", "other-business").replace("pager-branch", "other-branch"), { headers: ownerHeaders }, env)).status).toBe(403);
    expect((await app.request(base.replace("pager-branch", "pager-main"), { headers: ownerHeaders }, env)).status).toBe(404);
  });

  it("runs the pager on the main page once the business has no live branches", async () => {
    await env.DB.prepare("UPDATE business_pages SET archived_at='now' WHERE id='pager-branch'").run();
    expect((await app.request(base.replace("pager-branch", "pager-main"), { headers: ownerHeaders }, env)).status).toBe(200);
    expect((await app.request(base, { headers: ownerHeaders }, env)).status).toBe(404);
  });

  it("rejects non-HTTPS, oversized, and unknown subscription fields", async () => {
    const send = (body: unknown) => app.request(base, { method: "POST", headers: ownerHeaders, body: JSON.stringify(body) }, env);
    expect((await send({ endpoint: "http://push.example.test/device", keys: { p256dh: "a", auth: "b" } })).status).toBe(400);
    expect((await send({ endpoint: "https://push.example.test/device", keys: { p256dh: "a".repeat(129), auth: "b" } })).status).toBe(400);
    expect((await send({ endpoint: "https://push.example.test/device", keys: { p256dh: "a", auth: "b" }, extra: true })).status).toBe(400);
  });

  it("only saves endpoints of the browsers' own push services, and at most 100 phones a page", async () => {
    const send = (endpoint: string) => app.request(base, { method: "POST", headers: ownerHeaders,
      body: JSON.stringify({ endpoint, keys: { p256dh: "a", auth: "b" } }) }, env);
    for (const endpoint of ["https://169.254.169.254/latest", "https://attacker.example.com/hook", "https://user:pw@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x"]) {
      expect((await send(endpoint)).status).toBe(422);
    }
    expect((await send("https://fcm.googleapis.com/fcm/send/abc")).status).toBe(201);
    expect((await send("https://updates.push.services.mozilla.com/wpush/v2/abc")).status).toBe(201);
    await env.DB.batch(Array.from({ length: 98 }, (_, index) => env.DB.prepare(`INSERT INTO pager_push_subscriptions
      (id,page_id,endpoint,p256dh,auth,created_at,updated_at) VALUES (?,'pager-branch',?,'a','b','now','now')`).bind(`sub-${index}`, `https://push.example.test/${index}`)));
    const full = await send("https://fcm.googleapis.com/fcm/send/one-more");
    expect(full.status).toBe(409);
    expect(await full.json()).toMatchObject({ error: "too_many_pager_phones" });
    // a phone already on the list can still refresh its keys
    expect((await send("https://fcm.googleapis.com/fcm/send/abc")).status).toBe(200);
  });
});
