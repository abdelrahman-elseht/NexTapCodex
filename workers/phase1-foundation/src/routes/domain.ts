import { Hono } from "hono";
import { strToU8, zipSync } from "fflate";
import { z } from "zod";
import { authenticateStaff, requireCapability } from "../security/identity";
import type { AppVariables, Env } from "../env";
import { assignCard, changeCardState, resolveCard } from "../domain/cards";
import { configureBranchCatalog } from "../domain/branch-catalogs";
import { getCatalog, getPublishedCatalog, saveCatalog, type CatalogProductInput } from "../domain/catalog";
import { publishCatalogArtifact, rollbackCatalogArtifact } from "../domain/catalog-publication";
import {
  cancelSchedule, createScheduleJob, listSchedules, publishSchedule, saveScheduleDraft,
} from "../domain/schedules";
import { getDailyAnalytics } from "../domain/analytics";
import { submitWifiLead } from "../domain/owner-features";
import { saveCatalogCustomField, saveCatalogOptionGroup } from "../domain/catalog";
import { createManufacturingBatch, exportManufacturingBatch } from "../domain/manufacturing";
import { deletePrivateMedia, uploadPrivateMedia } from "../domain/media";
import { DomainError } from "../domain/errors";
import { contactFileResponse, getPublishedContact } from "../domain/contact";
import { setPageAvailability } from "../domain/pages";
import { setPageArchived, replaceCard } from "../domain/staff-lifecycle";
import { publishPage } from "../domain/publication";
import { isScheduleLive, republishAfterScheduleCancel } from "../domain/schedule-republish";
import ownerRouter, { input, identifier, revision, scope } from "./owner";
import { ownerDiscoveryFenceHeaders } from "./owner-discovery-fences";
import ownerProfileSettingsRouter from "./owner-profile-settings";
import ownerShareRouter from "./owner-share";
import ownerLateOrdersRouter from "./owner-late-orders";
import staffAdminRouter from "./staff-admin";
import staffTrackingRouter from "./staff-tracking";
import staffInvitationRouter from "./staff-invitations";
import pagerRouter, { wifiLeadLimited } from "./pager";
import { counterGate } from "./owner-counter";
import { readOwnerPhotoBody } from "./owner-media";
import { northsideDemoProfile } from "../profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../profile-ui/site/site-demo-ar";
import { renderSitePage } from "../profile-ui/site/render-site-page";
import { assetsSource, fingerprintSitePage, storeSiteAssets } from "../domain/publication-site-assets";
import { refreshStaticPage, STATIC_PAGE_CACHE_CONTROL, staticPageKey, storeSharedStaticFiles } from "../domain/public-static-host";

type App = { Bindings: Env; Variables: AppVariables };

const app = new Hono<App>();
app.route("/", pagerRouter);
const business = "/admin/businesses/:businessId";
const page = business + "/pages/:pageId";
const card = business + "/cards/:cardId";
const batches = business + "/manufacturing/batches";
const idempotencyKey = z.string().min(1).max(200);

app.use("/admin/*", authenticateStaff);
app.use("/admin/businesses/:businessId/*", async (context, next) => {
  const businessId = context.req.param("businessId") ?? "";
  const grant = await context.env.DB.prepare("SELECT 1 AS allowed FROM staff_business_grants WHERE subject = ? AND business_id = ?")
    .bind(context.get("actor").subject, businessId).first<{ allowed: number }>();
  if (grant?.allowed !== 1) return context.json({ error: "forbidden" }, 403);
  await next();
});
// Keep nested resource identifiers bound to the business authorized by the URL.
app.use(page + "/*", async (context, next) => {
  const row = await context.env.DB.prepare(`SELECT 1 AS allowed FROM business_pages
    WHERE id=? AND business_id=? AND deleted_at IS NULL`)
    .bind(context.req.param("pageId") ?? "", context.req.param("businessId") ?? "")
    .first<{ allowed: number }>();
  if (row?.allowed !== 1) return context.json({ error: "page_not_found" }, 404);
  await next();
});

app.route("/", staffAdminRouter);

app.use("/local/live/*", async (context, next) => {
  if (context.env.APP_ENV !== "local") return context.notFound();
  await next();
});

// A phone in cashier mode reaches only discovery and its cashier routes (routes/owner-counter.ts).
app.use("/owner/*", counterGate);
app.use("/owner/discovery", ownerDiscoveryFenceHeaders);
app.route('/', ownerRouter);
app.route('/', ownerProfileSettingsRouter);
app.route('/', ownerShareRouter);
app.route('/', ownerLateOrdersRouter);

app.post("/api/wifi-forms/:formId/leads", async (context) => {
  if (await wifiLeadLimited(context)) return context.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  const body = await input(context, z.object({ idempotencyKey, values: z.record(z.string(), z.string().max(500)) }).strict());
  const result = await submitWifiLead(context.env.DB, {
    formId: context.req.param("formId") ?? "", id: crypto.randomUUID(), idempotencyKey: body.idempotencyKey,
    values: body.values, now: new Date().toISOString(),
  });
  return context.json(result, result.created ? 201 : 200);
});

app.route('/', staffTrackingRouter);
app.route('/', staffInvitationRouter);
app.put(business + "/catalog/option-groups/:optionGroupId", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({ name: z.string().trim().min(1).max(100),
    options: z.array(z.object({ value: identifier, label: z.object({ en: z.string().max(200), ar: z.string().max(200) }).strict() })).min(1).max(100),
  }).strict());
  await saveCatalogOptionGroup(context.env.DB, { businessId: context.req.param("businessId") ?? "",
    id: context.req.param("optionGroupId") ?? "", ...body });
  return context.body(null, 204);
});

app.put(business + "/catalog/custom-fields/:fieldId", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({ fieldKey: z.string(), label: z.object({ en: z.string().max(100), ar: z.string().max(100) }).strict(),
    valueType: z.enum(["text", "number", "boolean", "select", "multi_select"]), optionGroupId: identifier.optional(), required: z.boolean(),
  }).strict());
  await saveCatalogCustomField(context.env.DB, { businessId: context.req.param("businessId") ?? "",
    id: context.req.param("fieldId") ?? "", fieldKey: body.fieldKey, label: body.label, valueType: body.valueType,
    ...(body.optionGroupId ? { optionGroupId: body.optionGroupId } : {}), required: body.required });
  return context.body(null, 204);
});

app.get(page + "/catalog", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const catalog = await getCatalog(context.env.DB, scope(context));
  return catalog ? context.json(catalog) : context.notFound();
});

app.put(page + "/catalog", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({
    expectedRevision: revision,
    categories: z.array(z.object({ id: identifier, title: z.record(z.string(), z.string().max(200)) })).max(100).optional(),
    products: z.array(z.object({
      id: identifier, productCode: identifier, title: z.record(z.string(), z.string().max(200)),
      options: z.array(z.unknown()).max(100), priceMinor: z.number().int().nonnegative().nullable(),
      details: z.unknown().optional(),
      visible: z.boolean(), priceVisible: z.boolean(), statusLabels: z.record(z.string(), z.string().max(100)).optional(),
      imageAssetId: identifier.nullable().optional(), categoryIds: z.array(identifier).max(100).optional(),
      customFields: z.record(z.string(), z.unknown()).optional(),
    })).max(100),
  }));
  const result = await saveCatalog(context.env.DB, {
    expectedRevision: body.expectedRevision,
    ...(body.categories ? { categories: body.categories } : {}),
    products: body.products.map(({ statusLabels, imageAssetId, categoryIds, customFields, details, ...product }) => ({
      ...product,
      ...(details !== undefined ? { details: details as NonNullable<CatalogProductInput["details"]> } : {}),
      ...(statusLabels ? { statusLabels } : {}),
      ...(imageAssetId !== undefined ? { imageAssetId } : {}),
      ...(categoryIds ? { categoryIds } : {}),
      ...(customFields ? { customFields } : {}),
    })),
    ...scope(context), updatedAt: new Date().toISOString(),
  });
  return context.json(result);
});

app.put(page + "/catalog/branch-mode", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({
    expectedRevision: z.number().int().positive(), mode: z.enum(["blank", "copy", "link", "unlink"]),
    sourcePageId: identifier.optional(),
  }).strict());
  return context.json(await configureBranchCatalog(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "", actorId: context.get("actor").subject,
    expectedRevision: body.expectedRevision, mode: body.mode,
    ...(body.sourcePageId ? { sourcePageId: body.sourcePageId } : {}), updatedAt: new Date().toISOString(),
  }));
});

app.post(page + "/catalog/publish", async (context) => {
  const denied = requireCapability(context, "publish");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision }));
  const result = await publishCatalogArtifact(context.env, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
    ...body, actorId: context.get("actor").subject, publishedAt: new Date().toISOString(),
  });
  return context.json(result, result.referenceStatus === "pending" ? 202 : 200);
});

app.post(page + "/catalog/rollback", async (context) => {
  const denied = requireCapability(context, "publish");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedPublishedRevision: z.number().int().positive(),
    targetRevision: z.number().int().positive() }).strict());
  const result = await rollbackCatalogArtifact(context.env, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
    ...body, actorId: context.get("actor").subject, rolledBackAt: new Date().toISOString(),
  });
  return context.json(result, result.referenceStatus === "pending" ? 202 : 200);
});

app.post(page + "/availability", async (context) => {
  const denied = requireCapability(context, "publish");
  if (denied) return denied;
  const body = await input(context, z.object({
    state: z.enum(["available", "unavailable", "takedown"]), reason: z.string().trim().min(1).max(500),
    operationId: identifier, idempotencyKey,
  }));
  await setPageAvailability(context.env.DB, { ...scope(context), ...body });
  await refreshStaticPage(context.env, scope(context).pageId);
  return context.body(null, 204);
});

for (const [action, archive] of [["archive", true], ["restore", false]] as const) {
  app.post(page + `/${action}`, async (context) => {
    const denied = requireCapability(context, "publish");
    if (denied) return denied;
    const body = await input(context, z.object({ expectedRevision: revision, reason: z.string().trim().min(1).max(500) }).strict());
    const result = await setPageArchived(context.env.DB, { ...scope(context), ...body, archive,
      actorId: context.get("actor").subject });
    await refreshStaticPage(context.env, scope(context).pageId);
    return context.json(result);
  });
}

app.get("/local/live/b/:slug/catalog", async (context) => {
  if (context.env.APP_ENV !== "local") return context.notFound();
  const pageRecord = await context.env.DB.prepare(`SELECT p.id AS pageId, p.business_id AS businessId FROM slug_registry s
    JOIN business_pages p ON p.id = s.page_id WHERE s.slug = ? AND p.published_publication_id IS NOT NULL
      AND p.deleted_at IS NULL AND p.availability_state = 'available'`)
    .bind(context.req.param("slug")).first<{ pageId: string; businessId: string }>();
  if (!pageRecord) return context.notFound();
  const catalog = await getPublishedCatalog(context.env.DB, pageRecord);
  return catalog ? context.json(catalog) : context.notFound();
});

app.get(page + "/schedules", async (context) => {
  const denied = requireCapability(context, "read");
  return denied ?? context.json(await listSchedules(context.env.DB, scope(context)));
});

app.put(page + "/schedules/:scheduleId", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({
    kind: z.enum(["weekly_hours", "availability_override", "announcement", "offer"]),
    expectedRevision: z.number().int().nonnegative(), expectedGeneration: z.number().int().nonnegative(),
    timezone: z.string().min(1).max(200), allDay: z.boolean(), localStart: z.string().nullable().optional(),
    localEnd: z.string().nullable().optional(), selectedUtcOffset: z.string().nullable().optional(),
    startsAtUtc: z.string().datetime({ offset: true }).nullable().optional(), endsAtUtc: z.string().datetime({ offset: true }).nullable().optional(),
    draft: z.unknown(), idempotencyKey,
  }));
  return context.json(await saveScheduleDraft(context.env.DB, {
    kind: body.kind, expectedRevision: body.expectedRevision, expectedGeneration: body.expectedGeneration,
    timezone: body.timezone, allDay: body.allDay, draft: body.draft, idempotencyKey: body.idempotencyKey,
    ...(body.localStart !== undefined ? { localStart: body.localStart } : {}),
    ...(body.localEnd !== undefined ? { localEnd: body.localEnd } : {}),
    ...(body.selectedUtcOffset !== undefined ? { selectedUtcOffset: body.selectedUtcOffset } : {}),
    ...(body.startsAtUtc !== undefined ? { startsAtUtc: body.startsAtUtc } : {}),
    ...(body.endsAtUtc !== undefined ? { endsAtUtc: body.endsAtUtc } : {}),
    ...scope(context), id: context.req.param("scheduleId") ?? "", updatedAt: new Date().toISOString(),
  }));
});

app.post(page + "/schedules/:scheduleId/publish", async (context) => {
  const denied = requireCapability(context, "publish");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision, expectedGeneration: z.number().int().nonnegative(), operationId: identifier, idempotencyKey }));
  const publishedSchedule = await publishSchedule(context.env.DB, {
    ...body, ...scope(context), id: context.req.param("scheduleId") ?? "", publishedAt: new Date().toISOString(),
  });
  if (publishedSchedule.kind === "weekly_hours") {
    const pageRevision = await context.env.DB.prepare("SELECT draft_revision FROM business_pages WHERE id = ? AND business_id = ?")
      .bind(context.req.param("pageId"), context.req.param("businessId")).first<{ draft_revision: number }>();
    if (!pageRevision) throw new DomainError("page_not_found", 404);
    const publishedPage = await publishPage(context.env, {
      ...scope(context), expectedDraftRevision: pageRevision.draft_revision,
      operationId: `${body.operationId}:weekly-hours`, idempotencyKey: `${body.idempotencyKey}:weekly-hours`,
    });
    return context.json({ schedule: publishedSchedule, publication: publishedPage });
  }
  return context.json(publishedSchedule);
});

app.post(page + "/schedules/:scheduleId/cancel", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision, expectedGeneration: z.number().int().positive(), idempotencyKey }));
  const id = context.req.param("scheduleId") ?? "";
  // A live schedule leaves the page when cancelled, which republishes it: that needs publish rights too.
  const live = await isScheduleLive(context.env.DB, { pageId: scope(context).pageId, id });
  const publishDenied = live ? requireCapability(context, "publish") : null;
  if (publishDenied) return publishDenied;
  const schedule = await cancelSchedule(context.env.DB, { ...body, ...scope(context), id, cancelledAt: new Date().toISOString() });
  if (!live) return context.json(schedule);
  const publication = await republishAfterScheduleCancel(context.env, { ...scope(context), idempotencyKey: body.idempotencyKey });
  return context.json({ ...schedule, publication });
});

app.post(page + "/schedules", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({
    expectedGeneration: z.number().int().nonnegative(), jobId: identifier, timezone: z.string().min(1).max(200),
    startsAt: z.string(), endsAt: z.string(), payload: z.unknown(), idempotencyKey,
  }));
  return context.json(await createScheduleJob(context.env.DB, {
    ...body, ...scope(context), createdAt: new Date().toISOString(),
  }), 201);
});

app.post(card + "/assignment", async (context) => {
  const denied = requireCapability(context, "inventory");
  if (denied) return denied;
  const body = await input(context, z.object({ pageId: identifier, expectedRevision: revision, reason: z.string().max(500) }));
  return context.json(await assignCard(context.env.DB, {
    ...scope(context), ...body, cardId: context.req.param("cardId") ?? "",
  }));
});

app.post(card + "/state", async (context) => {
  const denied = requireCapability(context, "inventory");
  if (denied) return denied;
  const body = await input(context, z.object({
    state: z.enum(["inactive", "disabled", "retired"]), expectedRevision: revision, reason: z.string().max(500),
  }));
  return context.json(await changeCardState(context.env.DB, {
    ...scope(context), ...body, cardId: context.req.param("cardId") ?? "",
  }));
});

app.post(card + "/replace", async (context) => {
  const denied = requireCapability(context, "inventory");
  if (denied) return denied;
  const body = await input(context, z.object({ replacementCardId: identifier, expectedRevision: revision,
    reason: z.string().trim().min(1).max(500) }).strict());
  return context.json(await replaceCard(context.env.DB, { ...scope(context), ...body,
    cardId: context.req.param("cardId") ?? "", actorId: context.get("actor").subject }));
});

app.post(batches, async (context) => {
  const denied = requireCapability(context, "inventory");
  if (denied) return denied;
  const body = await input(context, z.object({ idempotencyKey, quantity: z.number().int().min(1).max(1000) }));
  return context.json(await createManufacturingBatch(context.env.DB, { ...body, ...scope(context) }), 201);
});

app.get(batches + "/:batchId/export.zip", async (context) => {
  const denied = requireCapability(context, "export");
  if (denied) return denied;
  // The staff manufacturing export creates card labels separately from public page Wi-Fi.
  const { default: qrcode } = await import("qrcode-generator");
  const result = await exportManufacturingBatch(context.env.DB, {
    ...scope(context), batchId: context.req.param("batchId") ?? "", publicBaseUrl: "https://nextap.services",
    renderQrSvg(url) {
      const qr = qrcode(0, "M");
      qr.addData(url);
      qr.make();
      return qr.createSvgTag({ scalable: true });
    },
  });
  const files = Object.fromEntries(result.files.map((file) => [file.path, strToU8(file.body)]));
  const archive = new Uint8Array(zipSync(files, { mtime: new Date("2000-01-01T00:00:00Z") }));
  return new Response(archive, { headers: {
    "content-type": "application/zip",
    "content-disposition": `attachment; filename="${result.batch.batchCode.replace(/[^a-z0-9_-]/gi, "_")}.zip"`,
    "cache-control": "private, no-store",
  } });
});

app.get(business + "/analytics", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const query = z.object({ fromUtcDay: z.string(), throughUtcDay: z.string() }).parse(context.req.query());
  return context.json({ scope: "business-only-legacy", views: "cloudflare-web-analytics", actions: await getDailyAnalytics(context.env.DB, { ...query, ...scope(context) }) });
});

app.get("/local/live/c/:token", async (context) => {
  const card = await resolveCard(context.env.DB, context.req.param("token"));
  if (!card) return context.json({ error: "card_unavailable" }, 404);
  return context.redirect(`/local/live/b/${encodeURIComponent(card.slug)}`, 302);
});

app.get("/local/live/c/:token/contact.vcf", async (context) => {
  const card = await resolveCard(context.env.DB, context.req.param("token"));
  if (!card) return context.notFound();
  return contactFileResponse(await getPublishedContact(context.env.DB, card.slug));
});

app.get("/local/live/b/:slug/contact.vcf", async (context) => {
  return contactFileResponse(await getPublishedContact(context.env.DB, context.req.param("slug")));
});

// Local only: production serves published media and catalog files from the static host; the local live view needs them too.
// A photo published since the static host exists is read from its static key, as the host would; older ones by their record.
app.get("/media/:file", async (context) => {
  if (context.env.APP_ENV !== "local") return context.notFound();
  const file = context.req.param("file");
  if (/^[A-Za-z0-9_%.-]+\.(?:avif|webp|jpg)$/.test(file)) {
    const stored = await serveStaticObject(context.env.PUBLIC_OUTPUT, `media/${file}`, context.req.header("if-none-match"));
    if (stored) return stored;
  }
  const id = context.req.param("file").replace(/.(avif|webp|jpg)$/, "");
  const asset = await context.env.DB.prepare("SELECT object_key AS key, content_type AS type FROM media_assets WHERE id = ? AND privacy = 'public'")
    .bind(id).first<{ key: string; type: string }>();
  const object = asset ? await context.env.PUBLIC_OUTPUT.get(asset.key) : null;
  return object && asset ? new Response(await object.arrayBuffer(), { headers: { "content-type": asset.type, "cache-control": "no-store" } }) : context.notFound();
});

// Local only: production serves published Wi-Fi QR files from the static host; the local live view needs them too. The path carries the content hash, so the file never changes.
app.get("/publications/*", async (context) => {
  if (context.env.APP_ENV !== "local") return context.notFound();
  const key = context.req.path.slice(1);
  if (!/^publications\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/v\d+\/wifi-qr\/[a-f0-9]{64}\.svg$/.test(key)) return context.notFound();
  const object = await context.env.PUBLIC_OUTPUT.get(key);
  return object ? new Response(await object.arrayBuffer(), { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=31536000, immutable" } }) : context.notFound();
});

app.get("/catalogs/:pageId/:file", async (context) => {
  if (context.env.APP_ENV !== "local" || !/^(current|[a-f0-9]{64}).json$/.test(context.req.param("file"))) return context.notFound();
  const object = await context.env.PUBLIC_OUTPUT.get(`catalogs/${encodeURIComponent(context.req.param("pageId"))}/${context.req.param("file")}`);
  return object ? new Response(await object.arrayBuffer(), { headers: { "content-type": "application/json", "cache-control": "no-store" } }) : context.notFound();
});

// Local stand-in for the static host's /b/<slug>: the R2 object written at publish, with the headers the host would send.
// Production never reaches this Worker for /b/ (docs/ARCHITECTURE.md); it serves the same key straight from R2.
app.get("/b/:slug", async (context) => {
  if (context.env.APP_ENV !== "local") return context.notFound();
  const slug = context.req.param("slug");
  if (context.env.LOCAL_DEMO_PAGE_SLUG && context.env.LOCAL_DEMO_PAGE_SLUG === slug) {
    const live = await context.env.DB.prepare(`SELECT 1 AS found FROM slug_registry s JOIN business_pages p ON p.id = s.page_id
      JOIN businesses b ON b.id = p.business_id WHERE s.slug = ? AND b.status = 'active'
      AND p.published_publication_id IS NOT NULL AND p.availability_state = 'available' AND p.deleted_at IS NULL`)
      .bind(slug).first<{ found: number }>();
    if (!live) return context.notFound();
    const arabic = context.req.query("lang") === "ar";
    return context.html(await localDemoPage(context.env, slug, arabic, demoPageUrl(context, arabic)), 200,
      { "cache-control": STATIC_PAGE_CACHE_CONTROL });
  }
  return await serveStaticObject(context.env.PUBLIC_OUTPUT, staticPageKey(slug), context.req.header("if-none-match"))
    ?? context.notFound();
});

app.get("/local/live/b/:slug", async (context) => {
  const row = await context.env.DB.prepare(`SELECT pub.html_key AS key FROM slug_registry s
    JOIN business_pages p ON p.id = s.page_id
    JOIN businesses b ON b.id = p.business_id
    JOIN page_publications pub ON pub.id = p.published_publication_id
    WHERE s.slug = ? AND b.status = 'active' AND p.availability_state = 'available' AND p.deleted_at IS NULL`)
    .bind(context.req.param("slug")).first<{ key: string }>();
  if (!row) return context.notFound();
  // Local demo only: the codespace's test page shows the same Northside content as /local/preview/site, while staying a
  // real published page (pager orders, offline). Its saved content is kept and comes back when the variable is unset.
  const slug = context.req.param("slug");
  if (context.env.LOCAL_DEMO_PAGE_SLUG && context.env.LOCAL_DEMO_PAGE_SLUG === slug) {
    const arabic = context.req.query("lang") === "ar";
    return context.html(await localDemoPage(context.env, slug, arabic, demoPageUrl(context, arabic)), 200, { "cache-control": "no-store" });
  }
  const artifact = await context.env.PUBLIC_OUTPUT.get(row.key);
  return artifact ? new Response(await artifact.arrayBuffer(), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }) : context.notFound();
});

// The demo page's address for its link preview: the Host it was asked on, when asked over https (directly or via the codespace
// or tunnel's x-forwarded-proto); plain http (localhost) gives null and the page keeps the text tags only. Local routes only.
function demoPageUrl(context: { req: { url: string; header(name: string): string | undefined } }, arabic: boolean): string | null {
  const url = new URL(context.req.url), host = context.req.header("host") ?? url.host;
  const https = url.protocol === "https:" || context.req.header("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
  return https && /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? `https://${host}${url.pathname}${arabic ? "?lang=ar" : ""}` : null;
}

// The demo page named by content hash like a published page, so the files are the ones a publish would store.
async function localDemoPage(env: Env, slug: string, arabic: boolean, pageUrl: string | null): Promise<string> {
  const page = await fingerprintSitePage(renderSitePage(arabic ? northsideDemoProfileAr : northsideDemoProfile,
    { publicPageSlug: slug, scriptBundle: env.SITE_SCRIPT_BUNDLE === "true", pageUrl }), assetsSource(env.ASSETS));
  await storeSiteAssets(env.PUBLIC_OUTPUT, page.files);
  await storeSharedStaticFiles(env, assetsSource(env.ASSETS));
  return page.html;
}

async function serveStaticObject(bucket: Env["PUBLIC_OUTPUT"], key: string, ifNoneMatch: string | undefined): Promise<Response | null> {
  const object = await bucket.get(key);
  if (!object) return null;
  const headers = new Headers({ etag: object.httpEtag, "x-content-type-options": "nosniff" });
  if (object.httpMetadata?.contentType) headers.set("content-type", object.httpMetadata.contentType);
  if (object.httpMetadata?.cacheControl) headers.set("cache-control", object.httpMetadata.cacheControl);
  if (ifNoneMatch && ifNoneMatch === object.httpEtag) return new Response(null, { status: 304, headers });
  return new Response(await object.arrayBuffer(), { headers });
}

app.put(page + "/media", async (context) => {
  const denied = requireCapability(context, "media");
  if (denied) return denied;
  const contentType = context.req.header("content-type");
  if (!contentType) throw new DomainError("media_type_required", 415);
  const asset = await uploadPrivateMedia(context.env, scope(context), { bytes: await readOwnerPhotoBody(context.req.raw), contentType });
  return context.json({ id: asset.id, contentType: asset.contentType, byteLength: asset.byteLength, sha256: asset.sha256 }, 201);
});

app.delete(page + "/media/:assetId", async (context) => {
  const denied = requireCapability(context, "media");
  if (denied) return denied;
  await deletePrivateMedia(context.env, scope(context), context.req.param("assetId") ?? "");
  return context.body(null, 204);
});

export default app;

