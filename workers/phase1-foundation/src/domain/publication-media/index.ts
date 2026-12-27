// Owns private-source media collection and the renderer-safe transformations used by publication.
import type { D1Database } from "@cloudflare/workers-types";
import type { BusinessProfileViewModel } from "../../profile-ui/profile-view-model";
import type { getCatalogSnapshotByRevision, PublishedCatalog } from "../catalog";
import type { BusinessBrandSettings } from "../staff-brand";
import { DomainError } from "../errors";
import { applyMediaInfo, type PreviewMediaInfo } from "./media-info";

export { applyMediaInfo, type PreviewMediaInfo };

export interface PublicationMediaRow {
  id: string;
  business_id: string;
  page_id: string;
  object_key: string;
  byte_length: number;
  sha256: string;
  /** AVIF or WebP; image/jpeg only for a cover's or logo's share copy (media_asset_share_images). */
  content_type: "image/avif" | "image/webp" | "image/jpeg";
  width: number | null;
  height: number | null;
  publicId: string;
  /** The photo's companion file (media_asset_renditions): a product's item-window file or a logo's logo-view file. */
  companionAssetId?: string | null;
  /** The photo's blurred preview data URI (media_assets.preview); null for older photos. */
  preview?: string | null;
  /** The JPEG share copy of a cover or logo (media_asset_share_images), for the page's link preview; null when none. */
  shareAssetId?: string | null;
}

export async function loadPublicationMedia(
  db: D1Database,
  pageId: string,
  businessId: string,
  brandAssetIds: string[],
  /** Photos the live content uses that the draft may have dropped (a republish of the live version, job 7 item 2). */
  liveAssetIds: string[] = [],
): Promise<PublicationMediaRow[]> {
  const live = JSON.stringify(liveAssetIds);
  const companion = "(SELECT rendition_asset_id FROM media_asset_renditions WHERE media_asset_id=m.id) AS companionAssetId";
  const share = "(SELECT share_asset_id FROM media_asset_share_images WHERE media_asset_id=m.id) AS shareAssetId";
  const sources = "SELECT media_asset_id FROM page_media_references WHERE page_id = ? UNION SELECT ? UNION SELECT ? UNION SELECT value FROM json_each(?)";
  const result = await db.prepare(`SELECT DISTINCT m.id, m.business_id, m.page_id, m.object_key, m.content_type, m.byte_length, m.sha256, m.width, m.height, m.preview,
      ${companion}, ${share} FROM page_media_references r
    JOIN media_assets m ON m.id = r.media_asset_id AND m.page_id = r.page_id
    WHERE r.page_id = ? AND m.privacy = 'private' AND m.media_role IN ('original','draft') AND m.deleted_at IS NULL
    UNION
    SELECT m.id, m.business_id, m.page_id, m.object_key, m.content_type, m.byte_length, m.sha256, m.width, m.height, m.preview,
      ${companion}, ${share} FROM media_assets m
    WHERE (m.id IN (?, ?) OR (m.page_id = ? AND m.id IN (SELECT value FROM json_each(?)))) AND m.business_id = ? AND m.privacy = 'private'
      AND m.media_role IN ('original','draft') AND m.deleted_at IS NULL
    UNION
    SELECT m.id, m.business_id, m.page_id, m.object_key, m.content_type, m.byte_length, m.sha256, m.width, m.height, m.preview, NULL AS companionAssetId, NULL AS shareAssetId
    FROM media_assets m JOIN media_asset_renditions r ON r.rendition_asset_id=m.id
    WHERE r.media_asset_id IN (${sources})
      AND m.business_id = ? AND m.privacy='private' AND m.media_role IN ('original','draft') AND m.deleted_at IS NULL
    UNION
    SELECT m.id, m.business_id, m.page_id, m.object_key, m.content_type, m.byte_length, m.sha256, m.width, m.height, NULL AS preview, NULL AS companionAssetId, NULL AS shareAssetId
    FROM media_assets m JOIN media_asset_share_images s ON s.share_asset_id=m.id
    WHERE s.media_asset_id IN (${sources})
      AND m.business_id = ? AND m.privacy='private' AND m.media_role IN ('original','draft') AND m.deleted_at IS NULL
    ORDER BY id`)
    .bind(pageId, brandAssetIds[0] ?? null, brandAssetIds[1] ?? null, pageId, live, businessId,
      pageId, brandAssetIds[0] ?? null, brandAssetIds[1] ?? null, live, businessId,
      pageId, brandAssetIds[0] ?? null, brandAssetIds[1] ?? null, live, businessId).all<Omit<PublicationMediaRow, "publicId">>();
  if (brandAssetIds.some((id) => !(result.results ?? []).some((asset) => asset.id === id))) {
    throw new DomainError("publication_media_reference_missing", 409);
  }
  return (result.results ?? []).map((asset) => ({
    ...asset,
    publicId: `media_${encodeURIComponent(asset.id)}_${asset.sha256}`,
  }));
}

/** A live bundle offer's own photo and custom sticker (bundleOffer in schedule-effects.ts). They are stored on the offer
 * schedule, not as page media references, so publication and the owner preview collect them from the offer effects. */
export function offerMediaIds(effects: ReadonlyArray<{ kind: string; payload: unknown }>): string[] {
  const ids = new Set<string>();
  for (const effect of effects) {
    if (effect.kind !== "offer" || !effect.payload || typeof effect.payload !== "object" || Array.isArray(effect.payload)) continue;
    for (const key of ["imageAssetId", "stickerAssetId"] as const) {
      const id = (effect.payload as Record<string, unknown>)[key];
      if (typeof id === "string" && id.trim()) ids.add(id.trim());
    }
  }
  return [...ids];
}

/** The private source files of those offer photos on this page; a deleted or foreign id is left out (the card then
 * shows its first product's photo, and a sticker offer its sticker text). */
export async function loadOfferPublicationMedia(db: D1Database, pageId: string, businessId: string, ids: string[]): Promise<PublicationMediaRow[]> {
  if (!ids.length) return [];
  const result = await db.prepare(`SELECT id, business_id, page_id, object_key, content_type, byte_length, sha256, width, height, preview,
      NULL AS companionAssetId, NULL AS shareAssetId FROM media_assets
    WHERE id IN (${ids.map(() => "?").join(",")}) AND business_id = ? AND page_id = ? AND privacy = 'private'
      AND media_role IN ('original','draft') AND deleted_at IS NULL ORDER BY id`)
    .bind(...ids, businessId, pageId).all<Omit<PublicationMediaRow, "publicId">>();
  return (result.results ?? []).map((asset) => ({ ...asset, publicId: `media_${encodeURIComponent(asset.id)}_${asset.sha256}` }));
}

/** Adds the live offers' photo and sticker files that the page's own media does not already hold (publishPage). */
export async function addOfferPublicationMedia(db: D1Database, scope: { pageId: string; businessId: string },
  effects: ReadonlyArray<{ kind: string; payload: unknown }>, media: PublicationMediaRow[], bySourceId: Map<string, PublicationMediaRow>): Promise<void> {
  const ids = offerMediaIds(effects).filter((id) => !bySourceId.has(id));
  for (const asset of await loadOfferPublicationMedia(db, scope.pageId, scope.businessId, ids)) {
    media.push(asset);
    bySourceId.set(asset.id, asset);
  }
}

/** Live bundle offers with their photo and sticker ids swapped for the published files (and their types, for the file
 * extension); an id with no published file is dropped. */
export function transformOfferMedia(catalog: PublishedCatalog, assets: ReadonlyMap<string, PublicationMediaRow>): PublishedCatalog {
  if (!catalog.offers?.length) return catalog;
  const photo = (id: string | undefined) => {
    const asset = id ? assets.get(id) : undefined;
    return asset && asset.content_type !== "image/jpeg" ? { id: asset.publicId, type: asset.content_type } : undefined;
  };
  return { ...catalog, offers: catalog.offers.map((source) => {
    const image = photo(source.imageAssetId);
    const sticker = photo(source.stickerAssetId);
    const offer = { ...source };
    delete offer.imageAssetId; delete offer.stickerAssetId; delete offer.imageContentType; delete offer.stickerContentType;
    return { ...offer, ...(image ? { imageAssetId: image.id, imageContentType: image.type } : {}),
      ...(sticker ? { stickerAssetId: sticker.id, stickerContentType: sticker.type } : {}) };
  }) };
}

export function applyBusinessBrandSettings(
  profile: BusinessProfileViewModel,
  brand: Pick<BusinessBrandSettings, "paletteId" | "logoAssetId" | "coverAssetId">,
): BusinessProfileViewModel {
  return {
    ...profile,
    paletteId: brand.paletteId,
    ...(brand.logoAssetId ? { logo: { ...profile.logo, mediaAssetId: brand.logoAssetId } } : {}),
    ...(brand.coverAssetId ? { cover: { ...profile.cover, mediaAssetId: brand.coverAssetId } } : {}),
  };
}

export function transformProfileMedia(
  profile: BusinessProfileViewModel,
  assets: ReadonlyMap<string, PublicationMediaRow>,
): BusinessProfileViewModel {
  function mapValue(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(mapValue);
    if (!value || typeof value !== "object") return value;
    const record = value as Record<string, unknown>;
    if (typeof record.mediaAssetId === "string") {
      const asset = assets.get(record.mediaAssetId);
      if (!asset) throw new DomainError("publication_media_reference_missing", 409);
      const large = asset.companionAssetId ? assets.get(asset.companionAssetId) : undefined;
      const share = asset.shareAssetId ? assets.get(asset.shareAssetId) : undefined;
      return { ...(Object.fromEntries(Object.entries(record).map(([key, child]) => [key, mapValue(child)]))), mediaAssetId: asset.publicId, mediaContentType: asset.content_type,
        ...(asset.preview ? { preview: asset.preview } : {}),
        ...(large ? { mediaLargeAssetId: large.publicId, mediaLargeContentType: large.content_type } : {}),
        ...(share ? { mediaShareAssetId: share.publicId } : {}) };
    }
    return Object.fromEntries(Object.entries(record).map(([key, child]) => [key, mapValue(child)]));
  }
  return { ...(mapValue(profile) as BusinessProfileViewModel), mediaBasePath: "/media" };
}

/** Content type of the business's private draft or original media assets, keyed by asset id. */
export async function mediaContentTypes(db: D1Database, businessId: string, ids: string[]): Promise<Map<string, "image/avif" | "image/webp">> {
  if (!ids.length) return new Map();
  // The ids travel as one value: a menu can have more photos than the 100 values D1 takes in one query.
  const rows = await db.prepare(`SELECT id, content_type FROM media_assets WHERE business_id = ? AND id IN (SELECT value FROM json_each(?))
    AND privacy = 'private' AND media_role IN ('original','draft') AND deleted_at IS NULL`)
    .bind(businessId, JSON.stringify(ids)).all<{ id: string; content_type: "image/avif" | "image/webp" }>();
  return new Map((rows.results ?? []).map((row) => [row.id, row.content_type]));
}

/** Draft catalog photos for the owner preview: asset id to <basePath>/<id>.<avif|webp>, since drafts are not published under /media yet. */
export async function previewCatalogMedia(db: D1Database, businessId: string, imageAssetIds: Array<string | null>, basePath: string): Promise<Record<string, string>> {
  const types = await mediaContentTypes(db, businessId, [...new Set(imageAssetIds.filter((id): id is string => Boolean(id)))]);
  return Object.fromEntries([...types].map(([id, type]) => [id, `${basePath}/${encodeURIComponent(id)}.${type === "image/webp" ? "webp" : "avif"}`]));
}

/** The owner preview's draft catalog with each product photo's item-window file attached, as publication attaches it. */
export async function attachPreviewWindows<T extends { products: Array<{ imageAssetId: string | null }> }>(db: D1Database, businessId: string, catalog: T): Promise<T> {
  const ids = [...new Set(catalog.products.flatMap((product) => product.imageAssetId ? [product.imageAssetId] : []))];
  if (!ids.length) return catalog;
  const rows = await db.prepare(`SELECT r.media_asset_id AS cardId, m.id AS windowId, m.content_type AS contentType FROM media_asset_renditions r
    JOIN media_assets m ON m.id = r.rendition_asset_id WHERE r.role = 'item-window' AND m.business_id = ? AND m.deleted_at IS NULL
      AND r.media_asset_id IN (${ids.map(() => "?").join(",")})`)
    .bind(businessId, ...ids).all<{ cardId: string; windowId: string; contentType: "image/avif" | "image/webp" }>();
  const windows = new Map((rows.results ?? []).map((row) => [row.cardId, row]));
  const previews = await mediaPreviews(db, businessId, ids);
  return { ...catalog, products: catalog.products.map((product) => {
    const window = product.imageAssetId ? windows.get(product.imageAssetId) : undefined;
    const preview = product.imageAssetId ? previews.get(product.imageAssetId) : undefined;
    return window || preview ? { ...product, ...(window ? { imageWindowAssetId: window.windowId, imageWindowContentType: window.contentType } : {}), ...(preview ? { imagePreview: preview } : {}) } : product;
  }) };
}

/** The blurred preview of each of the business's photos among the ids that has one, keyed by asset id. */
export async function mediaPreviews(db: D1Database, businessId: string, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows = await db.prepare(`SELECT id, preview FROM media_assets WHERE business_id = ? AND preview IS NOT NULL AND id IN (${ids.map(() => "?").join(",")})
    AND privacy = 'private' AND media_role IN ('original','draft') AND deleted_at IS NULL`)
    .bind(businessId, ...ids).all<{ id: string; preview: string }>();
  return new Map((rows.results ?? []).map((row) => [row.id, row.preview]));
}

/** The logo-view file of each logo among the ids, for the owner preview's enlarged logo (publication links it the same way). */
async function logoViewFiles(db: D1Database, businessId: string, ids: string[]): Promise<Map<string, { id: string; contentType: "image/avif" | "image/webp" }>> {
  const rows = await db.prepare(`SELECT r.media_asset_id AS logoId, m.id, m.content_type AS contentType FROM media_asset_renditions r
    JOIN media_assets m ON m.id = r.rendition_asset_id WHERE r.role = 'logo-view' AND m.business_id = ? AND m.deleted_at IS NULL
      AND r.media_asset_id IN (${ids.map(() => "?").join(",")})`)
    .bind(businessId, ...ids).all<{ logoId: string; id: string; contentType: "image/avif" | "image/webp" }>();
  return new Map((rows.results ?? []).map((row) => [row.logoId, { id: row.id, contentType: row.contentType }]));
}

/** The preview facts of the business's private photos among `ids` (all of them on the page when `ids` is null, with the brand's logo and cover). */
export async function previewMediaInfo(db: D1Database, businessId: string, ids: string[]): Promise<Record<string, PreviewMediaInfo>> {
  if (!ids.length) return {};
  const types = await mediaContentTypes(db, businessId, ids);
  const larges = await logoViewFiles(db, businessId, ids);
  const previews = await mediaPreviews(db, businessId, ids);
  return Object.fromEntries([...types].map(([id, type]) => {
    const large = larges.get(id);
    const preview = previews.get(id);
    return [id, { type, ...(preview !== undefined ? { preview } : {}), ...(large ? { large: { id: large.id, type: large.contentType } } : {}) }];
  }));
}

export async function applyMediaContentTypes(
  db: D1Database, profile: BusinessProfileViewModel, businessId: string,
): Promise<BusinessProfileViewModel> {
  const ids = [...new Set(collectMediaIds(profile))];
  if (!ids.length) return profile;
  return applyMediaInfo(profile, await previewMediaInfo(db, businessId, ids));
}

export function transformCatalogMedia(
  catalog: NonNullable<Awaited<ReturnType<typeof getCatalogSnapshotByRevision>>>,
  assets: ReadonlyMap<string, PublicationMediaRow>,
): typeof catalog {
  return {
    ...catalog,
    // a category chip's own photo gets its public id and type; a photo that is not published is left off (the chip then
    // uses a product photo), never failing the page
    categories: catalog.categories.map((source) => {
      const asset = source.imageAssetId ? assets.get(source.imageAssetId) : undefined;
      const category = { ...source };
      delete category.imageAssetId; delete category.imageContentType;
      return asset ? { ...category, imageAssetId: asset.publicId, imageContentType: asset.content_type as "image/avif" | "image/webp" } : category;
    }),
    products: catalog.products.map((withChoices) => {
      const product = { ...withChoices, options: transformChoicePhotos(withChoices.options, assets), ...(withChoices.details?.photos ? { details: transformMorePhotos(withChoices.details, assets) } : {}) };
      if (!product.imageAssetId) return product;
      const asset = assets.get(product.imageAssetId);
      if (!asset) throw new DomainError("publication_catalog_media_missing", 409);
      const window = asset.companionAssetId ? assets.get(asset.companionAssetId) : undefined;
      return { ...product, imageAssetId: asset.publicId, imageContentType: asset.content_type as "image/avif" | "image/webp",
        ...(asset.preview ? { imagePreview: asset.preview } : {}),
        ...(window ? { imageWindowAssetId: window.publicId, imageWindowContentType: window.content_type as "image/avif" | "image/webp" } : {}) };
    }),
  };
}

/** An item's more photos (details.photos) get their public ids and types, the larger item-window file when there is one (the window shows them); one that is not published is left off. */
function transformMorePhotos<T extends { photos?: Array<{ imageAssetId: string }> }>(details: T, assets: ReadonlyMap<string, PublicationMediaRow>): T {
  const photos = (details.photos ?? []).flatMap((photo) => {
    const card = assets.get(photo.imageAssetId);
    const asset = (card?.companionAssetId ? assets.get(card.companionAssetId) : undefined) ?? card;
    return asset ? [{ imageAssetId: asset.publicId, imageContentType: asset.content_type as "image/avif" | "image/webp" }] : [];
  });
  const rest = { ...details };
  delete rest.photos;
  return photos.length ? { ...rest, photos } : rest;
}

/** A choice's own photo gets its public id and type; a photo that is not published is left off the choice, never failing the page. */
function transformChoicePhotos(options: unknown[], assets: ReadonlyMap<string, PublicationMediaRow>): unknown[] {
  return options.map((group) => {
    const values = group && typeof group === "object" ? (group as { values?: unknown }).values : undefined;
    if (!Array.isArray(values) || !values.some((value) => value && typeof value === "object" && "imageAssetId" in value)) return group;
    return { ...(group as object), values: values.map((value) => {
      if (!value || typeof value !== "object" || !("imageAssetId" in value)) return value;
      const { imageAssetId, ...rest } = value as { imageAssetId?: unknown };
      // the window shows it, so its larger item-window file is used when it has one, as for the product's own photo
      const card = typeof imageAssetId === "string" ? assets.get(imageAssetId) : undefined;
      const asset = (card?.companionAssetId ? assets.get(card.companionAssetId) : undefined) ?? card;
      return asset ? { ...rest, imageAssetId: asset.publicId, imageContentType: asset.content_type } : rest;
    }) };
  });
}

export function collectMediaIds(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(collectMediaIds);
  if (!value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  const found = typeof record.mediaAssetId === "string" ? [record.mediaAssetId] : [];
  return [...found, ...Object.values(record).flatMap(collectMediaIds)];
}
