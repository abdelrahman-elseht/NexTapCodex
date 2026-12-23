import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import type { R2PutOptions } from "@cloudflare/workers-types";
import app from "../../workers/phase1-foundation/src/index";
import type { Env } from "../../workers/phase1-foundation/src/env";
import { repairCatalogReference } from "../../workers/phase1-foundation/src/domain/catalog-publication";

const migrationDirectory = resolve("infra/cloudflare/d1/migrations");
const profile = { language: "en", direction: "ltr", brandName: "Test", businessName: "Test", logo: { src: "/logo.svg", alt: "Test" },
  cover: { src: "/cover.webp", alt: "Test" }, location: "Test", openStatus: "Open", rating: "5", contact: { phone: "+14165550148" },
  actions: { directions: "https://maps.example.test" }, services: [], topPicks: [], testimonials: [], about: { heading: "About", body: "Test" },
  gallery: [], socialLinks: [], openingHours: [], branches: [], faqs: [], payments: [], footerLogo: { src: "/logo.svg", alt: "Test" } };

describe("selective catalog artifact publication", () => {
  let miniflare: Miniflare;
  let env: Env;
  const headers = { "content-type": "application/json", "x-local-test-staff": "test-admin" };

  beforeEach(async () => {
    miniflare = new Miniflare(convertV4MiniflareOptions({ script: "", modules: true, compatibilityDate: "2026-11-27",
      d1Databases: { DB: "phase1-catalog-artifact" }, r2Buckets: ["PUBLIC_OUTPUT", "PRIVATE_MEDIA"], kvNamespaces: ["LOOKUP_CACHE"], cache: false }));
    const DB = await miniflare.getD1Database("DB") as unknown as Env["DB"];
    const migrations = (await readdir(migrationDirectory)).filter((name) => name.endsWith(".sql")).sort();
    for (const name of migrations) {
      const source = (await readFile(join(migrationDirectory, name), "utf8")).replace(/^\s*--.*$/gm, "");
      for (const statement of source.split(";").map((part) => part.trim()).filter(Boolean)) {
        if (!/^PRAGMA\s+foreign_keys\s*=\s*ON$/i.test(statement)) await DB.prepare(statement).run();
      }
    }
    await DB.prepare(`INSERT INTO staff_identities(subject,role,active,created_at,updated_at)
      VALUES ('test-admin','administrator',1,'2026-11-30','2026-11-30')`).run();
    env = { APP_ENV: "local", LOCAL_TEST_AUTH: "true", SUPABASE_ENABLED: "false", DIAGNOSTICS_ENABLED: "false", DB,
      PUBLIC_OUTPUT: await miniflare.getR2Bucket("PUBLIC_OUTPUT") as unknown as Env["PUBLIC_OUTPUT"],
      PRIVATE_MEDIA: await miniflare.getR2Bucket("PRIVATE_MEDIA") as unknown as Env["PRIVATE_MEDIA"],
      LOOKUP_CACHE: await miniflare.getKVNamespace("LOOKUP_CACHE") as unknown as Env["LOOKUP_CACHE"],
      ASSETS: { fetch: async () => new Response("not found", { status: 404 }) } as unknown as Env["ASSETS"] };
  });

  afterEach(async () => miniflare?.dispose());

  it("updates only the catalog reference, preserves page artifacts, rolls back, and reconciles R2 pointer failures", async () => {
    const createdBusiness = await app.request("/admin/businesses", { method: "POST", headers,
      body: JSON.stringify({ businessId: "catalog-business", name: "Catalog Business", imagePlanTier: "T2" }) }, env);
    expect(createdBusiness.status).toBe(201);
    const page = await app.request("/admin/businesses/catalog-business/pages", { method: "POST", headers,
      body: JSON.stringify({ pageId: "catalog-page", title: "Catalog Page", slug: "catalog-page", language: "en",
        templateId: "profile-default", initialProfile: { ...profile, logo: { ...profile.logo, mediaAssetId: "catalog-logo" },
          footerLogo: { ...profile.footerLogo, mediaAssetId: "catalog-logo" } } }) }, env);
    expect(page.status).toBe(201);
    const sourceBytes = new TextEncoder().encode("synthetic-avif-source-bytes");
    const sourceHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", sourceBytes)),
      (byte) => byte.toString(16).padStart(2, "0")).join("");
    await env.PRIVATE_MEDIA.put("private/catalog-business/catalog-page/catalog-logo.avif", sourceBytes);
    await env.DB.prepare(`INSERT INTO media_assets(id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
      VALUES ('catalog-logo','catalog-business','catalog-page','private','original','private/catalog-business/catalog-page/catalog-logo.avif',
      'image/avif',?,?, '2026-11-30')`).bind(sourceBytes.byteLength, sourceHash).run();
    await env.DB.prepare(`INSERT INTO page_media_references(page_id,media_asset_id,reference_key,created_at)
      VALUES ('catalog-page','catalog-logo','profile:logo','2026-11-30')`).run();
    const sibling = await app.request("/admin/businesses/catalog-business/pages", { method: "POST", headers,
      body: JSON.stringify({ pageId: "sibling-page", parentPageId: "catalog-page", title: "Sibling", slug: "sibling-page", language: "en",
        templateId: "profile-default", initialProfile: profile }) }, env);
    expect(sibling.status).toBe(201);
    await app.request("/admin/businesses", { method: "POST", headers,
      body: JSON.stringify({ businessId: "other-catalog-business", name: "Other Business", imagePlanTier: "T2" }) }, env);
    const unrelated = await app.request("/admin/businesses/other-catalog-business/pages", { method: "POST", headers,
      body: JSON.stringify({ pageId: "unrelated-page", title: "Unrelated", slug: "unrelated-page", language: "en",
        templateId: "profile-default", initialProfile: profile }) }, env);
    expect(unrelated.status).toBe(201);
    await env.PUBLIC_OUTPUT.put("assets/shared.css", "stable shared asset");

    const save = async (expectedRevision: number, priceMinor: number) => app.request(
      "/admin/businesses/catalog-business/pages/catalog-page/catalog", { method: "PUT", headers,
        body: JSON.stringify({ expectedRevision, products: [{ id: "drink", productCode: "drink", title: { en: "Drink", ar: "مشروب" },
          options: [{ id: "size", title: { en: "Size" }, values: ["Small", { label: { en: "Large" }, priceMinorDelta: 125, soldOut: true }], defaultValue: "Small" },
            { id: "extras", title: { en: "Extras" }, selection: "multi", max: 1, values: [{ label: "Milk", priceMinorDelta: 50 }] }],
          details: { tags: [{ en: "House favorite" }], facts: [{ label: { en: "Origin" }, value: { en: "Cairo" } }], includes: [{ en: "Freshly made" }] },
          priceMinor, visible: true, priceVisible: true }] }) }, env);
    expect((await save(1, 100)).status).toBe(200);
    const firstPublish = await app.request("/admin/businesses/catalog-business/pages/catalog-page/catalog/publish", { method: "POST", headers,
      body: JSON.stringify({ expectedRevision: 2 }) }, env);
    expect(firstPublish.status).toBe(200);
    const first = await firstPublish.json() as { revision: number; artifactKey: string; sha256: string; referenceKey: string; referenceStatus: string };
    expect(first).toMatchObject({ revision: 2, referenceStatus: "active", referenceKey: "catalogs/catalog-page/current.json" });
    const firstArtifact = await env.PUBLIC_OUTPUT.get(first.artifactKey);
    expect(JSON.parse(await firstArtifact!.text()).products[0]).toMatchObject({
      options: [{ values: ["Small", { label: { en: "Large" }, priceMinorDelta: 125, soldOut: true }], defaultValue: "Small" },
        { selection: "multi", max: 1 }],
      details: { tags: [{ en: "House favorite" }], facts: [{ label: { en: "Origin" }, value: { en: "Cairo" } }], includes: [{ en: "Freshly made" }] },
    });

    const fullPublish = await app.request("/admin/businesses/catalog-business/pages/catalog-page/publish", { method: "POST", headers,
      body: JSON.stringify({ expectedDraftRevision: 1, operationId: "profile-op", idempotencyKey: "profile-publish" }) }, env);
    expect(fullPublish.status).toBe(200);
    for (const [businessId, pageId, operationId] of [["catalog-business", "sibling-page", "sibling-op"],
      ["other-catalog-business", "unrelated-page", "unrelated-op"]]) {
      const published = await app.request(`/admin/businesses/${businessId}/pages/${pageId}/publish`, { method: "POST", headers,
        body: JSON.stringify({ expectedDraftRevision: 1, operationId, idempotencyKey: operationId }) }, env);
      expect(published.status).toBe(200);
    }
    const pagesBefore = await env.DB.prepare(`SELECT page_id,html_key,html_sha256 FROM page_publications
      WHERE page_id IN ('catalog-page','sibling-page','unrelated-page') ORDER BY page_id`).all();
    const publicationObjectsBefore = await env.PUBLIC_OUTPUT.list({ prefix: "publications/" });
    const mediaBefore = await env.PUBLIC_OUTPUT.list({ prefix: "media/" });
    const assetsBefore = await env.PUBLIC_OUTPUT.get("assets/shared.css");

    expect((await save(2, 250)).status).toBe(200);
    const secondPublish = await app.request("/admin/businesses/catalog-business/pages/catalog-page/catalog/publish", { method: "POST", headers,
      body: JSON.stringify({ expectedRevision: 3 }) }, env);
    expect(secondPublish.status).toBe(200);
    const second = await secondPublish.json() as { revision: number; artifactKey: string; sha256: string; referenceStatus: string };
    expect(second).toMatchObject({ revision: 3, referenceStatus: "active" });
    expect(second.artifactKey).not.toBe(first.artifactKey);
    expect(second.sha256).not.toBe(first.sha256);
    expect((await env.DB.prepare(`SELECT page_id,html_key,html_sha256 FROM page_publications
      WHERE page_id IN ('catalog-page','sibling-page','unrelated-page') ORDER BY page_id`).all()).results)
      .toEqual(pagesBefore.results);
    expect((await env.PUBLIC_OUTPUT.list({ prefix: "publications/" })).objects.map((object) => [object.key, object.etag]))
      .toEqual(publicationObjectsBefore.objects.map((object) => [object.key, object.etag]));
    expect((await env.PUBLIC_OUTPUT.list({ prefix: "media/" })).objects.map((object) => [object.key, object.etag]))
      .toEqual(mediaBefore.objects.map((object) => [object.key, object.etag]));
    expect((await env.PUBLIC_OUTPUT.get("assets/shared.css"))?.etag).toBe(assetsBefore?.etag);
    expect((await env.PUBLIC_OUTPUT.list({ prefix: "catalogs/catalog-page/" })).objects.map((object) => object.key))
      .toContain(second.artifactKey);
    const stableRef = await env.PUBLIC_OUTPUT.get("catalogs/catalog-page/current.json");
    expect(stableRef?.httpMetadata?.cacheControl).toBe("public, max-age=60, s-maxage=86400");
    expect(JSON.parse(await stableRef!.text())).toMatchObject({ revision: 3, artifactKey: second.artifactKey, sha256: second.sha256 });

    const rollback = await app.request("/admin/businesses/catalog-business/pages/catalog-page/catalog/rollback", { method: "POST", headers,
      body: JSON.stringify({ expectedPublishedRevision: 3, targetRevision: 2 }) }, env);
    expect(rollback.status).toBe(200);
    expect(JSON.parse(await (await env.PUBLIC_OUTPUT.get("catalogs/catalog-page/current.json"))!.text()))
      .toMatchObject({ revision: 2, artifactKey: first.artifactKey });

    expect((await save(3, 400)).status).toBe(200);
    const realBucket = env.PUBLIC_OUTPUT;
    env.PUBLIC_OUTPUT = { get: (key: string) => realBucket.get(key), put: async (key: string, value: ArrayBuffer | ArrayBufferView | string, options?: R2PutOptions) => {
      if (key.startsWith("catalogs/catalog-page/") && !key.endsWith("current.json")) throw new Error("synthetic_payload_write_failure");
      return realBucket.put(key, value, options);
    } } as unknown as Env["PUBLIC_OUTPUT"];
    const failedPayload = await app.request("/admin/businesses/catalog-business/pages/catalog-page/catalog/publish", { method: "POST", headers,
      body: JSON.stringify({ expectedRevision: 4 }) }, env);
    expect(failedPayload.status).toBe(502);
    expect((await env.DB.prepare("SELECT published_revision FROM page_catalogs WHERE page_id='catalog-page'")
      .first<{ published_revision: number }>())?.published_revision).toBe(2);
    expect(JSON.parse(await (await realBucket.get("catalogs/catalog-page/current.json"))!.text()).revision).toBe(2);

    env.PUBLIC_OUTPUT = { get: (key: string) => realBucket.get(key), put: async (key: string, value: ArrayBuffer | ArrayBufferView | string, options?: R2PutOptions) => {
      if (key.endsWith("current.json")) throw new Error("synthetic_reference_write_failure");
      return realBucket.put(key, value, options);
    } } as unknown as Env["PUBLIC_OUTPUT"];
    const pending = await app.request("/admin/businesses/catalog-business/pages/catalog-page/catalog/publish", { method: "POST", headers,
      body: JSON.stringify({ expectedRevision: 4 }) }, env);
    expect(pending.status).toBe(202);
    expect((await pending.json() as { referenceStatus: string }).referenceStatus).toBe("pending");
    expect((await env.DB.prepare("SELECT revision FROM catalog_reference_reconciliation WHERE page_id='catalog-page'")
      .first<{ revision: number }>())?.revision).toBe(4);
    expect(JSON.parse(await (await realBucket.get("catalogs/catalog-page/current.json"))!.text()).revision).toBe(2);

    env.PUBLIC_OUTPUT = realBucket;
    expect(await repairCatalogReference(env, "catalog-page", "2026-11-30T00:00:00.000Z")).toBe("active");
    expect((await env.DB.prepare("SELECT 1 AS found FROM catalog_reference_reconciliation WHERE page_id='catalog-page'").first()))
      .toBeNull();
    expect(JSON.parse(await (await realBucket.get("catalogs/catalog-page/current.json"))!.text()).revision).toBe(4);

    expect((await save(4, 500)).status).toBe(200);
    let signalDelayedWrite!: () => void;
    let releaseDelayedWrite!: () => void;
    const delayedWriteReached = new Promise<void>((resolve) => { signalDelayedWrite = resolve; });
    const delayedWriteRelease = new Promise<void>((resolve) => { releaseDelayedWrite = resolve; });
    let delayedOnce = false;
    env.PUBLIC_OUTPUT = {
      get: (key: string) => realBucket.get(key),
      put: async (key: string, value: ArrayBuffer | ArrayBufferView | string, options?: R2PutOptions) => {
        if (key.endsWith("current.json") && !delayedOnce) {
          delayedOnce = true;
          signalDelayedWrite();
          await delayedWriteRelease;
        }
        return realBucket.put(key, value, options);
      },
    } as unknown as Env["PUBLIC_OUTPUT"];
    const olderPublish = app.request("/admin/businesses/catalog-business/pages/catalog-page/catalog/publish", { method: "POST", headers,
      body: JSON.stringify({ expectedRevision: 5 }) }, env);
    await delayedWriteReached;
    expect((await save(5, 600)).status).toBe(200);
    const newerPublish = await app.request("/admin/businesses/catalog-business/pages/catalog-page/catalog/publish", { method: "POST", headers,
      body: JSON.stringify({ expectedRevision: 6 }) }, env);
    expect(newerPublish.status).toBe(200);
    releaseDelayedWrite();
    const olderResult = await olderPublish;
    expect(olderResult.status).toBe(202);
    expect(JSON.parse(await (await realBucket.get("catalogs/catalog-page/current.json"))!.text()).revision).toBe(6);
    env.PUBLIC_OUTPUT = realBucket;
  });
  it("publishes product photos as public derivatives and never references a private asset", async () => {
    expect((await app.request("/admin/businesses", { method: "POST", headers,
      body: JSON.stringify({ businessId: "photo-business", name: "Photo Business", imagePlanTier: "T2" }) }, env)).status).toBe(201);
    expect((await app.request("/admin/businesses/photo-business/pages", { method: "POST", headers,
      body: JSON.stringify({ pageId: "photo-page", title: "Photo Page", slug: "photo-page", language: "en",
        templateId: "profile-default", initialProfile: profile }) }, env)).status).toBe(201);
    const photo = new TextEncoder().encode("synthetic-avif-product-photo");
    const photoHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", photo)),
      (byte) => byte.toString(16).padStart(2, "0")).join("");
    const sourceKey = "private/photo-business/photo-page/product.avif";
    await env.PRIVATE_MEDIA.put(sourceKey, photo);
    await env.DB.prepare(`INSERT INTO media_assets(id,business_id,page_id,privacy,media_role,object_key,content_type,byte_length,sha256,created_at)
      VALUES ('source-photo','photo-business','photo-page','private','original',?,'image/avif',?,?, '2026-11-30')`)
      .bind(sourceKey, photo.byteLength, photoHash).run();
    const saved = await app.request("/admin/businesses/photo-business/pages/photo-page/catalog", { method: "PUT", headers,
      body: JSON.stringify({ expectedRevision: 1, products: [{ id: "pistachio", productCode: "pistachio", title: { en: "Pistachio", ar: "فستق" },
        options: [], priceMinor: 590, visible: true, priceVisible: true, imageAssetId: "source-photo" }] }) }, env);
    expect(saved.status).toBe(200);
    const published = await app.request("/admin/businesses/photo-business/pages/photo-page/catalog/publish", { method: "POST", headers,
      body: JSON.stringify({ expectedRevision: 2 }) }, env);
    expect(published.status).toBe(200);
    const { artifactKey } = await published.json() as { artifactKey: string };
    const artifact = await env.PUBLIC_OUTPUT.get(artifactKey);
    const catalog = JSON.parse(await artifact!.text()) as { products: Array<{ imageAssetId: string | null }> };
    const referenced = catalog.products.map((product) => product.imageAssetId).filter((id): id is string => Boolean(id));
    expect(referenced).toHaveLength(1);
    expect(referenced[0]).not.toBe("source-photo");
    const asset = await env.DB.prepare("SELECT privacy, object_key AS key FROM media_assets WHERE id = ?").bind(referenced[0])
      .first<{ privacy: string; key: string }>();
    expect(asset?.privacy).toBe("public");
    expect(await env.PUBLIC_OUTPUT.get(asset!.key)).not.toBeNull();
  });

});
