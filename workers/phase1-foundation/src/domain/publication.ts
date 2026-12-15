import { operatingPageCondition } from "./operating-pages";
import type { D1Database, Fetcher, R2Bucket } from "@cloudflare/workers-types";
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import { getProfileTemplate } from "../profile-templates";
import { DomainError } from "./errors";
import { readIdempotentResult, requestDigest, verifyR2Object } from "./operations";
import { sha256Hex } from "./digests";
import { getCatalogSnapshotByRevision } from "./catalog";
import { applySoldOut, loadSoldOut } from "./catalog-sold-out";
import { derivativeObjectKey, publicDerivativeStatements, writeAndVerify, writePublicDerivatives } from "./publication-media/derivatives";
import { applyScheduleEffectsToSnapshot, liveOffersOf, type ScheduleSnapshotEffect } from "./schedule-effects";
import { getEntitlements, tierHasFeature } from "./entitlements";
import { getProgram } from "./loyalty";
import { pageLoyalty } from "./loyalty-page-line";
import { analyticsActionsFor } from "./profile-tracking";
import { getBusinessBrandSettings } from "./staff-brand";
import { validatePublishableProfile } from "./profile-validation";
import { withProfileDraftDefaults } from "../profile-ui/profile-draft-defaults";
import { resolveProfilePresentation } from "./profile-presentation";
import { resolveQuickActionsPerRow } from "./profile-quick-actions";
import { assetsSource, fingerprintSitePage, storeSiteAssets } from "./publication-site-assets";
import { mediaFileExtension, queueStaticPageStatement, refreshStaticPage, staticLanguagePageKey, staticPageKey, storeSharedStaticFiles, type StaticHostEnvironment } from "./public-static-host";
import { publicProfileUrlForSlug } from "./public-page-url";
import { languageSwitchOn, otherLanguage, translatedProfile, withoutTranslations, type PageLanguage } from "./profile-translations";
import {
  addOfferPublicationMedia, applyBusinessBrandSettings, collectMediaIds, loadPublicationMedia, transformCatalogMedia,
  transformOfferMedia, transformProfileMedia,
  type PublicationMediaRow,
} from "./publication-media";

interface PublicationEnvironment extends StaticHostEnvironment {
  DB: D1Database;
  PUBLIC_OUTPUT: R2Bucket;
  PRIVATE_MEDIA: R2Bucket;
  /** The deployed site files; publication reads them to give the page content-hashed CSS, JS and font names. */
  ASSETS?: Fetcher;
}

export interface PublishPageInput {
  actorId: string;
  businessId: string;
  pageId: string;
  expectedDraftRevision: number;
  operationId: string;
  idempotencyKey: string;
  scheduledTransition?: { workId: string; scheduleId: string; generation: number; transition: "start" | "end" };
  /**
   * "live": publish the page's content as it is live now (page_sections.published_content_json), not the owner's draft.
   * For every publish the owner did not ask for (a tier change, sold out today, a schedule's start, end or cancel, weekly
   * hours): those once published the owner's unsaved draft edits too (job 7 item 2). Left out: the draft, as the owner's
   * own Publish does, and the content published becomes the live content.
   */
  source?: "live";
}

export interface PublicationResult {
  publicationId: string;
  pageId: string;
  version: number;
  htmlKey: string;
  sha256: string;
  byteLength: number;
  manifestKey: string;
  manifestSha256: string;
  manifestBytes: number;
  replayed: boolean;
}

interface PageRow {
  id: string;
  business_id: string;
  slug: string;
  page_kind: string;
  /** 1 when the page runs in-store operations such as the guest pager (see operating-pages). */
  operates: number;
  template_id: string;
  plan_tier: string;
  draft_revision: number;
  publication_version: number;
  published_publication_id: string | null;
  has_menu: number;
  business_type_preset_id: string;
  timezone: string | null;
}

interface PublicationRow {
  id: string;
  page_id: string;
  business_id: string;
  version: number;
  html_key: string;
  html_sha256: string;
  html_bytes: number;
  manifest_json: string;
  manifest_key: string | null;
  manifest_sha256: string | null;
  manifest_bytes: number | null;
}

export async function publishPage(env: PublicationEnvironment, input: PublishPageInput): Promise<PublicationResult> {
  validateOperation(input);
  const request = {
    businessId: input.businessId,
    pageId: input.pageId,
    expectedDraftRevision: input.expectedDraftRevision,
    ...(input.scheduledTransition ? { scheduledTransition: input.scheduledTransition } : {}),
  };
  const prior = await readIdempotentResult<Omit<PublicationResult, "replayed">>(
    env.DB, input.actorId, input.operationId, input.idempotencyKey, request,
  );
  if (prior) return { ...prior, replayed: true };

  const page = await loadPage(env.DB, input);
  if (page.draft_revision !== input.expectedDraftRevision) throw new DomainError("revision_conflict", 409);
  const template = getProfileTemplate(page.template_id);
  if (!template) throw new DomainError("unknown_template", 422);
  const brand = await getBusinessBrandSettings(env.DB, page.business_id);
  const brandAssetIds = [brand.logoAssetId, brand.coverAssetId].filter((id): id is string => id !== null);
  const content = await loadProfileContent(env.DB, page.id, input.source === "live");
  const media = await loadPublicationMedia(env.DB, page.id, page.business_id, brandAssetIds,
    input.source === "live" ? liveMediaIds(content.json) : []);
  const mediaBySourceId = new Map(media.map((asset) => [asset.id, asset]));
  const entitlement = getEntitlements(page.plan_tier);
  const catalogRevisionRow = entitlement.catalog ? await env.DB.prepare("SELECT published_revision FROM page_catalogs WHERE page_id = ?")
    .bind(page.id).first<{ published_revision: number }>() : null;
  const catalogRevision = entitlement.catalog ? catalogRevisionRow?.published_revision ?? 0 : 0;
  const catalog = catalogRevision > 0
    ? await getCatalogSnapshotByRevision(env.DB, { businessId: page.business_id, pageId: page.id, revision: catalogRevision })
    : null;
  if (catalogRevision > 0 && !catalog) throw new DomainError("published_catalog_snapshot_missing", 409);
  const transition = input.scheduledTransition;
  const effectRows = await env.DB.prepare(`SELECT id, schedule_kind, generation, published_json, timezone, ends_at_utc FROM page_schedules
    WHERE page_id = ? AND state = 'active' AND published_json IS NOT NULL AND (? IS NULL OR id != ?)
    ORDER BY schedule_kind, starts_at_utc, id`)
    .bind(page.id, transition?.transition === "end" ? transition.scheduleId : null,
      transition?.transition === "end" ? transition.scheduleId : null)
    .all<{ id: string; schedule_kind: ScheduleSnapshotEffect["kind"]; generation: number; published_json: string; timezone: string; ends_at_utc: string }>();
  const effects: ScheduleSnapshotEffect[] = (effectRows.results ?? []).map((row) => ({
    kind: row.schedule_kind, generation: row.generation, payload: JSON.parse(row.published_json), timezone: row.timezone, endsAtUtc: row.ends_at_utc,
  }));
  if (transition?.transition === "start") {
    const pending = await env.DB.prepare(`SELECT schedule_kind, generation, published_json, timezone, ends_at_utc FROM page_schedules
      WHERE id = ? AND page_id = ? AND generation = ? AND state = 'scheduled' AND published_json IS NOT NULL
        AND EXISTS (SELECT 1 FROM page_schedule_work WHERE id = ? AND schedule_id = ? AND generation = ? AND transition = 'start' AND state = 'claimed')`)
      .bind(transition.scheduleId, page.id, transition.generation, transition.workId, transition.scheduleId, transition.generation)
      .first<{ schedule_kind: ScheduleSnapshotEffect["kind"]; generation: number; published_json: string; timezone: string; ends_at_utc: string }>();
    if (!pending) throw new DomainError("stale_schedule_generation", 409);
    effects.push({ kind: pending.schedule_kind, generation: pending.generation, payload: JSON.parse(pending.published_json), timezone: pending.timezone, endsAtUtc: pending.ends_at_utc });
  }
  // A live bundle offer's own photo and sticker live on the offer schedule, not in the page's media references.
  await addOfferPublicationMedia(env.DB, { pageId: page.id, businessId: page.business_id }, effects, media, mediaBySourceId);
  const profile = applyBusinessBrandSettings(
    loadProfile(content, new Set(mediaBySourceId.keys()), "/media"), brand,
  );
  const wifiForm = await env.DB.prepare(`SELECT f.id,f.enabled,f.fields_json,a.assigned FROM wifi_forms f
    LEFT JOIN page_feature_assignments a ON a.page_id=f.page_id AND a.feature_id='wifi_leads' WHERE f.page_id=?`)
    .bind(page.id).first<{ id: string; enabled: number; fields_json: string; assigned: number | null }>();
  if (profile.wifi) {
    const fields = wifiForm?.enabled === 1 && wifiForm.assigned === 1
      ? JSON.parse(wifiForm.fields_json) as NonNullable<BusinessProfileViewModel["wifi"]>["fields"] : [];
    profile.wifi = { ...profile.wifi, ...(fields.length > 0 && wifiForm ? { formId: wifiForm.id } : {}), fields,
      formEnabled: fields.length > 0 };
  }
  const effective = applyScheduleEffectsToSnapshot({
    profile: transformProfileMedia(profile, mediaBySourceId),
    catalog: catalog ? transformCatalogMedia(catalog, mediaBySourceId) : null,
    effects,
  });
  if (effective.catalog) effective.catalog = transformOfferMedia(effective.catalog, mediaBySourceId);
  // Items the branch marked sold out today; each carries when it turns orderable again, which the page checks by itself.
  if (effective.catalog) effective.catalog = applySoldOut(effective.catalog, await loadSoldOut(env.DB, page.id, new Date()));
  effective.profile.catalogEnabled = entitlement.catalog;
  // The analytics pack (T3/T4): every button marked and the tap counter on the page; other tiers get neither.
  effective.profile.analyticsPageId = page.id;
  // Checkout offers run on the café's clock (the same zone the server checks them in, routes/pager.ts), not the guest's phone.
  effective.profile.pageTimeZone = page.timezone ?? "Africa/Cairo";
  effective.profile.analyticsActions = analyticsActionsFor(page.plan_tier, effective.profile);
  effective.profile.analyticsEnabled = tierHasFeature(page.plan_tier, "analyticsPack");
  effective.profile.waiterScan = tierHasFeature(page.plan_tier, "waiterScan");
  // The page carries the loyalty line as it is now; a later change on the Loyalty screen reaches the page at the next publish.
  // Loyalty is tier 4: below it the page carries no loyalty line and asks for no stamps.
  effective.profile.loyalty = tierHasFeature(page.plan_tier, "loyalty") ? pageLoyalty(await getProgram(env.DB, page.business_id)) : null;
  const presentation = await resolveProfilePresentation(env.DB, { businessTypePresetId: page.business_type_preset_id,
    orderModes: (effective.profile as { orderModes?: unknown }).orderModes }, brand);
  effective.profile.presentation = presentation;
  const version = page.publication_version + 1;
  const manifestPrefix = `publications/${page.business_id}/${page.id}/v${version}`;
  // The stored Wi-Fi code is published as its own versioned file, so the page HTML only carries its path and the page loads the file after first paint.
  let wifiQrArtifact: { key: string; bytes: Uint8Array<ArrayBuffer>; sha256: string } | null = null;
  if (effective.profile.wifi?.qrSvg) {
    const bytes = new TextEncoder().encode(effective.profile.wifi.qrSvg);
    const sha256 = await sha256Hex(bytes);
    const key = `${manifestPrefix}/wifi-qr/${sha256}.svg`;
    const wifi = { ...effective.profile.wifi };
    delete wifi.qrSvg;
    effective.profile.wifi = { ...wifi, qrSvgPath: `/${key}` };
    wifiQrArtifact = { key, bytes, sha256 };
  }
  const snapshot = {
    schemaVersion: 1,
    businessId: page.business_id,
    pageId: page.id,
    slug: page.slug,
    hasMenu: page.has_menu === 1,
    draftRevision: page.draft_revision,
    catalogRevision,
    brand: {
      businessId: brand.businessId, revision: brand.revision, paletteId: brand.paletteId,
      logoAssetId: brand.logoAssetId, coverAssetId: brand.coverAssetId, updatedAt: brand.updatedAt,
    },
    presentation,
    profile: effective.profile,
    catalog: effective.catalog,
  };
  if (effective.catalog) effective.profile.liveOffers = liveOffersOf(effective.catalog);
  // The language switch (owner's setting): the page is written in its own language at b/<slug> and in the other one at
  // b/<slug>/<language>, each linking to the other. Off: one page, as before, with no switch and no second-language text.
  const pageLanguage = effective.profile.language;
  const secondLanguage = languageSwitchOn(effective.profile) ? otherLanguage(pageLanguage) : null;
  const renderPage = async (model: BusinessProfileViewModel, language: PageLanguage | null = null) => {
    const url = publicProfileUrlForSlug(env, page.slug);
    let rendered: string;
    try {
      rendered = template.renderProfile(model, {
        catalog: effective.catalog,
        // Live orders to the cashier (the pager) are tier 3 and up; a tier 2 page's dine-in cart shows the waiter's order code.
        publicPageSlug: page.operates === 1 && tierHasFeature(page.plan_tier, "cashierRing") ? page.slug : null,
        // The link preview's og:url and og:image need the public origin; without it the page carries the text tags only.
        pageUrl: url && language ? `${url}/${language}` : url,
      });
    } catch {
      // loadProfile only checks the stored shape; a profile the template cannot render is invalid input, not a server fault.
      throw new DomainError("profile_view_invalid", 422);
    }
    // The page names its site CSS, JS and fonts by content hash; those files are kept in R2 next to the page (never
    // overwritten), so this version keeps loading exactly these files offline and after later deploys.
    const assets = await fingerprintSitePage(rendered, assetsSource(env.ASSETS));
    const encoded = new TextEncoder().encode(assets.html);
    return { assets, bytes: encoded, sha256: await sha256Hex(encoded) };
  };
  const primaryModel = withoutTranslations(effective.profile);
  if (secondLanguage) primaryModel.languageSwitchHref = `/${staticLanguagePageKey(page.slug, secondLanguage)}#lang`;
  const primary = await renderPage(primaryModel);
  const siteAssets = primary.assets;
  const bytes = primary.bytes;
  const sha256 = primary.sha256;
  let second: { language: PageLanguage; key: string; bytes: Uint8Array<ArrayBuffer>; sha256: string; files: typeof siteAssets.files } | null = null;
  if (secondLanguage) {
    const model = translatedProfile(effective.profile, secondLanguage);
    model.languageSwitchHref = `/${staticPageKey(page.slug)}#lang`;
    const rendered = await renderPage(model, secondLanguage);
    second = { language: secondLanguage, key: `${manifestPrefix}/${secondLanguage}/${rendered.sha256}.html`,
      bytes: rendered.bytes as Uint8Array<ArrayBuffer>, sha256: rendered.sha256, files: rendered.assets.files };
  }
  const publicationId = crypto.randomUUID();
  const htmlKey = `${manifestPrefix}/${sha256}.html`;
  const catalogValue = effective.catalog ? JSON.stringify(effective.catalog) : null;
  const catalogBytes = catalogValue === null ? null : new TextEncoder().encode(catalogValue);
  const catalogSha = catalogBytes === null ? null : await sha256Hex(catalogBytes);
  const catalogKey = catalogBytes && catalogSha ? `${manifestPrefix}/catalog/${catalogSha}.json` : null;
  const mediaEntries = media.map((asset) => ({
    id: asset.publicId,
    key: derivativeObjectKey(asset),
    publicKey: `${asset.publicId}.${mediaFileExtension(asset.content_type)}`,
    contentType: asset.content_type, byteLength: asset.byte_length, sha256: asset.sha256,
  }));
  const manifest = {
    schemaVersion: 1,
    publicationId,
    businessId: page.business_id,
    pageId: page.id,
    version,
    draftRevision: page.draft_revision,
    artifacts: [
      { key: htmlKey, contentType: "text/html; charset=utf-8", byteLength: bytes.byteLength, sha256 },
      ...(wifiQrArtifact ? [{ key: wifiQrArtifact.key, contentType: "image/svg+xml", byteLength: wifiQrArtifact.bytes.byteLength, sha256: wifiQrArtifact.sha256 }] : []),
      ...siteAssets.files.map((file) => ({ key: file.key, contentType: file.contentType, byteLength: file.bytes.byteLength, sha256: file.sha256 })),
      ...(second ? [{ key: second.key, contentType: "text/html; charset=utf-8", byteLength: second.bytes.byteLength, sha256: second.sha256 }] : []),
      ...(second ? second.files.filter((file) => !siteAssets.files.some((own) => own.key === file.key))
        .map((file) => ({ key: file.key, contentType: file.contentType, byteLength: file.bytes.byteLength, sha256: file.sha256 })) : []),
    ],
    // The same page in the other language, written at b/<slug>/<language> while this publication is live (public-static-host.ts).
    languagePage: second ? { language: second.language, key: second.key, byteLength: second.bytes.byteLength, sha256: second.sha256 } : null,
    catalog: catalog && catalogKey && catalogSha && catalogBytes
      ? { revision: catalog.revision, key: catalogKey, contentType: "application/json", byteLength: catalogBytes.byteLength, sha256: catalogSha }
      : null,
    media: mediaEntries,
  };
  await storeSiteAssets(env.PUBLIC_OUTPUT, siteAssets.files);
  if (second) await storeSiteAssets(env.PUBLIC_OUTPUT, second.files);
  // The service worker and the other plain files the page loads from the static host. Not fatal: the page works without them online.
  await storeSharedStaticFiles(env, assetsSource(env.ASSETS)).catch((error: unknown) =>
    console.error(JSON.stringify({ code: "static_shared_files_failed", reason: error instanceof Error ? error.message : "unknown" })));
  await writeAndVerify(env.PUBLIC_OUTPUT, htmlKey, bytes, sha256, "text/html; charset=utf-8");
  if (second) await writeAndVerify(env.PUBLIC_OUTPUT, second.key, second.bytes, second.sha256, "text/html; charset=utf-8");
  if (wifiQrArtifact) await writeAndVerify(env.PUBLIC_OUTPUT, wifiQrArtifact.key, wifiQrArtifact.bytes, wifiQrArtifact.sha256, "image/svg+xml");
  if (catalogBytes && catalogKey && catalogSha) {
    await writeAndVerify(env.PUBLIC_OUTPUT, catalogKey, catalogBytes, catalogSha, "application/json");
  }
  await writePublicDerivatives(env, media);
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest));
  const manifestSha = await sha256Hex(manifestBytes);
  const manifestKey = `${manifestPrefix}/${manifestSha}.json`;
  await writeAndVerify(env.PUBLIC_OUTPUT, manifestKey, manifestBytes, manifestSha, "application/json");
  const storedAt = new Date().toISOString();
  const response: Omit<PublicationResult, "replayed"> = {
    publicationId, pageId: page.id, version, htmlKey, sha256, byteLength: bytes.byteLength,
    manifestKey, manifestSha256: manifestSha, manifestBytes: manifestBytes.byteLength,
  };
  await activatePublication(env.DB, input, request, response, snapshot, manifest, storedAt, page, catalogRevision, media,
    input.source === "live" ? null : content.json);
  // The static host's b/<slug> copies follow the new pointer, and only this page's URLs are purged. A failure here leaves the
  // queue row that activation wrote, and the cron finishes it; the publication itself is already live in D1.
  await refreshStaticPage(env, page.id, { sha256, bytes });
  return { ...response, replayed: false };
}

export async function rollbackPublication(
  env: PublicationEnvironment,
  input: { actorId: string; businessId: string; pageId: string; publicationId: string; expectedVersion: number; operationId: string; idempotencyKey: string },
): Promise<{ publicationId: string; version: number }> {
  const request = { businessId: input.businessId, pageId: input.pageId, publicationId: input.publicationId, expectedVersion: input.expectedVersion };
  const replay = await readIdempotentResult<{ publicationId: string; version: number }>(
    env.DB, input.actorId, input.operationId, input.idempotencyKey, request,
  );
  if (replay) return replay;
  const prior = await env.DB.prepare(`SELECT id, page_id, business_id, version, html_key, html_sha256, html_bytes, manifest_json,
    manifest_key, manifest_sha256, manifest_bytes
    FROM page_publications WHERE id = ? AND page_id = ? AND business_id = ?`)
    .bind(input.publicationId, input.pageId, input.businessId).first<PublicationRow>();
  if (!prior) throw new DomainError("publication_not_found", 404);
  if (!prior.manifest_key || !prior.manifest_sha256 || prior.manifest_bytes === null) {
    throw new DomainError("publication_manifest_unverifiable", 409);
  }
  // The R2 copy is the full manifest (D1 keeps a slim one since job 7 item 1).
  const full = await readFullManifest(env.PUBLIC_OUTPUT, prior.manifest_key, prior.manifest_sha256, prior.manifest_bytes);
  if (!full) throw new DomainError("publication_manifest_integrity_failed", 502);
  const manifest = full as { artifacts?: Array<{ key: string; sha256: string; byteLength: number }> };
  const artifact = manifest.artifacts?.find((entry) => entry.key === prior.html_key);
  if (!artifact) throw new DomainError("publication_manifest_invalid", 409);
  const integrity = await verifyR2Object(env.PUBLIC_OUTPUT, artifact.key, artifact);
  if (!integrity.matches) throw new DomainError("publication_artifact_integrity_failed", 502);
  const parsedManifest = manifest as {
    media?: Array<{ key: string; sha256: string; byteLength: number; contentType?: string }>;
    catalog?: { key: string; sha256: string; byteLength: number } | null;
  };
  for (const asset of parsedManifest.media ?? []) {
    const checked = await verifyR2Object(env.PUBLIC_OUTPUT, asset.key, asset);
    if (!checked.matches) throw new DomainError("publication_media_integrity_failed", 502);
  }
  if (parsedManifest.catalog) {
    const checked = await verifyR2Object(env.PUBLIC_OUTPUT, parsedManifest.catalog.key, parsedManifest.catalog);
    if (!checked.matches) throw new DomainError("publication_catalog_integrity_failed", 502);
  }
  const current = await env.DB.prepare(`SELECT p.published_publication_id, a.version
    FROM business_pages p JOIN page_publications a ON a.id = p.published_publication_id
    WHERE p.id = ? AND p.business_id = ? AND p.availability_state != 'takedown'`)
    .bind(input.pageId, input.businessId).first<{ published_publication_id: string; version: number }>();
  if (!current || current.version !== input.expectedVersion) throw new DomainError("revision_conflict", 409);
  if (current.published_publication_id === prior.id) return { publicationId: prior.id, version: prior.version };

  const now = new Date().toISOString();
  const manifestMedia = parsedManifest.media ?? [];
  const results = await env.DB.batch([
    env.DB.prepare(`UPDATE business_pages SET published_publication_id = ?, updated_at = ?
      WHERE id = ? AND business_id = ? AND published_publication_id = ? AND availability_state != 'takedown' AND EXISTS
        (SELECT 1 FROM page_publications WHERE id = ? AND page_id = ? AND verified_at IS NOT NULL)`)
      .bind(prior.id, now, input.pageId, input.businessId, current.published_publication_id, prior.id, input.pageId),
    queueStaticPageStatement(env.DB, input.pageId, now),
    ...manifestMedia.map((asset) => env.DB.prepare(`INSERT OR IGNORE INTO publication_media
      (publication_id, media_asset_id, object_key, sha256, byte_length)
      SELECT ?, m.id, ?, ?, ? FROM media_assets m WHERE m.page_id = ? AND m.deleted_at IS NULL
        AND m.id = (SELECT source_asset_id FROM media_assets WHERE object_key = ? AND privacy = 'public')`)
      .bind(prior.id, asset.key, asset.sha256, asset.byteLength, input.pageId, asset.key)),
    env.DB.prepare(`INSERT INTO audit_events
      (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, ?, 'publication.rollback', ?, 'publication', ?, 'succeeded', ?, ? WHERE EXISTS
        (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND published_publication_id = ?)`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, prior.id,
        JSON.stringify({ pageId: input.pageId, version: prior.version }), now, input.pageId, input.businessId, prior.id),
    env.DB.prepare(`INSERT INTO operation_receipts (actor_id, operation_id, idempotency_key, request_sha256, response_json, created_at)
      SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS
        (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND published_publication_id = ?)`)
      .bind(input.actorId, input.operationId, input.idempotencyKey, await requestDigest(request),
        JSON.stringify({ publicationId: prior.id, version: prior.version }), now, input.pageId, input.businessId, prior.id),
  ]);
  if (results.some((result) => !result.success) || results[0]?.meta.changes !== 1 || results.at(-2)?.meta.changes !== 1 ||
      results.at(-1)?.meta.changes !== 1) {
    throw new DomainError("revision_conflict", 409);
  }
  await refreshStaticPage(env, input.pageId);
  return { publicationId: prior.id, version: prior.version };
}

async function loadPage(db: D1Database, input: PublishPageInput): Promise<PageRow> {
  const page = await db.prepare(`SELECT p.id, p.business_id, p.slug, p.page_kind, p.template_id, p.draft_revision, p.publication_version,
    p.published_publication_id, p.has_menu, p.business_type_preset_id, p.timezone, b.plan_tier,
    CASE WHEN ${operatingPageCondition("p")} THEN 1 ELSE 0 END AS operates
    FROM business_pages p JOIN businesses b ON b.id = p.business_id
    WHERE p.id = ? AND p.business_id = ? AND p.deleted_at IS NULL AND p.availability_state != 'takedown' AND b.status = 'active'`)
    .bind(input.pageId, input.businessId).first<PageRow>();
  if (!page) throw new DomainError("page_not_found", 404);
  return page;
}

/** The profile content to publish: the draft, or with live the content last published by the owner (a page published
 *  before that copy was kept has none, and its draft is used as before). */
async function loadProfileContent(db: D1Database, pageId: string, live: boolean): Promise<{ json: string; language: "en" | "ar" }> {
  const row = await db.prepare(`SELECT CASE WHEN ? = 1 THEN COALESCE(s.published_content_json, s.content_json) ELSE s.content_json END AS json,
    p.language FROM page_sections s JOIN business_pages p ON p.id=s.page_id
    WHERE s.page_id = ? AND s.section_kind = 'profile-view' AND s.enabled = 1`)
    .bind(live ? 1 : 0, pageId).first<{ json: string; language: "en" | "ar" }>();
  if (!row) throw new DomainError("profile_view_missing", 422);
  return row;
}

/** The photos the live content uses, so a republish of it finds them though the draft dropped them. */
function liveMediaIds(json: string): string[] {
  try { return collectMediaIds(JSON.parse(json)); } catch { return []; }
}

function loadProfile(row: { json: string; language: "en" | "ar" }, mediaIds: ReadonlySet<string>, mediaBasePath: string): BusinessProfileViewModel {
  try {
    const value: unknown = JSON.parse(row.json);
    validatePublishableProfile(value);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid_profile");
    const partial = value as Partial<BusinessProfileViewModel>;
    if (partial.language !== undefined && partial.language !== "en" && partial.language !== "ar") throw new Error("invalid_profile");
    if (collectMediaIds(partial as BusinessProfileViewModel).some((id) => !mediaIds.has(id))) throw new DomainError("publication_media_reference_missing", 409);
    const profile = withProfileDraftDefaults(partial, partial.language ?? row.language);
    return { ...profile, mediaBasePath, quickActionsPerRow: resolveQuickActionsPerRow(profile.quickActionsPerRow) };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw new DomainError("profile_view_invalid", 422);
  }
}

/**
 * What page_publications.manifest_json keeps (job 7 item 1): the row is capped at 64 KB (migration 0001) and every photo
 * and site file added about 0.6 KB, so publishing failed above about 70 photos. The full manifest stays in R2 under
 * manifest_key with its SHA-256 in the row; D1 keeps the page HTML artifact, the catalog and the counts. Readers that
 * need the media list or the other artifacts read the R2 copy (`readFullManifest`).
 */
function d1Manifest(manifest: unknown): unknown {
  const full = manifest as { artifacts?: unknown[]; media?: unknown[] } & Record<string, unknown>;
  const { artifacts = [], media = [], ...rest } = full;
  return { ...rest, artifacts: artifacts.slice(0, 1), artifactCount: artifacts.length, mediaCount: media.length, fullManifestInR2: true };
}

/** The publication's full manifest from R2, only when its bytes match the hash and size the row recorded. */
async function readFullManifest(bucket: R2Bucket, key: string, sha256: string, byteLength: number): Promise<unknown | null> {
  const object = await bucket.get(key);
  if (!object) return null;
  const bytes = new Uint8Array(await object.arrayBuffer());
  if (bytes.byteLength !== byteLength || await sha256Hex(bytes) !== sha256) return null;
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
}

async function activatePublication(
  db: D1Database,
  input: PublishPageInput,
  request: unknown,
  response: Omit<PublicationResult, "replayed">,
  snapshot: unknown,
  manifest: unknown,
  createdAt: string,
  page: PageRow,
  catalogRevision: number,
  media: PublicationMediaRow[],
  /** The draft content this publish made live, kept as the page's live content; null for a republish of the live content. */
  publishedContent: string | null,
): Promise<void> {
  const statements = [
    db.prepare(`INSERT INTO page_publications
      (id, page_id, business_id, version, snapshot_json, manifest_json, html_key, html_sha256, html_bytes,
       manifest_key, manifest_sha256, manifest_bytes, catalog_revision, verified_at, created_at)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (
        SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND draft_revision = ? AND publication_version = ?
          AND published_publication_id IS ? AND availability_state != 'takedown' AND deleted_at IS NULL
      ) AND (? = 0 OR EXISTS (SELECT 1 FROM catalog_publications WHERE page_id = ? AND revision = ?))`)
      .bind(response.publicationId, input.pageId, input.businessId, response.version, JSON.stringify(snapshot), JSON.stringify(d1Manifest(manifest)),
        response.htmlKey, response.sha256, response.byteLength, response.manifestKey, response.manifestSha256,
        response.manifestBytes, catalogRevision, createdAt, createdAt,
        input.pageId, input.businessId, input.expectedDraftRevision, page.publication_version, page.published_publication_id,
        catalogRevision, input.pageId, catalogRevision),
    db.prepare(`UPDATE business_pages SET published_publication_id = ?, publication_version = ?, updated_at = ?
      WHERE id = ? AND business_id = ? AND draft_revision = ? AND publication_version = ?
        AND published_publication_id IS ?
        AND EXISTS (SELECT 1 FROM page_publications WHERE id = ? AND page_id = ?)
        AND (? IS NULL OR EXISTS (
          SELECT 1 FROM page_schedule_work w JOIN page_schedules s
            ON s.id = w.schedule_id AND s.page_id = w.page_id AND s.generation = w.generation
          WHERE w.id = ? AND w.schedule_id = ? AND w.page_id = ? AND w.generation = ?
            AND w.transition = ? AND w.state = 'claimed'
            AND s.id = ? AND s.page_id = ? AND s.generation = ? AND s.state = ?
        ))`)
      .bind(response.publicationId, response.version, createdAt, input.pageId, input.businessId,
        input.expectedDraftRevision, page.publication_version, page.published_publication_id, response.publicationId, input.pageId,
        input.scheduledTransition?.workId ?? null, input.scheduledTransition?.workId ?? null,
        input.scheduledTransition?.scheduleId ?? null, input.pageId, input.scheduledTransition?.generation ?? null,
        input.scheduledTransition?.transition ?? null, input.scheduledTransition?.scheduleId ?? null, input.pageId,
        input.scheduledTransition?.generation ?? null,
        input.scheduledTransition?.transition === "start" ? "scheduled" : "active"),
    // D1 continues after a conditional update affects zero rows, so force a constraint failure to roll back every write.
    db.prepare(`INSERT INTO page_publications (page_id) SELECT NULL WHERE changes() = 0`),
    db.prepare(`INSERT INTO operation_receipts (actor_id, operation_id, idempotency_key, request_sha256, response_json, created_at)
      SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (
        SELECT 1 FROM business_pages WHERE id = ? AND published_publication_id = ?
      )`)
      .bind(input.actorId, input.operationId, input.idempotencyKey, await requestDigest(request), JSON.stringify(response), createdAt,
        input.pageId, response.publicationId),
    db.prepare(`INSERT INTO audit_events
      (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, ?, 'publication.activate', ?, 'publication', ?, 'succeeded', ?, ? WHERE EXISTS (
        SELECT 1 FROM business_pages WHERE id = ? AND published_publication_id = ?
      )`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, response.publicationId,
        JSON.stringify({ pageId: input.pageId, version: response.version }), createdAt, input.pageId, response.publicationId),
    ...(input.scheduledTransition ? [
      db.prepare(`UPDATE page_schedules SET state = ?, revision = revision + 1, updated_at = ?
        WHERE id = ? AND page_id = ? AND generation = ? AND state = ? AND EXISTS
          (SELECT 1 FROM page_schedule_work WHERE id = ? AND schedule_id = ? AND generation = ?
            AND page_id = ? AND transition = ? AND state = 'claimed')
          AND EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND published_publication_id = ?)`)
        .bind(input.scheduledTransition.transition === "start" ? "active" : "completed", createdAt,
          input.scheduledTransition.scheduleId, input.pageId, input.scheduledTransition.generation,
          input.scheduledTransition.transition === "start" ? "scheduled" : "active",
          input.scheduledTransition.workId, input.scheduledTransition.scheduleId,
          input.scheduledTransition.generation, input.pageId, input.scheduledTransition.transition,
          input.pageId, response.publicationId),
      db.prepare(`UPDATE page_schedule_work SET state = 'completed', completed_at = ?, last_error_code = NULL
        WHERE id = ? AND schedule_id = ? AND generation = ? AND transition = ? AND state = 'claimed'
          AND EXISTS (SELECT 1 FROM page_schedules WHERE id = ? AND page_id = ? AND generation = ? AND state = ?)
          AND EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND published_publication_id = ?)`)
        .bind(createdAt, input.scheduledTransition.workId, input.scheduledTransition.scheduleId,
          input.scheduledTransition.generation, input.scheduledTransition.transition,
          input.scheduledTransition.scheduleId, input.pageId, input.scheduledTransition.generation,
          input.scheduledTransition.transition === "start" ? "active" : "completed", input.pageId, response.publicationId),
    ] : []),
    ...publicDerivativeStatements(db, media, createdAt),
    ...media.map((asset) => db.prepare(`INSERT OR IGNORE INTO publication_media
      (publication_id, media_asset_id, object_key, sha256, byte_length)
      SELECT ?, m.id, m.object_key, m.sha256, m.byte_length FROM media_assets m
      WHERE m.id = ? AND m.business_id = ? AND m.deleted_at IS NULL AND m.privacy = 'public' AND m.media_role = 'derivative'
        AND EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND published_publication_id = ?)`)
      .bind(response.publicationId, asset.publicId, input.businessId, input.pageId, input.businessId, response.publicationId)),
    ...(publishedContent === null ? [] : [db.prepare(`UPDATE page_sections SET published_content_json = ?
      WHERE page_id = ? AND section_kind = 'profile-view' AND EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND published_publication_id = ?)`)
      .bind(publishedContent, input.pageId, input.pageId, response.publicationId)]),
    queueStaticPageStatement(db, input.pageId, createdAt),
  ];
  let results: D1Result[];
  try {
    results = await db.batch(statements);
  } catch (error) {
    if (error instanceof Error && error.message.includes("NOT NULL constraint failed: page_publications.page_id")) {
      throw new DomainError("publication_activation_conflict", 409);
    }
    throw error;
  }
  const mediaStart = input.scheduledTransition ? 7 : 5;
  const derivativeEnd = mediaStart + media.length;
  if (results.some((result) => !result.success) || results[0]?.meta.changes !== 1 ||
      results[1]?.meta.changes !== 1 || results[3]?.meta.changes !== 1 || results[4]?.meta.changes !== 1 ||
      (input.scheduledTransition && (results[5]?.meta.changes !== 1 || results[6]?.meta.changes !== 1)) ||
      results.slice(mediaStart, derivativeEnd).some((result) => result.meta.changes !== 0 && result.meta.changes !== 1) ||
      results.slice(derivativeEnd).some((result) => result.meta.changes !== 1)) {
    throw new DomainError("publication_activation_conflict", 409);
  }
}

function validateOperation(input: PublishPageInput): void {
  if (!input.actorId || !input.businessId || !input.pageId || !input.operationId || !input.idempotencyKey ||
    !Number.isSafeInteger(input.expectedDraftRevision) || input.expectedDraftRevision < 1) {
    throw new DomainError("invalid_publication_request", 400);
  }
}
