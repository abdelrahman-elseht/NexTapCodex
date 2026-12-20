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
import { pageTapReport } from "../domain/taps";
import { getOwnerWifiForm, saveOwnerWifiForm, ownerTrackingOptions } from "../domain/owner-features";
import { DomainError } from "../domain/errors";
import { updateSection } from "../domain/drafts";
import { getOwnerDraftPage, listOwnerBusinessPages, reorderOwnerSections, setOwnerSectionEnabled } from "../domain/owner-pages";
import { publishPage } from "../domain/publication";
import { getProgram } from "../domain/loyalty";
import { pageLoyalty } from "../domain/loyalty-page-line";
import { quoteCsvCell } from "./csv";
import { getBusinessPlanUsage } from "../domain/entitlements";
import { getOwnerDisplayName } from "../domain/owner-display-name";
import collaboratorsRoutes from "./owner-collaborators";
import catalogRoutes from "./owner-catalog";
import telegramRoutes from "./owner-telegram";
import onboardingRoutes from "./owner-onboarding";
import scheduleRoutes from "./owner-schedules";
import pagerRoutes from "./owner-pager";
import loyaltyRoutes from "./owner-loyalty";
import counterRoutes from "./owner-counter";
import mediaRoutes from "./owner-media";
import orderHoursRoutes from "./owner-order-hours";
import { input, identifier, revision, authorizeOwnerRoute, authorizeOwnerPreview, isBusinessOwner } from "./owner-route-helpers";
import { chooseOwnerPalette, listProfilePalettes } from "../domain/palettes";
import { chooseOwnerSiteTemplate } from "../domain/site-template-choice";
import { listBusinessTypePresets } from "../domain/profile-presentation";
import { getBusinessBrandSettings } from "../domain/staff-brand";
import { applyBusinessBrandSettings, applyMediaContentTypes, attachPreviewWindows, offerMediaIds, previewCatalogMedia } from "../domain/publication-media";
import { resolveProfilePresentation } from "../domain/profile-presentation";
import { getEntitlements, tierHasFeature } from "../domain/entitlements";
import { analyticsActionsFor } from "../domain/profile-tracking";
import { getProfileTemplate } from "../profile-templates";
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import { withProfileDraftDefaults } from "../profile-ui/profile-draft-defaults";
import { catalogImageIds, getDraftCatalogPreview, publishedShapeOfPreview } from "../domain/catalog";
import { applyOfferEffectsToCatalog, liveOffersOf, loadLiveOfferEffects } from "../domain/schedule-effects";
import { withSoldOut } from "../domain/catalog-sold-out";
import { languageSwitchOn, otherLanguage, translatedProfile, withoutTranslations } from "../domain/profile-translations";
import { guestFirstProfile } from "../domain/publication-pages";
import { siteTemplates } from "../domain/site-templates";
import { northsideDemoProfile } from "../profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../profile-ui/site/site-demo-ar";
import { renderSitePage } from "../profile-ui/site/render-site-page";
import { assetsSource, inlineSiteStylesheet, readSiteStylesheet, SITE_RTL_SHEET } from "../domain/publication-site-assets";
export { input, identifier, mediaAssetId, revision, authorizeOwnerRoute } from "./owner-route-helpers";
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
router.route("/", mediaRoutes);
router.route("/", telegramRoutes);
router.route("/", onboardingRoutes);
router.route("/", orderHoursRoutes);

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
  const membership = await context.env.DB.prepare(`SELECT membership_kind AS kind FROM owner_memberships
    WHERE identity_id=? AND business_id=? AND active=1`).bind(actor.identityId, businessId).first<{ kind: string }>();
  if (!membership) return context.json({ error: "forbidden" }, 403);
  const brand = await getBusinessBrandSettings(context.env.DB, businessId);
  // canChoose: the owner (not a collaborator) has not made their one pick yet; after it, only staff change the palette.
  return context.json({ palettes: await listProfilePalettes(context.env.DB, true), brand,
    canChoose: membership.kind === "owner" && brand.ownerPaletteChosenAt === null,
    // the same for the guest page template (separate one-time pick; brand.siteTemplateId null is the classic page)
    canChooseTemplate: membership.kind === "owner" && brand.ownerTemplateChosenAt === null });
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
  // Any tier, once (owner decision 2026-12-15): a second pick answers palette_already_chosen; staff change it after that.
  const body = await input(context, z.object({ expectedRevision: revision, paletteId: identifier }).strict());
  return context.json(await chooseOwnerPalette(context.env.DB, { businessId, ...body, actorId: actor.identityId }));
});

router.put("/owner/businesses/:businessId/site-template", async (context) => {
  context.header("cache-control", "private, no-store");
  const actor = context.get("ownerActor");
  if (!actor) return context.json({ error: "unauthorized" }, 401);
  const businessId = context.req.param("businessId") ?? "";
  const membership = await context.env.DB.prepare(`SELECT 1 AS allowed FROM owner_memberships
    WHERE identity_id=? AND business_id=? AND membership_kind='owner' AND active=1`).bind(actor.identityId, businessId).first();
  if (!membership) return context.json({ error: "forbidden" }, 403);
  // Once, like the palette pick: a second pick answers template_already_chosen (409); staff change it after that.
  const body = await input(context, z.object({ expectedRevision: revision, siteTemplateId: z.string().min(1).max(64) }).strict());
  return context.json(await chooseOwnerSiteTemplate(context.env.DB, { businessId, ...body, actorId: actor.identityId }));
});

router.get("/owner/businesses/:businessId/site-templates/:templateId/preview", async (context) => {
  const actor = context.get("ownerActor");
  if (!actor) return context.json({ error: "unauthorized" }, 401);
  const membership = await context.env.DB.prepare(`SELECT 1 AS allowed FROM owner_memberships
    WHERE identity_id=? AND business_id=? AND active=1`).bind(actor.identityId, context.req.param("businessId")).first();
  if (!membership) return context.json({ error: "forbidden" }, 403);
  const templateId = context.req.param("templateId");
  if (!siteTemplates.some((template) => template.id === templateId)) return context.json({ error: "not_found" }, 404);
  const arabic = context.req.query("lang") === "ar";
  let html = renderSitePage(arabic ? northsideDemoProfileAr : northsideDemoProfile, { siteTemplateId: templateId });
  const source = assetsSource(context.env.ASSETS);
  html = inlineSiteStylesheet(html, await readSiteStylesheet(source), await readSiteStylesheet(source, SITE_RTL_SHEET));
  html = html.replace("</head>", "<style>html{scrollbar-width:none}html::-webkit-scrollbar{display:none}</style></head>");
  return context.html(html, 200, { "cache-control": "private, no-store" });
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
    return context.json({ isLocalDemoOwner: true, displayName: await getOwnerDisplayName(context.env.DB, actor.identityId), businesses: [{ businessId: localOwnerDemo.businessId, name: row.name,
      membershipKind: "owner", pages: [{ pageId: localOwnerDemo.pageId, pageKind: row.pageKind, title: row.title, slug: row.slug, operatesInStore: row.operates === 1 }] }] });
  }
  const listed = await listOwnerBusinessPages(context.env.DB, {
    identityId: actor.identityId, issuer: actor.issuer, subject: actor.subject,
  });
  // A phone locked in cashier mode sees only its own business and page, never the owner's other businesses (Job 7).
  const lock = context.get("counterLock");
  const businesses = lock ? listed.filter((business) => business.businessId === lock.businessId)
    .map((business) => ({ ...business, pages: business.pages.filter((page) => page.pageId === lock.pageId) })) : listed;
  return context.json({ isLocalDemoOwner: false, displayName: await getOwnerDisplayName(context.env.DB, actor.identityId), businesses });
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
  const db = context.env.DB;
  const basePath = owner.replace(":businessId", encodeURIComponent(businessId)).replace(":pageId", encodeURIComponent(pageId));
  // The reads below do not depend on each other, so they go to D1 together: each sequential D1 call is one network
  // round trip, and the preview opens on every editor load, Edit/Customer switch and save. The catalog read starts here
  // too and is used only when the plan includes the catalog (a failure then still fails the preview, as before).
  const catalogRead = settle(getDraftCatalogPreview(db, { businessId, pageId }));
  const [row, brandRead, wifiRead, programRead, offerEffectsRead] = await Promise.all([
    db.prepare(`SELECT p.id,p.template_id,p.business_id,p.business_type_preset_id,p.language,b.plan_tier,s.content_json
    FROM business_pages p JOIN businesses b ON b.id=p.business_id JOIN page_sections s ON s.page_id=p.id AND s.section_kind='profile-view'
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL AND p.archived_at IS NULL`)
      .bind(pageId, businessId).first<{ id: string; template_id: string; business_id: string; business_type_preset_id: string; language: string; plan_tier: string | null; content_json: string }>(),
    settle(getBusinessBrandSettings(db, businessId)),
    settle(db.prepare(`SELECT f.enabled,f.fields_json,a.assigned FROM wifi_forms f
        LEFT JOIN page_feature_assignments a ON a.page_id=f.page_id AND a.feature_id='wifi_leads' WHERE f.page_id=?`)
      .bind(pageId).first<{ enabled: number; fields_json: string; assigned: number | null }>()),
    settle(getProgram(db, businessId)),
    settle(loadLiveOfferEffects(db, pageId)),
  ]);
  if (!row) return context.json({ error: "not_found" }, 404);
  const template = getProfileTemplate(row.template_id);
  if (!template) return context.json({ error: "unknown_template" }, 422);
  try {
    const brand = unwrap(brandRead);
    const content = JSON.parse(row.content_json) as Partial<BusinessProfileViewModel> & { orderModes?: unknown };
    const catalogEnabled = getEntitlements(row.plan_tier).catalog;
    const draftCatalogRead = await catalogRead;
    const [presentation, model] = await Promise.all([
      resolveProfilePresentation(db, { businessTypePresetId: row.business_type_preset_id, orderModes: content.orderModes }, brand),
      applyMediaContentTypes(db, applyBusinessBrandSettings(withProfileDraftDefaults(content, row.language), brand), businessId),
    ]);
    if (model.wifi) {
      const wifiForm = unwrap(wifiRead);
      const fields = wifiForm?.enabled === 1 && wifiForm.assigned === 1
        ? JSON.parse(wifiForm.fields_json) as NonNullable<BusinessProfileViewModel["wifi"]>["fields"] : [];
      model.wifi = { ...model.wifi, fields, formEnabled: fields.length > 0 };
    }
    model.presentation = presentation;
    model.catalogEnabled = catalogEnabled;
    model.mediaBasePath = `${basePath}/preview/media`;
    model.analyticsPageId = pageId;
    model.editorCatalogReference = `${basePath}/preview/catalog.json`;
    model.analyticsActions = analyticsActionsFor(row.plan_tier, model);
    model.analyticsEnabled = tierHasFeature(row.plan_tier, "analyticsPack");
    model.waiterScan = tierHasFeature(row.plan_tier, "waiterScan");
    model.loyalty = pageLoyalty(unwrap(programRead));
    const draftCatalog = catalogEnabled ? unwrap(draftCatalogRead) : null;
    // ?view=customer: the draft rendered exactly as publishing renders a page (no pills or examples; intro and customer
    // scripts), with the catalog in its published shape. No pager target, so an on-site order from it rings nobody.
    const customer = context.req.query("view") === "customer";
    const previewCatalog = draftCatalog ? await attachPreviewWindows(db, businessId, draftCatalog) : null;
    const catalog = previewCatalog ? await withSoldOut(db, pageId, customer ? publishedShapeOfPreview(previewCatalog) : previewCatalog) : null;
    if (catalog) {
      model.liveOffers = liveOffersOf(applyOfferEffectsToCatalog(catalog, unwrap(offerEffectsRead)));
      // the draft's product and category photos and the live offers' own photos and stickers, from /preview/media like every draft photo
      model.catalogMedia = await previewCatalogMedia(db, businessId,
        [...catalogImageIds(catalog), ...offerMediaIds(unwrap(offerEffectsRead))], model.mediaBasePath);
    }
    // Customer view shows the page in the language guests see first (the owner's choice); with the switch on it shows the
    // switch, and ?lang=<other> shows the other language, exactly as publishing does (domain/publication-pages.ts).
    const guest = customer ? guestFirstProfile(model) : model;
    const second = customer && languageSwitchOn(guest) ? otherLanguage(guest.language) : null;
    const showSecond = second !== null && context.req.query("lang") === second;
    const shown = showSecond ? translatedProfile(guest, second) : withoutTranslations(guest);
    if (second) shown.languageSwitchHref = showSecond ? "?view=customer#lang" : `?view=customer&lang=${second}#lang`;
    // ?template=<id>: the same draft in another page style, for the setup wizard's style cards and full-screen preview; nothing is saved.
    const styled = siteTemplates.find((entry) => entry.id === context.req.query("template"))?.id;
    return context.html(template.renderProfile(shown, { editor: !customer, catalog, siteTemplateId: styled ?? presentation.siteTemplate ?? null }), 200, { "cache-control": "private, no-store" });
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
    content: body.content, expectedRevision: body.expectedRevision, actorId: context.get("ownerActor")!.identityId,
    // a collaborator can edit the page but not where guests send money or the fees on an order
    ownerOnlyFieldsLocked: !await isBusinessOwner(context) });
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

router.get(owner + "/tracking/report", async (context) => {
  const denied = await authorizeOwnerRoute(context, "tracking:manage");
  if (denied) return denied;
  // lastDays: the last N days on the café's own calendar (the owner app's "Last 30 days"); or an explicit day range
  const range = z.union([z.object({ lastDays: z.coerce.number().int().min(1).max(366) }), z.object({ fromUtcDay: z.string(), throughUtcDay: z.string() })]).parse(context.req.query());
  const report = await pageTapReport(context.env.DB, { businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
    ...("lastDays" in range ? { lastDays: range.lastDays } : { fromDay: range.fromUtcDay, throughDay: range.throughUtcDay }) });
  return report ? context.json(report) : context.notFound();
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

type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
/** Lets reads run side by side without an early failure leaving the others unobserved; unwrap rethrows in order. */
function settle<T>(promise: Promise<T>): Promise<Settled<T>> {
  return promise.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
}
function unwrap<T>(result: Settled<T>): T {
  if (!result.ok) throw result.error;
  return result.value;
}
