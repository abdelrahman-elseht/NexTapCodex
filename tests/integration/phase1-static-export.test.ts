import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildPublicationExport } from "../../scripts/export-local-publication.mjs";
import { serveStaticExport } from "../../scripts/serve-static-export.mjs";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";

const temporaryDirectories: string[] = [];

function hash(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "nextap-static-export-test-"));
  temporaryDirectories.push(directory);
  return directory;
}

async function createFixtureDatabase(path: string, objectBytes: Map<string, Buffer>): Promise<void> {
  const database = new DatabaseSync(path);
  const migrationDirectory = join(process.cwd(), "infra", "cloudflare", "d1", "migrations");
  const migrationNames = (await readdir(migrationDirectory)).filter((name) => name.endsWith(".sql")).sort();
  for (const migrationName of migrationNames) {
    database.exec(await readFile(join(migrationDirectory, migrationName), "utf8"));
  }
  database.prepare("INSERT INTO businesses (id, name, plan_tier, created_at, updated_at) VALUES (?, ?, 'T2', ?, ?)")
    .run("business-1", "Synthetic business", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
  database.prepare(`INSERT INTO business_pages
    (id, business_id, title, slug, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .run("page-1", "business-1", "Synthetic page", "current-profile", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
  database.prepare("INSERT INTO slug_registry (slug, page_id, kind, created_at) VALUES (?, ?, ?, ?)")
    .run("current-profile", "page-1", "canonical", "2026-01-01T00:00:00.000Z");
  database.prepare("INSERT INTO slug_registry (slug, page_id, kind, created_at) VALUES (?, ?, ?, ?)")
    .run("old-profile", "page-1", "alias", "2026-01-01T00:00:00.000Z");
  database.prepare(`INSERT INTO page_catalogs (page_id, updated_at, published_revision) VALUES (?, ?, ?)`)
    .run("page-1", "2026-01-01T00:00:00.000Z", 2);

  const priorHtml = Buffer.from("<main>prior version</main>");
  const publicMedia = Buffer.from("synthetic-avif-content");
  const publicWebpMedia = Buffer.from("synthetic-webp-content");
  const sourceMediaId = `original_business-1_page-1_${hash(publicMedia)}`;
  const mediaId = `media_${encodeURIComponent(sourceMediaId)}_${hash(publicMedia)}`;
  const webpSourceMediaId = `original_business-1_page-1_${hash(publicWebpMedia)}`;
  const webpMediaId = `media_${encodeURIComponent(webpSourceMediaId)}_${hash(publicWebpMedia)}`;
  const profile: BusinessProfileViewModel = {
    language: "en", direction: "ltr", brandName: "Synthetic brand", businessName: "Synthetic business",
    logo: { src: "/profile-assets/site/assets/logo.svg", alt: "Synthetic business" },
    cover: { src: "/profile-assets/site/assets/morning-bun-cover.avif", alt: "Synthetic cover" },
    location: "Synthetic location", openStatus: "Open", rating: "5.0", contact: { phone: "+15551234567" },
    actions: { directions: "https://example.invalid/directions" }, services: [], testimonials: [],
    about: { heading: "About", body: "Synthetic profile" },
    gallery: [
      { src: "", alt: "Synthetic media", mediaAssetId: mediaId, mediaContentType: "image/avif" },
      { src: "", alt: "Synthetic WebP", mediaAssetId: webpMediaId, mediaContentType: "image/webp" },
    ], socialLinks: [], openingHours: [], branches: [],
    faqs: [], payments: [], footerLogo: { src: "/profile-assets/site/assets/logo.svg", alt: "Synthetic brand" }, mediaBasePath: "/media",
  };
  const html = Buffer.from(renderSitePage(profile, { catalog: null }));
  const catalogSnapshot = { categories: [], products: [{ id: "p2", title: "Current" }] };
  const catalog = Buffer.from(JSON.stringify({ pageId: "page-1", revision: 2, ...catalogSnapshot }));
  const artifact = { key: `publications/business-1/page-1/v2/${hash(html)}.html`, contentType: "text/html; charset=utf-8", byteLength: html.byteLength, sha256: hash(html) };
  const catalogRef = { revision: 2, key: `publications/business-1/page-1/v2/catalog/${hash(catalog)}.json`, contentType: "application/json", byteLength: catalog.byteLength, sha256: hash(catalog) };
  const media = { id: mediaId, key: `media/business-1/page-1/${hash(publicMedia)}.avif`, publicKey: `${mediaId}.avif`,
    contentType: "image/avif", byteLength: publicMedia.byteLength, sha256: hash(publicMedia) };
  const webpMedia = { id: webpMediaId, key: `media/business-1/page-1/${hash(publicWebpMedia)}.webp`, publicKey: `${webpMediaId}.webp`,
    contentType: "image/webp", byteLength: publicWebpMedia.byteLength, sha256: hash(publicWebpMedia) };
  const manifest = { schemaVersion: 1, publicationId: "publication-2", businessId: "business-1", pageId: "page-1", version: 2, draftRevision: 3, artifacts: [artifact], catalog: catalogRef, media: [media, webpMedia] };
  const manifestBytes = Buffer.from(JSON.stringify(manifest));
  const manifestKey = `publications/business-1/page-1/v2/${hash(manifestBytes)}.json`;
  objectBytes.set(artifact.key, html);
  objectBytes.set(catalogRef.key, catalog);
  objectBytes.set(media.key, publicMedia);
  objectBytes.set(webpMedia.key, publicWebpMedia);
  objectBytes.set(manifestKey, manifestBytes);
  objectBytes.set(`publications/business-1/page-1/v1/${hash(priorHtml)}.html`, priorHtml);
  database.prepare(`INSERT INTO catalog_publications (id, page_id, revision, snapshot_json, created_at)
    VALUES (?, ?, ?, ?, ?)`)
    .run("catalog-publication-2", "page-1", 2, JSON.stringify(catalogSnapshot), "2026-01-01T00:00:00.000Z");
  database.prepare(`INSERT INTO page_publications
    (id, page_id, business_id, version, snapshot_json, manifest_json, html_key, html_sha256, html_bytes,
      manifest_key, manifest_sha256, manifest_bytes, catalog_revision, verified_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run("publication-2", "page-1", "business-1", 2, JSON.stringify({ profile: { ...profile, contact: { ...profile.contact, email: "test@example.invalid" } } }), JSON.stringify(manifest), artifact.key,
      hash(html), html.byteLength, manifestKey, hash(manifestBytes), manifestBytes.byteLength, 2,
      "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
  database.prepare(`INSERT INTO media_assets
    (id, business_id, page_id, privacy, media_role, object_key, content_type, byte_length, sha256, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(mediaId, "business-1", "page-1", "public", "derivative", media.key, "image/avif", publicMedia.byteLength,
      hash(publicMedia), "2026-01-01T00:00:00.000Z");
  database.prepare(`INSERT INTO media_assets
    (id, business_id, page_id, privacy, media_role, object_key, content_type, byte_length, sha256, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(webpMediaId, "business-1", "page-1", "public", "derivative", webpMedia.key, "image/webp", publicWebpMedia.byteLength,
      hash(publicWebpMedia), "2026-01-01T00:00:00.000Z");
  database.prepare(`INSERT INTO publication_media (publication_id, media_asset_id, object_key, sha256, byte_length)
    VALUES (?, ?, ?, ?, ?)`)
    .run("publication-2", mediaId, media.key, hash(publicMedia), publicMedia.byteLength);
  database.prepare(`INSERT INTO publication_media (publication_id, media_asset_id, object_key, sha256, byte_length)
    VALUES (?, ?, ?, ?, ?)`)
    .run("publication-2", webpMediaId, webpMedia.key, hash(publicWebpMedia), publicWebpMedia.byteLength);
  database.prepare("UPDATE business_pages SET published_publication_id = ? WHERE id = ?")
    .run("publication-2", "page-1");
  database.prepare(`INSERT INTO card_batches (id, business_id, batch_code, quantity, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`)
    .run("batch-1", "business-1", "SYNTH-1", 1, "test", "2026-01-01T00:00:00.000Z");
  database.prepare(`INSERT INTO cards (id, batch_id, token, serial, state, assigned_page_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run("card-1", "batch-1", "active-token", "SERIAL-1", "active", "page-1", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
  database.prepare(`INSERT INTO cards (id, batch_id, token, serial, state, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run("card-2", "batch-1", "retired-token", "SERIAL-2", "retired", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
  database.prepare(`INSERT INTO cards (id, batch_id, token, serial, state, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run("card-3", "batch-1", "inactive-token", "SERIAL-3", "inactive", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
  database.close();
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("local static publication export", () => {
  it("serves the selected publication, aliases, catalog, and active card without runtime data operations", async () => {
    const directory = await temporaryDirectory();
    const databasePath = join(directory, "fixture.sqlite");
    const outputDirectory = join(directory, "export");
    const objectBytes = new Map<string, Buffer>();
    await createFixtureDatabase(databasePath, objectBytes);
    let dataOperations = 0;
    const bindings = {
      async get(_bucket: string, key: string, output: string) {
        dataOperations += 1;
        const bytes = objectBytes.get(key);
        if (!bytes) throw new Error(`Missing synthetic object ${key}`);
        await writeFile(output, bytes);
        return { httpMetadata: { contentType: key.endsWith(".json") ? "application/json" : "text/html" }, customMetadata: {} };
      },
    };
    await mkdir(outputDirectory);
    const exportReport = await buildPublicationExport({ databasePath, outputDirectory, withBindings: bindings });
    const operationsAfterExport = dataOperations;
    const canonical = await readFile(join(outputDirectory, "b", "current-profile", "index.html"), "utf8");
    expect(exportReport.pages[0]).toMatchObject({ publicationId: "publication-2", version: 2 });
    expect(canonical).toContain("Synthetic business");
    const stylesheetLinks = canonical.match(/<link rel="stylesheet" href="\/profile-assets\/site\/site\.[a-f0-9]{16}\.css">/g) ?? [];
    expect(stylesheetLinks).toHaveLength(1);
    // Prototype assets remain separate and each referenced site file receives an immutable fingerprint.
    expect(canonical).toMatch(/\/profile-assets\/site\/lazy-loader\.[a-f0-9]{16}\.js/);
    // The catalog, windows and cart code loads after first paint (lazy-loader.js); the page lists each of those files with its
    // fingerprinted copy, which exists in the export and is long-cached. The cart's shared script keeps only its fingerprinted copy.
    const assetMap = JSON.parse(/<script type="application\/json" id="nextap-asset-map">(.*?)<\/script>/.exec(canonical)?.[1] ?? "{}") as Record<string, string>;
    const lazyFiles = ["catalog-data", "select-pill", "morph-dialog", "catalog", "windows", "cart-order", "pager-request", "cart", "phone", "sent-order", "group-cart", "empty-cart", "stamps", "order-ready", "receipt", "paper-sound", "crumple", "receipt-away", "stamp-card", "last-stamp", "stamp-sound", "paper", "pager-show", "group-after", "order-card", "cart-time", "cart-rows", "cart-split", "gift", "gift-line", "friend-gifts", "gift-help", "pin-card", "pin-ask", "pin-kit", "menu-times", "menu-times-view", "menu-times-cart", "menu-times-window"]
      .map((name) => `/profile-assets/site/${name}.js`).concat("/profile-assets/profile-cart-routing.js", "/profile-assets/site/site-overlay.css");
    expect(Object.keys(assetMap).sort()).toEqual([...lazyFiles].sort());
    for (const plain of lazyFiles) {
      const hashed = assetMap[plain];
      expect(hashed).toMatch(/\.[a-f0-9]{16}\.(?:js|css)$/);
      expect((await readFile(join(outputDirectory, hashed ?? ""))).byteLength).toBeGreaterThan(0);
    }
    await expect(readFile(join(outputDirectory, "profile-assets", "profile-cart-routing.js"))).rejects.toMatchObject({ code: "ENOENT" });
    expect(canonical).toMatch(/\/profile-assets\/site\/assets\/[a-z0-9-]+\.[a-f0-9]{16}\.svg/);   // the bottom bar's icons are inline now
    expect(canonical).toMatch(/\/profile-assets\/site\/fonts\/fonts\.[a-f0-9]{16}\.css/);
    const stylesheet = /href="(\/profile-assets\/site\/site\.[a-f0-9]{16}\.css)"/.exec(canonical)?.[1] ?? "";
    const stylesheetBytes = await readFile(join(outputDirectory, stylesheet));
    expect(stylesheetBytes.byteLength).toBeGreaterThan(0);
    const coverPhoto = /("\/profile-assets\/site\/assets\/morning-bun-cover\.[a-f0-9]{16}\.avif")/.exec(canonical)?.[1]?.slice(1, -1) ?? "";
    expect(coverPhoto).toMatch(/^\/profile-assets\/site\/assets\/morning-bun-cover\.[a-f0-9]{16}\.avif$/);
    expect((await readFile(join(outputDirectory, coverPhoto))).byteLength).toBeGreaterThan(0);
    const headers = await readFile(join(outputDirectory, "_headers"), "utf8");
    expect(headers).toContain(`${stylesheet}\n  Cache-Control: public, max-age=31536000, immutable`);
    expect(headers).toContain(`${coverPhoto}\n  Cache-Control: public, max-age=31536000, immutable`);
    expect(headers).toContain(`${assetMap["/profile-assets/site/cart.js"]}\n  Cache-Control: public, max-age=31536000, immutable`);
    expect(headers).toContain(`${assetMap["/profile-assets/profile-cart-routing.js"]}\n  Cache-Control: public, max-age=31536000, immutable`);
    expect(canonical).not.toContain("prior version");
    expect(await readFile(join(outputDirectory, "b", "old-profile", "index.html"), "utf8")).toBe(canonical);
    expect(JSON.parse(await readFile(join(outputDirectory, "b", "current-profile", "catalog.json"), "utf8"))).toMatchObject({ revision: 2 });
    expect(await readFile(join(outputDirectory, "b", "old-profile", "catalog.json"), "utf8")).toContain('"revision":2');
    expect(await readFile(join(outputDirectory, "b", "old-profile", "contact.vcf"), "utf8")).toContain("TEL;TYPE=WORK:+15551234567");
    const exportedMediaId = `media_${encodeURIComponent(`original_business-1_page-1_${hash(Buffer.from("synthetic-avif-content"))}`)}_${hash(Buffer.from("synthetic-avif-content"))}`;
    expect(canonical).toContain(`/media/${exportedMediaId}.avif`);
    expect(await readFile(join(outputDirectory, "media", `${exportedMediaId}.avif`))).toEqual(Buffer.from("synthetic-avif-content"));
    await expect(readFile(join(outputDirectory, "media", exportedMediaId))).rejects.toMatchObject({ code: "ENOENT" });
    const exportedWebpId = `media_${encodeURIComponent(`original_business-1_page-1_${hash(Buffer.from("synthetic-webp-content"))}`)}_${hash(Buffer.from("synthetic-webp-content"))}`;
    expect(canonical).toContain(`/media/${exportedWebpId}.webp`);
    expect(await readFile(join(outputDirectory, "media", `${exportedWebpId}.webp`))).toEqual(Buffer.from("synthetic-webp-content"));

    const server = await serveStaticExport(outputDirectory, 0);
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Static server did not bind a TCP port");
      const baseUrl = `http://127.0.0.1:${address.port}`;
      const profile = await fetch(`${baseUrl}/b/old-profile`);
      expect(profile.status).toBe(200);
      expect(await profile.text()).toContain("Synthetic business");
      expect(profile.headers.get("cache-control")).toBe("public, max-age=60, s-maxage=60");
      const coverPhotoResponse = await fetch(`${baseUrl}${coverPhoto}`);
      expect(coverPhotoResponse.status).toBe(200);
      expect(coverPhotoResponse.headers.get("content-type")).toBe("image/avif");
      const card = await fetch(`${baseUrl}/c/active-token`, { redirect: "manual" });
      expect(card.status).toBe(302);
      expect(card.headers.get("location")).toBe("/b/current-profile/");
      const retiredCard = await fetch(`${baseUrl}/c/retired-token`);
      expect(retiredCard.status).toBe(200);
      expect(await retiredCard.text()).toContain("This card is unavailable");
      const unknownCard = await fetch(`${baseUrl}/c/unknown-token`);
      expect(unknownCard.status).toBe(404);
      expect(await unknownCard.text()).toContain("Profile not found");
      const mediaResponse = await fetch(`${baseUrl}/media/${exportedMediaId}.avif`);
      expect(mediaResponse.status).toBe(200);
      expect(mediaResponse.headers.get("content-type")).toBe("image/avif");
      expect(mediaResponse.headers.get("cache-control")).toBe("public, max-age=60, s-maxage=60");
      const webpResponse = await fetch(`${baseUrl}/media/${exportedWebpId}.webp`);
      expect(webpResponse.status).toBe(200);
      expect(webpResponse.headers.get("content-type")).toBe("image/webp");
      expect(webpResponse.headers.get("cache-control")).toBe("public, max-age=60, s-maxage=60");
      expect(Buffer.from(await webpResponse.arrayBuffer())).toEqual(Buffer.from("synthetic-webp-content"));
      expect(dataOperations).toBe(operationsAfterExport);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  it("omits takedown output and excludes private originals", async () => {
    const directory = await temporaryDirectory();
    const databasePath = join(directory, "fixture.sqlite");
    const outputDirectory = join(directory, "export");
    const objectBytes = new Map<string, Buffer>();
    await createFixtureDatabase(databasePath, objectBytes);
    const database = new DatabaseSync(databasePath);
    database.prepare("UPDATE business_pages SET availability_state = 'takedown' WHERE id = 'page-1'").run();
    database.prepare(`INSERT INTO media_assets
      (id, business_id, page_id, privacy, media_role, object_key, content_type, byte_length, sha256, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run("private-original", "business-1", "page-1", "private", "original", "private/original.png", "image/png", 7,
        hash(Buffer.from("private")), "2026-01-01T00:00:00.000Z");
    database.close();
    await mkdir(outputDirectory);
    await buildPublicationExport({
      databasePath,
      outputDirectory,
      withBindings: { async get(_bucket: string, key: string, output: string) { await writeFile(output, objectBytes.get(key)!); return { httpMetadata: {}, customMetadata: {} }; } },
    });
    await expect(readFile(join(outputDirectory, "b", "current-profile", "index.html"))).rejects.toMatchObject({ code: "ENOENT" });
    const outputNames = await readdir(outputDirectory, { recursive: true });
    expect(outputNames.some((name) => name.includes("private-original") || name.includes("private/original.png"))).toBe(false);
    expect(outputNames).not.toContain("media");
  });

  it("rejects legacy Tier 1 publications that still contain catalog artifacts", async () => {
    const directory = await temporaryDirectory();
    const databasePath = join(directory, "fixture.sqlite");
    const outputDirectory = join(directory, "export");
    const objectBytes = new Map<string, Buffer>();
    await createFixtureDatabase(databasePath, objectBytes);
    const database = new DatabaseSync(databasePath);
    database.prepare("UPDATE businesses SET plan_tier = 'T1' WHERE id = 'business-1'").run();
    database.close();
    await mkdir(outputDirectory);
    await expect(buildPublicationExport({
      databasePath, outputDirectory,
      withBindings: { async get(_bucket: string, key: string, output: string) { await writeFile(output, objectBytes.get(key)!); return { httpMetadata: {}, customMetadata: {} }; } },
    })).rejects.toThrow("contains catalog output");
    expect(await readdir(outputDirectory)).toEqual([]);
  });
});
