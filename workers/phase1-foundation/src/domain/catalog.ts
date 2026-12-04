import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { getBusinessEntitlements } from "./entitlements";
import { trackingSelectionForPublication } from "./owner-features";

export interface CatalogProductInput {
  id: string;
  productCode: string;
  title: Record<string, string>;
  options: unknown[];
  priceMinor: number | null;
  visible: boolean;
  priceVisible: boolean;
  statusLabels?: Record<string, string>;
  imageAssetId?: string | null;
  categoryIds?: string[];
  customFields?: Record<string, unknown>;
}

export interface CatalogCategoryInput { id: string; title: Record<string, string> }

export interface CatalogInput {
  businessId: string;
  pageId: string;
  expectedRevision: number;
  categories?: CatalogCategoryInput[];
  products: CatalogProductInput[];
  updatedAt: string;
}

export interface CatalogProduct extends CatalogProductInput { position: number; statusLabels: Record<string, string>; imageAssetId: string | null; categoryIds: string[] }
export interface CatalogCategory extends CatalogCategoryInput { position: number }
export interface Catalog { pageId: string; revision: number; categories: CatalogCategory[]; products: CatalogProduct[] }
export type PublicCatalogProduct = Pick<CatalogProduct, "id" | "productCode" | "title" | "options" | "position" | "statusLabels" | "imageAssetId" | "categoryIds"> & { priceMinor?: number };

type ProductRow = {
  id: string; product_code: string; title_json: string; options_json: string;
  price_minor: number | null; visible: number; price_visible: number; position: number;
  status_labels_json: string; image_asset_id: string | null; custom_fields_json: string;
};

export async function getCatalog(db: D1Database, scope: { businessId: string; pageId: string }): Promise<Catalog | null> {
  await requireCatalog(db, scope.businessId);
  // The revision fences writes to the requested branch, even while its content is linked.
  const target = await db.prepare(`SELECT pc.revision FROM page_catalogs pc
    JOIN business_pages bp ON bp.id = pc.page_id
    WHERE pc.page_id = ? AND bp.business_id = ? AND bp.deleted_at IS NULL`)
    .bind(scope.pageId, scope.businessId).first<{ revision: number }>();
  if (!target) return null;
  const effectivePageId = await getEffectiveCatalogPageId(db, scope.businessId, scope.pageId);
  const rows = await db.prepare("SELECT * FROM catalog_products WHERE page_id = ? ORDER BY position")
    .bind(effectivePageId).all<ProductRow>();
  const categories = await db.prepare("SELECT * FROM catalog_categories WHERE page_id = ? ORDER BY position")
    .bind(effectivePageId).all<{ id: string; title_json: string; position: number }>();
  const mappings = await db.prepare(`SELECT product_id, category_id FROM catalog_product_categories
    WHERE page_id = ? ORDER BY position`).bind(effectivePageId).all<{ product_id: string; category_id: string }>();
  const categoryIds = new Map<string, string[]>();
  for (const mapping of mappings.results ?? []) {
    categoryIds.set(mapping.product_id, [...(categoryIds.get(mapping.product_id) ?? []), mapping.category_id]);
  }
  return { pageId: scope.pageId, revision: target.revision,
    categories: (categories.results ?? []).map((category) => {
      const title = parseLocalizedText(category.title_json);
      if (!category.id.trim() || !Number.isInteger(category.position) || category.position < 0 || !Object.keys(title).length) {
        throw new DomainError("invalid_catalog_record", 500);
      }
      return { id: category.id, title, position: category.position };
    }),
    products: (rows.results ?? []).map((row) => ({ ...mapProduct(row), categoryIds: categoryIds.get(row.id) ?? [] })) };
}

export async function getPublicCatalog(db: D1Database, scope: { businessId: string; pageId: string }): Promise<PublicCatalogProduct[] | null> {
  const catalog = await getPublishedCatalog(db, scope);
  return catalog?.products ?? null;
}

export interface PublishedCatalog {
  pageId: string; revision: number; categories: CatalogCategory[]; products: PublicCatalogProduct[];
  tracking?: { actions: string[]; productIds: string[] };
}

export async function getCatalogSnapshotByRevision(
  db: D1Database,
  scope: { businessId: string; pageId: string; revision: number },
): Promise<PublishedCatalog | null> {
  const row = await db.prepare(`SELECT cp.snapshot_json FROM catalog_publications cp
    JOIN business_pages bp ON bp.id = cp.page_id
    WHERE cp.page_id = ? AND bp.business_id = ? AND cp.revision = ? AND bp.deleted_at IS NULL`)
    .bind(scope.pageId, scope.businessId, scope.revision).first<{ snapshot_json: string }>();
  if (!row) return null;
  const snapshot: unknown = JSON.parse(row.snapshot_json);
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) throw new DomainError("invalid_catalog_snapshot", 500);
  const published = snapshot as Omit<PublishedCatalog, "pageId" | "revision">;
  if (!Array.isArray(published.products) || !Array.isArray(published.categories)) throw new DomainError("invalid_catalog_snapshot", 500);
  return { pageId: scope.pageId, revision: scope.revision, categories: published.categories, products: published.products,
    tracking: published.tracking ?? { actions: [], productIds: [] } };
}

export async function getPublishedCatalog(db: D1Database, scope: { businessId: string; pageId: string }): Promise<PublishedCatalog | null> {
  await requireCatalog(db, scope.businessId);
  const effectivePageId = await getEffectiveCatalogPageId(db, scope.businessId, scope.pageId);
  const row = await db.prepare(`SELECT cp.revision, cp.snapshot_json FROM catalog_publications cp
    JOIN business_pages bp ON bp.id = cp.page_id JOIN page_catalogs pc ON pc.page_id = cp.page_id
    WHERE cp.page_id = ? AND bp.business_id = ? AND bp.deleted_at IS NULL AND cp.revision = pc.published_revision`)
    .bind(effectivePageId, scope.businessId).first<{ revision: number; snapshot_json: string }>();
  if (!row) return null;
  const snapshot: unknown = JSON.parse(row.snapshot_json);
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) throw new DomainError("invalid_catalog_snapshot", 500);
  const published = snapshot as Omit<PublishedCatalog, "pageId" | "revision">;
  if (!Array.isArray(published.products) || !Array.isArray(published.categories)) throw new DomainError("invalid_catalog_snapshot", 500);
  return { pageId: scope.pageId, revision: row.revision, categories: published.categories, products: published.products,
    tracking: published.tracking ?? { actions: [], productIds: [] } };
}

export async function publishCatalog(db: D1Database, input: {
  businessId: string; pageId: string; expectedRevision: number; actorId: string; publishedAt: string;
}): Promise<PublishedCatalog> {
  const snapshot = await prepareCatalogPublication(db, input);
  return activateCatalogPublication(db, input, snapshot);
}

export async function prepareCatalogPublication(db: D1Database, input: {
  businessId: string; pageId: string; expectedRevision: number; actorId: string; publishedAt: string;
}): Promise<PublishedCatalog> {
  const effectivePageId = await getEffectiveCatalogPageId(db, input.businessId, input.pageId);
  if (effectivePageId !== input.pageId) {
    const published = await prepareCatalogPublication(db, { ...input, pageId: effectivePageId });
    return { ...published, pageId: input.pageId };
  }
  await requireCatalog(db, input.businessId);
  const draft = await getCatalog(db, input);
  if (!draft) throw new DomainError("page_not_found", 404);
  if (draft.revision !== input.expectedRevision) throw new DomainError("revision_conflict", 409);
  const existing = await getPublishedCatalog(db, input);
  if (existing?.revision === input.expectedRevision) return existing;
  const visibleProducts = draft.products.filter((product) => product.visible);
  const usedCategoryIds = new Set(visibleProducts.flatMap((product) => product.categoryIds));
  const tracking = await trackingSelectionForPublication(db, { businessId: input.businessId, pageId: input.pageId,
    eligibleProductIds: visibleProducts.map((product) => product.id) });
  const snapshot: Omit<PublishedCatalog, "pageId" | "revision"> = {
    categories: draft.categories.filter((category) => usedCategoryIds.has(category.id)),
    products: visibleProducts.map((product) => {
    const publicProduct: PublicCatalogProduct = {
      id: product.id, productCode: product.productCode, title: product.title,
      options: product.options, position: product.position, statusLabels: product.statusLabels,
      imageAssetId: product.imageAssetId, categoryIds: product.categoryIds.filter((id) => usedCategoryIds.has(id)),
    };
    if (product.priceVisible && product.priceMinor !== null) publicProduct.priceMinor = product.priceMinor;
    return publicProduct;
    }),
    tracking,
  };
  const encoded = JSON.stringify(snapshot);
  if (new TextEncoder().encode(encoded).byteLength > 262144) throw new DomainError("catalog_snapshot_too_large", 400);
  return { pageId: input.pageId, revision: input.expectedRevision, ...snapshot };
}

export async function activateCatalogPublication(db: D1Database, input: {
  businessId: string; pageId: string; expectedRevision: number; actorId: string; publishedAt: string;
}, catalog: PublishedCatalog, artifact?: { key: string; sha256: string; byteLength: number }): Promise<PublishedCatalog> {
  const effectivePageId = await getEffectiveCatalogPageId(db, input.businessId, input.pageId);
  if (effectivePageId !== input.pageId) {
    const activated = await activateCatalogPublication(db, { ...input, pageId: effectivePageId },
      { ...catalog, pageId: effectivePageId }, artifact);
    return { ...activated, pageId: input.pageId };
  }
  if (catalog.pageId !== input.pageId || catalog.revision !== input.expectedRevision) throw new DomainError("catalog_snapshot_scope_mismatch", 409);
  const encoded = JSON.stringify({ categories: catalog.categories, products: catalog.products,
    tracking: catalog.tracking ?? { actions: [], productIds: [] } });
  const writes = await db.batch([
    db.prepare(`INSERT INTO catalog_publications (id,page_id,revision,snapshot_json,created_at,artifact_key,artifact_sha256,artifact_bytes)
      SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM page_catalogs WHERE page_id=? AND revision=?)
      ON CONFLICT(page_id,revision) DO UPDATE SET
        artifact_key=COALESCE(excluded.artifact_key,catalog_publications.artifact_key),
        artifact_sha256=COALESCE(excluded.artifact_sha256,catalog_publications.artifact_sha256),
        artifact_bytes=COALESCE(excluded.artifact_bytes,catalog_publications.artifact_bytes)
      WHERE catalog_publications.snapshot_json=excluded.snapshot_json`)
      .bind(crypto.randomUUID(), input.pageId, input.expectedRevision, encoded, input.publishedAt,
        artifact?.key ?? null, artifact?.sha256 ?? null, artifact?.byteLength ?? null, input.pageId, input.expectedRevision),
    db.prepare(`UPDATE page_catalogs SET published_revision=? WHERE page_id=? AND revision=? AND published_revision<=?
      AND EXISTS (SELECT 1 FROM catalog_publications WHERE page_id=? AND revision=?)`)
      .bind(input.expectedRevision, input.pageId, input.expectedRevision, input.expectedRevision, input.pageId, input.expectedRevision),
    db.prepare(`INSERT INTO page_catalogs(page_id,revision,updated_at)
      SELECT page_id,revision,updated_at FROM page_catalogs WHERE page_id=? AND changes()=0`).bind(input.pageId),
    ...(artifact ? [db.prepare(`INSERT INTO catalog_reference_reconciliation
      (page_id,business_id,revision,artifact_key,artifact_sha256,artifact_bytes,attempts,last_error_code,updated_at)
      SELECT ?,?,?,?,?,?,0,NULL,? WHERE EXISTS (SELECT 1 FROM page_catalogs WHERE page_id=? AND published_revision=?)
      ON CONFLICT(page_id) DO UPDATE SET business_id=excluded.business_id,revision=excluded.revision,
        artifact_key=excluded.artifact_key,artifact_sha256=excluded.artifact_sha256,artifact_bytes=excluded.artifact_bytes,
        attempts=0,last_error_code=NULL,updated_at=excluded.updated_at`)
      .bind(input.pageId, input.businessId, input.expectedRevision, artifact.key, artifact.sha256,
        artifact.byteLength, input.publishedAt, input.pageId, input.expectedRevision)] : []),
  ]);
  if (writes.some((write) => !write.success) || writes[0]?.meta.changes !== 1 || writes[1]?.meta.changes !== 1) {
    const replay = await getPublishedCatalog(db, input);
    if (replay?.revision === input.expectedRevision) return replay;
    throw new DomainError("revision_conflict", 409);
  }
  return catalog;
}

export async function saveCatalog(db: D1Database, input: CatalogInput): Promise<Catalog> {
  validateCatalog(input);
  const effectivePageId = await getEffectiveCatalogPageId(db, input.businessId, input.pageId);
  if (effectivePageId !== input.pageId) return saveCatalog(db, { ...input, pageId: effectivePageId });
  const entitlement = await requireCatalog(db, input.businessId);
  await validateCustomFieldValues(db, input.businessId, input.products);
  await validateImageOwnership(db, input.businessId, input.pageId, input.products, entitlement.maxPageImages);
  const catalog = await db.prepare(`SELECT pc.revision FROM page_catalogs pc
    JOIN business_pages bp ON bp.id = pc.page_id
    WHERE pc.page_id = ? AND bp.business_id = ? AND bp.deleted_at IS NULL`)
    .bind(input.pageId, input.businessId).first<{ revision: number }>();
  if (!catalog) throw new DomainError("page_not_found", 404);
  if (catalog.revision !== input.expectedRevision) throw new DomainError("revision_conflict", 409);
  const nextRevision = input.expectedRevision + 1;
  const statements = [
    db.prepare("UPDATE page_catalogs SET revision = ?, updated_at = ? WHERE page_id = ? AND revision = ?")
      .bind(nextRevision, input.updatedAt, input.pageId, input.expectedRevision),
    // D1 batches keep running after a conditional statement affects zero rows.
    // A duplicate key makes a failed CAS abort and roll back the whole batch.
    db.prepare(`INSERT INTO page_catalogs (page_id, revision, updated_at)
      SELECT page_id, revision, updated_at FROM page_catalogs WHERE page_id = ? AND changes() = 0`)
      .bind(input.pageId),
    db.prepare("DELETE FROM catalog_products WHERE page_id = ? AND EXISTS (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)")
      .bind(input.pageId, input.pageId, nextRevision),
    db.prepare("DELETE FROM catalog_categories WHERE page_id = ? AND EXISTS (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)")
      .bind(input.pageId, input.pageId, nextRevision),
    db.prepare(`DELETE FROM page_media_references WHERE page_id = ? AND reference_key LIKE 'catalog:%'
      AND EXISTS (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)`)
      .bind(input.pageId, input.pageId, nextRevision),
    ...(input.categories ?? []).map((category, position) => db.prepare(`INSERT INTO catalog_categories (id, page_id, title_json, position)
      SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)`)
      .bind(category.id, input.pageId, JSON.stringify(category.title), position, input.pageId, nextRevision)),
    ...input.products.map((product, position) => db.prepare(`INSERT INTO catalog_products
      (id, page_id, product_code, title_json, options_json, price_minor, visible, price_visible, position, status_labels_json, image_asset_id, custom_fields_json)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS
      (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)`)
      .bind(product.id, input.pageId, product.productCode, JSON.stringify(product.title), JSON.stringify(product.options),
        product.priceMinor, Number(product.visible), Number(product.priceVisible), position,
        JSON.stringify(product.statusLabels ?? {}), product.imageAssetId ?? null, JSON.stringify(product.customFields ?? {}),
        input.pageId, nextRevision)),
    ...input.products.flatMap((product) => (product.categoryIds ?? []).map((categoryId, position) => db.prepare(`INSERT INTO catalog_product_categories
      (product_id, category_id, page_id, position) SELECT ?, ?, ?, ? WHERE EXISTS
      (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)`)
      .bind(product.id, categoryId, input.pageId, position, input.pageId, nextRevision))),
    ...input.products.flatMap((product) => {
      if (!product.imageAssetId) return [];
      const guard = entitlement.maxPageImages === null ? [] : [db.prepare(`INSERT INTO page_catalogs (page_id, revision, updated_at)
        SELECT page_id, revision, updated_at FROM page_catalogs WHERE page_id = ?
          AND EXISTS (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)
          AND NOT EXISTS (SELECT 1 FROM page_media_references WHERE page_id = ? AND media_asset_id = ?)
          AND (SELECT COUNT(DISTINCT media_asset_id) FROM page_media_references WHERE page_id = ?) >= ?`)
        .bind(input.pageId, input.pageId, nextRevision, input.pageId, product.imageAssetId, input.pageId, entitlement.maxPageImages)];
      return [...guard, db.prepare(`INSERT INTO page_media_references
        (page_id, media_asset_id, reference_key, created_at) SELECT ?, ?, ?, ? WHERE EXISTS
        (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)`)
        .bind(input.pageId, product.imageAssetId, `catalog:${product.id}`, input.updatedAt, input.pageId, nextRevision)];
    }),
  ];
  const results = await db.batch(statements);
  if (results.some((result) => !result.success) || results[0]?.meta.changes !== 1) {
    throw new DomainError("revision_conflict", 409);
  }
  const saved = await getCatalog(db, { businessId: input.businessId, pageId: input.pageId });
  if (!saved) throw new DomainError("page_not_found", 404);
  return saved;
}

export async function getEffectiveCatalogPageId(db: D1Database, businessId: string, pageId: string): Promise<string> {
  const row = await db.prepare(`SELECT l.source_page_id AS sourcePageId FROM branch_catalog_links l
    JOIN business_pages source ON source.id=l.source_page_id AND source.business_id=?
    WHERE l.page_id=?`).bind(businessId, pageId).first<{ sourcePageId: string }>();
  return row?.sourcePageId ?? pageId;
}

function validateCatalog(input: CatalogInput): void {
  const products = input.products;
  const categories = input.categories ?? [];
  if (products.length > 100) throw new DomainError("catalog_product_limit", 400);
  const ids = new Set<string>();
  const codes = new Set<string>();
  const categoryIds = new Set<string>();
  for (const category of categories) {
    if (!category.id.trim() || categoryIds.has(category.id)) throw new DomainError("invalid_catalog_category", 400);
    validateLocalizedText(category.title);
    categoryIds.add(category.id);
  }
  for (const product of products) {
    if (!product.id.trim() || !product.productCode.trim() || ids.has(product.id) || codes.has(product.productCode)) {
      throw new DomainError("invalid_catalog_product", 400);
    }
    if (product.priceMinor !== null && (!Number.isSafeInteger(product.priceMinor) || product.priceMinor < 0)) {
      throw new DomainError("invalid_catalog_price", 400);
    }
    validateLocalizedText(product.title);
    validateOptions(product.options);
    validateStatusLabels(product.statusLabels ?? {});
    if (product.imageAssetId !== undefined && product.imageAssetId !== null && !product.imageAssetId.trim()) {
      throw new DomainError("invalid_catalog_media", 400);
    }
    const productCategories = product.categoryIds ?? [];
    if (new Set(productCategories).size !== productCategories.length || productCategories.some((categoryId) => !categoryIds.has(categoryId))) {
      throw new DomainError("invalid_catalog_category", 400);
    }
    ids.add(product.id);
    codes.add(product.productCode);
  }
}

function mapProduct(row: ProductRow): CatalogProduct {
  const title = parseLocalizedText(row.title_json);
  const statusLabels = parseLocalizedText(row.status_labels_json);
  const options: unknown = JSON.parse(row.options_json);
  if (!row.id.trim() || !row.product_code.trim() || !Array.isArray(options) || !Number.isInteger(row.position) || row.position < 0 ||
      (row.price_minor !== null && (!Number.isSafeInteger(row.price_minor) || row.price_minor < 0))) {
    throw new DomainError("invalid_catalog_record", 500);
  }
  validateLocalizedRecord(title);
  if (Object.keys(statusLabels).length > 2 || Object.values(statusLabels).some((label) => !label.trim() || label.length > 40)) {
    throw new DomainError("invalid_catalog_record", 500);
  }
  validateStoredOptions(options);
  return { id: row.id, productCode: row.product_code, title,
    options, priceMinor: row.price_minor, visible: row.visible === 1,
    priceVisible: row.price_visible === 1, position: row.position,
    statusLabels, imageAssetId: row.image_asset_id, categoryIds: [], customFields: parseCustomFieldValues(row.custom_fields_json) };
}

async function validateCustomFieldValues(db: D1Database, businessId: string, products: CatalogProductInput[]): Promise<void> {
  const rows = await db.prepare(`SELECT f.field_key AS fieldKey,f.value_type AS valueType,f.option_group_id AS optionGroupId,
      f.required,g.options_json AS options
    FROM catalog_custom_fields f LEFT JOIN catalog_option_groups g
      ON g.id=f.option_group_id AND g.business_id=f.business_id WHERE f.business_id=?`)
    .bind(businessId).all<{ fieldKey: string; valueType: string; optionGroupId: string | null; required: number; options: string | null }>();
  const definitions = new Map((rows.results ?? []).map((row) => [row.fieldKey, {
    ...row, values: row.options ? new Set((JSON.parse(row.options) as Array<{ value: string }>).map((option) => option.value)) : new Set<string>(),
  }]));
  for (const product of products) {
    const values = product.customFields ?? {};
    if (Object.keys(values).some((key) => !definitions.has(key)) ||
      [...definitions].some(([key, field]) => field.required && !Object.hasOwn(values, key))) {
      throw new DomainError("invalid_catalog_custom_fields", 400);
    }
    for (const [key, value] of Object.entries(values)) {
      const field = definitions.get(key)!;
      const valid = field.valueType === "text" ? typeof value === "string" && value.length <= 1000
        : field.valueType === "number" ? typeof value === "number" && Number.isFinite(value)
        : field.valueType === "boolean" ? typeof value === "boolean"
        : field.valueType === "select" ? typeof value === "string" && field.values.has(value)
        : field.valueType === "multi_select" && Array.isArray(value) && value.length <= field.values.size &&
          new Set(value).size === value.length && value.every((option) => typeof option === "string" && field.values.has(option));
      if (!valid) throw new DomainError("invalid_catalog_custom_fields", 400);
    }
  }
}

function parseCustomFieldValues(encoded: string): Record<string, unknown> {
  const value: unknown = JSON.parse(encoded);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new DomainError("invalid_catalog_record", 500);
  return value as Record<string, unknown>;
}

function validateLocalizedText(value: Record<string, string>): void {
  if (Object.keys(value).length !== 2 || !value.en || !value.ar ||
      Object.keys(value).some((language) => language !== "en" && language !== "ar") ||
      Object.values(value).some((text) => typeof text !== "string" || !text.trim() || text.length > 200)) {
    throw new DomainError("invalid_catalog_localized_text", 400);
  }
}

function parseLocalizedText(json: string): Record<string, string> {
  const parsed: unknown = JSON.parse(json);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new DomainError("invalid_catalog_record", 500);
  const localized = parsed as Record<string, unknown>;
  if (Object.keys(localized).some((language) => language !== "en" && language !== "ar") ||
      Object.values(localized).some((text) => typeof text !== "string" || !text.trim() || text.length > 200)) {
    throw new DomainError("invalid_catalog_record", 500);
  }
  return localized as Record<string, string>;
}

function validateLocalizedRecord(value: Record<string, string>): void {
  if (!Object.keys(value).length) throw new DomainError("invalid_catalog_record", 500);
}

function validateStatusLabels(labels: Record<string, string>): void {
  if (Object.keys(labels).length !== 0 && Object.keys(labels).length !== 2) throw new DomainError("invalid_catalog_status_labels", 400);
  for (const [language, label] of Object.entries(labels)) {
    if ((language !== "en" && language !== "ar") || typeof label !== "string" || !label.trim() || label.length > 40) {
      throw new DomainError("invalid_catalog_status_labels", 400);
    }
  }
}

function validateOptions(options: unknown[]): void {
  if (options.length > 100) throw new DomainError("invalid_catalog_options", 400);
  for (const option of options) {
    if (!option || typeof option !== "object" || Array.isArray(option)) throw new DomainError("invalid_catalog_options", 400);
    const record = option as Record<string, unknown>;
    if (typeof record.id !== "string" || !record.id.trim() || !record.title || typeof record.title !== "object" || Array.isArray(record.title)) {
      throw new DomainError("invalid_catalog_options", 400);
    }
    validateLocalizedText(record.title as Record<string, string>);
    if (record.values !== undefined && (!Array.isArray(record.values) || record.values.length > 100)) {
      throw new DomainError("invalid_catalog_options", 400);
    }
  }
}

function validateStoredOptions(options: unknown[]): void {
  try { validateOptions(options); }
  catch (error) {
    if (error instanceof DomainError) throw new DomainError("invalid_catalog_record", 500);
    throw error;
  }
}

async function validateImageOwnership(
  db: D1Database, businessId: string, pageId: string, products: CatalogProductInput[], maxPageImages: number | null,
): Promise<void> {
  const ids = [...new Set(products.map((product) => product.imageAssetId).filter((id): id is string => Boolean(id)))];
  if (ids.length) {
    const placeholders = ids.map(() => "?").join(", ");
    const rows = await db.prepare(`SELECT id FROM media_assets WHERE page_id = ? AND business_id = ? AND privacy = 'private'
      AND media_role IN ('original','draft') AND deleted_at IS NULL AND id IN (${placeholders})`)
      .bind(pageId, businessId, ...ids).all<{ id: string }>();
    if ((rows.results ?? []).length !== ids.length) throw new DomainError("invalid_catalog_media", 400);
  }
  const existing = await db.prepare(`SELECT DISTINCT media_asset_id FROM page_media_references
    WHERE page_id = ? AND reference_key NOT LIKE 'catalog:%'`).bind(pageId).all<{ media_asset_id: string }>();
  const unique = new Set((existing.results ?? []).map((row) => row.media_asset_id));
  for (const id of ids) unique.add(id);
  if (maxPageImages !== null && unique.size > maxPageImages) throw new DomainError("image_count_limit_exceeded", 409);
}

async function requireCatalog(db: D1Database, businessId: string) {
  const entitlements = await getBusinessEntitlements(db, businessId);
  if (!entitlements.catalog) throw new DomainError("catalog_not_entitled", 403);
  return entitlements;
}
