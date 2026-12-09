import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildPublicationExport } from "../../scripts/export-local-publication.mjs";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";

const temporaryDirectories: string[] = [];

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function fixture(): Promise<{ databasePath: string; outputDirectory: string; objects: Map<string, Buffer> }> {
  const root = await mkdtemp(join(tmpdir(), "nextap-public-catalog-"));
  temporaryDirectories.push(root);
  const databasePath = join(root, "fixture.sqlite");
  const outputDirectory = join(root, "export");
  await mkdir(outputDirectory);
  const db = new DatabaseSync(databasePath);
  const migrationDirectory = join(process.cwd(), "infra", "cloudflare", "d1", "migrations");
  const migrations = (await readdir(migrationDirectory)).filter((file) => file.endsWith(".sql")).sort();
  for (const migration of migrations) db.exec(await readFile(join(migrationDirectory, migration), "utf8"));

  db.prepare("INSERT INTO businesses (id,name,plan_tier,created_at,updated_at) VALUES ('biz','Catalog business','T2','now','now')").run();
  db.prepare(`INSERT INTO business_pages (id,business_id,title,slug,created_at,updated_at)
    VALUES ('page','biz','Catalog page','catalog-page','now','now')`).run();
  db.prepare("INSERT INTO slug_registry(slug,page_id,kind,created_at) VALUES ('catalog-page','page','canonical','now')").run();
  db.prepare("INSERT INTO page_catalogs(page_id,revision,updated_at,published_revision) VALUES ('page',2,'now',2)").run();

  const profile: BusinessProfileViewModel = {
    analyticsPageId: "page", language: "en", direction: "ltr", brandName: "Catalog business", businessName: "Catalog business",
    logo: { src: "/profile-assets/site/assets/logo.svg", alt: "Catalog business" },
    cover: { src: "/profile-assets/site/assets/cover.png", alt: "Cover" }, location: "Cairo", openStatus: "Open", rating: "5.0",
    contact: { phone: "+201000000000" }, actions: { directions: "https://example.invalid/map" }, services: [], topPicks: [],
    testimonials: [], about: { heading: "About", body: "Synthetic" }, gallery: [], socialLinks: [], openingHours: [],
    branches: [], faqs: [], payments: [], footerLogo: { src: "/profile-assets/site/assets/logo.svg", alt: "NexTap" },
  };
  const html = Buffer.from(renderSitePage(profile, { catalog: null }));
  const catalogSnapshot = {
    categories: [{ id: "drinks", title: { en: "Drinks", ar: "مشروبات" }, position: 0 }],
    products: [{ id: "selected-latte", productCode: "LATTE", title: { en: "House latte", ar: "لاتيه" }, options: [],
      position: 0, statusLabels: {}, imageAssetId: null, categoryIds: ["drinks"], priceMinor: 12500 }],
    tracking: { actions: [], productIds: ["selected-latte"] },
  };
  const catalog = Buffer.from(JSON.stringify({ pageId: "page", revision: 2, ...catalogSnapshot }));
  const artifact = { key: `publications/biz/page/v2/${sha256(html)}.html`, contentType: "text/html; charset=utf-8", byteLength: html.byteLength, sha256: sha256(html) };
  const catalogArtifact = { key: `publications/biz/page/v2/catalog/${sha256(catalog)}.json`, contentType: "application/json", byteLength: catalog.byteLength, sha256: sha256(catalog), revision: 2 };
  const manifest = { schemaVersion: 1, publicationId: "pub", businessId: "biz", pageId: "page", version: 2, draftRevision: 1,
    artifacts: [artifact], catalog: catalogArtifact, media: [] };
  const manifestBytes = Buffer.from(JSON.stringify(manifest));
  const manifestKey = `publications/biz/page/v2/${sha256(manifestBytes)}.json`;
  db.prepare(`INSERT INTO catalog_publications(id,page_id,revision,snapshot_json,created_at)
    VALUES ('catalog-pub','page',2,?,'now')`).run(JSON.stringify(catalogSnapshot));
  db.prepare(`INSERT INTO page_publications
    (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,
      manifest_key,manifest_sha256,manifest_bytes,catalog_revision,verified_at,created_at)
    VALUES ('pub','page','biz',2,?,?,?, ?, ?, ?, ?, ?, 2,'now','now')`)
    .run(JSON.stringify({ profile }), JSON.stringify(manifest), artifact.key, artifact.sha256, artifact.byteLength,
      manifestKey, sha256(manifestBytes), manifestBytes.byteLength);
  db.prepare("UPDATE business_pages SET published_publication_id='pub' WHERE id='page'").run();
  db.close();

  const objects = new Map([[artifact.key, html], [catalogArtifact.key, catalog], [manifestKey, manifestBytes]]);
  return { databasePath, outputDirectory, objects };
}

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("public catalog static reference export", () => {
  it("exports the selected catalog generation through the stable current.json pointer without a runtime read", async () => {
    const { databasePath, outputDirectory, objects } = await fixture();
    let reads = 0;
    await buildPublicationExport({ databasePath, outputDirectory, withBindings: {
      async get(_bucket: string, key: string, output: string) {
        reads += 1;
        const bytes = objects.get(key);
        if (!bytes) throw new Error(`Missing fixture object ${key}`);
        await writeFile(output, bytes);
        return { httpMetadata: { contentType: key.endsWith(".json") ? "application/json" : "text/html" }, customMetadata: {} };
      },
    } });

    const referencePath = join(outputDirectory, "catalogs", "page", "current.json");
    const reference = JSON.parse(await readFile(referencePath, "utf8")) as {
      pageId: string; revision: number; artifactKey: string; sha256: string; byteLength: number;
    };
    expect(reference).toMatchObject({ pageId: "page", revision: 2 });
    const payloadPath = join(outputDirectory, "catalogs", "page", `${reference.sha256}.json`);
    const payload = await readFile(payloadPath);
    expect(sha256(payload)).toBe(reference.sha256);
    expect(payload.byteLength).toBe(reference.byteLength);
    expect(reference.artifactKey).toBe(`catalogs/page/${reference.sha256}.json`);
    expect(JSON.parse(payload.toString("utf8")).tracking.productIds).toEqual(["selected-latte"]);
    expect(await readFile(join(outputDirectory, "_headers"), "utf8")).toContain("Cache-Control: public, max-age=60, s-maxage=60");
    const readsAfterExport = reads;
    await readFile(payloadPath);
    expect(reads).toBe(readsAfterExport);
  });
});
