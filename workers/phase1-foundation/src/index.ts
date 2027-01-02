import { Hono } from "hono";
import { withProfileDraftDefaults } from "./profile-ui/profile-draft-defaults";
import { ZodError } from "zod";
import domainRoutes from "./routes/domain";
import pagerReadyRoutes from "./routes/pager-ready";
import pagerFriendRoutes from "./routes/pager-friend";
import ownerSignInRoutes from "./routes/owner-sign-in";
import telegramReportRoutes from "./routes/telegram-report";
import telegramWebhookRoutes from "./routes/telegram-webhook";
import loyaltyFreeRoutes from "./routes/loyalty-free";
import loyaltyPinRoutes from "./routes/loyalty-pin";
import waiterPageRoutes from "./routes/waiter-page";
import { guestMissResponse } from "./profile-ui/site/not-found-page";
import type { AppVariables, Env } from "./env";
import type { Context } from "hono";
import { authenticateStaff, requireCapability } from "./security/identity";
import { safeRequestPath } from "./security/redaction";
import { isCrossSiteWrite } from "./security/request-guards";
import { logRequestCompleted, logRequestFailure, shouldLogRequest } from "./security/logger";
import type { BusinessProfileViewModel } from "./profile-ui/profile-view-model";
import { northsideDemoProfile } from "./profile-ui/demo-fixtures";
import { renderSitePage } from "./profile-ui/site/render-site-page";
import { northsideDemoProfileAr } from "./profile-ui/site/site-demo-ar";
import { withDemoLanguageSwitch } from "./routes/local-demo-page";
import { getProfileTemplate } from "./profile-templates";
import { DomainError } from "./domain/errors";
import { analyticsActionsFor } from "./domain/profile-tracking";
import { createBusiness, createPage, renamePage } from "./domain/pages";
import { updateSection } from "./domain/drafts";
import { getEntitlements, planHasProFeature, tierHasFeature } from "./domain/entitlements";
import { publishPage, rollbackPublication } from "./domain/publication";
import { assetsSource, hashedSiteAsset, inlineSiteStylesheet, readSiteStylesheet, SITE_RTL_SHEET, siteAssetContentType } from "./domain/publication-site-assets";
import { refreshStaticPage } from "./domain/public-static-host";
import { applyBusinessBrandSettings, applyMediaContentTypes, attachPreviewWindows } from "./domain/publication-media";
import { resolveProfilePresentation } from "./domain/profile-presentation";
import { resolveQuickActionsPerRow } from "./domain/profile-quick-actions";
import { getBusinessBrandSettings } from "./domain/staff-brand";
import { getDraftCatalogPreview } from "./domain/catalog";
import { withSoldOut } from "./domain/catalog-sold-out";
import { applyOfferEffectsToCatalog, applyScheduleEffectsToSnapshot, liveOffersOf, loadLiveOfferEffects } from "./domain/schedule-effects";
import { authorizeBusinessScope, requireBusinessGrant } from "./security/authorization";
import { processScheduledWork } from "./scheduled-work";
import { deliveryReady, publicDeliveryStatus } from "./domain/public-delivery-settings";
import { previewMediaResponse } from "./routes/preview-media-response";
import { OWNER_BATCH_MAX_BYTES, ownerBatchSchema, runOwnerBatch } from "./routes/owner-batch";

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();


app.use("*", async (context, next) => {
  const startedAt = Date.now();
  const requestId = context.req.header("cf-ray") ?? crypto.randomUUID();
  context.set("requestId", requestId.slice(0, 80));
  context.set("requestStartedAt", startedAt);
  context.set("requestFailed", false);
  await next();
  // an opened WebSocket (routes/pager-ready.ts) has nothing to add headers to, and copying its response would drop the socket
  if (context.res.status === 101) return;
  context.header("x-request-id", context.get("requestId"));
  // The staff and owner apps' answers are never framed by another site (security/request-guards.ts); the guest page is.
  if (!/^\/b\//.test(new URL(context.req.url).pathname) && !context.res.headers.has("x-frame-options")) context.header("x-frame-options", "SAMEORIGIN");
  if (!context.get("requestFailed") && shouldLogRequest(context.res.status)) logRequestCompleted({ requestId: context.get("requestId"), method: context.req.method,
    pathname: new URL(context.req.url).pathname, statusCode: context.res.status, elapsedMs: Date.now() - startedAt });
});

// A write to the staff or owner app from another site's page is refused before any sign-in check (job 7).
for (const path of ["/admin/*", "/owner/*"]) app.use(path, async (context, next) => {
  if (isCrossSiteWrite(context.req.raw)) return context.json({ error: "cross_site_request" }, 403);
  await next();
});

app.use("/admin/businesses/:businessId/*", authenticateStaff, requireBusinessGrant);

app.get("/health", async (context) => {
  const startedAt = Date.now();
  const dependencies = await Promise.allSettled([
    context.env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>(),
    context.env.PUBLIC_OUTPUT.list({ limit: 1 }),
    context.env.PRIVATE_MEDIA.list({ limit: 1 }),
    context.env.LOOKUP_CACHE.get("__healthcheck__"),
  ]);
  const d1Ready = dependencies[0]?.status === "fulfilled" && dependencies[0].value?.ok === 1;
  const publicR2Ready = dependencies[1]?.status === "fulfilled";
  const privateR2Ready = dependencies[2]?.status === "fulfilled";
  const kvReady = dependencies[3]?.status === "fulfilled";
  const bindingsReady = d1Ready && publicR2Ready && privateR2Ready && kvReady;
  // Hosted environments also need the public origin, its zone and the purge token (plan task 6). Production answers 503
  // without them; staging reports them but stays 200 until its hostname exists, so its deploy check still passes.
  const hosted = context.env.APP_ENV === "staging" || context.env.APP_ENV === "production";
  const delivery = hosted ? publicDeliveryStatus(context.env) : undefined;
  const deliveryOk = !delivery || deliveryReady(delivery);
  const ready = bindingsReady && deliveryOk;
  const failing = !bindingsReady || (!deliveryOk && context.env.APP_ENV === "production");
  return context.json({
    status: ready ? "ok" : "degraded",
    environment: context.env.APP_ENV,
    supabaseEnabled: context.env.SUPABASE_ENABLED === "true",
    dependencies: { d1: d1Ready ? "ok" : "error", publicR2: publicR2Ready ? "ok" : "error",
      privateR2: privateR2Ready ? "ok" : "error", kv: kvReady ? "ok" : "error" },
    ...(delivery ? { publicDelivery: delivery } : {}),
    durationMs: Date.now() - startedAt,
  }, failing ? 503 : 200);
});

app.get("/diagnostics", authenticateStaff, (context) => {
  if (context.env.DIAGNOSTICS_ENABLED !== "true") return context.json({ error: "not_found" }, 404);
  const denied = requireCapability(context, "export");
  if (denied) return denied;
  return context.json({
    requestId: context.get("requestId"),
    environment: context.env.APP_ENV,
    bindings: { d1: true, publicOutput: true, privateMedia: true, lookupCache: true },
    requestPath: safeRequestPath(new URL(context.req.url).pathname),
  });
});

app.get("/profile-assets/*", async (context) => {
  // Local only: a content-hashed site file is not in the deployed folder but in R2, where publication stored it
  // (publication-site-assets.ts). Production serves these from the static host, like /media and /publications.
  const path = new URL(context.req.url).pathname;
  if (context.env.APP_ENV === "local" && hashedSiteAsset.test(path)) {
    const object = await context.env.PUBLIC_OUTPUT.get(path.slice(1));
    if (!object) return context.notFound();
    return new Response(await object.arrayBuffer(), { headers: {
      "content-type": siteAssetContentType(path), "cache-control": "public, max-age=31536000, immutable" } });
  }
  const asset = await context.env.ASSETS.fetch(context.req.url);
  const headers: Record<string, string> = {};
  asset.headers.forEach((value, name) => { headers[name] = value; });
  return new Response(await asset.arrayBuffer(), { status: asset.status, headers });
});

app.get("/local/preview/demo", authenticateStaff, (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  if (context.env.APP_ENV !== "local") return context.json({ error: "not_found" }, 404);
  return context.html(renderSitePage(northsideDemoProfile));
});

app.get("/local/preview/site", authenticateStaff, async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  if (context.env.APP_ENV !== "local") return context.json({ error: "not_found" }, 404);
  // ?lang=ar renders the Arabic (RTL) demo of the same page
  // dev:staff sets SITE_SCRIPT_BUNDLE: the page then loads its first-view scripts as one minified file (scripts/build-demo-public.mjs)
  // and LOCAL_DEMO_PAGE_SLUG: an on-site order from this preview then rings that page's pager devices, as on /b/<slug>.
  // Without it the preview has no page to send to and every on-site order shows the "not sent" receipt.
  // ?hours=weekly shows the hours as a published weekly schedule would, through the same schedule code, so the grouped
  // rows ("Mon – Fri") can be seen locally without publishing anything.
  // site.css (and site-rtl.css on ?lang=ar) is written into the page, as on a published page (publication-site-assets.ts inlineSiteStylesheet);
  // ?sheet=file keeps it a file (the slow-stylesheet browser checks, tests/e2e/customer-view.spec.ts).
  const arabic = context.req.query("lang") === "ar";
  const demo = withDemoLanguageSwitch(arabic ? northsideDemoProfileAr : northsideDemoProfile, arabic);
  const html = renderSitePage(context.req.query("hours") === "weekly" ? withDemoWeeklySchedule(demo) : demo,
    { scriptBundle: context.env.SITE_SCRIPT_BUNDLE === "true", publicPageSlug: context.env.LOCAL_DEMO_PAGE_SLUG || null });
  if (context.req.query("sheet") === "file") return context.html(html);
  const source = assetsSource(context.env.ASSETS);
  return context.html(inlineSiteStylesheet(html, await readSiteStylesheet(source), await readSiteStylesheet(source, SITE_RTL_SHEET)));
});

app.get("/local/preview/demo/contact.vcf", authenticateStaff, (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  if (context.env.APP_ENV !== "local") return context.notFound();
  return context.text("BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Northside Coffee\r\nN:;Northside Coffee;;;\r\nTEL;TYPE=WORK:+14165550148\r\nEND:VCARD\r\n", 200, {
    "content-type": "text/vcard; charset=utf-8",
    "content-disposition": 'attachment; filename="contact.vcf"',
    "cache-control": "no-store",
  });
});

app.get("/local/preview/catalog", authenticateStaff, (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  if (context.env.APP_ENV !== "local") return context.json({ error: "not_found" }, 404);
  return context.html(renderSitePage(northsideDemoProfile));
});

app.get("/local/preview/cart/:mode", authenticateStaff, (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  if (context.env.APP_ENV !== "local") return context.json({ error: "not_found" }, 404);
  const mode = context.req.param("mode");
  if (!["onsite", "delivery", "pickup"].includes(mode)) return context.json({ error: "preview_not_found" }, 404);
  return context.html(renderSitePage(northsideDemoProfile));
});

app.get("/local/preview/:pageId/media/:assetFile", authenticateStaff, async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  if (context.env.APP_ENV !== "local") return context.notFound();
  const pageId = context.req.param("pageId");
  const page = await context.env.DB.prepare("SELECT business_id FROM business_pages WHERE id = ? AND deleted_at IS NULL")
    .bind(pageId).first<{ business_id: string }>();
  if (!page) return context.notFound();
  const grantDenied = await authorizeBusinessScope(context, page.business_id);
  if (grantDenied) return grantDenied;

  const assetFile = context.req.param("assetFile");
  const extension = assetFile.endsWith(".webp") ? ".webp" : assetFile.endsWith(".avif") ? ".avif" : "";
  if (!extension) return context.notFound();
  const assetId = assetFile.slice(0, -extension.length);
  const asset = await context.env.DB.prepare(`SELECT object_key, content_type, byte_length, sha256
    FROM media_assets WHERE id = ? AND business_id = ? AND privacy = 'private'
      AND (page_id = ? OR id IN (SELECT logo_media_asset_id FROM business_brand_settings WHERE business_id = ?)
        OR id IN (SELECT cover_media_asset_id FROM business_brand_settings WHERE business_id = ?))
      AND media_role IN ('original','draft') AND deleted_at IS NULL`)
    .bind(assetId, page.business_id, pageId, page.business_id, page.business_id)
    .first<{ object_key: string; content_type: string; byte_length: number; sha256: string }>();
  if (!asset || asset.content_type !== (extension === ".webp" ? "image/webp" : "image/avif") || !/^[a-f0-9]{64}$/.test(asset.sha256)
    || !Number.isSafeInteger(asset.byte_length) || asset.byte_length < 0
    || !asset.object_key.startsWith(`private/${page.business_id}/`)) return context.notFound();

  return await previewMediaResponse(context.env.PRIVATE_MEDIA, asset, context.req.header("if-none-match")) ?? context.notFound();
});

app.get("/local/preview/:pageId", authenticateStaff, async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  if (context.env.APP_ENV !== "local") return context.json({ error: "not_found" }, 404);
  const pageId = context.req.param("pageId");
  const row = await context.env.DB.prepare(`SELECT bp.id, bp.template_id, bp.business_id, bp.business_type_preset_id, bp.language, b.plan_tier, b.plan_pro, ps.content_json FROM business_pages bp
    JOIN businesses b ON b.id = bp.business_id
    JOIN page_sections ps ON ps.page_id = bp.id AND ps.section_kind = 'profile-view'
    WHERE bp.id = ? AND bp.deleted_at IS NULL AND bp.archived_at IS NULL`).bind(pageId)
    .first<{ id: string; template_id: string; business_id: string; business_type_preset_id: string; language: string; plan_tier: string | null; plan_pro: number; content_json: string }>();
  if (!row) return context.json({ error: "preview_not_found" }, 404);
  const grantDenied = await authorizeBusinessScope(context, row.business_id);
  if (grantDenied) return grantDenied;
  const brand = await getBusinessBrandSettings(context.env.DB, row.business_id);
  const presentation = await resolveProfilePresentation(context.env.DB, { businessTypePresetId: row.business_type_preset_id,
    orderModes: (JSON.parse(row.content_json) as { orderModes?: unknown }).orderModes }, brand);
  const template = getProfileTemplate(row.template_id);
  if (!template) return context.json({ error: "unknown_template" }, 422);
  try {
    const model = await applyMediaContentTypes(context.env.DB,
      // A page staff just created has only part of a profile; fill the unset fields the way the owner preview does.
      applyBusinessBrandSettings(withProfileDraftDefaults(JSON.parse(row.content_json) as Partial<BusinessProfileViewModel>, row.language), brand), row.business_id);
    model.presentation = presentation;
    validateProfileModel(model);
    model.catalogEnabled = getEntitlements(row.plan_tier).catalog;
    model.mediaBasePath = `/local/preview/${encodeURIComponent(pageId)}/media`;
    model.analyticsPageId = row.id;
    model.analyticsActions = analyticsActionsFor(row.plan_tier, row.plan_pro, model);
    model.analyticsEnabled = planHasProFeature(row.plan_tier, row.plan_pro, "analyticsPack");
    model.waiterScan = tierHasFeature(row.plan_tier, "waiterScan");
    const draftCatalog = getEntitlements(row.plan_tier).catalog
      ? await getDraftCatalogPreview(context.env.DB, { businessId: row.business_id, pageId }) : null;
    const catalog = draftCatalog ? await withSoldOut(context.env.DB, pageId, await attachPreviewWindows(context.env.DB, row.business_id, draftCatalog)) : null;
    if (catalog) {
      model.liveOffers = liveOffersOf(applyOfferEffectsToCatalog(catalog, await loadLiveOfferEffects(context.env.DB, pageId)));
    }
    return context.html(template.renderProfile(model, { catalog, siteTemplateId: presentation.siteTemplate ?? null }));
  } catch {
    return context.json({ error: "invalid_profile_view" }, 422);
  }
});

app.get("/admin/businesses/:businessId/pages/:pageId", authenticateStaff, async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const row = await context.env.DB.prepare(`SELECT p.id, p.business_id AS businessId, p.parent_page_id AS parentPageId,
    p.page_kind AS pageKind, p.title, p.slug, p.language, p.template_id AS templateId,
    p.business_type_preset_id AS businessTypePresetId, p.has_menu AS hasMenu,
    b.plan_tier AS planTier, p.revision,
    draft_revision AS draftRevision, publication_version AS publicationVersion, availability_state AS availabilityState,
    json_type(ps.content_json) AS profileContentType,
    json_extract(ps.content_json, '$.quickActionsPerRow') AS quickActionsPerRow
    FROM business_pages p JOIN businesses b ON b.id = p.business_id
    LEFT JOIN page_sections ps ON ps.page_id = p.id AND ps.section_kind = 'profile-view'
    WHERE p.id = ? AND p.business_id = ? AND p.deleted_at IS NULL`)
    .bind(context.req.param("pageId"), context.req.param("businessId"))
    .first<{ planTier: string | null; profileContentType: string | null; quickActionsPerRow: unknown }>();
  if (!row) return context.json({ error: "page_not_found" }, 404);
  const { profileContentType, quickActionsPerRow, ...page } = row;
  const entitlements = getEntitlements(page.planTier);
  return context.json({ ...page, catalogEnabled: entitlements.catalog, cartEnabled: entitlements.cart,
    quickActionsPerRow: profileContentType === "object" ? resolveQuickActionsPerRow(quickActionsPerRow) : null });
});

app.post("/admin/businesses", authenticateStaff, async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  try {
    const body = await context.req.json<{ businessId: string; name: string; imagePlanTier?: "T1" | "T2" | "T3"; pro?: unknown }>();
    // Only a role that may change plans picks one here (owner, 2026-12-30): the rest start a business on T1 without Pro.
    const imagePlanTier = body.imagePlanTier ?? "T1";
    const planDenied = imagePlanTier !== "T1" || body.pro === true ? requireCapability(context, "entitlement:manage") : null;
    if (planDenied) return planDenied;
    await createBusiness(context.env.DB, {
      businessId: body.businessId, name: body.name, imagePlanTier, pro: body.pro === true,
      actorId: context.get("actor").subject,
    });
    if (isLocalBrowserTestIdentity(context)) await provisionLocalBrowserOwner(context.env.DB, body.businessId);
    return context.json({ businessId: body.businessId }, 201);
  } catch (error) {
    return domainErrorResponse(context, error);
  }
});

app.post("/admin/businesses/:businessId/pages", authenticateStaff, async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  try {
    const body = await context.req.json<{ pageId: string; parentPageId?: string; title: string; slug: string; language: "en" | "ar"; templateId: string; initialProfile: unknown; businessTypePresetId?: string | null }>();
    await createPage(context.env.DB, { ...body, businessId: context.req.param("businessId"), actorId: context.get("actor").subject });
    if (isLocalBrowserTestIdentity(context)) await provisionLocalBrowserOwner(context.env.DB, context.req.param("businessId") ?? "");
    return context.json({ pageId: body.pageId }, 201);
  } catch (error) {
    return domainErrorResponse(context, error);
  }
});

function isLocalBrowserTestIdentity(context: Context<{ Bindings: Env; Variables: AppVariables }>): boolean {
  return context.env.APP_ENV === "local" && context.env.LOCAL_TEST_AUTH === "true" && context.get("actor").subject === "test-admin";
}

async function provisionLocalBrowserOwner(db: Env["DB"], businessId: string): Promise<void> {
  const now = new Date().toISOString();
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO owner_identities(id,issuer,subject,verified_email,email_key,active,created_at,updated_at)
      VALUES ('local-browser-owner','https://nextap.cloudflareaccess.com','local-browser-owner','owner@example.test','owner@example.test',1,?,?)`).bind(now, now),
    db.prepare(`INSERT OR IGNORE INTO owner_memberships(id,identity_id,business_id,membership_kind,active,grant_revision,created_at,updated_at)
      SELECT 'local-browser-owner:' || ?, 'local-browser-owner', ?, 'owner', 1, 1, ?, ?
      WHERE EXISTS (SELECT 1 FROM businesses WHERE id=?)`).bind(businessId, businessId, now, now, businessId),
    db.prepare(`INSERT INTO owner_service_settings(business_id,enabled,grant_revision,updated_at)
      SELECT ?,1,1,? WHERE EXISTS (SELECT 1 FROM businesses WHERE id=?)
      ON CONFLICT(business_id) DO UPDATE SET enabled=1,updated_at=excluded.updated_at`).bind(businessId, now, businessId),
  ]);
}

app.put("/admin/businesses/:businessId/pages/:pageId/sections/:sectionKind", authenticateStaff, async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  try {
    const body = await context.req.json<{ expectedRevision: number; content: unknown }>();
    const revision = await updateSection(context.env.DB, {
      pageId: context.req.param("pageId"), businessId: context.req.param("businessId"),
      sectionKind: context.req.param("sectionKind"), content: body.content,
      expectedRevision: body.expectedRevision, actorId: context.get("actor").subject,
    });
    return context.json({ revision });
  } catch (error) {
    return domainErrorResponse(context, error);
  }
});

app.post("/admin/businesses/:businessId/pages/:pageId/slug", authenticateStaff, async (context) => {
  const slugCapability = await context.env.DB.prepare("SELECT 1 AS allowed FROM staff_slug_capabilities WHERE subject=?")
    .bind(context.get("actor").subject).first<{ allowed: number }>();
  if (!slugCapability) return context.json({ error: "forbidden" }, 403);
  try {
    const body = await context.req.json<{ slug: string; expectedRevision: number }>();
    await renamePage(context.env.DB, {
      pageId: context.req.param("pageId"), businessId: context.req.param("businessId"),
      slug: body.slug, expectedRevision: body.expectedRevision, actorId: context.get("actor").subject,
    });
    await refreshStaticPage(context.env, context.req.param("pageId"));
    return context.json({ ok: true });
  } catch (error) {
    return domainErrorResponse(context, error);
  }
});

app.post("/admin/businesses/:businessId/pages/:pageId/publish", authenticateStaff, async (context) => {
  const denied = requireCapability(context, "publish");
  if (denied) return denied;
  try {
    const body = await context.req.json<{ expectedDraftRevision: number; operationId: string; idempotencyKey: string }>();
    const result = await publishPage(context.env, {
      ...body, actorId: context.get("actor").subject,
      businessId: context.req.param("businessId"), pageId: context.req.param("pageId"),
    });
    return context.json(result);
  } catch (error) {
    return domainErrorResponse(context, error);
  }
});

app.post("/admin/businesses/:businessId/pages/:pageId/rollback", authenticateStaff, async (context) => {
  const denied = requireCapability(context, "publish");
  if (denied) return denied;
  try {
    const body = await context.req.json<{ publicationId: string; expectedVersion: number; operationId: string; idempotencyKey: string }>();
    const result = await rollbackPublication(context.env, {
      ...body, actorId: context.get("actor").subject,
      businessId: context.req.param("businessId"), pageId: context.req.param("pageId"),
    });
    return context.json(result);
  } catch (error) {
    return domainErrorResponse(context, error);
  }
});

app.route("/", loyaltyFreeRoutes);
app.route("/", waiterPageRoutes);
// Owner sign-in comes before domain.ts's cashier gate, so a cashier phone whose session ran out can sign in again.
app.route("/", ownerSignInRoutes);
app.route("/", telegramWebhookRoutes);
app.route("/", telegramReportRoutes);
app.route("/", domainRoutes);
// after domain.ts, whose /owner gates the manager's PIN reset uses
app.route("/", loyaltyPinRoutes);
app.route("/", pagerReadyRoutes);
app.route("/", pagerFriendRoutes);

// Several quick owner reads and saves in one Worker request (routes/owner-batch.ts); each part goes through the routes above as itself.
app.post("/owner/batch", async (context) => {
  const text = await context.req.text();
  if (text.length > OWNER_BATCH_MAX_BYTES) return context.json({ error: "batch_too_large" }, 413);
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return context.json({ error: "invalid_request" }, 400); }
  const body = ownerBatchSchema.safeParse(parsed);
  if (!body.success) return context.json({ error: "invalid_request" }, 400);
  let executionContext: ExecutionContext | undefined;
  try { executionContext = context.executionCtx as unknown as ExecutionContext; } catch { executionContext = undefined; }
  const parts = await runOwnerBatch(context.req.raw, body.data.parts, async (request) => app.fetch(request, context.env, executionContext));
  return context.json({ parts }, 200, { "cache-control": "private, no-store" });
});

// Guest page addresses (/b/...) get the HTML not-available page (a missing /en or /ar goes to the page itself); every other path keeps the JSON 404.
app.notFound((context) => (context.req.method === "GET" || context.req.method === "HEAD" ? guestMissResponse(context.req.path) : null)
  ?? context.json({ error: "not_found", requestId: context.get("requestId") }, 404));
app.onError((error, context) => {
  context.set("requestFailed", true);
  const errorCode = error instanceof DomainError ? error.code : error instanceof SyntaxError || error instanceof ZodError ? "invalid_request" : undefined;
  const statusCode = error instanceof DomainError ? error.status : error instanceof SyntaxError || error instanceof ZodError ? 400 : 500;
  if (shouldLogRequest(statusCode)) logRequestFailure({ requestId: context.get("requestId") ?? "unknown", method: context.req.method,
    pathname: new URL(context.req.url).pathname, statusCode,
    elapsedMs: Date.now() - (context.get("requestStartedAt") ?? Date.now()),
    ...(errorCode ? { errorCode } : {}), errorName: error instanceof Error ? error.name : "unknown" }, console.error);
  if (error instanceof DomainError || error instanceof SyntaxError || error instanceof ZodError) return domainErrorResponse(context, error);
  return context.json({ error: "internal_error", requestId: context.get("requestId") }, 500);
});

export const scheduled: ExportedHandlerScheduledHandler<Env> = async (controller, env, context) => {
  context.waitUntil(processScheduledWork(env, controller.scheduledTime, controller.cron));
};

// The order-check Durable Object class: each Worker entry exports it, so the Worker that owns it (local dev, the staff
// Worker) can run it.
import { OrderBookObject } from "./order-book-object";
export { OrderBookObject };
// a staff tap over the live connection runs through this same app (order-book-staff-calls.ts)
OrderBookObject.app = (request, env, context) => app.fetch(request, env, context as never);

// Workers dispatches cron events to the default export's scheduled handler, so the named export alone never runs.
export default Object.assign(app, { scheduled });

function validateProfileModel(value: BusinessProfileViewModel): void {
  if (!value || typeof value !== "object" || !["en", "ar"].includes(value.language) ||
    !["ltr", "rtl"].includes(value.direction) || !value.businessName || !Array.isArray(value.services) ||
    !value.contact || typeof value.contact.phone !== "string") {
    throw new DomainError("invalid_profile_view", 422);
  }
}

function domainErrorResponse(context: Context<{ Bindings: Env; Variables: AppVariables }>, error: unknown): Response {
  if (error instanceof DomainError) return context.json({ error: error.code, ...(error.details ?? {}) }, error.status as 400 | 404 | 409 | 413 | 415 | 422);
  if (error instanceof SyntaxError || error instanceof ZodError) return context.json({ error: "invalid_request" }, 400);
  throw error;
}

/** The demo page with its own week (openingWeek) applied as a live weekly-hours schedule. */
function withDemoWeeklySchedule(profile: typeof northsideDemoProfile): typeof northsideDemoProfile {
  if (!profile.openingWeek) return profile;
  return applyScheduleEffectsToSnapshot({ profile, catalog: null, effects: [{ kind: "weekly_hours", generation: 1,
    payload: profile.openingWeek.intervals, timezone: profile.openingWeek.timezone, endsAtUtc: "" }] }).profile;
}
