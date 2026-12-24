// The owner's Publish products answer says what guests see: the new page, nothing yet (never published), or the new page
// later (the static host could not be purged). Excludes the artifact itself (phase1-catalog-artifact-publication.test.ts).
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0", "x-owner-page-publish-module-revision": "1" };

describe("owner Publish products answer", () => {
  let miniflare: Miniflare;
  let env: Env;
  let failPurge = false;
  let revision = 0;

  const send = (path: string, method: string, body?: unknown, headers: Record<string, string> = staff) =>
    app.request(path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }, env);
  const save = async (title: string) => {
    const saved = await send("/admin/businesses/nb/pages/np/catalog", "PUT", { expectedRevision: revision,
      categories: [{ id: "drinks", title: { en: "Drinks", ar: "مشروبات" }, position: 0 }],
      products: [{ id: "tea", productCode: "tea", title: { en: title, ar: "شاي" }, options: [], priceMinor: 500, visible: true, priceVisible: true, categoryIds: ["drinks"] }] });
    expect(saved.status, await saved.clone().text()).toBe(200);
    revision = (await saved.json() as { revision: number }).revision;
  };
  const publishProducts = async (expectedRevision = revision) => {
    const response = await send("/owner/businesses/nb/pages/np/catalog/publish", "POST", { expectedRevision }, owner);
    return { status: response.status, body: await response.json() as { guestPage?: string; publicUrl?: string | null; referenceStatus?: string } };
  };
  const publishPage = async () => {
    const row = await env.DB.prepare("SELECT draft_revision AS n FROM business_pages WHERE id='np'").first<{ n: number }>();
    expect((await send("/admin/businesses/nb/pages/np/publish", "POST", { expectedDraftRevision: row!.n, operationId: "first", idempotencyKey: "first" })).status).toBe(200);
  };
  const guestPage = async () => (await (await env.PUBLIC_OUTPUT.get("b/cafe"))?.text()) ?? null;

  beforeEach(async () => {
    failPurge = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: failPurge ? 500 : 200 }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-owner-catalog-publish" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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
      PUBLIC_PROFILE_ORIGIN: "https://nextap.example", CACHE_PURGE_ZONE_ID: "a".repeat(32), CACHE_PURGE_API_TOKEN: "token" };
    expect((await send("/admin/businesses", "POST", { businessId: "nb", name: "Cafe", imagePlanTier: "T2" })).status).toBe(201);
    expect((await send("/admin/businesses/nb/pages", "POST", { pageId: "np", title: "Main", slug: "cafe", language: "en",
      templateId: "profile-default", initialProfile: northsideDemoProfile })).status).toBe(201);
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om','oi','nb','owner',3,'now','now')`),
    ]);
    revision = (await (await send("/admin/businesses/nb/pages/np/catalog", "GET")).json() as { revision: number }).revision;
  });

  afterEach(async () => { vi.restoreAllMocks(); await miniflare?.dispose(); });

  it("says the page was never published, and writes no guest page", async () => {
    await save("Mint tea");
    expect(await publishProducts()).toMatchObject({ status: 200, body: { guestPage: "not_published", publicUrl: null } });
    expect(await guestPage()).toBeNull();
  });

  it("answers live with the page's address once the guest page already holds the new product", async () => {
    await save("Mint tea");
    await publishPage();
    await save("Saffron tea");
    expect(await publishProducts()).toMatchObject({ status: 200, body: { guestPage: "live", publicUrl: "/local/live/b/cafe" } });
    expect(await guestPage()).toContain("Saffron tea");
  });

  it("still answers live when only the catalog pointer is pending (202)", async () => {
    await save("Mint tea");
    await publishPage();
    await save("Saffron tea");
    const bucket = env.PUBLIC_OUTPUT;
    env.PUBLIC_OUTPUT = new Proxy(bucket, { get: (target, name) => name === "put"
      ? (key: string, ...rest: unknown[]) => key.endsWith("/current.json") ? Promise.reject(new Error("down")) : (target.put as (...args: unknown[]) => unknown).call(target, key, ...rest)
      : (target[name as keyof typeof target] as (...args: unknown[]) => unknown).bind(target) });
    expect(await publishProducts()).toMatchObject({ status: 202, body: { referenceStatus: "pending", guestPage: "live" } });
    env.PUBLIC_OUTPUT = bucket;
    expect(await guestPage()).toContain("Saffron tea");
  });

  it("answers delayed when the guest copies could not be purged, and leaves them queued for the cron", async () => {
    await save("Mint tea");
    await publishPage();
    await save("Saffron tea");
    failPurge = true;
    expect((await publishProducts()).body).toMatchObject({ guestPage: "delayed" });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM static_page_sync WHERE page_id='np'").first()).toEqual({ n: 1 });
  });

  it("refuses an out-of-date screen and leaves the guest page as it was", async () => {
    await save("Mint tea");
    await publishPage();
    await save("Saffron tea");
    const before = await guestPage();
    expect((await publishProducts(revision - 1)).status).toBe(409);
    expect(await guestPage()).toBe(before);
  });
});
