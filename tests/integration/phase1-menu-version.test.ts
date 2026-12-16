import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { publicStaticKey } from "../../workers/phase1-foundation/src/domain/public-static-serve";
import { pageVersionOf } from "../../workers/phase1-foundation/src/profile-ui/site/site-version";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

// The guest page's version file (b/<slug>/v): written with every publish and every sold-out republish, a few bytes, and served as a
// static file with no Worker route and no D1 query behind it (docs/ARCHITECTURE.md, static public host). The page-side check is
// tests/unit/site-menu-refresh.test.ts.
const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const base = "/owner/businesses/nb/pages/np";
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0", "x-owner-page-publish-module-revision": "1" };
const product = (priceMinor: number) => ({ id: "latte", productCode: "latte", title: { en: "Latte", ar: "لاتيه" }, options: [], priceMinor, visible: true, priceVisible: true });

describe("guest page menu version file", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-menu-version" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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
      OWNER_ACCESS_ISSUER: "https://owner.cloudflareaccess.com", OWNER_ACCESS_AUD: "owner-audience" };
    await app.request("/admin/businesses", { method: "POST", headers: staff, body: JSON.stringify({ businessId: "nb", name: "New business", imagePlanTier: "T2" }) }, env);
    await app.request("/admin/businesses/nb/pages", { method: "POST", headers: staff, body: JSON.stringify({ pageId: "np", title: "Main", slug: "main", language: "en",
      templateId: "profile-default", initialProfile: northsideDemoProfile }) }, env);
    await DB.batch([
      DB.prepare(`INSERT INTO owner_identities(id,issuer,subject,verified_email,email_key,created_at,updated_at)
        VALUES ('oi','https://owner.cloudflareaccess.com','owner-subject','owner@example.test','owner@example.test','now','now')`),
      DB.prepare(`INSERT INTO owner_memberships(id,identity_id,business_id,membership_kind,grant_revision,created_at,updated_at)
        VALUES ('om','oi','nb','owner',3,'now','now')`),
      DB.prepare("UPDATE business_pages SET business_type_preset_id='restaurant' WHERE id='np'"),
    ]);
  });

  afterEach(async () => miniflare?.dispose());

  const admin = async (path: string, method: string, body: unknown) => app.request(`/admin/businesses/nb/pages/np${path}`, { method, headers: staff, body: JSON.stringify(body) }, env);
  const publishPage = async (key: string) => {
    const draft = await env.DB.prepare("SELECT draft_revision FROM business_pages WHERE id='np'").first<{ draft_revision: number }>();
    expect((await admin("/publish", "POST", { expectedDraftRevision: draft!.draft_revision, operationId: key, idempotencyKey: key })).status).toBe(200);
  };
  const versionFile = async () => (await env.PUBLIC_OUTPUT.get("b/main/v"))!.text();

  it("changes with a publish and with an owner sold-out change, and is the token the page carries", async () => {
    expect((await admin("/catalog", "PUT", { expectedRevision: 1, products: [product(100)] })).status).toBe(200);
    expect((await admin("/catalog/publish", "POST", { expectedRevision: 2 })).status).toBe(200);
    await publishPage("first-publish");
    const first = await versionFile();
    expect(first).toMatch(/^[0-9a-f]{14}$/);
    expect((await env.PUBLIC_OUTPUT.head("b/main/v"))!.size).toBeLessThanOrEqual(120);
    expect(first).toBe(pageVersionOf(await (await env.PUBLIC_OUTPUT.get("b/main"))!.text()));

    // Owner marks the item sold out: the live page is republished, so the version moves and matches the new page.
    const marked = await app.request(`${base}/catalog/products/latte/sold-out`, { method: "PUT", headers: owner,
      body: JSON.stringify({ soldOut: true, idempotencyKey: "sold-out-1" }) }, env);
    expect(await marked.json()).toMatchObject({ live: true });
    const second = await versionFile();
    expect(second).not.toBe(first);
    expect(second).toBe(pageVersionOf(await (await env.PUBLIC_OUTPUT.get("b/main"))!.text()));

    // A republish with nothing new keeps the version: no guest loads the page again for it.
    await publishPage("same-again");
    expect(await versionFile()).toBe(second);

    // A catalog publish with a new price moves it too.
    expect((await admin("/catalog", "PUT", { expectedRevision: 2, products: [product(150)] })).status).toBe(200);
    expect((await admin("/catalog/publish", "POST", { expectedRevision: 3 })).status).toBe(200);
    await publishPage("price-publish");
    const third = await versionFile();
    expect(third).not.toBe(second);
    expect(third).toBe(pageVersionOf(await (await env.PUBLIC_OUTPUT.get("b/main"))!.text()));
  });

  it("is a static file: the host serves it from R2 by its path, and the local stand-in runs no database query", async () => {
    expect((await admin("/catalog", "PUT", { expectedRevision: 1, products: [product(100)] })).status).toBe(200);
    expect((await admin("/catalog/publish", "POST", { expectedRevision: 2 })).status).toBe(200);
    await publishPage("first-publish");
    const token = await versionFile();

    // The hosted R2 stand-in and the static host read the key straight from the path (no /api route, no handler).
    expect(publicStaticKey("/b/main/v")).toBe("b/main/v");
    expect(publicStaticKey("/b/main/ar/v")).toBe("b/main/ar/v");
    expect(publicStaticKey("/b/main/other/v")).toBeNull();

    // The local stand-in for the host: one R2 read, zero D1 statements.
    const queries: string[] = [];
    const watched = new Proxy(env.DB, { get: (target, key, receiver) => {
      const value = Reflect.get(target, key, receiver);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => { queries.push(String(key)); return (value as (...inner: unknown[]) => unknown).apply(target, args); };
    } });
    const response = await app.request("/b/main/v", {}, { ...env, DB: watched });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(token);
    expect(response.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=86400");
    expect(queries).toEqual([]);
    // The browser's next check is a conditional request: the stand-in answers 304 with no body.
    const again = await app.request("/b/main/v", { headers: { "if-none-match": response.headers.get("etag") ?? "" } }, { ...env, DB: watched });
    expect(again.status).toBe(304);
    expect(queries).toEqual([]);
    // Outside local mode the Worker never answers it: production serves the file from the host.
    expect((await app.request("/b/main/v", {}, { ...env, APP_ENV: "production" })).status).toBe(404);
  });
});
