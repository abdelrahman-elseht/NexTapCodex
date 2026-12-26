// Covers a product photo that was changed and saved but not published: the live page still shows the old one, so a sold-out
// switch (a republish of the live version) must keep it, and the photo library must not delete it or call it unused.
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { opaqueAvif } from "../fixtures/phase1-d1/avif-fixtures";

const stillWebp = Uint8Array.from([..."RIFF"].map((char) => char.charCodeAt(0)).concat([18,0,0,0,...[..."WEBP"].map((char)=>char.charCodeAt(0)),...[..."VP8L"].map((char)=>char.charCodeAt(0)),5,0,0,0,0x2f,2,0x40,0,0,0]));
const migrations = resolve("infra/cloudflare/d1/migrations");
const staff = { "content-type": "application/json", "x-local-test-staff": "test-admin" };
const base = "/owner/businesses/nb/pages/np";
const owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test",
  "x-owner-grant-revision": "3", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0", "x-owner-page-publish-module-revision": "1" };

describe("a photo customers still see", () => {
  let miniflare: Miniflare;
  let env: Env;

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-live-photo" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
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

  const media = "/admin/businesses/nb/pages/np/media";
  const upload = async (type: string, bytes: Uint8Array) => (await (await app.request(media, { method: "PUT",
    headers: { ...staff, "content-type": type }, body: bytes as BodyInit }, env)).json() as { id: string }).id;
  const saveMenu = async (expectedRevision: number, imageAssetId: string) => expect((await app.request("/admin/businesses/nb/pages/np/catalog", { method: "PUT", headers: staff,
    body: JSON.stringify({ expectedRevision, products: [{ id: "latte", productCode: "latte", title: { en: "Latte", ar: "لاتيه" }, options: [],
      priceMinor: 100, visible: true, priceVisible: true, imageAssetId }] }) }, env)).status).toBe(200);
  const publish = async (catalogRevision: number, key: string) => {
    expect((await app.request("/admin/businesses/nb/pages/np/catalog/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedRevision: catalogRevision }) }, env)).status).toBe(200);
    expect((await app.request("/admin/businesses/nb/pages/np/publish", { method: "POST", headers: staff,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: key, idempotencyKey: key }) }, env)).status).toBe(200);
  };
  const livePhoto = async () => {
    const html = await (await app.request("/local/live/b/main", {}, env)).text();
    const json = html.match(/<script type="application\/json" id="nextap-site-data">([\s\S]*?)<\/script>/)?.[1];
    return (JSON.parse(json ?? "{}") as { catalog: { products: Array<{ imageAssetId?: string }> } }).catalog.products[0]?.imageAssetId ?? "";
  };
  const library = async () => (await (await app.request(`${base}/media`, { headers: owner }, env)).json() as
    { assets: Array<{ id: string; referencesCount: number; onLivePage: number }> }).assets;

  it("stays on the live page after a sold-out switch and cannot be deleted until the change is published", async () => {
    const first = await upload("image/avif", Uint8Array.from(atob(opaqueAvif), (character) => character.charCodeAt(0)));
    const second = await upload("image/webp", stillWebp);
    await saveMenu(1, first);
    await publish(2, "first-publish");
    await saveMenu(2, second);

    const marked = await app.request(`${base}/catalog/products/latte/sold-out`, { method: "PUT", headers: owner,
      body: JSON.stringify({ soldOut: true, idempotencyKey: "sold-out-1" }) }, env);
    expect(await marked.json()).toMatchObject({ live: true });
    expect(await livePhoto()).toContain(first);

    expect((await library()).find((asset) => asset.id === first)).toMatchObject({ referencesCount: 0, onLivePage: 1 });
    const refused = await app.request(`${media}/${first}`, { method: "DELETE", headers: staff }, env);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: "media_still_referenced" });

    await publish(3, "second-publish");
    expect(await livePhoto()).toContain(second);
    expect((await library()).find((asset) => asset.id === first)).toMatchObject({ referencesCount: 0, onLivePage: 0 });
    expect((await app.request(`${media}/${first}`, { method: "DELETE", headers: staff }, env)).status).toBe(204);
  });
});
