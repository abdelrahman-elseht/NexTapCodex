import type { D1Database } from "@cloudflare/workers-types";
import type { SizeChart } from "./size-chart";
import { DomainError } from "./errors";
import { checkInPageLanguage, pageLanguages, type PageLanguageCode } from "./page-language";
import { COUNTED_IMAGE_SQL, assertImageLimit, getBusinessEntitlements, type PlanEntitlements } from "./entitlements";
import { localizedText } from "./localized-text";
import { CATALOG_DESCRIPTION_MAX_LENGTH, CATALOG_SNAPSHOT_MAX_BYTES, CATALOG_STATUS_LABEL_MAX_LENGTH } from "./catalog-limits";
import { assertPlanMenuLimits } from "./catalog-plan-limits";
import { validateCatalogInputForLanguage } from "./catalog-validation";
import { parseCustomFieldValues, parseLocalizedText, validateLocalizedRecord, validateStoredOptions } from "./catalog-records";
import { validateCustomFieldValues } from "./catalog-custom-fields";
import type { OfferStickerText } from "./offer-stickers";
import { menuTimesOf, menuTimesToSave, timesOf } from "./catalog-menu-times";
import { publishedMenuTimes, withoutMenuTimes, type MenuTime } from "./menu-times";

export interface CatalogProductInput {
  id: string;
  productCode: string;
  title: Record<string, string>;
  description?: Partial<Record<"en" | "ar", string>>;
  details?: CatalogProductDetails;
  options: unknown[];
  priceMinor: number | null;
  visible: boolean;
  priceVisible: boolean;
  statusLabels?: Record<string, string>;
  imageAssetId?: string | null;
  categoryIds?: string[];
  customFields?: Record<string, unknown>;
  /** The menu times it follows (menu-times.ts): ids, [] all day. On a save, absent keeps the stored ones and null clears them (the same as its sections). */
  times?: string[] | null;
}

export type CatalogLocalizedText = Partial<Record<"en" | "ar", string>>;
/** An item's photos after its own one (owner request 2026-12-21: every photo that fits one item goes on it, no cap of two), shown in the item window's swipe carousel; at most
 *  MORE_PRODUCT_PHOTOS, a safety ceiling only (the page's photo limit of its plan still counts each one).
 *  The type is set on published snapshots only (publication-media transformCatalogMedia). */
export interface ProductMorePhoto { imageAssetId: string; imageContentType?: "image/avif" | "image/webp" }
export { MORE_PRODUCT_PHOTOS } from "./catalog-limits";
export interface CatalogProductDetails { tags?: CatalogLocalizedText[]; facts?: { label: CatalogLocalizedText; value: CatalogLocalizedText }[]; includes?: CatalogLocalizedText[]; sizeChart?: SizeChart; photos?: ProductMorePhoto[] }
export type CatalogOptionValue = string | CatalogLocalizedText | { label: string | CatalogLocalizedText; priceMinorDelta?: number; soldOut?: boolean; productId?: string; imageAssetId?: string; imageContentType?: "image/avif" | "image/webp" };
/** Every photo a product uses: its own, its more photos (details.photos) and its choices' (a choice's photo, such as Cheesy fries, shows in the item window when picked). */
export function productImageIds(product: { imageAssetId?: string | null; options?: unknown[]; details?: unknown }): string[] {
  const ids = new Set<string>(product.imageAssetId ? [product.imageAssetId] : []);
  const more = product.details && typeof product.details === "object" ? (product.details as { photos?: unknown }).photos : undefined;
  if (Array.isArray(more)) for (const photo of more) { const id = photo && typeof photo === "object" ? (photo as { imageAssetId?: unknown }).imageAssetId : undefined; if (typeof id === "string" && id) ids.add(id); }
  for (const group of product.options ?? []) {
    const values = group && typeof group === "object" ? (group as { values?: unknown }).values : undefined;
    if (!Array.isArray(values)) continue;
    for (const value of values) {
      const id = value && typeof value === "object" ? (value as { imageAssetId?: unknown }).imageAssetId : undefined;
      if (typeof id === "string" && id) ids.add(id);
    }
  }
  return [...ids];
}

export interface CatalogOptionGroup {
  id: string; title: CatalogLocalizedText; values: CatalogOptionValue[]; defaultValue?: string;
  selection?: "single" | "multi"; max?: number; required?: boolean;
}

/** imageAssetId: the category chip's own photo (an upload or a product photo of the same page); absent or null for none.
 *  times: as a product's; none is all day. */
export interface CatalogCategoryInput { id: string; title: Record<string, string>; imageAssetId?: string | null; times?: string[] | null }

/** Every photo a catalog draft uses: its products' (productImageIds) and its categories' own photos, each once. */
export function catalogImageIds(input: { categories?: ReadonlyArray<{ imageAssetId?: string | null }>; products: ReadonlyArray<{ imageAssetId?: string | null; options?: unknown[]; details?: unknown }> }): string[] {
  return [...new Set([...input.products.flatMap(productImageIds), ...(input.categories ?? []).flatMap((category) => category.imageAssetId ? [category.imageAssetId] : [])])];
}

export { saveCatalogCustomField, saveCatalogOptionGroup } from "./catalog-custom-fields";

export interface CatalogInput {
  businessId: string;
  pageId: string;
  expectedRevision: number;
  categories?: CatalogCategoryInput[];
  products: CatalogProductInput[];
  /** The menu's times (menu-times.ts); absent keeps the stored ones. */
  menuTimes?: MenuTime[];
  /** NexTap's staff save it, not the owner (who may change menu times: catalog-menu-times.ts). */
  staff?: boolean;
  updatedAt: string;
}

export interface CatalogProduct extends CatalogProductInput { position: number; statusLabels: Record<string, string>; imageAssetId: string | null; categoryIds: string[]; times?: string[] }
/** imageContentType: published snapshots only, the type of the category photo's public file (publication-media transformCatalogMedia). */
export interface CatalogCategory extends CatalogCategoryInput { position: number; imageContentType?: "image/avif" | "image/webp"; times?: string[] }
export interface Catalog { pageId: string; revision: number; publishedRevision: number; categories: CatalogCategory[]; products: CatalogProduct[]; menuTimes?: MenuTime[] }
export type PublicCatalogProduct = Pick<CatalogProduct, "id" | "productCode" | "title" | "description" | "details" | "options" | "position" | "statusLabels" | "imageAssetId" | "categoryIds" | "times"> & { imageWindowAssetId?: string; imageWindowContentType?: "image/avif" | "image/webp"; imageContentType?: "image/avif" | "image/webp"; /** Blurred preview data URI of the card photo (media_assets.preview). */ imagePreview?: string; priceMinor?: number; offer?: { priceMinorBefore?: number; priceMinorAfter?: number; title?: string; description?: string; discount: { type: "percent" | "fixed"; value: number }; badge: "hot" | "new" | "limited" | "bestseller" | "discount" | "family" | "combo" | "sticker" | null; stickerText?: OfferStickerText; endsAtUtc: string }; visible?: false;
  /** "Sold out today": when the item turns orderable again (catalog-sold-out.ts); absent when it is orderable. */
  soldOutUntilUtc?: string };

type ProductRow = {
  id: string; product_code: string; title_json: string; description_json: string; details_json: string; options_json: string;
  price_minor: number | null; visible: number; price_visible: number; position: number;
  status_labels_json: string; image_asset_id: string | null; custom_fields_json: string; times_json?: string | null;
};

/** What a publish has just read and need not read again: the business's plan, and that this page's menu is its own (no branch link). */
export interface KnownCatalogFacts { plan?: PlanEntitlements; ownCatalog?: boolean }

export async function getCatalog(db: D1Database, scope: { businessId: string; pageId: string }, known: KnownCatalogFacts = {}): Promise<Catalog | null> {
  // Independent reads go to D1 together (each sequential call is a network round trip); requireCatalog still decides.
  const [, target, effectivePageId] = await Promise.all([
    requireCatalog(db, scope.businessId, known.plan),
    // The revision fences writes to the requested branch, even while its content is linked.
    db.prepare(`SELECT pc.revision, pc.published_revision AS publishedRevision, pc.menu_times_json FROM page_catalogs pc
    JOIN business_pages bp ON bp.id = pc.page_id
    WHERE pc.page_id = ? AND bp.business_id = ? AND bp.deleted_at IS NULL`)
      .bind(scope.pageId, scope.businessId).first<{ revision: number; publishedRevision: number; menu_times_json: string | null }>(),
    known.ownCatalog ? scope.pageId : getEffectiveCatalogPageId(db, scope.businessId, scope.pageId),
  ]);
  if (!target) return null;
  const [rows, categories, mappings, timesRow] = await Promise.all([
    db.prepare("SELECT * FROM catalog_products WHERE page_id = ? ORDER BY position").bind(effectivePageId).all<ProductRow>(),
    db.prepare("SELECT * FROM catalog_categories WHERE page_id = ? ORDER BY position")
      .bind(effectivePageId).all<{ id: string; title_json: string; position: number; image_asset_id: string | null; times_json: string | null }>(),
    db.prepare(`SELECT product_id, category_id FROM catalog_product_categories
    WHERE page_id = ? ORDER BY position`).bind(effectivePageId).all<{ product_id: string; category_id: string }>(),
    effectivePageId === scope.pageId ? target : db.prepare("SELECT menu_times_json FROM page_catalogs WHERE page_id = ?").bind(effectivePageId).first<{ menu_times_json: string | null }>(),
  ]);
  const categoryIds = new Map<string, string[]>();
  for (const mapping of mappings.results ?? []) {
    categoryIds.set(mapping.product_id, [...(categoryIds.get(mapping.product_id) ?? []), mapping.category_id]);
  }
  return { pageId: scope.pageId, revision: target.revision, publishedRevision: target.publishedRevision, ...menuTimesOf(timesRow),
    categories: (categories.results ?? []).flatMap((category) => readable("category", category.id, () => {
      const title = parseLocalizedText(category.title_json);
      if (!category.id.trim() || !Number.isInteger(category.position) || category.position < 0 || !Object.keys(title).length) {
        throw new DomainError("invalid_catalog_record", 500);
      }
      return { id: category.id, title, position: category.position, ...(category.image_asset_id ? { imageAssetId: category.image_asset_id } : {}), ...timesOf(category) };
    })),
    products: (rows.results ?? []).flatMap((row) => readable("product", row.id, () => ({ ...mapProduct(row), categoryIds: categoryIds.get(row.id) ?? [] }))) };
}

/** One stored record that fails read validation is skipped and logged, so it cannot take the whole catalog down (the owner could never load it again). */
function readable<T>(kind: "product" | "category", id: string, read: () => T): T[] {
  try { return [read()]; }
  catch (error) {
    console.error(JSON.stringify({ code: "catalog_record_skipped", kind, id, reason: error instanceof DomainError ? error.code : error instanceof Error ? error.name : "unknown" }));
    return [];
  }
}

export async function getPublicCatalog(db: D1Database, scope: { businessId: string; pageId: string }): Promise<PublicCatalogProduct[] | null> {
  const catalog = await getPublishedCatalog(db, scope);
  return catalog?.products ?? null;
}

/** A catalog-level offer: one fixed price over the listed products, with optional page-language copy. */
export interface PublishedOffer {
  productIds: string[]; title?: string; description?: string; priceMinor: number;
  /** Arabic copy of the title and description; the Arabic page shows it, and the page's own text shows when it is empty. */
  titleAr?: string; descriptionAr?: string;
  priceMinorBefore?: number; imageAssetId?: string; stickerAssetId?: string;
  /** Published pages only: the file types of the offer's own photo and sticker (publication-media transformOfferMedia). */
  imageContentType?: "image/avif" | "image/webp"; stickerContentType?: "image/avif" | "image/webp";
  badge: "hot" | "new" | "limited" | "bestseller" | "discount" | "family" | "combo" | "sticker" | null; stickerText?: OfferStickerText; endsAtUtc: string;
  /** Tags and facts shown in the bundle window, and its option groups (the same shape as a product's). */
  details?: CatalogProductDetails; options?: unknown[];
  /** A new price on one item: the card is how customers notice it, and pressing it opens this item, not a bundle. */
  item?: string;
}

export interface PublishedCatalog {
  pageId: string; revision: number; categories: CatalogCategory[]; products: PublicCatalogProduct[];
  offers?: PublishedOffer[];
  /** Absent when nothing on the menu follows a time. */
  menuTimes?: MenuTime[];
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
    ...(published.offers ? { offers: published.offers } : {}), ...(published.menuTimes ? { menuTimes: published.menuTimes } : {}), tracking: published.tracking ?? { actions: [], productIds: [] } };
}

export async function getPublishedCatalog(db: D1Database, scope: { businessId: string; pageId: string },
  known: KnownCatalogFacts = {}): Promise<PublishedCatalog | null> {
  await requireCatalog(db, scope.businessId, known.plan);
  const effectivePageId = known.ownCatalog ? scope.pageId : await getEffectiveCatalogPageId(db, scope.businessId, scope.pageId);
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
    ...(published.offers ? { offers: published.offers } : {}), ...(published.menuTimes ? { menuTimes: published.menuTimes } : {}), tracking: published.tracking ?? { actions: [], productIds: [] } };
}

export async function publishCatalog(db: D1Database, input: {
  businessId: string; pageId: string; expectedRevision: number; actorId: string; publishedAt: string;
}): Promise<PublishedCatalog> {
  const snapshot = await prepareCatalogPublication(db, input);
  return activateCatalogPublication(db, input, snapshot);
}

export async function prepareCatalogPublication(db: D1Database, input: {
  businessId: string; pageId: string; expectedRevision: number; actorId: string; publishedAt: string;
}, known: KnownCatalogFacts = {}): Promise<PublishedCatalog> {
  const effectivePageId = known.ownCatalog ? input.pageId : await getEffectiveCatalogPageId(db, input.businessId, input.pageId);
  if (effectivePageId !== input.pageId) {
    const published = await prepareCatalogPublication(db, { ...input, pageId: effectivePageId }, known);
    return { ...published, pageId: input.pageId };
  }
  const plan = await requireCatalog(db, input.businessId, known.plan);
  // the draft and the published snapshot are read together; the draft's answer is still judged first
  const draftRead = getCatalog(db, input, { ...known, plan });
  const publishedRead = getPublishedCatalog(db, input, { ...known, plan });
  await Promise.allSettled([draftRead, publishedRead]);
  const draft = await draftRead;
  if (!draft) throw new DomainError("page_not_found", 404);
  if (draft.revision !== input.expectedRevision) throw new DomainError("revision_conflict", 409);
  const existing = await publishedRead;
  if (existing?.revision === input.expectedRevision) return existing;
  const snapshot = await catalogSnapshotFromDraft(db, draft, input);
  const encoded = JSON.stringify(snapshot);
  if (new TextEncoder().encode(encoded).byteLength > CATALOG_SNAPSHOT_MAX_BYTES) throw new DomainError("catalog_snapshot_too_large", 400);
  return { pageId: input.pageId, revision: input.expectedRevision, ...snapshot };
}

/** Public catalog shape built from a draft: visible products only (the editor preview may include hidden ones), with the page's tracking selection. */
// Publication hides categories without visible products; the editor preview keeps every category so an empty one can receive its first product.
async function catalogSnapshotFromDraft(db: D1Database, draft: Catalog, scope: { businessId: string; pageId: string },
  options: { keepUnusedCategories?: boolean; includeHidden?: boolean } = {}): Promise<Omit<PublishedCatalog, "pageId" | "revision">> {
  const visibleProducts = draft.products.filter((product) => product.visible);
  const shownProducts = options.includeHidden === true ? draft.products : visibleProducts;
  const usedCategoryIds = new Set(visibleProducts.flatMap((product) => product.categoryIds));
  const categoryKept = (id: string) => options.keepUnusedCategories === true || usedCategoryIds.has(id);
  // Kept in the snapshot shape for older readers; items are counted by the tap counter (Pro), not by a selection.
  const tracking = { actions: [] as string[], productIds: [] as string[] };
  const categories = draft.categories.filter((category) => categoryKept(category.id));
  const shape = {
    categories,
    products: shownProducts.map((product) => {
      const publicProduct: PublicCatalogProduct = {
        id: product.id, productCode: product.productCode, title: product.title,
        ...(product.description ? { description: product.description } : {}),
        ...(product.details ? { details: product.details } : {}),
        options: product.options, position: product.position, statusLabels: product.statusLabels,
        imageAssetId: product.imageAssetId, categoryIds: product.categoryIds.filter(categoryKept),
        ...(product.times ? { times: product.times } : {}),
      };
      if (product.priceVisible && product.priceMinor !== null) publicProduct.priceMinor = product.priceMinor;
      if (!product.visible) publicProduct.visible = false;
      return publicProduct;
    }),
  };
  // the editor's preview keeps a time nothing follows yet
  const times = options.includeHidden ? draft.menuTimes ? { menuTimes: draft.menuTimes } : {} : publishedMenuTimes({ ...draft, ...shape });
  return { ...shape, ...times, tracking };
}

/** Owner preview of the unpublished draft, in the published catalog shape. Read-only; never written to storage. */
export async function getDraftCatalogPreview(db: D1Database, scope: { businessId: string; pageId: string }): Promise<PublishedCatalog | null> {
  const [saved, page, effectivePageId] = await Promise.all([
    getCatalog(db, scope),
    pageLanguages(db, scope.businessId, scope.pageId).catch(() => null),
    getEffectiveCatalogPageId(db, scope.businessId, scope.pageId),
  ]);
  if (!saved) return null;
  const draft = saved.menuTimes && !(await getBusinessEntitlements(db, scope.businessId)).features.menuTimes ? withoutMenuTimes(saved) : saved;
  const pageLanguage = page?.language ?? "en";
  const snapshot = await catalogSnapshotFromDraft(db, draft, { businessId: scope.businessId, pageId: effectivePageId }, { keepUnusedCategories: true, includeHidden: true });
  const complete = (value: Partial<Record<"en" | "ar", string>> | undefined) => ({
    en: localizedText(value, "en", pageLanguage), ar: localizedText(value, "ar", pageLanguage),
  });
  return { pageId: scope.pageId, revision: draft.revision,
    categories: snapshot.categories.map((category) => ({ ...category, title: complete(category.title) })),
    products: snapshot.products.map((product) => ({ ...product, title: complete(product.title),
      ...(product.description ? { description: complete(product.description) } : {}) })),
    ...(snapshot.menuTimes ? { menuTimes: snapshot.menuTimes } : {}),
    ...(snapshot.tracking ? { tracking: snapshot.tracking } : {}) };
}

/** A draft preview in the shape publishing gives it: hidden products dropped, and categories left without a visible
 * product dropped with them (catalogSnapshotFromDraft without the editor's keepUnusedCategories / includeHidden). */
export function publishedShapeOfPreview<T extends PublishedCatalog>(catalog: T): T {
  const { menuTimes, ...rest } = catalog, products = catalog.products.filter((product) => product.visible !== false);
  const used = new Set(products.flatMap((product) => product.categoryIds)), categories = catalog.categories.filter((category) => used.has(category.id));
  const shape = { ...rest, categories, products: products.map((product) => ({ ...product, categoryIds: product.categoryIds.filter((id) => used.has(id)) })) };
  return { ...shape, ...publishedMenuTimes({ ...shape, ...(menuTimes ? { menuTimes } : {}) }) } as T;   // as publishing: only the times something follows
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
  const encoded = JSON.stringify({ categories: catalog.categories, products: catalog.products, ...(catalog.menuTimes ? { menuTimes: catalog.menuTimes } : {}),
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

export async function saveCatalog(db: D1Database, input: CatalogInput, requestedPageLanguage?: PageLanguageCode | { language: PageLanguageCode; stored: PageLanguageCode }): Promise<Catalog> {
  const languages = typeof requestedPageLanguage === "string" ? { language: requestedPageLanguage, stored: requestedPageLanguage }
    : requestedPageLanguage ?? await pageLanguages(db, input.businessId, input.pageId);
  const effectivePageId = await getEffectiveCatalogPageId(db, input.businessId, input.pageId);
  if (effectivePageId !== input.pageId) return saveCatalog(db, { ...input, pageId: effectivePageId }, languages);
  checkInPageLanguage((language) => validateCatalogInputForLanguage(input, language), languages);
  assertReadsBack(input.products);
  const entitlement = await requireCatalog(db, input.businessId);
  await validateCustomFieldValues(db, input.businessId, input.products);
  await validateImageOwnership(db, input.businessId, input.pageId, catalogImageIds(input), entitlement.maxPageImages);
  await assertCatalogIdsFree(db, input);
  const catalog = await db.prepare(`SELECT pc.revision, pc.menu_times_json FROM page_catalogs pc
    JOIN business_pages bp ON bp.id = pc.page_id
    WHERE pc.page_id = ? AND bp.business_id = ? AND bp.deleted_at IS NULL`)
    .bind(input.pageId, input.businessId).first<{ revision: number; menu_times_json: string | null }>();
  if (!catalog) throw new DomainError("page_not_found", 404);
  if (catalog.revision !== input.expectedRevision) throw new DomainError("revision_conflict", 409);
  await assertPlanMenuLimits(db, entitlement, input.pageId, input.products);
  const times = await menuTimesToSave(db, { ...input, categories: input.categories ?? [], planTier: entitlement.planTier }, catalog.menu_times_json);
  const nextRevision = input.expectedRevision + 1;
  // Race guard (runs before the DELETEs): a duplicate page_catalogs key rolls the batch back, but only when the save grows the
  // page's counted photos past its limit (the photos outside the catalog plus this menu's, against the count now). A page
  // already over its limit still saves what does not grow it.
  const imagesAfterSave = `(SELECT COUNT(*) FROM (
        SELECT media_asset_id FROM page_media_references WHERE page_id = ? AND reference_key NOT LIKE 'catalog:%' AND ${COUNTED_IMAGE_SQL}
        UNION SELECT value FROM json_each(?)))`;
  const imageIds = JSON.stringify(catalogImageIds(input));
  const statements = [
    db.prepare("UPDATE page_catalogs SET revision = ?, updated_at = ?, menu_times_json = ? WHERE page_id = ? AND revision = ?")
      .bind(nextRevision, input.updatedAt, times.menuTimes, input.pageId, input.expectedRevision),
    // D1 batches keep running after a conditional statement affects zero rows.
    // A duplicate key makes a failed CAS abort and roll back the whole batch.
    db.prepare(`INSERT INTO page_catalogs (page_id, revision, updated_at)
      SELECT page_id, revision, updated_at FROM page_catalogs WHERE page_id = ? AND changes() = 0`)
      .bind(input.pageId),
    ...(entitlement.maxPageImages === null ? [] : [db.prepare(`INSERT INTO page_catalogs (page_id, revision, updated_at)
      SELECT page_id, revision, updated_at FROM page_catalogs WHERE page_id = ? AND revision = ?
        AND ${imagesAfterSave} > ?
        AND ${imagesAfterSave} > (SELECT COUNT(DISTINCT media_asset_id) FROM page_media_references WHERE page_id = ? AND ${COUNTED_IMAGE_SQL})`)
      .bind(input.pageId, nextRevision, input.pageId, imageIds, entitlement.maxPageImages, input.pageId, imageIds, input.pageId)]),
    db.prepare("DELETE FROM catalog_products WHERE page_id = ? AND EXISTS (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)")
      .bind(input.pageId, input.pageId, nextRevision),
    db.prepare("DELETE FROM catalog_categories WHERE page_id = ? AND EXISTS (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)")
      .bind(input.pageId, input.pageId, nextRevision),
    db.prepare(`DELETE FROM page_media_references WHERE page_id = ? AND reference_key LIKE 'catalog:%'
      AND EXISTS (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)`)
      .bind(input.pageId, input.pageId, nextRevision),
    ...(input.categories ?? []).map((category, position) => db.prepare(`INSERT INTO catalog_categories (id, page_id, title_json, position, image_asset_id, times_json)
      SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)`)
      .bind(category.id, input.pageId, JSON.stringify(category.title), position, category.imageAssetId ?? null, times.category(category.id), input.pageId, nextRevision)),
    ...input.products.map((product, position) => db.prepare(`INSERT INTO catalog_products
      (id, page_id, product_code, title_json, description_json, details_json, options_json, price_minor, visible, price_visible, position, status_labels_json, image_asset_id, custom_fields_json, times_json)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS
      (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)`)
      .bind(product.id, input.pageId, product.productCode, JSON.stringify(product.title), JSON.stringify(product.description ?? {}), JSON.stringify(product.details ?? {}), JSON.stringify(product.options),
        product.priceMinor, Number(product.visible), Number(product.priceVisible), position,
        JSON.stringify(product.statusLabels ?? {}), product.imageAssetId ?? null, JSON.stringify(product.customFields ?? {}), times.product(product.id),
        input.pageId, nextRevision)),
    ...input.products.flatMap((product) => (product.categoryIds ?? []).map((categoryId, position) => db.prepare(`INSERT INTO catalog_product_categories
      (product_id, category_id, page_id, position) SELECT ?, ?, ?, ? WHERE EXISTS
      (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)`)
      .bind(product.id, categoryId, input.pageId, position, input.pageId, nextRevision))),
    ...input.products.flatMap((product) => productImageIds(product).map((imageAssetId) => db.prepare(`INSERT INTO page_media_references
        (page_id, media_asset_id, reference_key, created_at) SELECT ?, ?, ?, ? WHERE EXISTS
        (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)`)
        .bind(input.pageId, imageAssetId, `catalog:${product.id}`, input.updatedAt, input.pageId, nextRevision))),
    // a category photo is kept and counted like a product photo; one a product also uses counts once (COUNT DISTINCT)
    ...(input.categories ?? []).flatMap((category) => category.imageAssetId ? [db.prepare(`INSERT INTO page_media_references
        (page_id, media_asset_id, reference_key, created_at) SELECT ?, ?, ?, ? WHERE EXISTS
        (SELECT 1 FROM page_catalogs WHERE page_id = ? AND revision = ?)`)
        .bind(input.pageId, category.imageAssetId, `catalog:category:${category.id}`, input.updatedAt, input.pageId, nextRevision)] : []),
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

/** Whatever the batch is about to store must pass the read mapper, so a saved menu can never become unreadable. Runs before any write. */
function assertReadsBack(products: CatalogProductInput[]): void {
  products.forEach((product, position) => mapProduct({ id: product.id, product_code: product.productCode, title_json: JSON.stringify(product.title),
    description_json: JSON.stringify(product.description ?? {}), details_json: JSON.stringify(product.details ?? {}), options_json: JSON.stringify(product.options),
    price_minor: product.priceMinor, visible: Number(product.visible), price_visible: Number(product.priceVisible), position,
    status_labels_json: JSON.stringify(product.statusLabels ?? {}), image_asset_id: product.imageAssetId ?? null, custom_fields_json: JSON.stringify(product.customFields ?? {}) }));
}

function mapProduct(row: ProductRow): CatalogProduct {
  const title = parseLocalizedText(row.title_json);
  const description = parseLocalizedText(row.description_json, CATALOG_DESCRIPTION_MAX_LENGTH);
  const details: unknown = JSON.parse(row.details_json ?? "{}");
  const statusLabels = parseLocalizedText(row.status_labels_json, CATALOG_STATUS_LABEL_MAX_LENGTH);
  const options: unknown = JSON.parse(row.options_json);
  if (!row.id.trim() || !row.product_code.trim() || !Array.isArray(options) || !Number.isInteger(row.position) || row.position < 0 ||
      (row.price_minor !== null && (!Number.isSafeInteger(row.price_minor) || row.price_minor < 0))) {
    throw new DomainError("invalid_catalog_record", 500);
  }
  validateLocalizedRecord(title);
  if (!details || typeof details !== "object" || Array.isArray(details)) throw new DomainError("invalid_catalog_record", 500);
  if (Object.keys(statusLabels).length > 2) {
    throw new DomainError("invalid_catalog_record", 500);
  }
  validateStoredOptions(options);
  return { id: row.id, productCode: row.product_code, title, ...(Object.keys(description).length ? { description } : {}), ...(Object.keys(details).length ? { details: details as NonNullable<CatalogProductInput["details"]> } : {}),
    options, priceMinor: row.price_minor, visible: row.visible === 1,
    priceVisible: row.price_visible === 1, position: row.position,
    statusLabels, imageAssetId: row.image_asset_id, categoryIds: [], customFields: parseCustomFieldValues(row.custom_fields_json), ...timesOf(row) };
}

async function validateImageOwnership(
  db: D1Database, businessId: string, pageId: string, ids: string[], maxPageImages: number | null,
): Promise<void> {
  if (ids.length) {
    // the ids as one JSON value: D1 takes 100 values per statement, and a menu can have more photos (job 7: 99 photos failed)
    const rows = await db.prepare(`SELECT id FROM media_assets WHERE page_id = ? AND business_id = ? AND privacy = 'private'
      AND media_role IN ('original','draft') AND deleted_at IS NULL AND id IN (SELECT value FROM json_each(?))`)
      .bind(pageId, businessId, JSON.stringify(ids)).all<{ id: string }>();
    if ((rows.results ?? []).length !== ids.length) throw new DomainError("invalid_catalog_media", 400);
  }
  // the page's other counted photos (logo and cover do not count, as in every other limit check)
  const existing = await db.prepare(`SELECT DISTINCT media_asset_id FROM page_media_references
    WHERE page_id = ? AND reference_key NOT LIKE 'catalog:%' AND ${COUNTED_IMAGE_SQL}`).bind(pageId).all<{ media_asset_id: string }>();
  const unique = new Set((existing.results ?? []).map((row) => row.media_asset_id));
  for (const id of ids) unique.add(id);
  await assertImageLimit(db, pageId, unique.size, maxPageImages);
}

/** Item and category ids are table-wide primary keys, so an id another page's menu holds would fail the save batch with a
 *  constraint error (a 500). The owner app makes random UUIDs; any other client gets this 409 instead. */
async function assertCatalogIdsFree(db: D1Database, input: CatalogInput): Promise<void> {
  const taken = await db.prepare(`SELECT 1 FROM catalog_products WHERE page_id <> ? AND id IN (SELECT value FROM json_each(?))
    UNION ALL SELECT 1 FROM catalog_categories WHERE page_id <> ? AND id IN (SELECT value FROM json_each(?)) LIMIT 1`)
    .bind(input.pageId, JSON.stringify(input.products.map((product) => product.id)),
      input.pageId, JSON.stringify((input.categories ?? []).map((category) => category.id))).first();
  if (taken) throw new DomainError("catalog_id_taken", 409);
}

async function requireCatalog(db: D1Database, businessId: string, known?: PlanEntitlements) {
  const entitlements = known ?? await getBusinessEntitlements(db, businessId);
  if (!entitlements.catalog) throw new DomainError("catalog_not_entitled", 403);
  return entitlements;
}
