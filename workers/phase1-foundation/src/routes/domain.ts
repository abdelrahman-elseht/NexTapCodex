import { Hono } from "hono";
import qrcode from "qrcode-generator";
import { strToU8, zipSync } from "fflate";
import { z } from "zod";
import { authenticateStaff, requireCapability } from "../security/identity";
import type { AppVariables, Env } from "../env";
import { assignCard, changeCardState, resolveCard } from "../domain/cards";
import { configureBranchCatalog } from "../domain/branch-catalogs";
import { getCatalog, getPublishedCatalog, saveCatalog } from "../domain/catalog";
import { publishCatalogArtifact, rollbackCatalogArtifact } from "../domain/catalog-publication";
import {
  cancelSchedule, createScheduleJob, listSchedules, publishSchedule, saveScheduleDraft,
} from "../domain/schedules";
import { getDailyAnalytics } from "../domain/analytics";
import { saveCatalogCustomField, saveCatalogOptionGroup, submitWifiLead } from "../domain/owner-features";
import { createManufacturingBatch, exportManufacturingBatch } from "../domain/manufacturing";
import { deletePrivateMedia, uploadPrivateMedia } from "../domain/media";
import { DomainError } from "../domain/errors";
import { contactFileResponse, getPublishedContact } from "../domain/contact";
import { normalizeSlug, renamePage, setPageAvailability } from "../domain/pages";
import { publishPage } from "../domain/publication";
import ownerRouter, { input, identifier, revision, scope } from "./owner";
import staffTrackingRouter from "./staff-tracking";
import staffInvitationRouter from "./staff-invitations";

type App = { Bindings: Env; Variables: AppVariables };

const app = new Hono<App>();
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
// A valid grant on business A must never authorize page B by substituting its ID.
app.use(page + "/*", async (context, next) => {
  const row = await context.env.DB.prepare(`SELECT 1 AS allowed FROM business_pages
    WHERE id=? AND business_id=? AND deleted_at IS NULL`)
    .bind(context.req.param("pageId") ?? "", context.req.param("businessId") ?? "")
    .first<{ allowed: number }>();
  if (row?.allowed !== 1) return context.json({ error: "page_not_found" }, 404);
  await next();
});
app.use("/local/live/*", async (context, next) => {
  if (context.env.APP_ENV !== "local") return context.notFound();
  await next();
});

app.route('/', ownerRouter);

app.post("/api/wifi-leads/:slug", async (context) => {
  const body = await input(context, z.object({ idempotencyKey, values: z.record(z.string(), z.string().max(500)) }).strict());
  const pageRecord = await context.env.DB.prepare(`SELECT p.id AS pageId FROM slug_registry s
    JOIN business_pages p ON p.id=s.page_id JOIN businesses b ON b.id=p.business_id
    WHERE s.slug=? AND p.published_publication_id IS NOT NULL AND p.deleted_at IS NULL
      AND p.availability_state='available' AND b.status='active'`)
    .bind(context.req.param("slug")).first<{ pageId: string }>();
  if (!pageRecord) return context.notFound();
  const result = await submitWifiLead(context.env.DB, {
    pageId: pageRecord.pageId, id: crypto.randomUUID(), idempotencyKey: body.idempotencyKey,
    values: body.values, now: new Date().toISOString(),
  });
  return context.json(result, result.created ? 201 : 200);
});

app.route('/', staffTrackingRouter);
app.route('/', staffInvitationRouter);
app.post(page + "/slug-change-requests", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({ proposedSlug: z.string().min(1).max(200), reason: z.string().trim().min(1).max(500) }).strict());
  const proposedSlug = normalizeSlug(body.proposedSlug);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const pageId = context.req.param("pageId") ?? "";
  const businessId = context.req.param("businessId") ?? "";
  const writes = await context.env.DB.batch([
    context.env.DB.prepare(`INSERT INTO slug_change_requests (id,page_id,business_id,requester_id,proposed_slug,reason,created_at)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND deleted_at IS NULL)`)
      .bind(id, pageId, businessId, context.get("actor").subject, proposedSlug, body.reason, now, pageId, businessId),
    context.env.DB.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'page.slug.request',?,'page',?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?)`)
      .bind(crypto.randomUUID(), context.get("actor").subject, businessId, pageId, JSON.stringify({ proposedSlug }), now, pageId, businessId),
  ]);
  if (writes.some((write) => !write.success) || writes.some((write) => write.meta.changes !== 1)) throw new DomainError("slug_request_failed", 409);
  return context.json({ id, status: "pending" }, 201);
});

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

app.get(business + "/slug-change-requests", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const rows = await context.env.DB.prepare(`SELECT id,page_id AS pageId,requester_id AS requesterId,proposed_slug AS proposedSlug,
    reason,status,decision_actor_id AS decisionActorId,decision_reason AS decisionReason,created_at AS createdAt,decided_at AS decidedAt
    FROM slug_change_requests WHERE business_id=? ORDER BY created_at DESC`)
    .bind(context.req.param("businessId")).all();
  return context.json({ requests: rows.results ?? [] });
});

app.post(business + "/slug-change-requests/:requestId/decision", async (context) => {
  const capability = await context.env.DB.prepare("SELECT 1 AS allowed FROM staff_slug_capabilities WHERE subject=?")
    .bind(context.get("actor").subject).first<{ allowed: number }>();
  if (!capability) return context.json({ error: "forbidden" }, 403);
  const body = await input(context, z.object({ decision: z.enum(["approved", "rejected"]), reason: z.string().trim().min(1).max(500), expectedRevision: revision }).strict());
  const request = await context.env.DB.prepare(`SELECT id,page_id AS pageId,business_id AS businessId,proposed_slug AS proposedSlug
    FROM slug_change_requests WHERE id=? AND business_id=? AND status='pending'`)
    .bind(context.req.param("requestId"), context.req.param("businessId"))
    .first<{ id: string; pageId: string; businessId: string; proposedSlug: string }>();
  if (!request) return context.notFound();
  if (body.decision === "approved") await renamePage(context.env.DB, { ...request, slug: request.proposedSlug,
    expectedRevision: body.expectedRevision, actorId: context.get("actor").subject });
  const now = new Date().toISOString();
  const writes = await context.env.DB.batch([
    context.env.DB.prepare(`UPDATE slug_change_requests SET status=?,decision_actor_id=?,decision_reason=?,decided_at=?
      WHERE id=? AND status='pending'`).bind(body.decision, context.get("actor").subject, body.reason, now, request.id),
    context.env.DB.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,? ,?,'slug_change_request',?,'succeeded',?,? WHERE EXISTS
      (SELECT 1 FROM slug_change_requests WHERE id=? AND status=? AND decision_actor_id=?)`)
      .bind(crypto.randomUUID(), context.get("actor").subject, `page.slug.${body.decision}`, request.businessId,
        request.id, JSON.stringify({ pageId: request.pageId, reason: body.reason }), now, request.id, body.decision, context.get("actor").subject),
  ]);
  if (writes.some((write) => !write.success) || writes.some((write) => write.meta.changes !== 1)) throw new DomainError("slug_request_conflict", 409);
  return context.json({ id: request.id, status: body.decision });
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
      visible: z.boolean(), priceVisible: z.boolean(), statusLabels: z.record(z.string(), z.string().max(100)).optional(),
      imageAssetId: identifier.nullable().optional(), categoryIds: z.array(identifier).max(100).optional(),
      customFields: z.record(z.string(), z.unknown()).optional(),
    })).max(100),
  }));
  const result = await saveCatalog(context.env.DB, {
    expectedRevision: body.expectedRevision,
    ...(body.categories ? { categories: body.categories } : {}),
    products: body.products.map(({ statusLabels, imageAssetId, categoryIds, customFields, ...product }) => ({
      ...product,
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
  return context.body(null, 204);
});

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
  return context.json(await cancelSchedule(context.env.DB, {
    ...body, ...scope(context), id: context.req.param("scheduleId") ?? "", cancelledAt: new Date().toISOString(),
  }));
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

app.post(batches, async (context) => {
  const denied = requireCapability(context, "inventory");
  if (denied) return denied;
  const body = await input(context, z.object({ idempotencyKey, quantity: z.number().int().min(1).max(1000) }));
  return context.json(await createManufacturingBatch(context.env.DB, { ...body, ...scope(context) }), 201);
});

app.get(batches + "/:batchId/export.zip", async (context) => {
  const denied = requireCapability(context, "export");
  if (denied) return denied;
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

app.get("/local/live/b/:slug", async (context) => {
  const row = await context.env.DB.prepare(`SELECT pub.html_key AS key FROM slug_registry s
    JOIN business_pages p ON p.id = s.page_id
    JOIN businesses b ON b.id = p.business_id
    JOIN page_publications pub ON pub.id = p.published_publication_id
    WHERE s.slug = ? AND b.status = 'active' AND p.availability_state = 'available' AND p.deleted_at IS NULL`)
    .bind(context.req.param("slug")).first<{ key: string }>();
  if (!row) return context.notFound();
  const artifact = await context.env.PUBLIC_OUTPUT.get(row.key);
  return artifact ? new Response(await artifact.arrayBuffer(), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }) : context.notFound();
});

app.put(page + "/media", async (context) => {
  const denied = requireCapability(context, "media");
  if (denied) return denied;
  const contentType = context.req.header("content-type");
  if (!contentType) throw new DomainError("media_type_required", 415);
  const bytes = new Uint8Array(await context.req.arrayBuffer());
  const asset = await uploadPrivateMedia(context.env, scope(context), { bytes, contentType });
  return context.json({ id: asset.id, contentType: asset.contentType, byteLength: asset.byteLength, sha256: asset.sha256 }, 201);
});

app.delete(page + "/media/:assetId", async (context) => {
  const denied = requireCapability(context, "media");
  if (denied) return denied;
  await deletePrivateMedia(context.env, scope(context), context.req.param("assetId") ?? "");
  return context.body(null, 204);
});

export default app;

