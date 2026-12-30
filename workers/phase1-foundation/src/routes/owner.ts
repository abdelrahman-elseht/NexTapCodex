// Owns authenticated owner business-page routes and owner authorization fences; excludes staff/public routes.
import { pageAddress, publicPageUrl, withPageAddresses } from "../domain/public-page-url";
import { operatingPageCondition } from "../domain/operating-pages";
import { Hono } from "hono";
import type { Context } from "hono";
import { z } from "zod";
import { authenticateOwner, resolveOwnerClaims } from "../security/identity";
import { localOwnerDemo } from "../security/identity";
import { redeemOwnerInvitation } from "../security/invitations";
import type { AppVariables, Env } from "../env";
import { pageTapReport, startOfDayIn } from "../domain/taps";
import { dayIn } from "../domain/order-book";
import type { D1Database } from "@cloudflare/workers-types";
import { getOwnerWifiForm, saveOwnerWifiForm, ownerTrackingOptions } from "../domain/owner-features";
import { DomainError } from "../domain/errors";
import { updateSection } from "../domain/drafts";
import { storedOrderModesPart } from "../domain/order-modes";
import { getOwnerDraftPage, listOwnerBusinessPages, reorderOwnerSections, setOwnerSectionEnabled } from "../domain/owner-pages";
import { publishPage } from "../domain/publication";
import { quoteCsvCell } from "./csv";
import { getBusinessPlanUsage } from "../domain/entitlements";
import { getOwnerDisplayName } from "../domain/owner-display-name";
import collaboratorsRoutes from "./owner-collaborators";
import catalogRoutes from "./owner-catalog";
import telegramRoutes from "./owner-telegram";
import onboardingRoutes from "./owner-onboarding";
import scheduleRoutes from "./owner-schedules";
import pagerRoutes from "./owner-pager";
import orderHistoryRoutes from "./owner-order-history";
import loyaltyRoutes from "./owner-loyalty";
import counterRoutes from "./owner-counter";
import counterGiftRoutes from "./owner-counter-gift";
import mediaRoutes from "./owner-media";
import orderHoursRoutes from "./owner-order-hours";
import orderLiveStaffRoutes from "./order-live-staff";
import { input, identifier, revision, afterPrints, authorizeOwnerRoute, authorizeOwnerPreview, isBusinessOwner } from "./owner-route-helpers";
import { chooseOwnerPalette, listProfilePalettes } from "../domain/palettes";
import { chooseOwnerSiteTemplate } from "../domain/site-template-choice";
import { listBusinessTypePresets } from "../domain/profile-presentation";
import { getBusinessBrandSettings } from "../domain/staff-brand";
import { getProfileTemplate } from "../profile-templates";
import { siteTemplates } from "../domain/site-templates";
import { northsideDemoProfile } from "../profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../profile-ui/site/site-demo-ar";
import { renderSitePage } from "../profile-ui/site/render-site-page";
import { assetsSource, inlineSiteStylesheet, readSiteStylesheet, SITE_RTL_SHEET } from "../domain/publication-site-assets";
import { previewMediaResponse } from "./preview-media-response";
import { loadPreviewSource } from "../domain/preview-context";
import { previewPageHtml } from "../domain/preview-page";
import { collectMediaIds } from "../domain/publication-media";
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
// lastDays: the last N days on the café's own calendar, for a screen that does not know the café's day yet.
const leadQuerySchema = leadFilterSchema.extend({ limit: z.coerce.number().int().min(1).max(100).default(50),
  lastDays: z.coerce.number().int().min(1).max(7).optional() });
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
router.route("/", orderHistoryRoutes);
router.route("/", loyaltyRoutes);
router.route("/", counterRoutes);
router.route("/", counterGiftRoutes);
router.route("/", mediaRoutes);
router.route("/", telegramRoutes);
router.route("/", onboardingRoutes);
router.route("/", orderHoursRoutes);
router.route("/", orderLiveStaffRoutes);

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
    return context.json({ isLocalDemoOwner: true, email: actor.email, displayName: await getOwnerDisplayName(context.env.DB, actor.identityId), businesses: [{ businessId: localOwnerDemo.businessId, name: row.name,
      membershipKind: "owner", pages: [{ pageId: localOwnerDemo.pageId, pageKind: row.pageKind, title: row.title, slug: row.slug, url: pageAddress(context.env, row.slug), operatesInStore: row.operates === 1 }] }] });
  }
  const listed = await listOwnerBusinessPages(context.env.DB, {
    identityId: actor.identityId, issuer: actor.issuer, subject: actor.subject,
  });
  // A phone locked in cashier mode sees only its own business and page, never the owner's other businesses (Job 7).
  const lock = context.get("counterLock");
  const businesses = lock ? listed.filter((business) => business.businessId === lock.businessId)
    .map((business) => ({ ...business, pages: business.pages.filter((page) => page.pageId === lock.pageId) })) : listed;
  // The email lets the app tell, after signing in again, whether the same person came back (the owner app's signed-out cover).
  return context.json({ isLocalDemoOwner: false, email: actor.email, displayName: await getOwnerDisplayName(context.env.DB, actor.identityId), businesses: withPageAddresses(context.env, businesses) });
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
  // a repeat view answers 304 from the ETag before R2 is read; otherwise the bytes stream (preview-media-response.ts)
  return await previewMediaResponse(context.env.PRIVATE_MEDIA, asset, context.req.header("if-none-match")) ?? context.json({ error: "not_found" }, 404);
});

router.get(owner + "/preview", async (context) => {
  const denied = await authorizeOwnerPreview(context);
  if (denied) return denied;
  const pageId = context.req.param("pageId") ?? "";
  const businessId = context.req.param("businessId") ?? "";
  const basePath = owner.replace(":businessId", encodeURIComponent(businessId)).replace(":pageId", encodeURIComponent(pageId));
  // ?view=customer: the draft rendered exactly as publishing renders a page (no pills or examples; intro and customer scripts), with the
  // catalog in its published shape. No pager target, so an on-site order from it rings nobody. The same pure step draws the owner app's
  // in-browser preview from GET .../preview/context (domain/preview-page.ts).
  const customer = context.req.query("view") === "customer";
  const source = await loadPreviewSource(context.env.DB, { businessId, pageId, basePath }, { customer, mediaIds: collectMediaIds });
  if (!source) return context.json({ error: "not_found" }, 404);
  if (!getProfileTemplate(source.context.templateId)) return context.json({ error: "unknown_template" }, 422);
  try {
    // ?template=<id>: the same draft in another page style, for the setup wizard's style cards and full-screen preview; nothing is saved.
    // ?real=1: the live editor's page, pressable, showing only what guests would see.
    const html = previewPageHtml(source.content, source.context, { customer, asGuests: context.req.query("real") === "1", lang: context.req.query("lang") ?? null, template: context.req.query("template") ?? null, viewer: context.req.query("viewer") ?? null });
    if (html === null) return context.json({ error: "unknown_template" }, 422);
    return context.html(html, 200, { "cache-control": "private, no-store" });
  } catch {
    return context.json({ error: "invalid_profile_view" }, 422);
  }
});

// What the owner app's in-browser preview needs beside the draft it holds (domain/preview-page.ts PreviewContext): one read instead of a
// render per change. Photo facts cover every photo the page may show, since the app draws drafts the Worker has not seen yet.
router.get(owner + "/preview/context", async (context) => {
  const denied = await authorizeOwnerPreview(context);
  if (denied) return denied;
  const pageId = context.req.param("pageId") ?? "";
  const businessId = context.req.param("businessId") ?? "";
  const basePath = owner.replace(":businessId", encodeURIComponent(businessId)).replace(":pageId", encodeURIComponent(pageId));
  const source = await loadPreviewSource(context.env.DB, { businessId, pageId, basePath }, { customer: context.req.query("view") === "customer" });
  if (!source) return context.json({ error: "not_found" }, 404);
  return context.json(source.context, 200, { "cache-control": "private, no-store" });
});

router.put(owner + "/sections/:sectionKind", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:edit");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision, content: z.unknown(), after: afterPrints }).strict());
  const result = await updateSection(context.env.DB, { businessId: context.req.param("businessId") ?? "",
    pageId: context.req.param("pageId") ?? "", sectionKind: context.req.param("sectionKind") ?? "",
    content: body.content, expectedRevision: body.expectedRevision, after: body.after, actorId: context.get("ownerActor")!.identityId,
    // the order types screen writes into the same draft, so a phone leaving with both unanswered names that write too
    ...(context.req.param("sectionKind") === "profile-view" ? { alsoPrinted: storedOrderModesPart } : {}),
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
    after: afterPrints,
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
  const page = await leadPage(context.env.DB, pageId);
  const now = new Date();
  const days = query.lastDays && !query.fromUtcDay && !query.throughUtcDay ? lastDaysIn(query.lastDays, now, page.timeZone) : null;
  const filter = resolveLeadFilter(days ? { ...query, fromUtcDay: days.from, throughUtcDay: days.through } : query, now, page.timeZone);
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
  await auditOwnerLeadAccess(context, "wifi_lead.search", { count: leads.length, searched: Boolean(query.search),
    filteredByForm: Boolean(query.formId), filteredByDate: Boolean(query.fromUtcDay) });
  return context.json({ pageId, sources: page.formId ? [{ formId: page.formId, label: "Wi-Fi form" }] : [], leads,
    timeZone: page.timeZone, today: dayIn(now.getTime(), page.timeZone), ...(days ? { days } : {}) });
});

router.get(owner + "/leads.csv", async (context) => {
  const denied = await authorizeOwnerRoute(context, "leads:export");
  if (denied) return denied;
  const query = leadFilterSchema.parse(context.req.query());
  const pageId = context.req.param("pageId") ?? "";
  const page = await leadPage(context.env.DB, pageId);
  const filter = resolveLeadFilter(query, new Date(), page.timeZone);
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
  const labelByKey = new Map((page.fieldsJson ? JSON.parse(page.fieldsJson) as Array<{ name: string; label: string }> : [])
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

/** The page's Wi-Fi form, if any, with the café's time zone: one read for both. */
async function leadPage(db: D1Database, pageId: string): Promise<{ formId: string | null; fieldsJson: string | null; timeZone: string }> {
  const row = await db.prepare("SELECT p.timezone AS timeZone, f.id AS formId, f.fields_json AS fieldsJson FROM business_pages p LEFT JOIN wifi_forms f ON f.page_id=p.id WHERE p.id=?")
    .bind(pageId).first<{ timeZone: string | null; formId: string | null; fieldsJson: string | null }>();
  return { formId: row?.formId ?? null, fieldsJson: row?.fieldsJson ?? null, timeZone: row?.timeZone || "Africa/Cairo" };
}

/** The last `count` days ending today on the café's calendar. */
function lastDaysIn(count: number, now: Date, timeZone: string): { from: string; through: string } {
  const through = dayIn(now.getTime(), timeZone);
  return { from: new Date(Date.parse(`${through}T00:00:00.000Z`) - (count - 1) * 86400000).toISOString().slice(0, 10), through };
}

// The days are the café's own calendar days (the parameter names are older than that). One day of slack each side lets a
// phone in another time zone ask for its own last seven days; nothing outside the form's retention is kept anyway.
function resolveLeadFilter(query: { formId?: string | undefined; fromUtcDay?: string | undefined; throughUtcDay?: string | undefined }, now: Date, timeZone: string): { clauses: string[]; bindings: string[] } {
  const clauses: string[] = [];
  const bindings: string[] = [];
  if (query.formId) { clauses.push("form_id=?"); bindings.push(query.formId); }
  if (Boolean(query.fromUtcDay) !== Boolean(query.throughUtcDay)) throw new DomainError("invalid_lead_date_range", 400);
  if (query.fromUtcDay && query.throughUtcDay) {
    const from = new Date(`${query.fromUtcDay}T00:00:00.000Z`);
    const through = new Date(`${query.throughUtcDay}T00:00:00.000Z`);
    const days = Math.floor((through.getTime() - from.getTime()) / 86400000) + 1;
    const today = new Date(`${dayIn(now.getTime(), timeZone)}T00:00:00.000Z`);
    const earliest = new Date(today.getTime() - 7 * 86400000), latest = new Date(today.getTime() + 86400000);
    if (!(days >= 1 && days <= 7) || through > latest || from < earliest) throw new DomainError("invalid_lead_date_range", 400);
    clauses.push("created_at>=?", "created_at<?");
    const next = new Date(through.getTime() + 86400000).toISOString().slice(0, 10);
    bindings.push(new Date(startOfDayIn(query.fromUtcDay, timeZone)).toISOString(), new Date(startOfDayIn(next, timeZone)).toISOString());
  }
  return { clauses, bindings };
}
export async function auditOwnerLeadAccess(context: APIContext, operation: string, metadata: Record<string,string|number|boolean>): Promise<void> { const actor=context.get("ownerActor"); if(!actor) throw new DomainError("owner_identity_missing",401); const result=await context.env.DB.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at) SELECT ?,?,?,?,'wifi_lead_access',?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?)`).bind(crypto.randomUUID(),actor.identityId,operation,context.req.param("businessId"),context.req.param("pageId"),JSON.stringify(metadata),new Date().toISOString(),context.req.param("pageId"),context.req.param("businessId")).run(); if(!result.success||result.meta.changes!==1) throw new DomainError("lead_audit_failed",500); }
export async function auditLeadAccess(context: APIContext, operation: string, metadata: Record<string,string|number|boolean>): Promise<void> { const result=await context.env.DB.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at) SELECT ?,?,?,?,'wifi_lead_access',?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?)`).bind(crypto.randomUUID(),context.get("actor").subject,operation,context.req.param("businessId"),context.req.param("pageId"),JSON.stringify(metadata),new Date().toISOString(),context.req.param("pageId"),context.req.param("businessId")).run(); if(!result.success||result.meta.changes!==1) throw new DomainError("lead_audit_failed",500); }
export default router;

