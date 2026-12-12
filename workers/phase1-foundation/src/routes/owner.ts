// Owns authenticated owner business-page routes and owner authorization fences; excludes staff/public routes.
import { publicPageUrl } from "../domain/public-page-url";
import { operatingPageCondition } from "../domain/operating-pages";
import { Hono } from "hono";
import type { Context } from "hono";
import { z } from "zod";
import { authenticateOwner, resolveOwnerClaims } from "../security/identity";
import { localOwnerDemo } from "../security/identity";
import { redeemOwnerInvitation } from "../security/invitations";
import type { AppVariables, Env } from "../env";
import { getPageAnalyticsReport } from "../domain/analytics";
import { getOwnerWifiForm, saveOwnerWifiForm, saveTrackingSettings, trackingSelectionForPublication, ownerTrackingOptions } from "../domain/owner-features";
import { DomainError } from "../domain/errors";
import { updateSection } from "../domain/drafts";
import { getOwnerDraftPage, listOwnerBusinessPages, reorderOwnerSections, setOwnerSectionEnabled } from "../domain/owner-pages";
import { publishPage } from "../domain/publication";
import { getProgram } from "../domain/loyalty";
import { pageLoyalty } from "../domain/loyalty-page-line";
import { deletePrivateMedia, uploadOwnerPhoto, uploadPrivateMedia } from "../domain/media";
import { OWNER_PHOTO_MAX_BYTES } from "../domain/media-slots";
import { quoteCsvCell } from "./csv";
import { getBusinessPlanUsage } from "../domain/entitlements";
import collaboratorsRoutes from "./owner-collaborators";
import catalogRoutes from "./owner-catalog";
import scheduleRoutes from "./owner-schedules";
import pagerRoutes from "./owner-pager";
import loyaltyRoutes from "./owner-loyalty";
import counterRoutes from "./owner-counter";
import { input, identifier, revision, authorizeOwnerRoute, authorizeOwnerPreview } from "./owner-route-helpers";
import { getBusinessEntitlements } from "../domain/entitlements";
import { assignBusinessPalette, listProfilePalettes } from "../domain/palettes";
import { listBusinessTypePresets } from "../domain/profile-presentation";
import { getBusinessBrandSettings } from "../domain/staff-brand";
import { applyBusinessBrandSettings, applyMediaContentTypes, attachPreviewWindows, previewCatalogMedia } from "../domain/publication-media";
import { resolveProfilePresentation } from "../domain/profile-presentation";
import { getEntitlements } from "../domain/entitlements";
import { getProfileTemplate } from "../profile-templates";
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import { withProfileDraftDefaults } from "../profile-ui/profile-draft-defaults";
import { getDraftCatalogPreview, productImageIds, publishedShapeOfPreview } from "../domain/catalog";
import { applyOfferEffectsToCatalog, liveOffersOf, loadLiveOfferEffects } from "../domain/schedule-effects";
import { withSoldOut } from "../domain/catalog-sold-out";
export { input, identifier, revision, authorizeOwnerRoute } from "./owner-route-helpers";
type App = { Bindings: Env; Variables: AppVariables };
type APIContext = Context<App>;
const owner = "/owner/businesses/:businessId/pages/:pageId";
const utcDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "invalid_utc_day");
const leadFilterSchema = z.object({ search: z.string().max(100).optional(), formId: identifier.optional(),
  fromUtcDay: utcDay.optional(), throughUtcDay: utcDay.optional() }).strict();
const leadQuerySchema = leadFilterSchema.extend({ limit: z.coerce.number().int().min(1).max(100).default(50) });
export function scope(context: APIContext) { return { businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "", actorId: context.get("actor").subject }; }
const router = new Hono<App>();
router.use("/owner/businesses/:businessId/*", async (context, next) => {
  context.header("cache-control", "private, no-store");
  return authenticateOwner(context, next);
});
router.route("/", catalogRoutes);
router.route("/", collaboratorsRoutes);
router.route("/", scheduleRoutes);
router.route("/", pagerRoutes);
router.route("/", loyaltyRoutes);
router.route("/", counterRoutes);

router.get("/owner/businesses/:businessId/plan-usage", async (context) => {
  context.header("cache-control", "private, no-store");
  const actor = context.get("ownerActor");
  if (!actor) throw new DomainError("owner_identity_missing", 401);
  const businessId = context.req.param("businessId") ?? "";
  const membership = await context.env.DB.prepare(`SELECT 1 AS allowed FROM owner_memberships
    WHERE identity_id=? AND business_id=? AND active=1`).bind(actor.identityId, businessId).first<{ allowed: number }>();
  if (!membership) return context.json({ error: "forbidden" }, 403);
  return context.json(await getBusinessPlanUsage(context.env.DB, businessId));
});

router.get("/owner/businesses/:businessId/profile-palettes", async (context) => {
  context.header("cache-control", "private, no-store");
  const actor = context.get("ownerActor");
  if (!actor) return context.json({ error: "unauthorized" }, 401);
  const businessId = context.req.param("businessId") ?? "";
  const membership = await context.env.DB.prepare(`SELECT 1 AS allowed FROM owner_memberships
    WHERE identity_id=? AND business_id=? AND active=1`).bind(actor.identityId, businessId).first<{ allowed: number }>();
  if (!membership) return context.json({ error: "forbidden" }, 403);
  return context.json({ palettes: await listProfilePalettes(context.env.DB, true),
    brand: await getBusinessBrandSettings(context.env.DB, businessId) });
});

router.get("/owner/businesses/:businessId/business-type-presets", async (context) => {
  context.header("cache-control", "private, no-store");
  const actor = context.get("ownerActor");
  if (!actor) return context.json({ error: "unauthorized" }, 401);
  const membership = await context.env.DB.prepare(`SELECT 1 AS allowed FROM owner_memberships
    WHERE identity_id=? AND business_id=? AND active=1`).bind(actor.identityId, context.req.param("businessId")).first();
  if (!membership) return context.json({ error: "forbidden" }, 403);
  return context.json({ presets: listBusinessTypePresets() });
});

router.put("/owner/businesses/:businessId/palette", async (context) => {
  context.header("cache-control", "private, no-store");
  const actor = context.get("ownerActor");
  if (!actor) return context.json({ error: "unauthorized" }, 401);
  const businessId = context.req.param("businessId") ?? "";
  const membership = await context.env.DB.prepare(`SELECT 1 AS allowed FROM owner_memberships
    WHERE identity_id=? AND business_id=? AND membership_kind='owner' AND active=1`).bind(actor.identityId, businessId).first();
  if (!membership) return context.json({ error: "forbidden" }, 403);
  const entitlements = await getBusinessEntitlements(context.env.DB, businessId);
  if (!entitlements.canChoosePalette) return context.json({ error: "forbidden" }, 403);
  const body = await input(context, z.object({ expectedRevision: revision, paletteId: identifier }).strict());
  return context.json(await assignBusinessPalette(context.env.DB, { businessId, ...body, actorId: actor.identityId }));
});

// Invitation redemption is the only pre-mapping path: authority comes from a verified Access assertion (or, in local test auth only, the local owner headers).
router.post("/owner/invitations/redeem", async (context) => {
  context.header("cache-control", "private, no-store");
  const demoConfigPresent = context.env.LOCAL_OWNER_DEMO !== undefined ||
    context.env.LOCAL_OWNER_DEMO_DATABASE_NAME !== undefined || context.env.LOCAL_OWNER_DEMO_PERSIST_DIRECTORY !== undefined;
  if (demoConfigPresent) return context.json({ error: "local_owner_demo_unavailable" }, 503);
  const claims = await resolveOwnerClaims(context);
  if (!claims) return context.json({ error: "unauthorized" }, 401);
  const body = await input(context, z.object({ token: z.string().min(20).max(512) }).strict());
  const result = await redeemOwnerInvitation(context.env.DB, { token: body.token, claims });
  if (!result.redeemed) return context.json({ error: "invitation_invalid" }, 403);
  return context.json({ redeemed: true });
});

router.get("/owner/discovery", authenticateOwner, async (context) => {
  context.header("cache-control", "private, no-store");
  const actor = context.get("ownerActor")!;
  if (actor.isLocalDemoOwner) {
    const row = await context.env.DB.prepare(`SELECT b.name,p.title,p.slug,p.page_kind AS pageKind,
      CASE WHEN ${operatingPageCondition("p")} THEN 1 ELSE 0 END AS operates
      FROM businesses b JOIN business_pages p ON p.business_id=b.id
      WHERE b.id=? AND p.id=? AND p.deleted_at IS NULL`)
      .bind(localOwnerDemo.businessId, localOwnerDemo.pageId)
      .first<{ name: string; title: string; slug: string; pageKind: string; operates: number }>();
    if (!row) return context.json({ error: "local_owner_demo_unavailable" }, 503);
    return context.json({ isLocalDemoOwner: true, businesses: [{ businessId: localOwnerDemo.businessId, name: row.name,
      membershipKind: "owner", pages: [{ pageId: localOwnerDemo.pageId, pageKind: row.pageKind, title: row.title, slug: row.slug, operatesInStore: row.operates === 1 }] }] });
  }
  const businesses = await listOwnerBusinessPages(context.env.DB, {
    identityId: actor.identityId, issuer: actor.issuer, subject: actor.subject,
  });
  return context.json({ isLocalDemoOwner: false, businesses });
});

router.get(owner + "/draft", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:read");
  if (denied) return denied;
  return context.json(await getOwnerDraftPage(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
  }));
});

router.get(owner + "/preview/media/:assetFile", async (context) => {
  const denied = await authorizeOwnerPreview(context);
  if (denied) return denied;
  const businessId = context.req.param("businessId") ?? "";
  const pageId = context.req.param("pageId") ?? "";
  const assetFile = context.req.param("assetFile") ?? "";
  const extension = assetFile.endsWith(".webp") ? ".webp" : assetFile.endsWith(".avif") ? ".avif" : "";
  if (!extension) return context.json({ error: "not_found" }, 404);
  const assetId = assetFile.slice(0, -extension.length);
  const asset = await context.env.DB.prepare(`SELECT object_key,content_type,byte_length,sha256 FROM media_assets
    WHERE id=? AND business_id=? AND privacy='private' AND (page_id=? OR id IN
      (SELECT logo_media_asset_id FROM business_brand_settings WHERE business_id=?) OR id IN
      (SELECT cover_media_asset_id FROM business_brand_settings WHERE business_id=?))
      AND media_role IN ('original','draft') AND deleted_at IS NULL`)
    .bind(assetId, businessId, pageId, businessId, businessId)
    .first<{ object_key: string; content_type: string; byte_length: number; sha256: string }>();
  if (!asset || asset.content_type !== (extension === ".webp" ? "image/webp" : "image/avif") || !/^[a-f0-9]{64}$/.test(asset.sha256) ||
    !Number.isSafeInteger(asset.byte_length) || asset.byte_length < 0 || !asset.object_key.startsWith(`private/${businessId}/`)) return context.json({ error: "not_found" }, 404);
  const object = await context.env.PRIVATE_MEDIA.get(asset.object_key);
  if (!object) return context.json({ error: "not_found" }, 404);
  const bytes = await object.arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (digest !== asset.sha256 || bytes.byteLength !== asset.byte_length) return context.json({ error: "not_found" }, 404);
  return new Response(bytes, { headers: { "content-type": asset.content_type, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
});

router.get(owner + "/preview", async (context) => {
  const denied = await authorizeOwnerPreview(context);
  if (denied) return denied;
  const pageId = context.req.param("pageId") ?? "";
  const businessId = context.req.param("businessId") ?? "";
  const row = await context.env.DB.prepare(`SELECT p.id,p.template_id,p.business_id,p.business_type_preset_id,p.language,b.plan_tier,s.content_json
    FROM business_pages p JOIN businesses b ON b.id=p.business_id JOIN page_sections s ON s.page_id=p.id AND s.section_kind='profile-view'
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL AND p.archived_at IS NULL`)
    .bind(pageId, businessId).first<{ id: string; template_id: string; business_id: string; business_type_preset_id: string; language: string; plan_tier: string | null; content_json: string }>();
  if (!row) return context.json({ error: "not_found" }, 404);
  const template = getProfileTemplate(row.template_id);
  if (!template) return context.json({ error: "unknown_template" }, 422);
  try {
    const brand = await getBusinessBrandSettings(context.env.DB, businessId);
    const presentation = await resolveProfilePresentation(context.env.DB, { businessTypePresetId: row.business_type_preset_id, orderModes: (JSON.parse(row.content_json) as { orderModes?: unknown }).orderModes }, brand);
    const model = await applyMediaContentTypes(context.env.DB, applyBusinessBrandSettings(withProfileDraftDefaults(JSON.parse(row.content_json) as Partial<BusinessProfileViewModel>, row.language), brand), businessId);
    if (model.wifi) {
      const wifiForm = await context.env.DB.prepare(`SELECT f.enabled,f.fields_json,a.assigned FROM wifi_forms f
        LEFT JOIN page_feature_assignments a ON a.page_id=f.page_id AND a.feature_id='wifi_leads' WHERE f.page_id=?`)
        .bind(pageId).first<{ enabled: number; fields_json: string; assigned: number | null }>();
      const fields = wifiForm?.enabled === 1 && wifiForm.assigned === 1
        ? JSON.parse(wifiForm.fields_json) as NonNullable<BusinessProfileViewModel["wifi"]>["fields"] : [];
      model.wifi = { ...model.wifi, fields, formEnabled: fields.length > 0 };
    }
    model.presentation = presentation;
    model.catalogEnabled = getEntitlements(row.plan_tier).catalog;
    model.mediaBasePath = `${owner.replace(":businessId", encodeURIComponent(businessId)).replace(":pageId", encodeURIComponent(pageId))}/preview/media`;
    const tracking = await trackingSelectionForPublication(context.env.DB, { businessId, pageId, eligibleProductIds: [] });
    model.analyticsPageId = pageId;
    model.editorCatalogReference = `${owner.replace(":businessId", encodeURIComponent(businessId)).replace(":pageId", encodeURIComponent(pageId))}/preview/catalog.json`;
    model.analyticsActions = tracking.actions;
    model.loyalty = pageLoyalty(await getProgram(context.env.DB, businessId));
    const draftCatalog = getEntitlements(row.plan_tier).catalog
      ? await getDraftCatalogPreview(context.env.DB, { businessId, pageId }) : null;
    // ?view=customer: the draft rendered exactly as publishing renders a page (no pills or examples; intro and customer
    // scripts), with the catalog in its published shape. No pager target, so an on-site order from it rings nobody.
    const customer = context.req.query("view") === "customer";
    const previewCatalog = draftCatalog ? await attachPreviewWindows(context.env.DB, businessId, draftCatalog) : null;
    const catalog = previewCatalog ? await withSoldOut(context.env.DB, pageId, customer ? publishedShapeOfPreview(previewCatalog) : previewCatalog) : null;
    if (catalog) model.liveOffers = liveOffersOf(applyOfferEffectsToCatalog(catalog, await loadLiveOfferEffects(context.env.DB, pageId)));
    if (catalog) model.catalogMedia = await previewCatalogMedia(context.env.DB, businessId, catalog.products.flatMap(productImageIds), model.mediaBasePath);
    return context.html(template.renderProfile(model, { editor: !customer, catalog }), 200, { "cache-control": "private, no-store" });
  } catch {
    return context.json({ error: "invalid_profile_view" }, 422);
  }
});

router.put(owner + "/sections/:sectionKind", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:edit");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision, content: z.unknown() }).strict());
  const result = await updateSection(context.env.DB, { businessId: context.req.param("businessId") ?? "",
    pageId: context.req.param("pageId") ?? "", sectionKind: context.req.param("sectionKind") ?? "",
    content: body.content, expectedRevision: body.expectedRevision, actorId: context.get("ownerActor")!.identityId });
  return context.json({ revision: result });
});

router.patch(owner + "/sections/:sectionKind/visibility", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:edit");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision, enabled: z.boolean() }).strict());
  const result = await setOwnerSectionEnabled(context.env.DB, { businessId: context.req.param("businessId") ?? "",
    pageId: context.req.param("pageId") ?? "", sectionKind: context.req.param("sectionKind") ?? "",
    enabled: body.enabled, expectedRevision: body.expectedRevision, actorId: context.get("ownerActor")!.identityId });
  return context.json({ revision: result });
});

router.put(owner + "/section-order", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:edit");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision, sectionKinds: z.array(identifier).min(1).max(100) }).strict());
  const result = await reorderOwnerSections(context.env.DB, { businessId: context.req.param("businessId") ?? "",
    pageId: context.req.param("pageId") ?? "", sectionKinds: body.sectionKinds,
    expectedRevision: body.expectedRevision, actorId: context.get("ownerActor")!.identityId });
  return context.json({ revision: result });
});

router.post(owner + "/publish", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:publish");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedDraftRevision: revision,
    operationId: identifier, idempotencyKey: identifier }).strict());
  const result = await publishPage(context.env, { businessId: context.req.param("businessId") ?? "",
    pageId: context.req.param("pageId") ?? "", actorId: context.get("ownerActor")!.identityId,
    ...body });
  return context.json({ ...result, publicUrl: await publicPageUrl(context.env, context.req.param("businessId") ?? "", context.req.param("pageId") ?? "") });
});

router.get(owner + "/media", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:read");
  if (denied) return denied;
  const rows = await context.env.DB.prepare(`SELECT m.id,m.content_type AS contentType,m.byte_length AS byteLength,m.sha256,
    (SELECT rendition_asset_id FROM media_asset_renditions WHERE media_asset_id=m.id) AS companionAssetId,
    m.width,m.height,m.created_at AS createdAt,(SELECT COUNT(*) FROM page_media_references r WHERE r.media_asset_id=m.id)+(SELECT COUNT(*) FROM business_brand_settings b WHERE b.business_id=m.business_id AND (b.logo_media_asset_id=m.id OR b.cover_media_asset_id=m.id)) AS referencesCount
    FROM media_assets m WHERE m.business_id=? AND m.page_id=? AND m.privacy='private' AND m.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM media_asset_renditions r WHERE r.rendition_asset_id=m.id) ORDER BY m.created_at DESC LIMIT 500`)
    .bind(context.req.param("businessId"), context.req.param("pageId")).all();
  return context.json({ assets: rows.results ?? [] });
});

router.post(owner + "/media", async (context) => {
  const denied = await authorizeOwnerRoute(context, "media:upload");
  if (denied) return denied;
  const contentType = context.req.header("content-type") ?? "";
  if (contentType.toLowerCase().startsWith("multipart/form-data")) {
    const maxBodyBytes = OWNER_PHOTO_MAX_BYTES * 2 + 8_192;
    const declaredLength = Number(context.req.header("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) throw new DomainError("invalid_media_size", 413);
    const body = await readBodyWithLimit(context.req.raw, maxBodyBytes);
    const form = await new Request(context.req.raw.url, { method: "POST", headers: context.req.raw.headers,
      body: body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer }).formData().catch(() => {
      throw new DomainError("media_photo_required", 400);
    });
    const photo = form.get("photo");
    const companion = form.get("companion");
    const slot = form.get("slot");
    if (!(photo instanceof File) || typeof slot !== "string" || (companion !== null && !(companion instanceof File))) {
      throw new DomainError("media_photo_required", 400);
    }
    if (photo.size > OWNER_PHOTO_MAX_BYTES || (companion instanceof File && companion.size > OWNER_PHOTO_MAX_BYTES)) throw new DomainError("invalid_media_size", 413);
    const stored = await uploadOwnerPhoto(context.env, { actorId: context.get("ownerActor")!.identityId,
      businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }, {
      slot, preview: form.get("preview"),
      photo: { bytes: new Uint8Array(await photo.arrayBuffer()), contentType: photo.type },
      ...(companion instanceof File ? { companion: { bytes: new Uint8Array(await companion.arrayBuffer()), contentType: companion.type } } : {}),
    });
    return context.json({ id: stored.photo.id, companionAssetId: stored.companion?.id ?? null, contentType: stored.photo.contentType,
      byteLength: stored.photo.byteLength, sha256: stored.photo.sha256, width: stored.photo.width, height: stored.photo.height }, 201);
  }
  if (!contentType) throw new DomainError("media_type_required", 415);
  const bytes = new Uint8Array(await context.req.arrayBuffer());
  const asset = await uploadPrivateMedia(context.env, { actorId: context.get("ownerActor")!.identityId,
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }, { bytes, contentType });
  return context.json({ id: asset.id, contentType: asset.contentType, byteLength: asset.byteLength, sha256: asset.sha256 }, 201);
});

async function readBodyWithLimit(request: Request, maxBytes: number): Promise<Uint8Array> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new DomainError("invalid_media_size", 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

router.delete(owner + "/media/:assetId", async (context) => {
  const denied = await authorizeOwnerRoute(context, "media:upload");
  if (denied) return denied;
  await deletePrivateMedia(context.env, { actorId: context.get("ownerActor")!.identityId,
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }, context.req.param("assetId") ?? "");
  return context.body(null, 204);
});

router.get(owner + "/wifi-form", async (context) => {
  const denied = await authorizeOwnerRoute(context, "leads:read", "wifi-form");
  if (denied) return denied;
  const ownerActor = context.get("ownerActor")!;
  return context.json(await getOwnerWifiForm(context.env.DB, { identityId: ownerActor.identityId, issuer: ownerActor.issuer,
    subject: ownerActor.subject, businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }));
});

router.put(owner + "/wifi-form", async (context) => {
  const denied = await authorizeOwnerRoute(context, "leads:read", "wifi-form");
  if (denied) return denied;
  const ownerActor = context.get("ownerActor")!;
  const ownerMembership = await context.env.DB.prepare(`SELECT 1 AS allowed FROM owner_memberships
    WHERE identity_id=? AND business_id=? AND membership_kind='owner' AND active=1`)
    .bind(ownerActor.identityId, context.req.param("businessId")).first<{ allowed: number }>();
  if (ownerMembership?.allowed !== 1) return context.json({ error: "forbidden" }, 403);
  const body = await input(context, z.object({ expectedRevision: z.number().int().nonnegative(), enabled: z.boolean(),
    retentionDays: z.number().int().min(1).max(7), fields: z.array(z.object({ name: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
      type: z.enum(["text", "email", "phone", "number"]), required: z.boolean(), label: z.string().trim().min(1).max(80) }).strict()).max(20),
  }).strict());
  return context.json(await saveOwnerWifiForm(context.env.DB, { identityId: ownerActor.identityId, issuer: ownerActor.issuer,
    subject: ownerActor.subject, businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "", ...body }));
});

router.get(owner + "/tracking", async (context) => {
  const denied = await authorizeOwnerRoute(context, "tracking:manage");
  if (denied) return denied;
  return context.json(await ownerTrackingOptions(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
  }));
});

router.put(owner + "/tracking", async (context) => {
  const denied = await authorizeOwnerRoute(context, "tracking:manage");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: z.number().int().nonnegative(),
    actions: z.array(z.string().min(1).max(140)).max(80),
    productIds: z.array(identifier).max(80),
  }).strict());
  return context.json(await saveTrackingSettings(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "", ...body,
    updatedAt: new Date().toISOString(),
  }));
});

router.get(owner + "/tracking/report", async (context) => {
  const denied = await authorizeOwnerRoute(context, "tracking:manage");
  if (denied) return denied;
  const range = z.object({ fromUtcDay: z.string(), throughUtcDay: z.string() }).parse(context.req.query());
  const pageId = context.req.param("pageId") ?? "";
  const businessId = context.req.param("businessId") ?? "";
  const config = await context.env.DB.prepare(`SELECT selected_actions_json AS actions,selected_product_ids_json AS products
    FROM page_tracking_settings WHERE page_id=?`).bind(pageId)
    .first<{ actions: string; products: string }>();
  const labels = await context.env.DB.prepare(`SELECT b.name AS businessName,p.title AS pageName
    FROM business_pages p JOIN businesses b ON b.id=p.business_id WHERE p.id=? AND p.business_id=?`)
    .bind(pageId, businessId).first<{ businessName: string; pageName: string }>();
  if (!labels) return context.notFound();
  const report = await getPageAnalyticsReport(context.env.GA4_REPORTS, { businessId, pageId, ...range,
    actions: config ? JSON.parse(config.actions) as string[] : [], productIds: config ? JSON.parse(config.products) as string[] : [] });
  return context.json({ businessId, pageId, ...labels, viewsSource: "cloudflare-web-analytics",
    trackingSource: "ga4-data-api", ...report });
});

router.get(owner + "/leads", async (context) => {
  const denied = await authorizeOwnerRoute(context, "leads:read");
  if (denied) return denied;
  const query = leadQuerySchema.parse(context.req.query());
  const pageId = context.req.param("pageId") ?? "";
  const filter = resolveLeadFilter(query, new Date());
  const where = ["page_id=?", "expires_at>?", ...filter.clauses];
  const bindings: unknown[] = [pageId, new Date().toISOString(), ...filter.bindings];
  if (query.search) {
    where.push(`EXISTS (SELECT 1 FROM json_each(wifi_leads.values_json) AS field WHERE field.type='text' AND instr(lower(field.value),lower(?))>0)`);
    bindings.push(query.search);
  }
  const rows = await context.env.DB.prepare(`SELECT id,form_id AS formId,values_json AS valuesJson,created_at AS createdAt,expires_at AS expiresAt
    FROM wifi_leads WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT ?`)
    .bind(...bindings, query.limit)
    .all<{ id: string; formId: string; valuesJson: string; createdAt: string; expiresAt: string }>();
  const leads = (rows.results ?? []).map((row) => ({ id: row.id, formId: row.formId,
    values: JSON.parse(row.valuesJson) as Record<string, string>, createdAt: row.createdAt, expiresAt: row.expiresAt }));
  const form = await context.env.DB.prepare("SELECT id FROM wifi_forms WHERE page_id=?").bind(pageId).first<{ id: string }>();
  await auditOwnerLeadAccess(context, "wifi_lead.search", { count: leads.length, searched: Boolean(query.search),
    filteredByForm: Boolean(query.formId), filteredByDate: Boolean(query.fromUtcDay) });
  return context.json({ pageId, sources: form ? [{ formId: form.id, label: "Wi-Fi form" }] : [], leads });
});

router.get(owner + "/leads.csv", async (context) => {
  const denied = await authorizeOwnerRoute(context, "leads:export");
  if (denied) return denied;
  const query = leadFilterSchema.parse(context.req.query());
  const pageId = context.req.param("pageId") ?? "";
  const filter = resolveLeadFilter(query, new Date());
  const where = ["page_id=?", "expires_at>?", ...filter.clauses];
  const bindings: unknown[] = [pageId, new Date().toISOString(), ...filter.bindings];
  if (query.search) {
    where.push(`EXISTS (SELECT 1 FROM json_each(wifi_leads.values_json) AS field WHERE field.type='text' AND instr(lower(field.value),lower(?))>0)`);
    bindings.push(query.search);
  }
  const rows = await context.env.DB.prepare(`SELECT id,values_json AS valuesJson,created_at AS createdAt FROM wifi_leads
    WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT 1000`)
    .bind(...bindings).all<{ id: string; valuesJson: string; createdAt: string }>();
  const fields = [...new Set((rows.results ?? []).flatMap((row) => Object.keys(JSON.parse(row.valuesJson) as object)))];
  // Column headings are the labels the owner gave each field (field keys are generated ids); a removed field keeps its key.
  const form = await context.env.DB.prepare("SELECT fields_json AS fieldsJson FROM wifi_forms WHERE page_id=?").bind(pageId)
    .first<{ fieldsJson: string }>();
  const labelByKey = new Map((form ? JSON.parse(form.fieldsJson) as Array<{ name: string; label: string }> : [])
    .map((field) => [field.name, field.label.trim() || field.name]));
  const csv = [["id", "created_at", ...fields.map((field) => labelByKey.get(field) ?? field)].map(quoteCsvCell).join(","), ...(rows.results ?? []).map((row) => {
    const values = JSON.parse(row.valuesJson) as Record<string, string>;
    return [row.id, row.createdAt, ...fields.map((field) => values[field] ?? "")].map(quoteCsvCell).join(",");
  })].join("\r\n");
  await auditOwnerLeadAccess(context, "wifi_lead.export", { count: rows.results?.length ?? 0,
    filteredByForm: Boolean(query.formId), filteredByDate: Boolean(query.fromUtcDay), searched: Boolean(query.search) });
  // The leading byte-order mark makes Excel read the file as UTF-8, so Arabic names do not open garbled.
  return new Response(`\uFEFF${csv}`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=wifi-leads.csv", "cache-control": "private, no-store" } });
});

router.delete(owner + "/leads/:leadId", async (context) => {
  const denied = await authorizeOwnerRoute(context, "leads:delete");
  if (denied) return denied;
  const leadId = context.req.param("leadId") ?? "";
  const pageId = context.req.param("pageId") ?? "";
  const businessId = context.req.param("businessId") ?? "";
  const now = new Date().toISOString();
  const writes = await context.env.DB.batch([
    context.env.DB.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'wifi_lead.delete',?,'wifi_lead_access',?,'succeeded',?,? WHERE EXISTS
        (SELECT 1 FROM wifi_leads WHERE id=? AND page_id=? AND expires_at>?)`)
      .bind(crypto.randomUUID(), context.get("ownerActor")!.identityId, businessId, pageId,
        JSON.stringify({ leadId }), now, leadId, pageId, now),
    context.env.DB.prepare("DELETE FROM wifi_leads WHERE id=? AND page_id=? AND expires_at>?").bind(leadId, pageId, now),
  ]);
  if (writes.some((write) => !write.success)) throw new DomainError("lead_delete_failed", 500);
  if (writes[0]?.meta.changes !== 1 || writes[1]?.meta.changes !== 1) return context.notFound();
  return context.body(null, 204);
});

function resolveLeadFilter(query: { formId?: string | undefined; fromUtcDay?: string | undefined; throughUtcDay?: string | undefined }, now: Date): { clauses: string[]; bindings: string[] } {
  const clauses: string[] = [];
  const bindings: string[] = [];
  if (query.formId) { clauses.push("form_id=?"); bindings.push(query.formId); }
  if (Boolean(query.fromUtcDay) !== Boolean(query.throughUtcDay)) throw new DomainError("invalid_lead_date_range", 400);
  if (query.fromUtcDay && query.throughUtcDay) {
    const from = new Date(`${query.fromUtcDay}T00:00:00.000Z`);
    const through = new Date(`${query.throughUtcDay}T00:00:00.000Z`);
    const days = Math.floor((through.getTime() - from.getTime()) / 86400000) + 1;
    const today = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
    const earliest = new Date(today.getTime() - 6 * 86400000);
    if (days < 1 || days > 7 || through > today || from < earliest) throw new DomainError("invalid_lead_date_range", 400);
    clauses.push("created_at>=?", "created_at<?");
    bindings.push(from.toISOString(), new Date(through.getTime() + 86400000).toISOString());
  }
  return { clauses, bindings };
}
export async function auditOwnerLeadAccess(context: APIContext, operation: string, metadata: Record<string,string|number|boolean>): Promise<void> { const actor=context.get("ownerActor"); if(!actor) throw new DomainError("owner_identity_missing",401); const result=await context.env.DB.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at) SELECT ?,?,?,?,'wifi_lead_access',?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?)`).bind(crypto.randomUUID(),actor.identityId,operation,context.req.param("businessId"),context.req.param("pageId"),JSON.stringify(metadata),new Date().toISOString(),context.req.param("pageId"),context.req.param("businessId")).run(); if(!result.success||result.meta.changes!==1) throw new DomainError("lead_audit_failed",500); }
export async function auditLeadAccess(context: APIContext, operation: string, metadata: Record<string,string|number|boolean>): Promise<void> { const result=await context.env.DB.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at) SELECT ?,?,?,?,'wifi_lead_access',?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?)`).bind(crypto.randomUUID(),context.get("actor").subject,operation,context.req.param("businessId"),context.req.param("pageId"),JSON.stringify(metadata),new Date().toISOString(),context.req.param("pageId"),context.req.param("businessId")).run(); if(!result.success||result.meta.changes!==1) throw new DomainError("lead_audit_failed",500); }
export default router;
