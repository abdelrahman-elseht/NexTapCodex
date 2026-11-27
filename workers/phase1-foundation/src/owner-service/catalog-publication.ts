import type { D1Database, D1PreparedStatement, R2Bucket } from "../index";
import { sha256Hex } from "../publication/manifest";
import { preparePublicationMedia } from "../publication/media/prepare";
import type { ImageTransformer, OwnedPrivateMediaReference, PublicationArtifactScope } from "../publication-contracts";

const CATALOG_CONTENT_TYPE = "application/json; charset=utf-8";
const CATALOG_PRIVATE_CACHE_CONTROL = "private, no-store";
const CATALOG_CACHE_CONTROL = "public, max-age=31536000, immutable";

export type PublicCatalogPayload = {
  schemaVersion: 1;
  businessId: string;
  pageId: string;
  catalogRevision: number;
  currency: "EGP";
  categories: PublicCatalogCategory[];
  products: PublicCatalogProduct[];
};

export type PublicCatalogCategory = {
  id: string;
  name: unknown;
  position: number;
};

export type PublicCatalogProduct = {
  id: string;
  name: string;
  description: unknown;
  position: number;
  options: unknown[];
  statusLabels: unknown;
  priceVisible: boolean;
  imageUrl?: string;
  priceMinorUnits?: number;
  categories: string[];
};

export type CatalogPayloadReference = {
  key: string;
  sha256: string;
  byteLength: number;
  catalogRevision: number;
};

export type CatalogPayloadImageArtifact = {
  privateKey: string;
  publicKey: string;
  sha256: string;
  byteLength: number;
  contentType: "image/webp";
};

export type StagedCatalogPayloadReference = CatalogPayloadReference & {
  privateKey: string;
  publicKey: string;
  images: CatalogPayloadImageArtifact[];
};

export type PreparedPublicCatalog = {
  payload: PublicCatalogPayload;
  bytes: Uint8Array;
  catalogRevision: number;
  payloadKey: string;
  byteLength: number;
  contentSha256: string;
  catalogPayloadRef: CatalogPayloadReference;
};

export type CatalogPublicationResult =
  | { ok: true; publication: PreparedPublicCatalog }
  | { ok: false; code: "not_found" | "invalid_catalog" | "storage_unavailable" | "object_verification_failed" | "stale_catalog_revision" | "catalog_image_unavailable" };

export type CatalogStagedPublicationResult =
  | { ok: true; publication: PreparedPublicCatalog & { privatePayloadKey: string; catalogPayloadRef: StagedCatalogPayloadReference } }
  | { ok: false; code: "not_found" | "invalid_catalog" | "storage_unavailable" | "object_verification_failed" | "stale_catalog_revision" | "catalog_image_unavailable" };

export type CatalogPublishStagedResult =
  | { ok: true; status: "published" | "already_published" }
  | { ok: false; code: "storage_unavailable" | "staged_payload_missing" | "object_verification_failed" };

type CatalogRow = { revision: number };
class InvalidCatalogPayloadError extends Error {}
type CategoryRow = { id: string; nameJson: string; position: number };
type ProductRow = {
  id: string;
  name: string;
  descriptionJson: string;
  priceMinorUnits: number;
  priceVisible: number;
  position: number;
  optionsJson: string;
  statusLabelsJson: string;
  imageMediaAssetId: string | null;
};
type ProductCategoryRow = { productId: string; categoryId: string };

/** Builds the immutable public catalog representation from the current D1 catalog revision. */
export async function buildPublicCatalogPayload(
  db: D1Database,
  businessId: string,
  pageId: string,
  imageUrlByMediaAssetId: ReadonlyMap<string, string> = new Map(),
): Promise<CatalogPublicationResult> {
  try {
    const catalog = await db.prepare(`SELECT revision FROM page_catalogs WHERE business_id=? AND page_id=?`)
      .bind(businessId, pageId).first<CatalogRow>();
    if (!catalog) return { ok: false, code: "not_found" };

    const [categoryResult, productResult, membershipResult] = await Promise.all([
      db.prepare(`SELECT id,name_json AS nameJson,position FROM catalog_categories
        WHERE business_id=? AND page_id=? AND active=1 ORDER BY position,id`)
        .bind(businessId, pageId).all<CategoryRow>(),
      db.prepare(`SELECT id,name,description_json AS descriptionJson,price_minor_units AS priceMinorUnits,
          price_visible AS priceVisible,position,options_json AS optionsJson,status_labels_json AS statusLabelsJson,
          image_media_asset_id AS imageMediaAssetId
        FROM catalog_products WHERE business_id=? AND page_id=? AND visible=1 ORDER BY position,id`)
        .bind(businessId, pageId).all<ProductRow>(),
      db.prepare(`SELECT pc.product_id AS productId,pc.category_id AS categoryId
        FROM catalog_product_categories pc JOIN catalog_products p
          ON p.id=pc.product_id AND p.page_id=pc.page_id
        JOIN catalog_categories c ON c.id=pc.category_id AND c.page_id=pc.page_id
        WHERE pc.page_id=? AND p.visible=1 AND c.active=1
        ORDER BY pc.product_id,pc.position,pc.category_id`)
        .bind(pageId).all<ProductCategoryRow>(),
    ]);
    if (!categoryResult.success || !productResult.success || !membershipResult.success) {
      return { ok: false, code: "storage_unavailable" };
    }
    const categories = (categoryResult.results ?? []).map(toPublicCategory);
    const categoryIds = new Set(categories.map((category) => category.id));
    const productCategories = new Map<string, string[]>();
    for (const membership of membershipResult.results ?? []) {
      if (!categoryIds.has(membership.categoryId)) continue;
      const categoriesForProduct = productCategories.get(membership.productId) ?? [];
      categoriesForProduct.push(membership.categoryId);
      productCategories.set(membership.productId, categoriesForProduct);
    }
    const products = (productResult.results ?? []).map((product) =>
      toPublicProduct(product, productCategories.get(product.id) ?? [], imageUrlByMediaAssetId));
    const payload: PublicCatalogPayload = {
      schemaVersion: 1,
      businessId,
      pageId,
      catalogRevision: catalog.revision,
      currency: "EGP",
      categories,
      products,
    };
    const bytes = new TextEncoder().encode(canonicalJson(payload));
    const contentSha256 = await sha256Hex(bytes);
    return {
      ok: true,
      publication: {
        payload, bytes, catalogRevision: catalog.revision,
        payloadKey: `catalog/${businessId}/${pageId}/${contentSha256}.json`,
        byteLength: bytes.byteLength,
        contentSha256,
        catalogPayloadRef: {
          key: `catalog/${businessId}/${pageId}/${contentSha256}.json`,
          sha256: contentSha256,
          byteLength: bytes.byteLength,
          catalogRevision: catalog.revision,
        },
      },
    };
  } catch (error) {
    return error instanceof InvalidCatalogPayloadError
      ? { ok: false, code: "invalid_catalog" }
      : { ok: false, code: "storage_unavailable" };
  }
}

/** Writes payload and image artifacts to private R2 until an explicit page publication activates. */
export async function stageCatalogPayload(input: {
  db: D1Database;
  privateBucket: R2Bucket;
  transformer?: ImageTransformer;
  mediaBaseUrl?: string;
  businessId: string;
  pageId: string;
}): Promise<CatalogStagedPublicationResult> {
  const media = await prepareCatalogImages({
    db: input.db, privateMedia: input.privateBucket, transformer: input.transformer,
    mediaBaseUrl: input.mediaBaseUrl, businessId: input.businessId, pageId: input.pageId,
  });
  if (!media.ok) {
    await cleanupCatalogImageStaging(input.privateBucket, media.stagingKeys);
    return { ok: false, code: media.code };
  }
  const prepared = await buildPublicCatalogPayload(input.db, input.businessId, input.pageId, media.imageUrlByMediaAssetId);
  if (!prepared.ok) {
    await cleanupCatalogImageStaging(input.privateBucket, media.stagingKeys);
    return prepared;
  }
  const artifact = prepared.publication;
  const privatePayloadKey = `catalog-staging/${input.businessId}/${input.pageId}/${artifact.contentSha256}.json`;
  const stagedArtifact: PreparedPublicCatalog & { privatePayloadKey: string; catalogPayloadRef: StagedCatalogPayloadReference } = {
    ...artifact,
    privatePayloadKey,
    catalogPayloadRef: {
      ...artifact.catalogPayloadRef,
      privateKey: privatePayloadKey,
      publicKey: artifact.payloadKey,
      images: media.images,
    },
  };
  try {
    const existing = await input.privateBucket.get(privatePayloadKey);
    if (existing) {
      const existingBytes = new Uint8Array(await new Response(existing.body).arrayBuffer());
      if (existing.httpMetadata?.contentType !== CATALOG_CONTENT_TYPE
        || existing.httpMetadata?.cacheControl !== CATALOG_PRIVATE_CACHE_CONTROL
        || !matchesArtifact(existing.size, existingBytes, stagedArtifact)) {
        await cleanupCatalogImageStaging(input.privateBucket, media.stagingKeys);
        return { ok: false, code: "object_verification_failed" };
      }
    } else {
      await input.privateBucket.put(privatePayloadKey, artifact.bytes, { httpMetadata: {
        contentType: CATALOG_CONTENT_TYPE, cacheControl: CATALOG_PRIVATE_CACHE_CONTROL,
      } });
      const saved = await input.privateBucket.get(privatePayloadKey);
      if (!saved || saved.httpMetadata?.contentType !== CATALOG_CONTENT_TYPE
        || saved.httpMetadata?.cacheControl !== CATALOG_PRIVATE_CACHE_CONTROL) {
        await cleanupCatalogImageStaging(input.privateBucket, [...media.stagingKeys, privatePayloadKey]);
        return { ok: false, code: "object_verification_failed" };
      }
      const savedBytes = new Uint8Array(await new Response(saved.body).arrayBuffer());
      if (!matchesArtifact(saved.size, savedBytes, stagedArtifact)) {
        await cleanupCatalogImageStaging(input.privateBucket, [...media.stagingKeys, privatePayloadKey]);
        return { ok: false, code: "object_verification_failed" };
      }
    }
    const bound = await bindStagedCatalogReference(input.db, input.pageId, stagedArtifact);
    if (!bound.ok) {
      await cleanupCatalogImageStaging(input.privateBucket, [...media.stagingKeys, privatePayloadKey]);
      return bound;
    }
    return bound;
  } catch {
    await cleanupCatalogImageStaging(input.privateBucket, [...media.stagingKeys, privatePayloadKey]);
    return { ok: false, code: "storage_unavailable" };
  }
}

/** Copies private staged artifacts to immutable public R2 only after the page preview fence passes. */
export async function publishStagedCatalogPayload(input: {
  privateBucket: R2Bucket;
  publicBucket: R2Bucket;
  publication: StagedCatalogPayloadReference;
}): Promise<CatalogPublishStagedResult> {
  const artifacts = [
    ...input.publication.images,
    { privateKey: input.publication.privateKey, publicKey: input.publication.publicKey,
      sha256: input.publication.sha256, byteLength: input.publication.byteLength,
      contentType: CATALOG_CONTENT_TYPE },
  ];
  try {
    const verified: Array<{ artifact: typeof artifacts[number]; bytes: Uint8Array }> = [];
    for (const artifact of artifacts) {
      const source = await input.privateBucket.get(artifact.privateKey);
      if (!source) return { ok: false, code: "staged_payload_missing" };
      const bytes = new Uint8Array(await new Response(source.body).arrayBuffer());
      if (source.size !== artifact.byteLength || bytes.byteLength !== artifact.byteLength
        || await sha256Hex(bytes) !== artifact.sha256
        || source.httpMetadata?.contentType !== artifact.contentType
        || source.httpMetadata?.cacheControl !== CATALOG_PRIVATE_CACHE_CONTROL) {
        return { ok: false, code: "object_verification_failed" };
      }
      verified.push({ artifact, bytes });
    }
    let wroteObject = false;
    for (const { artifact, bytes } of verified) {
      const existing = await input.publicBucket.get(artifact.publicKey);
      if (existing) {
        const existingBytes = new Uint8Array(await new Response(existing.body).arrayBuffer());
        if (existing.size !== artifact.byteLength || existing.httpMetadata?.contentType !== artifact.contentType
          || existing.httpMetadata?.cacheControl !== CATALOG_CACHE_CONTROL
          || existingBytes.byteLength !== artifact.byteLength || await sha256Hex(existingBytes) !== artifact.sha256) {
          return { ok: false, code: "object_verification_failed" };
        }
        continue;
      }
      await input.publicBucket.put(artifact.publicKey, bytes, { httpMetadata: {
        contentType: artifact.contentType, cacheControl: CATALOG_CACHE_CONTROL,
      } });
      wroteObject = true;
      const stored = await input.publicBucket.get(artifact.publicKey);
      if (!stored || stored.size !== artifact.byteLength || stored.httpMetadata?.contentType !== artifact.contentType
        || stored.httpMetadata?.cacheControl !== CATALOG_CACHE_CONTROL) {
        return { ok: false, code: "object_verification_failed" };
      }
      const storedBytes = new Uint8Array(await new Response(stored.body).arrayBuffer());
      if (await sha256Hex(storedBytes) !== artifact.sha256) return { ok: false, code: "object_verification_failed" };
    }
    return { ok: true, status: wroteObject ? "published" : "already_published" };
  } catch {
    return { ok: false, code: "storage_unavailable" };
  }
}

type CatalogImagePreparation =
  | { ok: true; imageUrlByMediaAssetId: ReadonlyMap<string, string>; images: CatalogPayloadImageArtifact[]; stagingKeys: string[] }
  | { ok: false; code: "storage_unavailable" | "catalog_image_unavailable" | "object_verification_failed"; stagingKeys: string[] };

type CatalogImageRow = OwnedPrivateMediaReference & { ownerPageId: string | null };

async function prepareCatalogImages(input: {
  db: D1Database;
  privateMedia?: R2Bucket;
  transformer?: ImageTransformer;
  mediaBaseUrl?: string;
  businessId: string;
  pageId: string;
}): Promise<CatalogImagePreparation> {
  const [catalog, rows] = await Promise.all([
    input.db.prepare("SELECT revision FROM page_catalogs WHERE business_id=? AND page_id=?")
      .bind(input.businessId, input.pageId).first<{ revision: number }>(),
    input.db.prepare(`SELECT DISTINCT m.id AS mediaId,m.business_id AS businessId,
        m.owner_page_id AS ownerPageId,
        m.object_key AS privateObjectKey,m.sha256,m.size_bytes AS byteLength,m.content_type AS contentType
      FROM catalog_products p JOIN media_assets m ON m.id=p.image_media_asset_id
      WHERE p.business_id=? AND p.page_id=? AND p.visible=1 ORDER BY m.id`)
      .bind(input.businessId, input.pageId).all<CatalogImageRow>(),
  ]);
  const stagingKeys: string[] = [];
  const failed = (code: Extract<CatalogImagePreparation, { ok: false }>['code']): CatalogImagePreparation => ({ ok: false, code, stagingKeys });
  if (!catalog) return failed("storage_unavailable");
  if (!rows.success) return failed("storage_unavailable");
  if (!(rows.results ?? []).length) return { ok: true, imageUrlByMediaAssetId: new Map(), images: [], stagingKeys: [] };
  if (!input.privateMedia || !input.transformer || !input.mediaBaseUrl) {
    return failed("catalog_image_unavailable");
  }
  let mediaBaseUrl: URL;
  try {
    mediaBaseUrl = new URL(input.mediaBaseUrl);
  } catch {
    return failed("catalog_image_unavailable");
  }
  if (mediaBaseUrl.protocol !== "https:" || mediaBaseUrl.username || mediaBaseUrl.password || mediaBaseUrl.search || mediaBaseUrl.hash) {
    return failed("catalog_image_unavailable");
  }
  const scopeSeed = await sha256Hex(new TextEncoder().encode(`${input.businessId}\u0000${input.pageId}`));
  const artifactScope: PublicationArtifactScope = {
    candidateId: `catalog-${scopeSeed.slice(0, 24)}`,
    attemptId: `revision-${catalog.revision}`,
  };

  const imageUrlByMediaAssetId = new Map<string, string>();
  const images: CatalogPayloadImageArtifact[] = [];
  for (const source of rows.results ?? []) {
    if (source.businessId !== input.businessId || source.ownerPageId !== input.pageId) {
      return failed("catalog_image_unavailable");
    }
    try {
      const derivatives = await preparePublicationMedia(source, input.businessId, artifactScope,
        input.privateMedia, input.privateMedia, input.transformer);
      const selected = derivatives.find((derivative) => derivative.width === 640)
        ?? derivatives[derivatives.length - 1];
      const discardKeys = derivatives.filter((derivative) => derivative !== selected).map((derivative) => derivative.stagingKey);
      if (discardKeys.length) await input.privateMedia.delete(discardKeys);
      if (!selected) return failed("catalog_image_unavailable");
      stagingKeys.push(selected.stagingKey);
      const staged = await input.privateMedia.get(selected.stagingKey);
      if (!staged || staged.size !== selected.byteLength) return failed("catalog_image_unavailable");
      const bytes = new Uint8Array(await new Response(staged.body).arrayBuffer());
      if (bytes.byteLength !== selected.byteLength || await sha256Hex(bytes) !== selected.sha256) {
        return failed("catalog_image_unavailable");
      }
      const publicKey = selected.key;
      const publicUrl = `${mediaBaseUrl.href.replace(/\/$/, "")}/${publicKey.split("/").map(encodeURIComponent).join("/")}`;
      imageUrlByMediaAssetId.set(source.mediaId, publicUrl);
      images.push({ privateKey: selected.stagingKey, publicKey,
        sha256: selected.sha256, byteLength: selected.byteLength, contentType: selected.contentType });
    } catch {
      return failed("catalog_image_unavailable");
    }
  }
  return { ok: true, imageUrlByMediaAssetId, images, stagingKeys };
}

async function cleanupCatalogImageStaging(privateMedia: R2Bucket | undefined, keys: readonly string[]): Promise<void> {
  if (!privateMedia || !keys.length) return;
  try {
    await privateMedia.delete([...new Set(keys)]);
  } catch {
    console.warn("catalog_image_staging_cleanup_failed", { objectCount: new Set(keys).size });
  }
}

async function bindStagedCatalogReference(
  db: D1Database,
  pageId: string,
  artifact: PreparedPublicCatalog & { privatePayloadKey: string; catalogPayloadRef: StagedCatalogPayloadReference },
): Promise<CatalogStagedPublicationResult> {
  const result = await db.prepare(`UPDATE page_catalogs SET payload_key=?,private_payload_key=?,payload_images_json=?,
      payload_sha256=?,payload_byte_length=?,payload_revision=?
    WHERE page_id=? AND revision=?`).bind(artifact.payloadKey, artifact.privatePayloadKey,
    JSON.stringify(artifact.catalogPayloadRef.images), artifact.contentSha256, artifact.byteLength,
    artifact.catalogRevision, pageId, artifact.catalogRevision).run();
  if (!result.success) return { ok: false, code: "storage_unavailable" };
  if (result.meta.changes !== 1) return { ok: false, code: "stale_catalog_revision" };
  return { ok: true, publication: artifact };
}

/** Records a verified payload only after its immutable page publication exists. */
export async function recordCatalogPublication(input: {
  db: D1Database;
  publicationId: string;
  pageId: string;
  publication: CatalogPayloadReference;
  verifiedAt: string;
}): Promise<"recorded" | "already_recorded" | "stale" | "storage_unavailable"> {
  try {
    const insert = await recordCatalogPublicationStatement(input.db, input).run();
    if (!insert.success) return "storage_unavailable";
    if (insert.meta.changes === 1) return "recorded";
    const existing = await input.db.prepare(`SELECT page_id,catalog_revision,payload_key,byte_length,content_sha256
      FROM owner_catalog_publications WHERE publication_id=?`).bind(input.publicationId)
      .first<{ page_id: string; catalog_revision: number; payload_key: string; byte_length: number; content_sha256: string }>();
    if (existing && existing.page_id === input.pageId
      && existing.catalog_revision === input.publication.catalogRevision
      && existing.payload_key === input.publication.key
      && existing.byte_length === input.publication.byteLength
      && existing.content_sha256 === input.publication.sha256) return "already_recorded";
    return "stale";
  } catch {
    return "storage_unavailable";
  }
}

export async function recordCatalogPublicationInBatch(input: {
  db: D1Database;
  publicationId: string;
  pageId: string;
  publication: CatalogPayloadReference;
  verifiedAt: string;
}): Promise<D1PreparedStatement | "already_recorded" | "stale" | "storage_unavailable"> {
  try {
    const existing = await input.db.prepare(`SELECT page_id,catalog_revision,payload_key,byte_length,content_sha256
      FROM owner_catalog_publications WHERE publication_id=?`).bind(input.publicationId)
      .first<{ page_id: string; catalog_revision: number; payload_key: string; byte_length: number; content_sha256: string }>();
    if (existing) {
      return existing.page_id === input.pageId
        && existing.catalog_revision === input.publication.catalogRevision
        && existing.payload_key === input.publication.key
        && existing.byte_length === input.publication.byteLength
        && existing.content_sha256 === input.publication.sha256
        ? "already_recorded" : "stale";
    }
    return recordCatalogPublicationStatement(input.db, input);
  } catch {
    return "storage_unavailable";
  }
}

export function recordCatalogPublicationStatement(db: D1Database, input: {
  publicationId: string;
  pageId: string;
  publication: CatalogPayloadReference;
  verifiedAt: string;
}): D1PreparedStatement {
  return db.prepare(`INSERT INTO owner_catalog_publications
      (publication_id,page_id,catalog_revision,payload_key,byte_length,content_sha256,verified_at)
      SELECT ?,?,?, ?,?,?,? WHERE EXISTS (
        SELECT 1 FROM page_publications pp JOIN page_catalogs pc ON pc.page_id=pp.page_id
        WHERE pp.id=? AND pp.page_id=? AND pc.revision=?
      ) ON CONFLICT(publication_id) DO NOTHING`).bind(input.publicationId, input.pageId, input.publication.catalogRevision,
      input.publication.key, input.publication.byteLength, input.publication.sha256,
      input.verifiedAt, input.publicationId, input.pageId, input.publication.catalogRevision);
}

function toPublicCategory(row: CategoryRow): PublicCatalogCategory {
  return { id: row.id, name: parseJson(row.nameJson), position: row.position };
}

function toPublicProduct(
  row: ProductRow,
  categories: string[],
  imageUrlByMediaAssetId: ReadonlyMap<string, string>,
): PublicCatalogProduct {
  const product: PublicCatalogProduct = {
    id: row.id,
    name: row.name,
    description: parseJson(row.descriptionJson),
    position: row.position,
    options: parseJsonArray(row.optionsJson),
    statusLabels: parseJson(row.statusLabelsJson),
    priceVisible: row.priceVisible === 1,
    categories,
  };
  if (row.imageMediaAssetId) {
    const imageUrl = imageUrlByMediaAssetId.get(row.imageMediaAssetId);
    if (imageUrl) {
      if (!isPublicCatalogImageUrl(imageUrl)) throw new InvalidCatalogPayloadError("catalog_image_unverified");
      product.imageUrl = imageUrl;
    }
  }
  if (product.priceVisible) product.priceMinorUnits = row.priceMinorUnits;
  return product;
}

function isPublicCatalogImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      && url.pathname.startsWith("/public/media/") && !url.search && !url.hash;
  } catch {
    return false;
  }
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    throw new InvalidCatalogPayloadError("catalog_json_invalid");
  }
}

function parseJsonArray(value: string): unknown[] {
  const parsed: unknown = parseJson(value);
  if (!Array.isArray(parsed)) throw new InvalidCatalogPayloadError("catalog_options_invalid");
  return parsed;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function matchesArtifact(size: number, bytes: Uint8Array, artifact: PreparedPublicCatalog): boolean {
  return size === artifact.byteLength && bytes.byteLength === artifact.byteLength
    && bytes.every((byte, index) => byte === artifact.bytes[index]);
}
