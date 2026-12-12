// Owns staff tracking, Wi-Fi form, and lead routes; excludes owner and public lead submission routes.
import { Hono } from "hono";
import { z } from "zod";
import { requireCapability } from "../security/identity";
import type { AppVariables, Env } from "../env";
import { ownerTrackingOptions, saveTrackingSettings } from "../domain/owner-features";
import { getPageAnalyticsReport } from "../domain/analytics";
import { DomainError } from "../domain/errors";
import { quoteCsvCell } from "./csv";
import { auditLeadAccess, input, identifier, scope } from "./owner";
import { authorizeBusiness } from "../security/authorization";
import { changeBusinessPlanTier, getBusinessPlanUsage } from "../domain/entitlements";
type App = { Bindings: Env; Variables: AppVariables };
const page = "/admin/businesses/:businessId/pages/:pageId";
const router = new Hono<App>();
const business = "/admin/businesses/:businessId";

router.get(business + "/plan-tier", async (context) => {
  const denied = requireCapability(context, "entitlement:manage");
  if (denied) return denied;
  const businessId = context.req.param("businessId") ?? "";
  const scopeDenied = await authorizeBusiness(context, businessId, "entitlement:manage");
  if (scopeDenied) return scopeDenied;
  return context.json(await getBusinessPlanUsage(context.env.DB, businessId));
});

router.put(business + "/plan-tier", async (context) => {
  const denied = requireCapability(context, "entitlement:manage");
  if (denied) return denied;
  const businessId = context.req.param("businessId") ?? "";
  const scopeDenied = await authorizeBusiness(context, businessId, "entitlement:manage");
  if (scopeDenied) return scopeDenied;
  const body = await input(context, z.object({ tier: z.number().int().min(1).max(4),
    reason: z.string().trim().min(1).max(500), expectedRevision: z.number().int().nonnegative() }).strict());
  return context.json(await changeBusinessPlanTier(context.env.DB, { businessId, actorId: context.get("actor").subject, ...body }));
});

router.get(business + "/wifi-leads-entitlement", async (context) => {
  const denied = requireCapability(context, "entitlement:manage");
  if (denied) return denied;
  const businessId = context.req.param("businessId") ?? "";
  const scopeDenied = await authorizeBusiness(context, businessId, "entitlement:manage");
  if (scopeDenied) return scopeDenied;
  const row = await context.env.DB.prepare(`SELECT revision,enabled FROM business_feature_entitlements
    WHERE business_id=? AND feature_id='wifi_leads'`).bind(businessId).first<{ revision: number; enabled: number }>();
  return context.json({ revision: row?.revision ?? 0, enabled: row?.enabled === 1 });
});

router.put(business + "/wifi-leads-entitlement", async (context) => {
  const denied = requireCapability(context, "entitlement:manage");
  if (denied) return denied;
  const businessId = context.req.param("businessId") ?? "";
  const scopeDenied = await authorizeBusiness(context, businessId, "entitlement:manage");
  if (scopeDenied) return scopeDenied;
  const body = await input(context, z.object({ expectedRevision: z.number().int().nonnegative(), enabled: z.boolean() }).strict());
  const current = await context.env.DB.prepare(`SELECT revision FROM business_feature_entitlements
    WHERE business_id=? AND feature_id='wifi_leads'`).bind(businessId).first<{ revision: number }>();
  const actual = current?.revision ?? 0;
  if (actual !== body.expectedRevision) throw new DomainError("revision_conflict", 409);
  const revision = actual + 1;
  const now = new Date().toISOString();
  const writes = await context.env.DB.batch([
    context.env.DB.prepare(`INSERT INTO business_feature_entitlements (business_id,feature_id,revision,enabled,updated_at)
      SELECT ?,'wifi_leads',?,?,? WHERE EXISTS (SELECT 1 FROM businesses WHERE id=? AND status='active')
      ON CONFLICT(business_id,feature_id) DO UPDATE SET revision=excluded.revision,enabled=excluded.enabled,updated_at=excluded.updated_at
      WHERE business_feature_entitlements.revision=?`)
      .bind(businessId, revision, Number(body.enabled), now, businessId, actual),
    context.env.DB.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,?,?,'business_feature_entitlement','wifi_leads','succeeded',?,? WHERE EXISTS
      (SELECT 1 FROM business_feature_entitlements WHERE business_id=? AND feature_id='wifi_leads' AND revision=? AND enabled=?)`)
      .bind(crypto.randomUUID(), context.get("actor").subject, body.enabled ? "wifi_leads.entitlement.grant" : "wifi_leads.entitlement.revoke",
        businessId, JSON.stringify({ revision }), now, businessId, revision, Number(body.enabled)),
  ]);
  if (writes.some((result) => !result.success) || writes.some((result) => result.meta.changes !== 1)) throw new DomainError("entitlement_update_failed", 409);
  return context.json({ revision, enabled: body.enabled });
});
router.get(page + "/tracking", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  return context.json(await ownerTrackingOptions(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
  }));
});

router.get(page + "/tracking/report", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const range = z.object({ fromUtcDay: z.string(), throughUtcDay: z.string() }).parse(context.req.query());
  const pageId = context.req.param("pageId") ?? "";
  const config = await context.env.DB.prepare(`SELECT selected_actions_json AS actions,selected_product_ids_json AS products
    FROM page_tracking_settings WHERE page_id=? AND EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?)`)
    .bind(pageId, pageId, context.req.param("businessId"))
    .first<{ actions: string; products: string }>();
  const businessId = context.req.param("businessId") ?? "";
  const labels = await context.env.DB.prepare(`SELECT b.name AS businessName,p.title AS pageName
    FROM business_pages p JOIN businesses b ON b.id=p.business_id WHERE p.id=? AND p.business_id=?`)
    .bind(pageId, businessId).first<{ businessName: string; pageName: string }>();
  const report = await getPageAnalyticsReport(context.env.GA4_REPORTS, { businessId, pageId, ...range,
    actions: config ? JSON.parse(config.actions) as string[] : [], productIds: config ? JSON.parse(config.products) as string[] : [] });
  return context.json({ businessId, pageId, ...labels, viewsSource: "cloudflare-web-analytics",
    trackingSource: "ga4-data-api", ...report });
});

router.put(page + "/tracking", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: z.number().int().nonnegative(),
    actions: z.array(z.string().min(1).max(140)).max(80),
    productIds: z.array(identifier).max(80),
  }).strict());
  return context.json(await saveTrackingSettings(context.env.DB, { ...scope(context), ...body, updatedAt: new Date().toISOString() }));
});

router.put(page + "/wifi-form", async (context) => {
  if (context.get("actor").role !== "administrator") return context.json({ error: "forbidden" }, 403);
  const entitlement = await context.env.DB.prepare(`SELECT 1 AS enabled FROM business_feature_entitlements
    WHERE business_id=? AND feature_id='wifi_leads' AND enabled=1`)
    .bind(context.req.param("businessId")).first<{ enabled: number }>();
  if (entitlement?.enabled !== 1) return context.json({ error: "wifi_leads_not_entitled" }, 403);
  const body = await input(context, z.object({ expectedRevision: z.number().int().nonnegative(), assigned: z.boolean(), enabled: z.boolean(),
    retentionDays: z.number().int().min(1).max(7), fields: z.array(z.object({ name: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
      type: z.enum(["text", "email", "phone", "number"]), required: z.boolean(), label: z.string().trim().min(1).max(80) })).max(20),
  }).strict());
  if (new Set(body.fields.map((field) => field.name)).size !== body.fields.length) throw new DomainError("invalid_wifi_fields", 400);
  const pageId = context.req.param("pageId") ?? "";
  const current = await context.env.DB.prepare("SELECT id,revision FROM wifi_forms WHERE page_id=?").bind(pageId).first<{ id: string; revision: number }>();
  if ((current?.revision ?? 0) !== body.expectedRevision) throw new DomainError("revision_conflict", 409);
  const formId = current ? undefined : crypto.randomUUID();
  const next = body.expectedRevision + 1;
  const now = new Date().toISOString();
  const formWrite = formId
    ? context.env.DB.prepare(`INSERT INTO wifi_forms (id,page_id,revision,enabled,retention_days,fields_json,updated_at)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?)`)
      .bind(formId, pageId, next, Number(body.enabled), body.retentionDays, JSON.stringify(body.fields), now,
        pageId, context.req.param("businessId"))
    : context.env.DB.prepare(`INSERT INTO wifi_forms (id,page_id,revision,enabled,retention_days,fields_json,updated_at) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(page_id) DO UPDATE SET revision=excluded.revision,enabled=excluded.enabled,retention_days=excluded.retention_days,
      fields_json=excluded.fields_json,updated_at=excluded.updated_at WHERE wifi_forms.revision=?`)
      .bind(current!.id, pageId, next, Number(body.enabled), body.retentionDays, JSON.stringify(body.fields), now, body.expectedRevision);
  const statements = [
    formWrite,
    context.env.DB.prepare(`INSERT INTO page_feature_assignments (page_id,feature_id,assigned,updated_at)
      SELECT ?,'wifi_leads',?,? WHERE EXISTS (SELECT 1 FROM wifi_forms WHERE page_id=? AND revision=?)
      ON CONFLICT(page_id,feature_id) DO UPDATE SET assigned=excluded.assigned,updated_at=excluded.updated_at`)
      .bind(pageId, Number(body.assigned), now, pageId, next),
    context.env.DB.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'wifi_form.configure',?,'wifi_form',?,'succeeded',?,? WHERE EXISTS
      (SELECT 1 FROM business_pages WHERE id=? AND business_id=?) AND EXISTS (SELECT 1 FROM wifi_forms WHERE page_id=? AND revision=?)`)
      .bind(crypto.randomUUID(), context.get("actor").subject, context.req.param("businessId"), pageId,
        JSON.stringify({ enabled: body.enabled, assigned: body.assigned, retentionDays: body.retentionDays, fieldNames: body.fields.map((f) => f.name) }), now,
        pageId, context.req.param("businessId"), pageId, next),
  ];
  const writes = await context.env.DB.batch(statements);
  if (writes.some((result) => !result.success) || writes[0]?.meta.changes !== 1 || writes[2]?.meta.changes !== 1) throw new DomainError("wifi_form_update_failed", 409);
  return context.json({ id: formId ?? current!.id, revision: next, assigned: body.assigned, enabled: body.enabled });
});

router.get(page + "/leads", async (context) => {
  const denied = requireCapability(context, "leads:read");
  if (denied) return denied;
  const query = leadQuerySchema.parse(context.req.query());
  const rows = await context.env.DB.prepare(`SELECT id,form_id AS formId,values_json AS valuesJson,created_at AS createdAt,expires_at AS expiresAt
    FROM wifi_leads WHERE page_id=? AND expires_at>? AND (? IS NULL OR form_id=?)
      AND (? IS NULL OR substr(created_at,1,10)>=?) AND (? IS NULL OR substr(created_at,1,10)<=?) AND (? IS NULL OR EXISTS (
      SELECT 1 FROM json_each(wifi_leads.values_json) AS field
      WHERE field.type='text' AND instr(lower(field.value),lower(?))>0
    )) ORDER BY created_at DESC LIMIT ?`)
    .bind(context.req.param("pageId"), new Date().toISOString(), query.formId ?? null, query.formId ?? null,
      query.fromUtcDay ?? null, query.fromUtcDay ?? null, query.throughUtcDay ?? null, query.throughUtcDay ?? null,
      query.search ?? null, query.search ?? null, query.limit)
    .all<{ id: string; formId: string; valuesJson: string; createdAt: string; expiresAt: string }>();
  const leads = (rows.results ?? []).map((row) => ({ id: row.id, formId: row.formId,
    values: JSON.parse(row.valuesJson) as Record<string, string>, createdAt: row.createdAt, expiresAt: row.expiresAt }));
  await auditLeadAccess(context, "wifi_lead.search", { count: leads.length, searched: Boolean(query.search) });
  return context.json({ leads });
});

router.get(page + "/leads.csv", async (context) => {
  const denied = requireCapability(context, "leads:export");
  if (denied) return denied;
  const query = leadQuerySchema.parse(context.req.query());
  const rows = await context.env.DB.prepare(`SELECT id,form_id AS formId,values_json AS valuesJson,created_at AS createdAt FROM wifi_leads
    WHERE page_id=? AND expires_at>? AND (? IS NULL OR form_id=?)
      AND (? IS NULL OR substr(created_at,1,10)>=?) AND (? IS NULL OR substr(created_at,1,10)<=?)
      AND (? IS NULL OR EXISTS (
        SELECT 1 FROM json_each(wifi_leads.values_json) AS field
        WHERE field.type='text' AND instr(lower(field.value),lower(?))>0
      ))
    ORDER BY created_at DESC LIMIT 1000`)
    .bind(context.req.param("pageId"), new Date().toISOString(), query.formId ?? null, query.formId ?? null,
      query.fromUtcDay ?? null, query.fromUtcDay ?? null, query.throughUtcDay ?? null, query.throughUtcDay ?? null,
      query.search ?? null, query.search ?? null)
    .all<{ id: string; formId: string; valuesJson: string; createdAt: string }>();
  const fields = [...new Set((rows.results ?? []).flatMap((row) => Object.keys(JSON.parse(row.valuesJson) as object)))];
  const csv = [["id", "form_id", "created_at", ...fields].map(quoteCsvCell).join(","), ...(rows.results ?? []).map((row) => {
    const values = JSON.parse(row.valuesJson) as Record<string, string>;
    return [row.id, row.formId, row.createdAt, ...fields.map((field) => values[field] ?? "")].map(quoteCsvCell).join(",");
  })].join("\r\n");
  await auditLeadAccess(context, "wifi_lead.export", { count: rows.results?.length ?? 0 });
  // The leading byte-order mark makes Excel read the file as UTF-8, so Arabic names do not open garbled.
  return new Response(`\uFEFF${csv}`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=wifi-leads.csv", "cache-control": "private, no-store" } });
});

router.delete(page + "/leads/:leadId", async (context) => {
  const denied = requireCapability(context, "delete");
  if (denied) return denied;
  const leadId = context.req.param("leadId") ?? "";
  const pageId = context.req.param("pageId") ?? "";
  const businessId = context.req.param("businessId") ?? "";
  const now = new Date().toISOString();
  const writes = await context.env.DB.batch([
    context.env.DB.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'wifi_lead.delete',?,'wifi_lead_access',?,'succeeded',?,? WHERE EXISTS
        (SELECT 1 FROM wifi_leads WHERE id=? AND page_id=? AND expires_at>?) AND EXISTS
        (SELECT 1 FROM business_pages WHERE id=? AND business_id=?)`)
      .bind(crypto.randomUUID(), context.get("actor").subject, businessId, pageId,
        JSON.stringify({ leadId }), now, leadId, pageId, now, pageId, businessId),
    context.env.DB.prepare("DELETE FROM wifi_leads WHERE id=? AND page_id=? AND expires_at>?")
      .bind(leadId, pageId, now),
  ]);
  if (writes.some((write) => !write.success)) throw new DomainError("lead_delete_failed", 500);
  if (writes[0]?.meta.changes !== 1 || writes[1]?.meta.changes !== 1) return context.notFound();
  return context.body(null, 204);
});

export default router;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
});
const leadQuerySchema = z.object({ search: z.string().max(100).optional(), formId: z.string().min(1).max(200).optional(),
  fromUtcDay: day.optional(), throughUtcDay: day.optional(), limit: z.coerce.number().int().min(1).max(100).default(50) })
  .refine((query) => !query.fromUtcDay || !query.throughUtcDay || query.fromUtcDay <= query.throughUtcDay,
    { message: "Invalid lead date range" });
