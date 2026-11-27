import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import type { D1Database, D1PreparedStatement, D1Result, R2Bucket } from "../../workers/phase1-foundation/src";
import {
  buildPublicCatalogPayload,
  publishStagedCatalogPayload,
  recordCatalogPublication,
  stageCatalogPayload,
} from "../../workers/phase1-foundation/src/owner-service/catalog-publication";

const databases: DatabaseSync[] = [];
const businessId = "catalog-publication-business";
const pageId = "catalog-publication-page";

afterEach(() => {
  for (const database of databases.splice(0)) database.close();
});

describe("owner catalog publication payload", () => {
  it("builds canonical bytes from visible products and excludes hidden products and hidden prices", async () => {
    const database = seededDatabase();

    const result = await buildPublicCatalogPayload(sqliteD1(database), businessId, pageId);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("catalog payload was not built");
    expect(result.publication.payload).toMatchObject({
      schemaVersion: 1,
      businessId,
      pageId,
      catalogRevision: 3,
      currency: "EGP",
      categories: [{ id: "category-tea", name: { ar: "شاي", en: "Tea" }, position: 0 }],
      products: [
        { id: "product-visible-priced", name: "Tea", priceMinorUnits: 1250, categories: ["category-tea"] },
        { id: "product-visible-hidden-price", name: "Mystery blend", priceVisible: false, categories: [] },
      ],
    });
    expect(JSON.stringify(result.publication.payload)).not.toContain("secret hidden product");
    expect(JSON.stringify(result.publication.payload.products)).not.toContain("9999");
    expect(result.publication.payload.products[0]).not.toHaveProperty("imageUrl");
    expect(result.publication.payloadKey).toBe(`catalog/${businessId}/${pageId}/${result.publication.contentSha256}.json`);
    expect(result.publication.byteLength).toBe(result.publication.bytes.byteLength);
    expect(new TextDecoder().decode(result.publication.bytes)).toBe(canonicalJson(result.publication.payload));
  });

  it("includes only caller-supplied verified public image URLs and never private R2 object keys", async () => {
    const database = seededDatabase();
    database.prepare("UPDATE catalog_products SET image_media_asset_id='image-asset' WHERE id='product-visible-priced'").run();

    const result = await buildPublicCatalogPayload(sqliteD1(database), businessId, pageId,
      new Map([["image-asset", "https://media.example.test/public/media/candidate/attempt/hash-640.webp"]]));

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("catalog payload was not built");
    expect(result.publication.payload.products[0]).toHaveProperty("imageUrl", "https://media.example.test/public/media/candidate/attempt/hash-640.webp");
    expect(new TextDecoder().decode(result.publication.bytes)).not.toContain("pending/fixture/image");
  });

  it("transforms owned private catalog images to verified public WebP derivatives before exposing URLs", async () => {
    const database = seededDatabase();
    database.prepare("UPDATE media_assets SET owner_page_id=? WHERE id='image-asset'").run(pageId);
    const sourceBytes = new Uint8Array(await sharp({ create: { width: 100, height: 60, channels: 3, background: "#26705d" } }).png().toBuffer());
    database.prepare("UPDATE media_assets SET size_bytes=?,sha256=?,content_type='image/png' WHERE id='image-asset'")
      .run(sourceBytes.byteLength, await digest(sourceBytes));
    database.prepare("UPDATE catalog_products SET image_media_asset_id='image-asset' WHERE id='product-visible-priced'").run();
    const privateMedia = memoryBucket();
    privateMedia.seed(`pending/${businessId}/image`, sourceBytes, "image/png");
    const publicMedia = memoryBucket();
    const transformer = {
      transform: async (input: { bytes: Uint8Array; maxWidth?: number }) => {
        const bytes = new Uint8Array(await sharp(input.bytes).resize({ width: input.maxWidth }).webp().toBuffer());
        return { bytes, format: "webp" as const, contentType: "image/webp" as const, extension: "webp" as const };
      },
    };

    const result = await stageCatalogPayload({
      db: sqliteD1(database),
      privateBucket: privateMedia,
      transformer,
      mediaBaseUrl: "https://media.example.test",
      businessId,
      pageId,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("catalog image payload was not staged");
    const product = result.publication.payload.products[0];
    expect(product.imageUrl).toMatch(/^https:\/\/media\.example\.test\/public\/media\/catalog-[a-f0-9]+\/revision-3\/.+-100\.webp$/);
    const imageKey = decodeURIComponent(new URL(product.imageUrl!).pathname.slice(1));
    expect(publicMedia.objects.has(imageKey)).toBe(false);
    expect(publicMedia.putCount).toBe(0);
    expect(privateMedia.objects.has(`pending/${businessId}/image`)).toBe(true);
    expect([...privateMedia.objects.keys()].some((key) => key.startsWith("staging/publications/catalog-"))).toBe(true);
    expect(new TextDecoder().decode(result.publication.bytes)).not.toContain(`pending/${businessId}/image`);

    const published = await publishStagedCatalogPayload({
      privateBucket: privateMedia,
      publicBucket: publicMedia,
      publication: result.publication.catalogPayloadRef,
    });
    expect(published).toEqual({ ok: true, status: "published" });
    const publishedImage = publicMedia.objects.get(imageKey);
    expect(publishedImage).toBeDefined();
    if (!publishedImage) throw new Error("verified public image derivative is missing");
    expect(publishedImage.byteLength).toBeGreaterThan(0);
    expect(publicMedia.objects.has(result.publication.payloadKey)).toBe(true);
    expect(await publishStagedCatalogPayload({
      privateBucket: privateMedia, publicBucket: publicMedia, publication: result.publication.catalogPayloadRef,
    })).toEqual({ ok: true, status: "already_published" });
  });

  it("rejects same-business media owned by another page before writing to either R2 bucket", async () => {
    const database = seededDatabase();
    const otherPageId = "catalog-publication-other-page";
    database.prepare(`INSERT INTO business_pages(id,business_id,page_type,template,branch_name,created_at,updated_at)
      VALUES (?,?,'branch','professional','Other page','now','now')`).run(otherPageId, businessId);
    database.prepare("UPDATE media_assets SET owner_page_id=? WHERE id='image-asset'").run(otherPageId);
    database.prepare("UPDATE catalog_products SET image_media_asset_id='image-asset' WHERE id='product-visible-priced'").run();
    const privateMedia = memoryBucket();
    privateMedia.seed(`pending/${businessId}/image`, new Uint8Array([1, 2, 3]), "image/png");
    const publicMedia = memoryBucket();
    const transformer = {
      transform: async () => ({ bytes: new Uint8Array([4, 5, 6]), format: "webp" as const,
        contentType: "image/webp" as const, extension: "webp" as const }),
    };

    const result = await stageCatalogPayload({
      db: sqliteD1(database), privateBucket: privateMedia, transformer,
      mediaBaseUrl: "https://media.example.test", businessId, pageId,
    });

    expect(result).toEqual({ ok: false, code: "catalog_image_unavailable" });
    expect(privateMedia.putCount).toBe(0);
    expect(privateMedia.objects).toEqual(new Map([[`pending/${businessId}/image`, new Uint8Array([1, 2, 3])]]));
    expect(publicMedia.putCount).toBe(0);
    expect(publicMedia.objects.size).toBe(0);
  });

  it("reuses an existing matching immutable R2 object without another write", async () => {
    const database = seededDatabase();
    const bucket = memoryBucket();
    const first = await stageCatalogPayload({ db: sqliteD1(database), privateBucket: bucket, businessId, pageId });
    const second = await stageCatalogPayload({ db: sqliteD1(database), privateBucket: bucket, businessId, pageId });

    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error("catalog payload was not staged");
    expect(second).toEqual(first);
    expect(bucket.putCount).toBe(1);
    const staged = first.publication;
    expect(database.prepare("SELECT payload_key,private_payload_key,payload_images_json,payload_sha256,payload_byte_length,payload_revision FROM page_catalogs WHERE page_id=?")
      .get(pageId)).toMatchObject({
        payload_key: staged.catalogPayloadRef.publicKey,
        private_payload_key: staged.catalogPayloadRef.privateKey,
        payload_images_json: "[]",
        payload_sha256: staged.catalogPayloadRef.sha256,
        payload_byte_length: staged.catalogPayloadRef.byteLength,
        payload_revision: 3,
      });
  });

  it("does not stage an old catalog payload reference after the catalog revision advances during upload", async () => {
    const database = seededDatabase();
    const bucket = memoryBucket(() => database.prepare("UPDATE page_catalogs SET revision=revision+1 WHERE page_id=?").run(pageId));

    const result = await stageCatalogPayload({ db: sqliteD1(database), privateBucket: bucket, businessId, pageId });

    expect(result).toEqual({ ok: false, code: "stale_catalog_revision" });
    expect(database.prepare("SELECT payload_key,payload_revision FROM page_catalogs WHERE page_id=?").get(pageId))
      .toMatchObject({ payload_key: null, payload_revision: null });
    expect(bucket.putCount).toBe(1);
    expect(bucket.objects.size).toBe(0);
  });

  it("fails closed when a content-addressed object already exists with different bytes", async () => {
    const database = seededDatabase();
    const bucket = memoryBucket();
    const payload = await buildPublicCatalogPayload(sqliteD1(database), businessId, pageId);
    if (!payload.ok) throw new Error("catalog payload was not built");
    const privatePayloadKey = `catalog-staging/${businessId}/${pageId}/${payload.publication.contentSha256}.json`;
    bucket.seed(privatePayloadKey, new TextEncoder().encode("corrupt"), "application/json; charset=utf-8");

    const result = await stageCatalogPayload({ db: sqliteD1(database), privateBucket: bucket, businessId, pageId });

    expect(result).toEqual({ ok: false, code: "object_verification_failed" });
    expect(bucket.putCount).toBe(0);
  });

  it("records catalog metadata only against a matching immutable page publication and is idempotent", async () => {
    const database = seededDatabase();
    const result = await buildPublicCatalogPayload(sqliteD1(database), businessId, pageId);
    if (!result.ok) throw new Error("catalog payload was not built");
    const input = {
      db: sqliteD1(database),
      publicationId: "publication-current",
      pageId,
      publication: result.publication.catalogPayloadRef,
      verifiedAt: "2026-11-20T00:00:00.000Z",
    };

    await expect(recordCatalogPublication({ ...input, publicationId: "missing-publication" }))
      .resolves.toBe("stale");
    await expect(recordCatalogPublication(input)).resolves.toBe("recorded");
    await expect(recordCatalogPublication(input)).resolves.toBe("already_recorded");
    expect(database.prepare("SELECT page_id,catalog_revision,payload_key,byte_length,content_sha256 FROM owner_catalog_publications WHERE publication_id=?")
      .get(input.publicationId)).toMatchObject({
        page_id: pageId,
        catalog_revision: result.publication.catalogRevision,
        payload_key: result.publication.catalogPayloadRef.key,
        byte_length: result.publication.catalogPayloadRef.byteLength,
        content_sha256: result.publication.catalogPayloadRef.sha256,
      });
  });
});

function seededDatabase(): DatabaseSync {
  const database = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  databases.push(database);
  const migrations = [
    "0001_phase1_core_schema.sql", "0002_permanent_slug_aliases.sql", "0003_approved_page_publication_contracts.sql",
    "0004_admin_staff_capabilities.sql", "0005_phase2_profile_feature_sections.sql", "0006_card_batch_codes.sql",
    "0007_publication_candidates.sql", "0008_phase4_5_owner_service.sql",
    "0009_replacement_media_deletions.sql", "0010_pages_target_lease_backup_prune_outbox.sql",
    "0011_pages_target_phase_claims.sql", "0012_compensation_phase_claims.sql",
    "0013_schedule_work_claims.sql", "0014_page_schedule_generations.sql", "0015_catalog_product_images.sql",
    "0016_catalog_payload_staging.sql", "0017_catalog_private_payload_staging.sql", "0018_media_page_scope.sql", "0019_profile_palette.sql",
  ];
  for (const migration of migrations) database.exec(readFileSync(`infra/cloudflare/d1/migrations/${migration}`, "utf8"));
  database.prepare("INSERT INTO businesses(id,name,category,status,created_at,updated_at) VALUES (?,'Fixture','services','active','now','now')")
    .run(businessId);
  database.prepare(`INSERT INTO business_pages(id,business_id,page_type,template,created_at,updated_at)
    VALUES (?,?,'main','professional','now','now')`).run(pageId, businessId);
  database.prepare("INSERT INTO page_catalogs(page_id,business_id,revision,updated_by_subject,updated_at) VALUES (?,?,3,'owner','now')")
    .run(pageId, businessId);
  database.prepare(`INSERT INTO catalog_categories(id,business_id,page_id,name_json,position,created_at,updated_at)
    VALUES ('category-tea',?,?,?,0,'now','now')`).run(businessId, pageId, JSON.stringify({ en: "Tea", ar: "شاي" }));
  insertProduct(database, "product-visible-priced", "Tea", 1250, 1, 1, 0);
  insertProduct(database, "product-visible-hidden-price", "Mystery blend", 9999, 1, 0, 1);
  insertProduct(database, "product-hidden", "secret hidden product", 5000, 0, 1, 2);
  database.prepare("INSERT INTO media_assets(id,business_id,owner_page_id,object_key,content_type,size_bytes,sha256,created_at) VALUES ('image-asset',?,NULL,?, 'image/webp',12,?,'now')")
    .run(businessId, `pending/${businessId}/image`, "b".repeat(64));
  database.prepare("INSERT INTO catalog_product_categories(product_id,category_id,page_id,position) VALUES ('product-visible-priced','category-tea',?,0)")
    .run(pageId);
  database.prepare(`INSERT INTO page_publications(id,page_id,version,snapshot_json,artifact_key,manifest_json,manifest_sha256,published_by_subject,verified_at,created_at)
    VALUES ('publication-current',?,1,'{}','publications/catalog/index.html','{}',?,'owner','now','now')`)
    .run(pageId, "a".repeat(64));
  return database;
}

function insertProduct(database: DatabaseSync, id: string, name: string, price: number, visible: number, priceVisible: number, position: number): void {
  database.prepare(`INSERT INTO catalog_products(id,business_id,page_id,name,price_minor_units,visible,price_visible,position,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?, 'now','now')`).run(id, businessId, pageId, name, price, visible, priceVisible, position);
}

function sqliteD1(database: DatabaseSync): D1Database {
  const prepare = (sql: string): D1PreparedStatement => {
    let values: unknown[] = [];
    const statement: D1PreparedStatement = {
      bind: (...input) => { values = input; return statement; },
      first: async <T>() => database.prepare(sql).get(...values as never[]) as T | undefined ?? null,
      all: async <T>() => ({ success: true, results: database.prepare(sql).all(...values as never[]) as T[], meta: meta() }),
      run: async <T>() => {
        const result = database.prepare(sql).run(...values as never[]);
        return { success: true, results: [], meta: { ...meta(), changes: Number(result.changes) } } as D1Result<T>;
      },
    };
    return statement;
  };
  return { prepare, batch: async <T>(statements: D1PreparedStatement[]) => Promise.all(statements.map((statement) => statement.run<T>())) };
}

function memoryBucket(onPut?: () => void): R2Bucket & { objects: Map<string, Uint8Array>; putCount: number; seed(key: string, bytes: Uint8Array, contentType: string): void } {
  const objects = new Map<string, Uint8Array>();
  const contentTypes = new Map<string, string>();
  const cacheControls = new Map<string, string>();
  let putCount = 0;
  return {
    objects,
    get putCount() { return putCount; },
    seed: (key, bytes, contentType) => { objects.set(key, bytes.slice()); contentTypes.set(key, contentType); cacheControls.set(key, "private, no-store"); },
    get: async (key) => {
      const bytes = objects.get(key);
      return bytes ? {
        key, size: bytes.byteLength, etag: "fixture",
        body: new Response(bytes.slice().buffer).body!, httpEtag: "fixture",
        httpMetadata: { contentType: contentTypes.get(key), cacheControl: cacheControls.get(key) },
        writeHttpMetadata: (headers) => headers.set("content-type", contentTypes.get(key) ?? ""),
      } : null;
    },
    put: async (key, value, options) => {
      putCount += 1;
      onPut?.();
      const bytes = value instanceof Uint8Array
        ? new Uint8Array(value)
        : value instanceof ArrayBuffer
          ? new Uint8Array(value)
          : copyView(value as ArrayBufferView<ArrayBuffer>);
      objects.set(key, bytes);
      contentTypes.set(key, options?.httpMetadata?.contentType ?? (key.endsWith(".webp") ? "image/webp" : "application/json; charset=utf-8"));
      cacheControls.set(key, options?.httpMetadata?.cacheControl ?? "");
      return { key, size: objects.get(key)!.byteLength, etag: "fixture" };
    },
    head: async (key) => {
      const bytes = objects.get(key);
      return bytes ? { key, size: bytes.byteLength, etag: "fixture" } : null;
    },
    delete: async (key) => {
      for (const objectKey of Array.isArray(key) ? key : [key]) {
        objects.delete(objectKey);
        contentTypes.delete(objectKey);
        cacheControls.delete(objectKey);
      }
    },
  };
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

async function digest(bytes: Uint8Array): Promise<string> {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(bytes).digest("hex");
}

function meta() {
  return { changes: 0, duration: 0, last_row_id: 0, rows_read: 0, rows_written: 0 };
}

function copyView(view: ArrayBufferView<ArrayBuffer>): Uint8Array {
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength).slice();
}
