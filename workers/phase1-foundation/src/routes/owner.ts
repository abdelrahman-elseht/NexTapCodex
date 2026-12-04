// Owns authenticated owner business-page routes and owner authorization fences; excludes staff/public routes.
import { Hono } from "hono";
import type { Context } from "hono";
import { z } from "zod";
import { authenticateOwner } from "../security/identity";
import { authorizeOwnerPage } from "../security/authorization";
import type { AppVariables, Env } from "../env";
import { getPageAnalyticsReport } from "../domain/analytics";
import { getBusinessEntitlements } from "../domain/entitlements";
import { saveCatalogCustomField, saveCatalogOptionGroup, saveTrackingSettings } from "../domain/owner-features";
import { configureBranchCatalog } from "../domain/branch-catalogs";
import { publishCatalogArtifact, rollbackCatalogArtifact } from "../domain/catalog-publication";
import { getCatalog, saveCatalog } from "../domain/catalog";
import { normalizeSlug } from "../domain/pages";
import { DomainError } from "../domain/errors";
type App = { Bindings: Env; Variables: AppVariables };
type APIContext = Context<App>;
const owner = "/owner/businesses/:businessId/pages/:pageId";
export const identifier = z.string().min(1).max(200);
export const revision = z.number().int().positive();
export async function input<T>(context: APIContext, schema: z.ZodType<T>): Promise<T> { return schema.parse(await context.req.json()); }
export function scope(context: APIContext) { return { businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "", actorId: context.get("actor").subject }; }
const router = new Hono<App>();
async function requireCatalogEntitlement(context: APIContext): Promise<void> {
  const entitlements = await getBusinessEntitlements(context.env.DB, context.req.param("businessId") ?? "");
  if (!entitlements.catalog) throw new DomainError("catalog_not_entitled", 403);
}
router.use(owner + "/*", async (context, next) => {
  context.header("cache-control", "private, no-store");
  return authenticateOwner(context, next);
});

router.get(owner + "/tracking", async (context) => {
  const denied = await authorizeOwnerRoute(context, "tracking:manage");
  if (denied) return denied;
  const row = await context.env.DB.prepare(`SELECT revision,selected_actions_json AS actions,selected_product_ids_json AS productIds
    FROM page_tracking_settings WHERE page_id=?`)
    .bind(context.req.param("pageId")).first<{ revision: number; actions: string; productIds: string }>();
  return context.json(row ? { revision: row.revision, actions: JSON.parse(row.actions), productIds: JSON.parse(row.productIds) }
    : { revision: 0, actions: [], productIds: [] });
});

router.put(owner + "/tracking", async (context) => {
  const denied = await authorizeOwnerRoute(context, "tracking:manage");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: z.number().int().nonnegative(),
    actions: z.array(z.enum(["whatsapp", "phone", "directions", "reviews", "catalog"])).max(80),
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
  const query = z.object({ search: z.string().max(100).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }).parse(context.req.query());
  const pageId = context.req.param("pageId") ?? "";
  const rows = await context.env.DB.prepare(`SELECT id,values_json AS valuesJson,created_at AS createdAt,expires_at AS expiresAt
    FROM wifi_leads WHERE page_id=? AND expires_at>? AND (? IS NULL OR EXISTS (
      SELECT 1 FROM json_each(wifi_leads.values_json) AS field WHERE field.type='text' AND instr(lower(field.value),lower(?))>0
    )) ORDER BY created_at DESC LIMIT ?`)
    .bind(pageId, new Date().toISOString(), query.search ?? null, query.search ?? null, query.limit)
    .all<{ id: string; valuesJson: string; createdAt: string; expiresAt: string }>();
  const leads = (rows.results ?? []).map((row) => ({ id: row.id, values: JSON.parse(row.valuesJson) as Record<string, string>, createdAt: row.createdAt, expiresAt: row.expiresAt }));
  await auditOwnerLeadAccess(context, "wifi_lead.search", { count: leads.length, searched: Boolean(query.search) });
  return context.json({ leads });
});

router.get(owner + "/leads.csv", async (context) => {
  const denied = await authorizeOwnerRoute(context, "leads:export");
  if (denied) return denied;
  const pageId = context.req.param("pageId") ?? "";
  const rows = await context.env.DB.prepare(`SELECT id,values_json AS valuesJson,created_at AS createdAt FROM wifi_leads
    WHERE page_id=? AND expires_at>? ORDER BY created_at DESC LIMIT 1000`)
    .bind(pageId, new Date().toISOString()).all<{ id: string; valuesJson: string; createdAt: string }>();
  const fields = [...new Set((rows.results ?? []).flatMap((row) => Object.keys(JSON.parse(row.valuesJson) as object)))];
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const csv = [["id", "created_at", ...fields].map(quote).join(","), ...(rows.results ?? []).map((row) => {
    const values = JSON.parse(row.valuesJson) as Record<string, string>;
    return [row.id, row.createdAt, ...fields.map((field) => values[field] ?? "")].map(quote).join(",");
  })].join("\r\n");
  await auditOwnerLeadAccess(context, "wifi_lead.export", { count: rows.results?.length ?? 0 });
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=wifi-leads.csv", "cache-control": "private, no-store" } });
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

router.post(owner + "/slug-change-requests", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:edit");
  if (denied) return denied;
  const body = await input(context, z.object({ proposedSlug: z.string().min(1).max(200), reason: z.string().trim().min(1).max(500) }).strict());
  const proposedSlug = normalizeSlug(body.proposedSlug);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const pageId = context.req.param("pageId") ?? "";
  const businessId = context.req.param("businessId") ?? "";
  const actorId = context.get("ownerActor")!.identityId;
  const writes = await context.env.DB.batch([
    context.env.DB.prepare(`INSERT INTO slug_change_requests (id,page_id,business_id,requester_id,proposed_slug,reason,created_at)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND deleted_at IS NULL)`)
      .bind(id, pageId, businessId, actorId, proposedSlug, body.reason, now, pageId, businessId),
    context.env.DB.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'page.slug.request',?,'page',?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?)`)
      .bind(crypto.randomUUID(), actorId, businessId, pageId, JSON.stringify({ requestId: id }), now, pageId, businessId),
  ]);
  if (writes.some((write) => !write.success) || writes.some((write) => write.meta.changes !== 1)) throw new DomainError("slug_request_failed", 409);
  return context.json({ id, status: "pending" }, 201);
});

router.get(owner + "/slug-change-requests", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:read");
  if (denied) return denied;
  const rows = await context.env.DB.prepare(`SELECT id,page_id AS pageId,requester_id AS requesterId,proposed_slug AS proposedSlug,
    reason,status,decision_reason AS decisionReason,created_at AS createdAt,decided_at AS decidedAt
    FROM slug_change_requests WHERE business_id=? AND page_id=? ORDER BY created_at DESC`)
    .bind(context.req.param("businessId"), context.req.param("pageId")).all();
  return context.json({ requests: rows.results ?? [] });
});

router.put(owner + "/catalog/option-groups/:optionGroupId", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:taxonomy_edit");
  if (denied) return denied;
  await requireCatalogEntitlement(context);
  const body = await input(context, z.object({ name: z.string().trim().min(1).max(100),
    options: z.array(z.object({ value: identifier, label: z.object({ en: z.string().max(200), ar: z.string().max(200) }).strict() })).min(1).max(100),
  }).strict());
  await saveCatalogOptionGroup(context.env.DB, { businessId: context.req.param("businessId") ?? "",
    id: context.req.param("optionGroupId") ?? "", ...body });
  return context.body(null, 204);
});

router.put(owner + "/catalog/custom-fields/:fieldId", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:taxonomy_edit");
  if (denied) return denied;
  await requireCatalogEntitlement(context);
  const body = await input(context, z.object({ fieldKey: z.string(), label: z.object({ en: z.string().max(100), ar: z.string().max(100) }).strict(),
    valueType: z.enum(["text", "number", "boolean", "select", "multi_select"]), optionGroupId: identifier.optional(), required: z.boolean(),
  }).strict());
  await saveCatalogCustomField(context.env.DB, { businessId: context.req.param("businessId") ?? "",
    id: context.req.param("fieldId") ?? "", fieldKey: body.fieldKey, label: body.label, valueType: body.valueType,
    ...(body.optionGroupId ? { optionGroupId: body.optionGroupId } : {}), required: body.required });
  return context.body(null, 204);
});

router.get(owner + "/catalog/definitions", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:taxonomy_edit");
  if (denied) return denied;
  await requireCatalogEntitlement(context);
  const businessId = context.req.param("businessId") ?? "";
  const [groups, fields] = await Promise.all([
    context.env.DB.prepare(`SELECT id,name,options_json AS options FROM catalog_option_groups WHERE business_id=? ORDER BY name,id`)
      .bind(businessId).all<{ id: string; name: string; options: string }>(),
    context.env.DB.prepare(`SELECT id,field_key AS fieldKey,label_json AS label,value_type AS valueType,
      option_group_id AS optionGroupId,required FROM catalog_custom_fields WHERE business_id=? ORDER BY field_key,id`)
      .bind(businessId).all<{ id: string; fieldKey: string; label: string; valueType: string; optionGroupId: string | null; required: number }>(),
  ]);
  return context.json({ optionGroups: (groups.results ?? []).map((row) => ({ id: row.id, name: row.name, options: JSON.parse(row.options) })),
    customFields: (fields.results ?? []).map((row) => ({ ...row, label: JSON.parse(row.label), required: row.required === 1 })) });
});

router.get(owner + "/catalog", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  const catalog = await getCatalog(context.env.DB, { businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" });
  return catalog ? context.json(catalog) : context.notFound();
});

router.put(owner + "/catalog", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision,
    categories: z.array(z.object({ id: identifier, title: z.record(z.string(), z.string().max(200)) })).max(100).optional(),
    products: z.array(z.object({ id: identifier, productCode: identifier, title: z.record(z.string(), z.string().max(200)),
      options: z.array(z.unknown()).max(100), priceMinor: z.number().int().nonnegative().nullable(), visible: z.boolean(), priceVisible: z.boolean(),
      statusLabels: z.record(z.string(), z.string().max(100)).optional(), imageAssetId: identifier.nullable().optional(),
      categoryIds: z.array(identifier).max(100).optional(), customFields: z.record(z.string(), z.unknown()).optional(),
    })).max(100),
  }).strict());
  const result = await saveCatalog(context.env.DB, { expectedRevision: body.expectedRevision,
    ...(body.categories === undefined ? {} : { categories: body.categories }),
    products: body.products.map(({ statusLabels, imageAssetId, categoryIds, customFields, ...product }) => ({ ...product,
      ...(statusLabels ? { statusLabels } : {}), ...(imageAssetId !== undefined ? { imageAssetId } : {}),
      ...(categoryIds ? { categoryIds } : {}), ...(customFields ? { customFields } : {}),
    })), businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
    updatedAt: new Date().toISOString() });
  return context.json(result);
});

router.put(owner + "/catalog/branch-mode", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision, mode: z.enum(["blank", "copy", "link", "unlink"]),
    sourcePageId: identifier.optional() }).strict());
  if (body.sourcePageId) {
    const sourceDenied = await authorizeOwnerRoute(context, "catalog:products_edit", "source", body.sourcePageId);
    if (sourceDenied) return sourceDenied;
  }
  return context.json(await configureBranchCatalog(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
    actorId: context.get("ownerActor")!.identityId, expectedRevision: body.expectedRevision, mode: body.mode,
    ...(body.sourcePageId ? { sourcePageId: body.sourcePageId } : {}), updatedAt: new Date().toISOString(),
  }));
});

router.post(owner + "/catalog/publish", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  const pagePublishDenied = await authorizeOwnerRoute(context, "page:publish", "page-publish");
  if (pagePublishDenied) return pagePublishDenied;
  const body = await input(context, z.object({ expectedRevision: revision }).strict());
  const result = await publishCatalogArtifact(context.env, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
    ...body, actorId: context.get("ownerActor")!.identityId, publishedAt: new Date().toISOString(),
  });
  return context.json(result, result.referenceStatus === "pending" ? 202 : 200);
});

router.post(owner + "/catalog/rollback", async (context) => {
  const denied = await authorizeOwnerRoute(context, "catalog:products_edit");
  if (denied) return denied;
  const pagePublishDenied = await authorizeOwnerRoute(context, "page:publish", "page-publish");
  if (pagePublishDenied) return pagePublishDenied;
  const body = await input(context, z.object({ expectedPublishedRevision: revision, targetRevision: revision }).strict());
  const result = await rollbackCatalogArtifact(context.env, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
    ...body, actorId: context.get("ownerActor")!.identityId, rolledBackAt: new Date().toISOString(),
  });
  return context.json(result, result.referenceStatus === "pending" ? 202 : 200);
});

export async function authorizeOwnerRoute(context: APIContext, capability: string, fenceScope?: string, pageId?: string): Promise<Response | null> {
  const actor = context.get("ownerActor"); if (!actor) return context.json({ error: "unauthorized" }, 401);
  const expectedGrantRevision = readRevision(context.req.header("x-owner-grant-revision"));
  const expectedServiceRevision = readRevision(context.req.header("x-owner-service-revision"));
  const expectedAssignmentRevision = readRevision(context.req.header("x-owner-assignment-revision"));
  const expectedModuleRevision = readRevision(context.req.header(fenceScope ? `x-owner-${fenceScope}-module-revision` : "x-owner-module-revision"));
  const pageGrantHeader = (fenceScope ? context.req.header(`x-owner-${fenceScope}-page-grant-revision`) : undefined) ?? context.req.header("x-owner-page-grant-revision");
  const pageGrantRevision = pageGrantHeader === undefined ? undefined : readRevision(pageGrantHeader);
  if (expectedGrantRevision === null || expectedServiceRevision === null || expectedAssignmentRevision === null || expectedModuleRevision === null || pageGrantRevision === null) return context.json({ error: "authorization_revision_required" }, 400);
  const result = await authorizeOwnerPage(context.env.DB, { actor, businessId: context.req.param("businessId") ?? "", pageId: pageId ?? context.req.param("pageId") ?? "", capability, expectedGrantRevision, expectedServiceRevision, expectedAssignmentRevision, expectedModuleRevision, ...(pageGrantRevision === undefined ? {} : { expectedPageGrantRevision: pageGrantRevision }) });
  if (!result.allowed) return context.json({ error: "forbidden" }, 403);
  context.header("x-owner-grant-revision", String(result.grantRevision)); context.header("x-owner-service-revision", String(result.serviceRevision)); context.header("x-owner-assignment-revision", String(result.assignmentRevision));
  context.header(fenceScope ? `x-owner-${fenceScope}-module-revision` : "x-owner-module-revision", String(result.moduleRevision));
  context.header(fenceScope ? `x-owner-${fenceScope}-page-grant-revision` : "x-owner-page-grant-revision", String(result.pageGrantRevision ?? 0)); return null;
}
function readRevision(header: string | undefined): number | null { if (header === undefined || !/^(0|[1-9]\d*)$/.test(header)) return null; const n=Number(header); return Number.isSafeInteger(n)?n:null; }
export async function auditOwnerLeadAccess(context: APIContext, operation: string, metadata: Record<string,string|number|boolean>): Promise<void> { const actor=context.get("ownerActor"); if(!actor) throw new DomainError("owner_identity_missing",401); const result=await context.env.DB.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at) SELECT ?,?,?,?,'wifi_lead_access',?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?)`).bind(crypto.randomUUID(),actor.identityId,operation,context.req.param("businessId"),context.req.param("pageId"),JSON.stringify(metadata),new Date().toISOString(),context.req.param("pageId"),context.req.param("businessId")).run(); if(!result.success||result.meta.changes!==1) throw new DomainError("lead_audit_failed",500); }
export async function auditLeadAccess(context: APIContext, operation: string, metadata: Record<string,string|number|boolean>): Promise<void> { const result=await context.env.DB.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at) SELECT ?,?,?,?,'wifi_lead_access',?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?)`).bind(crypto.randomUUID(),context.get("actor").subject,operation,context.req.param("businessId"),context.req.param("pageId"),JSON.stringify(metadata),new Date().toISOString(),context.req.param("pageId"),context.req.param("businessId")).run(); if(!result.success||result.meta.changes!==1) throw new DomainError("lead_audit_failed",500); }
export default router;
