// Owns public pager submission, push cleanup, limiter, and test-ring integration coverage.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";

const migrations = resolve("infra/cloudflare/d1/migrations");
const submitUrl = "/api/pager/pager-branch";
const ownerHeaders = { "content-type": "application/json", "x-local-test-owner": "pager-owner",
  "x-local-test-owner-email": "pager-owner@example.test", "x-owner-grant-revision": "1", "x-owner-service-revision": "1",
  "x-owner-assignment-revision": "1", "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0" };
const ownerBase = "/owner/businesses/pager-business/pages/pager-branch/pager";
const goodBody = { idempotencyKey: "11111111-1111-4111-8111-111111111111", tableNumber: "A3", customerName: "Ahmed", items: [{ name: "Falafel wrap", quantity: 2 }] };
const receiverPublic = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const testVapidPublic = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
const testVapidPrivate = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
const authSecret = "BTBZMqHH6r4Tts7J_aSIgg";

describe("guest pager submission", () => {
  let miniflare: Miniflare;
  let env: Env;
  let deniedLimiter: string | null;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    deniedLimiter = null;
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-pager-submit" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"],
      VAPID_PUBLIC_KEY: testVapidPublic, VAPID_PRIVATE_KEY: testVapidPrivate, VAPID_SUBJECT: "mailto:pager@example.test",
      PAGER_IP_LIMITER: { limit: async () => ({ success: deniedLimiter !== "ip" }) },
      PAGER_PAGE_LIMITER: { limit: async () => ({ success: deniedLimiter !== "page" }) },
      PAGER_DEDUPE_LIMITER: { limit: async () => ({ success: deniedLimiter !== "dedupe" }) },
    };
    await DB.batch([
      DB.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES ('pager-business','Pager','now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('pager-main','pager-business','Main','pager-main','main','now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,parent_page_id,title,slug,page_kind,created_at,updated_at) VALUES ('pager-branch','pager-business','pager-main','Branch','pager-branch','branch','now','now')"),
      // One main page per business is a schema invariant, so the main-page 404 case uses its own business.
      DB.prepare("INSERT INTO businesses (id,name,created_at,updated_at) VALUES ('pager-other-business','Other','now','now')"),
      DB.prepare("INSERT INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('pager-other-main','pager-other-business','Other Main','pager-other-main','main','now','now')"),
      DB.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
        VALUES ('pager-pub','pager-branch','pager-business',1,'{}','{}','pager.html','${"a".repeat(64)}',0,'now','now')`),
      DB.prepare("UPDATE business_pages SET published_publication_id='pager-pub' WHERE id='pager-branch'"),
      DB.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('pager-branch','pager-branch','canonical','now'),('pager-other-main','pager-other-main','canonical','now')"),
      DB.prepare("INSERT INTO owner_business_grant_state (business_id,revision,updated_at) VALUES ('pager-business',1,'now')"),
      DB.prepare("INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('pager-owner-id','https://owner.cloudflareaccess.com','pager-owner','pager-owner@example.test','pager-owner@example.test','now','now')"),
      DB.prepare("INSERT INTO owner_identities (id,issuer,subject,verified_email,email_key,created_at,updated_at) VALUES ('pager-collab-id','https://owner.cloudflareaccess.com','pager-collab','pager-collab@example.test','pager-collab@example.test','now','now')"),
      DB.prepare("INSERT INTO owner_memberships (id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at) VALUES ('pager-owner-member','pager-owner-id','pager-business','owner',1,'now','now'),('pager-collab-member','pager-collab-id','pager-business','staff',1,'now','now')"),
      DB.prepare("INSERT INTO owner_service_settings (business_id,enabled,grant_revision,updated_at) VALUES ('pager-business',1,1,'now')"),
      DB.prepare("INSERT INTO owner_page_assignment_state (page_id,revision,updated_at) VALUES ('pager-branch',1,'now')"),
      DB.prepare("INSERT INTO owner_page_module_assignments (page_id,module_id,assigned,revision,updated_at) VALUES ('pager-branch','profile',1,1,'now')"),
      DB.prepare("INSERT INTO owner_page_grants (membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES ('pager-collab-member','pager-business','pager-branch','page:read',1,1,'now')"),
    ]);
    fetchMock = vi.fn(async () => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const push = await import("../../workers/phase1-foundation/src/domain/pager-push");
    push.pagerPublicKeyCacheBust();
  });

  afterEach(async () => { vi.unstubAllGlobals(); vi.restoreAllMocks(); await miniflare?.dispose(); });

  async function addSubscription(id: string): Promise<void> {
    await env.DB.prepare(`INSERT INTO pager_push_subscriptions(id,page_id,endpoint,p256dh,auth,created_at,updated_at)
      VALUES (?, 'pager-branch', ?, ?, ?, 'now','now')`).bind(id, `https://push.example.test/${id}`, receiverPublic, authSecret).run();
    const push = await import("../../workers/phase1-foundation/src/domain/pager-push"); push.pagerPublicKeyCacheBust("pager-branch");
  }
  const submit = (body: unknown = goodBody) => app.request(submitUrl, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "192.0.2.10" }, body: JSON.stringify(body) }, env);

  it("returns 202 when delivered and when one of several devices fails", async () => {
    await addSubscription("s1");
    expect((await submit()).status).toBe(202);
    await addSubscription("s2");
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => String(input).endsWith("/s2") ? new Response(null, { status: 503 }) : new Response(null, { status: 201 }));
    expect((await submit({ ...goodBody, idempotencyKey: "22222222-2222-4222-8222-222222222222" })).status).toBe(202);
  });

  it("returns 503 when every delivery fails or times out, and when there are no subscriptions", async () => {
    expect((await submit()).status).toBe(503);
    await addSubscription("failed"); fetchMock.mockResolvedValue(new Response(null, { status: 500 }));
    expect((await submit({ ...goodBody, idempotencyKey: "33333333-3333-4333-8333-333333333333" })).status).toBe(503);
    fetchMock.mockRejectedValue(new DOMException("timeout", "TimeoutError"));
    expect((await submit({ ...goodBody, idempotencyKey: "44444444-4444-4444-8444-444444444444" })).status).toBe(503);
  });

  it.each([404, 410])("removes subscriptions returned as HTTP %i", async (status) => {
    await addSubscription(`dead-${status}`); fetchMock.mockResolvedValue(new Response(null, { status }));
    expect((await submit()).status).toBe(503);
    expect(await env.DB.prepare("SELECT id FROM pager_push_subscriptions WHERE id=?").bind(`dead-${status}`).first()).toBeNull();
  });

  it.each(["ip", "page", "dedupe"] as const)("returns 429 for the %s limiter before any D1 read", async (limiter) => {
    deniedLimiter = limiter;
    const read = vi.spyOn(env.DB, "prepare");
    const response = await submit();
    expect(response.status).toBe(429); expect(response.headers.get("Retry-After")).toBe("60"); expect(read).not.toHaveBeenCalled();
  });

  it.each([
    [{ ...goodBody, idempotencyKey: "bad" }], [{ ...goodBody, unexpected: true }], [{ ...goodBody, tableNumber: "bad table" }],
    [{ ...goodBody, items: [] }], [{ ...goodBody, items: [{ name: "", quantity: 1 }] }],
    [{ ...goodBody, items: [{ name: "x", quantity: 100 }] }], [{ ...goodBody, items: [{ name: "x", quantity: 1, options: Array(9).fill("x") }] }],
    [{ ...goodBody, note: "x".repeat(101) }], [{ ...goodBody, customerName: undefined }], [{ ...goodBody, customerName: "  " }],
    [{ ...goodBody, customerName: "x".repeat(41) }], [{ ...goodBody, customerName: "Ahmed\nTable 9" }],
  ])("rejects malformed submit bodies", async (body) => { expect((await submit(body)).status).toBe(400); });

  it("rejects bodies larger than 8 KiB", async () => {
    const response = await app.request(submitUrl, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...goodBody, note: "x".repeat(9000) }) }, env);
    expect(response.status).toBe(400);
  });

  const submitTo = (slug: string) => app.request(`/api/pager/${slug}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(goodBody) }, env);
  const publish = (pageId: string, businessId: string) => env.DB.batch([
    env.DB.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
      VALUES (?,?,?,1,'{}','{}','main.html','${"b".repeat(64)}',0,'now','now')`).bind(`${pageId}-pub`, pageId, businessId),
    env.DB.prepare("UPDATE business_pages SET published_publication_id=? WHERE id=?").bind(`${pageId}-pub`, pageId),
  ]);

  it("returns 404 for unpublished pages", async () => {
    await env.DB.prepare("UPDATE business_pages SET published_publication_id=NULL WHERE id='pager-branch'").run();
    expect((await submit()).status).toBe(404);
    expect((await submitTo("pager-other-main")).status).toBe(404);
  });

  it("returns 404 for a main page whose business has branches", async () => {
    await env.DB.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('pager-main','pager-main','canonical','now')").run();
    await publish("pager-main", "pager-business");
    expect((await submitTo("pager-main")).status).toBe(404);
  });

  it("accepts the main page of a business with no branches", async () => {
    await publish("pager-other-main", "pager-other-business");
    // No device is connected to that page, so the page is found and the guest is told staff are unavailable.
    const response = await submitTo("pager-other-main");
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "staff_unavailable" });
  });

  it("returns staff_unavailable when VAPID configuration is missing", async () => {
    delete env.VAPID_PRIVATE_KEY;
    const response = await submit(); expect(response.status).toBe(503); expect(await response.json()).toEqual({ error: "staff_unavailable" });
    // The owner's test ring names the cause, so the screen can say the server is not set up.
    const ring = await app.request(`${ownerBase}/test-ring`, { method: "POST", headers: ownerHeaders, body: "{}" }, env);
    expect(ring.status).toBe(503); expect(await ring.json()).toEqual({ error: "pager_not_configured" });
  });

  it("supports test-ring success, failure, and authorization denial", async () => {
    const path = `${ownerBase}/test-ring`;
    await addSubscription("ring");
    expect((await app.request(path, { method: "POST", headers: ownerHeaders, body: "{}" }, env)).status).toBe(202);
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
    const failed = await app.request(path, { method: "POST", headers: ownerHeaders, body: "{}" }, env);
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ error: "ring_failed" });
    const collaborator = { ...ownerHeaders, "x-local-test-owner": "pager-collab", "x-local-test-owner-email": "pager-collab@example.test" };
    expect((await app.request(path, { method: "POST", headers: collaborator, body: "{}" }, env)).status).toBe(403);
  });
});
