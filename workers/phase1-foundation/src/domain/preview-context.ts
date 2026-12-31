// Owns reading what the owner preview needs beside the draft's content (domain/preview-page.ts PreviewContext) from D1, in one round of
// reads side by side: the page, brand, palette, Wi-Fi form, loyalty program, live offers and draft catalog (with item-window files, sold out
// and the offers applied), and the photo facts. `mediaIds` limits the photo facts to those ids (the Worker's own preview: the draft's photos);
// without it they cover every photo the page may show (the owner app's in-browser preview, which draws drafts the Worker has not seen yet).
// Excludes drawing the page (preview-page.ts) and access checks (the routes).
import type { D1Database } from "@cloudflare/workers-types";
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import { catalogImageIds, getDraftCatalogPreview, publishedShapeOfPreview } from "./catalog";
import { withSoldOut } from "./catalog-sold-out";
import { getProgram } from "./loyalty";
import { pageLoyalty } from "./loyalty-page-line";
import { resolvePaletteColors } from "./palettes";
import type { PreviewContext } from "./preview-page";
import { previewCatalogEnabled } from "./preview-page";
import { attachPreviewWindows, offerMediaIds, previewCatalogMedia, previewMediaInfo } from "./publication-media";
import { applyOfferEffectsToCatalog, liveOffersOf, loadLiveOfferEffects } from "./schedule-effects";
import { siteTemplate } from "./site-templates";
import { getBusinessBrandSettings } from "./staff-brand";

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settle = <T>(promise: Promise<T>): Promise<Settled<T>> => promise.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
function unwrap<T>(result: Settled<T>): T {
  if (!result.ok) throw result.error;
  return result.value;
}

export type PreviewSource = { context: PreviewContext; content: Partial<BusinessProfileViewModel> & { orderModes?: unknown } };

/** The page's preview context and stored draft content, or null for a page that does not exist (or is removed or archived). A failed read
 *  throws, as the preview route always did after the page was found. `customer`: the catalog in its published shape. */
export async function loadPreviewSource(db: D1Database, scope: { businessId: string; pageId: string; basePath: string },
  options: { customer: boolean; mediaIds?: (content: unknown) => string[] }): Promise<PreviewSource | null> {
  const { businessId, pageId } = scope;
  // The reads below do not depend on each other, so they go to D1 together: each sequential D1 call is one network round trip.
  const catalogRead = settle(getDraftCatalogPreview(db, { businessId, pageId }));
  const [row, brandRead, wifiRead, programRead, offerEffectsRead] = await Promise.all([
    db.prepare(`SELECT p.id,p.template_id,p.business_id,p.business_type_preset_id,p.language,p.timezone,b.plan_tier,b.plan_pro,s.content_json
    FROM business_pages p JOIN businesses b ON b.id=p.business_id JOIN page_sections s ON s.page_id=p.id AND s.section_kind='profile-view'
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL AND p.archived_at IS NULL`)
      .bind(pageId, businessId).first<{ id: string; template_id: string; business_id: string; business_type_preset_id: string | null; language: string; timezone: string | null; plan_tier: string | null; plan_pro: number; content_json: string }>(),
    settle(getBusinessBrandSettings(db, businessId)),
    settle(db.prepare(`SELECT f.enabled,f.fields_json,a.assigned FROM wifi_forms f
        LEFT JOIN page_feature_assignments a ON a.page_id=f.page_id AND a.feature_id='wifi_leads' WHERE f.page_id=?`)
      .bind(pageId).first<{ enabled: number; fields_json: string; assigned: number | null }>()),
    settle(getProgram(db, businessId)),
    settle(loadLiveOfferEffects(db, pageId)),
  ]);
  if (!row) return null;
  const content = JSON.parse(row.content_json) as PreviewSource["content"];
  const brand = unwrap(brandRead);
  const catalogEnabled = previewCatalogEnabled(row.plan_tier);
  const draftCatalogRead = await catalogRead;
  const wifiForm = unwrap(wifiRead);
  const wifiFields = wifiForm?.enabled === 1 && wifiForm.assigned === 1 ? JSON.parse(wifiForm.fields_json) as PreviewContext["wifiFields"] : [];
  const draftCatalog = catalogEnabled ? unwrap(draftCatalogRead) : null;
  const previewCatalog = draftCatalog ? await attachPreviewWindows(db, businessId, draftCatalog) : null;
  const catalog = previewCatalog ? await withSoldOut(db, pageId, options.customer ? publishedShapeOfPreview(previewCatalog) : previewCatalog) : null;
  const effects = unwrap(offerEffectsRead);
  const mediaBasePath = `${scope.basePath}/preview/media`;
  const [classicPalette, media, catalogMedia] = await Promise.all([
    siteTemplate(brand.siteTemplateId).id === "classic" ? resolvePaletteColors(db, brand.paletteId).then(({ primary, secondary }) => ({ primary, secondary })) : Promise.resolve(null),
    // the brand's logo and cover stand in the draft's place on the page (applyBusinessBrandSettings), so their facts are read too
    options.mediaIds ? previewMediaInfo(db, businessId, [...new Set([...options.mediaIds(content), ...[brand.logoAssetId, brand.coverAssetId].filter((id): id is string => Boolean(id))])]) : pagePhotoIds(db, businessId, pageId).then((ids) => previewMediaInfo(db, businessId, ids)),
    catalog ? previewCatalogMedia(db, businessId, [...catalogImageIds(catalog), ...offerMediaIds(effects)], mediaBasePath) : Promise.resolve(undefined),
  ]);
  return {
    content,
    context: {
      pageId, templateId: row.template_id, language: row.language, timeZone: row.timezone, planTier: row.plan_tier, planPro: row.plan_pro === 1, presetId: row.business_type_preset_id,
      brand: { paletteId: brand.paletteId, logoAssetId: brand.logoAssetId, coverAssetId: brand.coverAssetId, siteTemplateId: brand.siteTemplateId },
      classicPalette, wifiFields, loyalty: pageLoyalty(unwrap(programRead)), catalogEnabled, catalog,
      ...(catalog ? { liveOffers: liveOffersOf(applyOfferEffectsToCatalog(catalog, effects)) } : {}),
      ...(catalogMedia ? { catalogMedia } : {}),
      media, basePath: scope.basePath,
    },
  };
}

/** The ids of the page's own private photos and the brand's logo and cover (the photos a draft may show), newest first, at most 500. */
async function pagePhotoIds(db: D1Database, businessId: string, pageId: string): Promise<string[]> {
  const rows = await db.prepare(`SELECT id FROM media_assets WHERE business_id = ? AND privacy = 'private' AND media_role IN ('original','draft') AND deleted_at IS NULL
      AND (page_id = ? OR id IN (SELECT logo_media_asset_id FROM business_brand_settings WHERE business_id = ?)
        OR id IN (SELECT cover_media_asset_id FROM business_brand_settings WHERE business_id = ?)) ORDER BY created_at DESC LIMIT 500`)
    .bind(businessId, pageId, businessId, businessId).all<{ id: string }>();
  return (rows.results ?? []).map((row) => row.id);
}
