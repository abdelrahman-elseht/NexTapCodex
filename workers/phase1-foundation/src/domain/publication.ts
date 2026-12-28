import type { D1Database, Fetcher, R2Bucket } from "@cloudflare/workers-types";
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import { getProfileTemplate } from "../profile-templates";
import { DomainError } from "./errors";
import { readIdempotentResult, requestDigest } from "./operations";
import { sha256Hex } from "./digests";
import { catalogImageIds, getCatalogSnapshotByRevision } from "./catalog";
import { applySoldOut, loadSoldOut } from "./catalog-sold-out";
import { derivativeObjectKey, publicDerivativeStatements, writeAndVerify, writePublicDerivatives } from "./publication-media/derivatives";
import { applyScheduleEffectsToSnapshot, liveOffersOf } from "./schedule-effects";
import { loadPublicationSchedules, type ScheduledTransition } from "./publication-schedules";
import { getEntitlements, tierHasFeature } from "./entitlements";
import { getProgram } from "./loyalty";
import { pageLoyalty } from "./loyalty-page-line";
import { compileOrderPlan } from "./order-times";
import { analyticsActionsFor } from "./profile-tracking";
import { getBusinessBrandSettings } from "./staff-brand";
import { validatePublishableProfile } from "./profile-validation";
import { withProfileDraftDefaults } from "../profile-ui/profile-draft-defaults";
import { classicPaletteColors, presentationOf } from "./profile-presentation";
import { resolveQuickActionsPerRow } from "./profile-quick-actions";
import { liveMediaIds, livePublicationMedia, loadProfileContent, readPublishPage, type PageRow } from "./publication-reads";
import { assetsSource, storeSiteAssets } from "./publication-site-assets";
import { guestFirstProfile, languagePageManifest, renderPublicationPages, storeLanguagePage } from "./publication-pages";
import { mediaFileExtension, queueStaticPageStatement, refreshStaticPage, storeSharedStaticFiles, type StaticHostEnvironment } from "./public-static-host";
import { publicProfileUrlForSlug } from "./public-page-url";
import {
  addOfferPublicationMedia, applyBusinessBrandSettings, collectMediaIds, loadPublicationMedia, transformCatalogMedia,
  transformOfferMedia, transformProfileMedia,
  type PublicationMediaRow,
} from "./publication-media";

export { rollbackPublication } from "./publication-rollback";

export interface PublicationEnvironment extends StaticHostEnvironment {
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
  scheduledTransition?: ScheduledTransition;
  /**
   * "live": publish the page's content as it is live now (page_sections.published_content_json), not the owner's draft.
   * For every publish the owner did not ask for (a tier change, sold out today, a schedule's start, end or cancel, weekly
   * hours): those once published the owner's unsaved draft edits too (job 7 item 2). Left out: the draft, as the owner's
   * own Publish does, and the content published becomes the live content.
   * A "live" publish never puts a never-published page online, and carries only the schedules guests already see plus the
   * one being changed (publication-schedules.ts).
   */
  source?: "live";
  /** With source "live": the owner asked for this publish (Publish products), so every running schedule goes with it. */
  ownerAsked?: boolean;
  /** With source "live": a schedule the owner has just published that shows at once (weekly hours). */
  changedScheduleId?: string;
  /**
   * With source "live": skip the R2 checks of photos the live publication already holds (owner, Dec 19, publish cost fix 1).
   * Set by republishLivePage (sold out today, a cancelled schedule, a catalog republish, a tier change, and the bot).
   * Timed schedule starts and ends and weekly hours leave it out, so they still copy back photos lost from R2 (an outage).
   */
  trustLivePhotos?: boolean;
  auditOperation?: "publication.activate" | "publication.plan_tier_republish";
  /**
   * The owner's own Publish (routes/owner.ts, and nothing else): turns on ordering times for the page (order-times.ts).
   * So does a page's first publish, whoever makes it (staff, or the AI check's trial page): nobody has ordered from it yet.
   * Every other publish keeps what the live publication decided, and compiles the plan again from the current hours.
   */
  ownerPublish?: boolean;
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
  /** False when the static host's copies could not be written or purged in this request (the cron finishes them), so guests
   *  may get the old page for a few minutes. Absent on a replayed publish. */
  staticSynced?: boolean;
}

/** `known`: this page's row when the caller has just read it (readPublishPage), so it is not read twice. */
export async function publishPage(env: PublicationEnvironment, input: PublishPageInput, known?: PageRow): Promise<PublicationResult> {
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

  const page = known ?? await readPublishPage(env.DB, input.businessId, input.pageId);
  if (!page?.publishable) throw new DomainError("page_not_found", 404);
  if (page.draft_revision !== input.expectedDraftRevision) throw new DomainError("revision_conflict", 409);
  // Only the owner's own Publish puts a page online for the first time.
  if (input.source === "live" && !page.published_publication_id) throw new DomainError("page_not_published", 409);
  const readAt = new Date().toISOString();
  const template = getProfileTemplate(page.template_id);
  if (!template) throw new DomainError("unknown_template", 422);
  // Reads that do not need each other's answer start together. Each is taken below in its old place, so of two that fail the same one
  // is reported. A Worker has six connections, and the products route still holds one: these are four chains of one read at a time
  // (the brand's opens a second one for a moment), so a new read joins a chain (after an await) and does not start one of its own.
  const brandRead = getBusinessBrandSettings(env.DB, page.business_id);
  const contentRead = loadProfileContent(env.DB, page.id, input.source === "live");
  const revisionRead = (async () => {
    if (!getEntitlements(page.plan_tier).catalog) return 0;
    const row = await env.DB.prepare("SELECT published_revision FROM page_catalogs WHERE page_id = ?")
      .bind(page.id).first<{ published_revision: number }>();
    return row?.published_revision ?? 0;
  })();
  const catalogRead = (async () => {
    const revision = await revisionRead;
    return revision > 0 ? getCatalogSnapshotByRevision(env.DB, { businessId: page.business_id, pageId: page.id, revision }) : null;
  })();
  const mediaRead = (async () => {
    const [brand, content] = [await brandRead, await contentRead];
    const brandAssetIds = [brand.logoAssetId, brand.coverAssetId].filter((id): id is string => id !== null);
    // A republish of the live version keeps the photos it shows, also ones the draft has since replaced: the profile's and the menu's.
    const catalog = input.source === "live" ? await catalogRead : null;
    const live = input.source === "live" ? [...liveMediaIds(content.json), ...(catalog ? catalogImageIds(catalog) : [])] : [];
    return loadPublicationMedia(env.DB, page.id, page.business_id, brandAssetIds, live);
  })();
  const paletteRead = (async () => classicPaletteColors(env.DB, await brandRead))();
  const soldOutRead = (async () => await catalogRead ? loadSoldOut(env.DB, page.id, new Date()) : new Map<string, string>())();
  // The schedules this publish puts on the page (publication-schedules.ts): one read, and a planned start's own row after it.
  const effectsRead = loadPublicationSchedules(env.DB, { pageId: page.id,
    shownJson: input.source === "live" && !input.ownerAsked ? page.shown_schedules : null,
    transition: input.scheduledTransition, changedScheduleId: input.changedScheduleId });
  const livePhotosRead = (async () => {
    await effectsRead;
    return input.source === "live" && input.trustLivePhotos ? livePublicationMedia(env.DB, page.id) : undefined;
  })();
  const wifiRead = (async () => {
    await Promise.allSettled([livePhotosRead]); // its turn in the chain only: a failure there is its own
    return env.DB.prepare(`SELECT f.id,f.enabled,f.fields_json,a.assigned FROM wifi_forms f
      LEFT JOIN page_feature_assignments a ON a.page_id=f.page_id AND a.feature_id='wifi_leads' WHERE f.page_id=?`)
      .bind(page.id).first<{ id: string; enabled: number; fields_json: string; assigned: number | null }>();
  })();
  const programRead = (async () => {
    await wifiRead;
    return tierHasFeature(page.plan_tier, "loyalty") ? getProgram(env.DB, page.business_id) : null;
  })();
  await Promise.allSettled([brandRead, contentRead, mediaRead, paletteRead, revisionRead, catalogRead, soldOutRead,
    effectsRead, livePhotosRead, wifiRead, programRead]);

  const brand = await brandRead;
  const content = await contentRead;
  const media = await mediaRead;
  const mediaBySourceId = new Map(media.map((asset) => [asset.id, asset]));
  const entitlement = getEntitlements(page.plan_tier);
  const catalogRevision = await revisionRead;
  const catalog = await catalogRead;
  if (catalogRevision > 0 && !catalog) throw new DomainError("published_catalog_snapshot_missing", 409);
  const effects = await effectsRead;
  // A live bundle offer's own photo and sticker live on the offer schedule, not in the page's media references.
  await addOfferPublicationMedia(env.DB, { pageId: page.id, businessId: page.business_id }, effects, media, mediaBySourceId);
  const profile = applyBusinessBrandSettings(
    loadProfile(content, new Set(mediaBySourceId.keys()), "/media"), brand,
  );
  const wifiForm = await wifiRead;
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
  if (effective.catalog) effective.catalog = applySoldOut(effective.catalog, await soldOutRead);
  effective.profile.catalogEnabled = entitlement.catalog;
  // The analytics pack (T3/T4): every button marked and the tap counter on the page; other tiers get neither.
  effective.profile.analyticsPageId = page.id;
  // Checkout offers run on the café's clock (the same zone the server checks them in, routes/pager.ts), not the guest's phone.
  // The owner's own pick of a zone wins over the page's clock and over hours a planned change wrote; no pick, no change.
  const picked = pickedZone(effective.profile.cafeTimeZone);
  if (picked) {
    effective.profile.pageTimeZone = picked;
    if (effective.profile.openingWeek) effective.profile.openingWeek = { ...effective.profile.openingWeek, timezone: picked };
  } else effective.profile.pageTimeZone = page.timezone ?? "Africa/Cairo";
  // When guests' orders can be sent: the same plan goes into the snapshot (the order route) and the page data (the phone).
  // A page that was never live follows its times from the start; a live one is only turned on by its owner's own Publish.
  const orderHoursOn = input.ownerPublish === true || page.order_hours_on === 1 || page.published_publication_id === null;
  effective.profile.orderPlan = compileOrderPlan(effective.profile, { now: new Date(), on: orderHoursOn }).plan;
  effective.profile.analyticsActions = analyticsActionsFor(page.plan_tier, effective.profile);
  effective.profile.analyticsEnabled = tierHasFeature(page.plan_tier, "analyticsPack");
  effective.profile.waiterScan = tierHasFeature(page.plan_tier, "waiterScan");
  // The page carries the loyalty line as it is now; a later change on the Loyalty screen reaches the page at the next publish.
  // Loyalty is tier 4: below it the page carries no loyalty line and asks for no stamps.
  const program = await programRead;
  effective.profile.loyalty = program ? pageLoyalty(program) : null;
  const presentation = presentationOf({ businessTypePresetId: page.business_type_preset_id,
    orderModes: (effective.profile as { orderModes?: unknown }).orderModes }, brand, await paletteRead);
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
    ...(orderHoursOn ? { orderHoursOn: 1 } : {}),
    brand: {
      businessId: brand.businessId, revision: brand.revision, paletteId: brand.paletteId,
      logoAssetId: brand.logoAssetId, coverAssetId: brand.coverAssetId, updatedAt: brand.updatedAt,
      ...(brand.siteTemplateId ? { siteTemplateId: brand.siteTemplateId } : {}), // only when set: a classic snapshot is unchanged
    },
    presentation,
    profile: effective.profile,
    catalog: effective.catalog,
    // Not on the page: what a later publish the owner did not ask for may carry (publication-schedules.ts).
    scheduleEffects: effects,
  };
  if (effective.catalog) effective.profile.liveOffers = liveOffersOf(effective.catalog);
  // The page in its own language and, with the owner's language switch on, the other one (publication-pages.ts).
  const { primary, second } = await renderPublicationPages({
    slug: page.slug, profile: effective.profile, manifestPrefix, pageUrl: publicProfileUrlForSlug(env, page.slug), assets: env.ASSETS,
    render: (model, pageUrl) => template.renderProfile(model, {
      catalog: effective.catalog,
      // Live orders to the cashier (the pager) are tier 3 and up; a tier 2 page's dine-in cart shows the waiter's order code.
      publicPageSlug: page.operates === 1 && tierHasFeature(page.plan_tier, "cashierRing") ? page.slug : null,
      // The link preview's og:url and og:image need the public origin; without it the page carries the text tags only.
      pageUrl,
      // The page's menu version, for its `/v` file (public-static-version.ts): a guest with the page open sees menu changes without a reload.
      version: true,
      siteTemplateId: presentation.siteTemplate ?? null, // the business's guest page template; absent is the classic page
    }),
  });
  const { files: siteFiles, bytes, sha256 } = primary;
  const languageManifest = languagePageManifest(siteFiles, second);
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
      ...siteFiles.map((file) => ({ key: file.key, contentType: file.contentType, byteLength: file.bytes.byteLength, sha256: file.sha256 })),
      ...languageManifest.artifacts,
    ],
    // The same page in the other language, written at b/<slug>/<language> while this publication is live (public-static-host.ts).
    languagePage: languageManifest.languagePage,
    catalog: catalog && catalogKey && catalogSha && catalogBytes
      ? { revision: catalog.revision, key: catalogKey, contentType: "application/json", byteLength: catalogBytes.byteLength, sha256: catalogSha }
      : null,
    media: mediaEntries,
  };
  await storeSiteAssets(env.PUBLIC_OUTPUT, siteFiles);
  // The service worker and the other plain files the page loads from the static host. Not fatal: the page works without them online.
  await storeSharedStaticFiles(env, assetsSource(env.ASSETS)).catch((error: unknown) =>
    console.error(JSON.stringify({ code: "static_shared_files_failed", reason: error instanceof Error ? error.message : "unknown" })));
  await writeAndVerify(env.PUBLIC_OUTPUT, htmlKey, bytes, sha256, "text/html; charset=utf-8");
  await storeLanguagePage(env.PUBLIC_OUTPUT, second);
  if (wifiQrArtifact) await writeAndVerify(env.PUBLIC_OUTPUT, wifiQrArtifact.key, wifiQrArtifact.bytes, wifiQrArtifact.sha256, "image/svg+xml");
  if (catalogBytes && catalogKey && catalogSha) {
    await writeAndVerify(env.PUBLIC_OUTPUT, catalogKey, catalogBytes, catalogSha, "application/json");
  }
  // A live republish that trusts the live photos (trustLivePhotos) skips their R2 checks; the owner's own Publish and timed
  // schedule publishes still check every photo (owner, Dec 19).
  await writePublicDerivatives(env, media, await livePhotosRead);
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
    input.source === "live" ? null : content.json, readAt, input.source === "live" || picked === page.timezone ? null : picked);
  // The static host's b/<slug> copies follow the new pointer, and only this page's URLs are purged. A failure here leaves the
  // queue row that activation wrote, and the cron finishes it; the publication itself is already live in D1.
  const staticSynced = await refreshStaticPage(env, page.id, { sha256, bytes });
  return { ...response, replayed: false, staticSynced };
}

/** A real time zone the owner picked, else null. */
function pickedZone(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  try { new Intl.DateTimeFormat("en", { timeZone: value }); return value; } catch { return null; }
}

function loadProfile(row: { json: string; language: "en" | "ar" }, mediaIds: ReadonlySet<string>, mediaBasePath: string): BusinessProfileViewModel {
  try {
    const value: unknown = JSON.parse(row.json);
    validatePublishableProfile(value);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid_profile");
    const partial = value as Partial<BusinessProfileViewModel>;
    if (partial.language !== undefined && partial.language !== "en" && partial.language !== "ar") throw new Error("invalid_profile");
    if (collectMediaIds(partial as BusinessProfileViewModel).some((id) => !mediaIds.has(id))) throw new DomainError("publication_media_reference_missing", 409);
    const profile = guestFirstProfile(withProfileDraftDefaults(partial, partial.language ?? row.language));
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
 * need the media list or the other artifacts read the R2 copy (`readFullManifest` in publication-rollback.ts).
 */
function d1Manifest(manifest: unknown): unknown {
  const full = manifest as { artifacts?: unknown[]; media?: unknown[] } & Record<string, unknown>;
  const { artifacts = [], media = [], ...rest } = full;
  return { ...rest, artifacts: artifacts.slice(0, 1), artifactCount: artifacts.length, mediaCount: media.length, fullManifestInR2: true };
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
  /** When this publish began reading the page. */
  readAt: string,
  /** The zone the owner picked, when this publish moves the page's clock to it. */
  zone: string | null,
): Promise<void> {
  // The pointer update also guards a first publish: no schedule may have changed since it read them, because a planned
  // start completes without publishing while the page has no publication.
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
        AND (published_publication_id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM page_schedules WHERE page_id = business_pages.id AND updated_at >= ?))
        AND (? IS NULL OR EXISTS (
          SELECT 1 FROM page_schedule_work w JOIN page_schedules s
            ON s.id = w.schedule_id AND s.page_id = w.page_id AND s.generation = w.generation
          WHERE w.id = ? AND w.schedule_id = ? AND w.page_id = ? AND w.generation = ?
            AND w.transition = ? AND w.state = 'claimed'
            AND s.id = ? AND s.page_id = ? AND s.generation = ? AND s.state = ?
        ))`)
      .bind(response.publicationId, response.version, createdAt, input.pageId, input.businessId,
        input.expectedDraftRevision, page.publication_version, page.published_publication_id, response.publicationId, input.pageId,
        readAt, input.scheduledTransition?.workId ?? null, input.scheduledTransition?.workId ?? null,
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
      SELECT ?, ?, ?, ?, 'publication', ?, 'succeeded', ?, ? WHERE EXISTS (
        SELECT 1 FROM business_pages WHERE id = ? AND published_publication_id = ?
      )`)
      .bind(crypto.randomUUID(), input.actorId, input.auditOperation ?? "publication.activate", input.businessId, response.publicationId,
        JSON.stringify({ pageId: input.pageId, version: response.version }), createdAt, input.pageId, response.publicationId),
    ...(zone ? [db.prepare("UPDATE business_pages SET timezone = ? WHERE id = ? AND published_publication_id = ?")
      .bind(zone, input.pageId, response.publicationId)] : []),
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
