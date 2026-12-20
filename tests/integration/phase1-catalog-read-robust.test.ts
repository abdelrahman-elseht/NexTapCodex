import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
// Covers the catalog read side: a description over 200 characters (allowed on write, up to 2000) must read back, and one stored record
// that fails validation is skipped and logged instead of failing the whole catalog.
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const base = "/owner/businesses/nb/pages/np";
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0", "x-owner-page-publish-module-revision": "1" };

describe("catalog read robustness", () => {
  let miniflare: Miniflare;
  let env: Env;
  let db: Env["DB"];

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-catalog-read-robust" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith(".sql")).sort()) {
      const source = (await readFile(join(migrations, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    db = DB;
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
    ]);
    expect((await app.request("/owner/businesses/nb/pages/np/catalog", { method: "PUT", headers: owner,
      body: JSON.stringify({ expectedRevision: 1, categories: [{ id: "hot", title: { en: "Hot drinks" } }],
        products: [{ id: "latte", productCode: "latte", title: { en: "Latte", ar: "لاتيه" }, categoryIds: ["hot"],
          options: [{ id: "size", title: { en: "Size" }, values: ["Small", { label: "Large", priceMinorDelta: 1000 }] }],
          priceMinor: 7500, visible: true, priceVisible: true },
        { id: "mocha", productCode: "mocha", title: { en: "Mocha" }, options: [], priceMinor: 8000, visible: true, priceVisible: true }] }) }, env)).status).toBe(200);
    expect((await app.request("/admin/businesses/nb/pages/np/catalog/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedRevision: 2 }) }, env)).status).toBe(200);
  });

  afterEach(async () => miniflare?.dispose());

  const getCatalog = () => app.request("/owner/businesses/nb/pages/np/catalog", { headers: owner }, env);

  it("saves and reads back a description over 200 characters", async () => {
    const description = { en: "Omelette with mushrooms, peppers and cheddar. ".repeat(10).trim() };
    expect(description.en.length).toBeGreaterThan(200);
    const saved = await app.request("/owner/businesses/nb/pages/np/catalog", { method: "PUT", headers: owner, body: JSON.stringify({ expectedRevision: 2,
      products: [{ id: "om", productCode: "om", title: { en: "Omelette" }, description, options: [], priceMinor: 100, visible: true, priceVisible: true }] }) }, env);
    expect(saved.status).toBe(200);
    const read = await getCatalog();
    expect(read.status).toBe(200);
    expect(((await read.json()) as { products: Array<{ description: Record<string, string> }> }).products[0]?.description).toEqual(description);
  });

  it("refuses a description over 2000 characters before storing anything", async () => {
    const saved = await app.request("/owner/businesses/nb/pages/np/catalog", { method: "PUT", headers: owner, body: JSON.stringify({ expectedRevision: 2,
      products: [{ id: "om", productCode: "om", title: { en: "Omelette" }, description: { en: "x".repeat(2001) }, options: [], priceMinor: 100, visible: true, priceVisible: true }] }) }, env);
    expect(saved.status).toBe(400);
    expect(((await (await getCatalog()).json()) as { products: unknown[] }).products).toHaveLength(2);
  });

  it("skips one corrupt stored product and logs it instead of failing the catalog", async () => {
    await db.prepare("UPDATE catalog_products SET title_json = '{\"en\":\"\"}' WHERE id = 'mocha'").run();
    const errors: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => { errors.push(String(args[0])); };
    try {
      const read = await getCatalog();
      expect(read.status).toBe(200);
      expect(((await read.json()) as { products: Array<{ id: string }> }).products.map((product) => product.id)).toEqual(["latte"]);
    } finally { console.error = original; }
    expect(errors.some((line) => line.includes("catalog_record_skipped") && line.includes("mocha"))).toBe(true);
  });
});
