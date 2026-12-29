// Owns staff business discovery, branch/brand controls, support reads, and slug-request review; excludes owner/public routes.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import type { Context } from "hono";
import { requireCapability } from "../security/identity";
import { assertSlugRequestable, createBranchPage, decideSlugChangeRequest, normalizeSlug, updateBranchTimezone } from "../domain/pages";
import { getStaffBusinessOverview, getStaffRecoveryStatus, listStaffBranches, listStaffBusinesses, searchStaffAudit } from "../domain/staff-directory";
import { listStaffCards, listStaffManufacturingBatches } from "../domain/staff-inventory";
import { listStaffBusinessMedia, listStaffPageMedia } from "../domain/staff-media";
import { assertSupportedIanaTimezone, getBusinessBrandSettings, updateBusinessBrandSettings } from "../domain/staff-brand";
import { input, identifier, mediaAssetId, revision, scope } from "./owner";
import { refreshBusinessStaticPages, refreshStaticPage } from "../domain/public-static-host";
import { roleCapabilities } from "../security/capabilities";
import { updateBusinessDetails, setBusinessArchived } from "../domain/staff-lifecycle";
import presentationRoutes from "./staff-presentation";
import qrRoutes from "./staff-qr";
import aiCheckRoutes from "./staff-ai-check";
import meRoutes from "./staff-me";
import pageRefreshRoutes from "./staff-page-refresh";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
router.route("/", presentationRoutes);
router.route("/", qrRoutes);
router.route("/", aiCheckRoutes);
router.route("/", meRoutes);
router.route("/", pageRefreshRoutes);
const business = "/admin/businesses/:businessId";
const page = business + "/pages/:pageId";

// NexTap staff access is global. Every endpoint rechecks the persisted active administrator role.
async function requireActiveAdministrator(context: Context<App>) {
  const row = await context.env.DB.prepare("SELECT role,active FROM staff_identities WHERE subject=?")
    .bind(context.get("actor").subject).first<{ role: string; active: number }>();
  return row?.active === 1 && row.role === "administrator" ? null : context.json({ error: "forbidden" }, 403);
}

router.get("/admin/staff-access", async (context) => {
  const denied = await requireActiveAdministrator(context);
  if (denied) return denied;
  const rows = await context.env.DB.prepare(`SELECT subject,role,active,updated_at AS updatedAt FROM staff_identities ORDER BY subject`).all<{
    subject: string; role: keyof typeof roleCapabilities; active: number; updatedAt: string;
  }>();
  // `viewer` lets the screen mark the administrator's own row; the update route still refuses self demotion.
  return context.json({ viewer: context.get("actor").subject, staff: (rows.results ?? []).map((row) => ({ ...row, capabilities: roleCapabilities[row.role] })) });
});

router.put("/admin/staff-access/:subject", async (context) => {
  const denied = await requireActiveAdministrator(context);
  if (denied) return denied;
  const body = await input(context, z.object({ role: z.enum(["administrator", "publisher", "editor", "inventory", "auditor"]),
    active: z.boolean(), expectedRole: z.enum(["administrator", "publisher", "editor", "inventory", "auditor"]),
    expectedActive: z.boolean(), expectedUpdatedAt: z.string().min(1).max(100), reason: z.string().trim().min(1).max(500) }).strict());
  const subject = context.req.param("subject") ?? "";
  const actorId = context.get("actor").subject;
  if (subject === actorId && (!body.active || body.role !== "administrator")) return context.json({ error: "self_access_change_forbidden" }, 409);
  if (body.expectedRole === "administrator" && body.expectedActive && (!body.active || body.role !== "administrator")) {
    const others = await context.env.DB.prepare(`SELECT COUNT(*) AS count FROM staff_identities WHERE active=1 AND role='administrator' AND subject!=?`)
      .bind(subject).first<{ count: number }>();
    if ((others?.count ?? 0) === 0) return context.json({ error: "last_administrator" }, 409);
  }
  const updatedAt = new Date().toISOString();
  const auditId = crypto.randomUUID();
  const operation = "staff.access.update";
  const metadata = JSON.stringify({ role: body.role, active: body.active, reason: body.reason });
  const writes = await context.env.DB.batch([
    context.env.DB.prepare(`UPDATE staff_identities SET role=?,active=?,updated_at=? WHERE subject=? AND role=? AND active=? AND updated_at=?
      AND EXISTS (SELECT 1 FROM staff_identities WHERE subject=? AND role='administrator' AND active=1)
      AND ((?=1 AND ?='administrator') OR EXISTS (SELECT 1 FROM staff_identities WHERE subject!=? AND role='administrator' AND active=1))`)
      .bind(body.role, body.active ? 1 : 0, updatedAt, subject, body.expectedRole, body.expectedActive ? 1 : 0, body.expectedUpdatedAt,
        actorId, body.active ? 1 : 0, body.role, subject),
    context.env.DB.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,?,NULL,'staff_identity',?,'succeeded',?,? WHERE EXISTS (SELECT 1 FROM staff_identities WHERE subject=? AND role=? AND active=? AND updated_at=?)`)
      .bind(auditId, actorId, operation, subject, metadata, updatedAt, subject, body.role, body.active ? 1 : 0, updatedAt),
  ]);
  if (writes.some((write) => !write.success)) throw new Error("staff_access_update_failed");
  if (writes[0]?.meta.changes !== 1 || writes[1]?.meta.changes !== 1) return context.json({ error: "revision_conflict" }, 409);
  return context.json({ subject, role: body.role, active: body.active, updatedAt });
});

router.get("/admin/businesses", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const query = z.object({ search: z.string().trim().max(100).default(""), showArchived: z.enum(["true", "false"]).default("false"),
    limit: z.coerce.number().int().min(1).max(100).default(50) }).parse(context.req.query());
  return context.json({ businesses: await listStaffBusinesses(context.env.DB, {
    subject: context.get("actor").subject, search: query.search, limit: query.limit, showArchived: query.showArchived === "true",
  }) });
});

router.get(business + "/overview", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const query = z.object({ showArchived: z.enum(["true", "false"]).default("false") }).parse(context.req.query());
  const overview = await getStaffBusinessOverview(context.env.DB, {
    subject: context.get("actor").subject, businessId: context.req.param("businessId") ?? "", showArchived: query.showArchived === "true",
  });
  return overview ? context.json(overview) : context.notFound();
});

router.put(business, async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({ name: z.string().trim().min(1).max(200), expectedRevision: revision,
    reason: z.string().trim().min(1).max(500) }).strict());
  return context.json(await updateBusinessDetails(context.env.DB, { ...body, businessId: context.req.param("businessId") ?? "",
    actorId: context.get("actor").subject }));
});

for (const [action, archive] of [["archive", true], ["restore", false]] as const) {
  router.post(`${business}/${action}`, async (context) => {
    const denied = requireCapability(context, "entitlement:manage");
    if (denied) return denied;
    const administrator = await requireActiveAdministrator(context);
    if (administrator) return administrator;
    const body = await input(context, z.object({ expectedRevision: revision, reason: z.string().trim().min(1).max(500) }).strict());
    const result = await setBusinessArchived(context.env.DB, { ...body, archive, businessId: context.req.param("businessId") ?? "",
      actorId: context.get("actor").subject });
    await refreshBusinessStaticPages(context.env, result.businessId);
    return context.json(result);
  });
}

router.get(business + "/branches", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const query = z.object({ showArchived: z.enum(["true", "false"]).default("false") }).parse(context.req.query());
  const branches = await listStaffBranches(context.env.DB, context.req.param("businessId") ?? "");
  return context.json({ branches: query.showArchived === "true" ? branches : branches.filter((branch) => !branch.archivedAt) });
});

router.get(business + "/brand", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  return context.json(await getBusinessBrandSettings(context.env.DB, context.req.param("businessId") ?? ""));
});

router.put(business + "/brand", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision,
    paletteId: identifier,
    logoAssetId: mediaAssetId.nullable(), coverAssetId: mediaAssetId.nullable(),
    // the guest page template: an id from domain/site-templates.ts, null for classic, omitted to keep it
    siteTemplateId: z.string().min(1).max(64).nullable().optional() }).strict());
  const settings = await updateBusinessBrandSettings(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", actorId: context.get("actor").subject, ...body,
  });
  return context.json(settings);
});

router.put(page + "/timezone", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({ timezone: z.string().min(1).max(100), expectedRevision: revision }).strict());
  assertSupportedIanaTimezone(body.timezone);
  const result = await updateBranchTimezone(context.env.DB, { ...scope(context), actorId: context.get("actor").subject,
    timezone: body.timezone, expectedRevision: body.expectedRevision });
  return context.json(result);
});

router.get(business + "/audit", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const query = z.object({ search: z.string().trim().max(100).default(""), limit: z.coerce.number().int().min(1).max(100).default(50) }).parse(context.req.query());
  const events = await searchStaffAudit(context.env.DB, {
    subject: context.get("actor").subject, businessId: context.req.param("businessId") ?? "", ...query,
  });
  return context.json({ events });
});

router.get(business + "/recovery", async (context) => {
  const denied = requireCapability(context, "export");
  if (denied) return denied;
  const businessId = context.req.param("businessId") ?? "";
  const status = await getStaffRecoveryStatus(context.env.DB, businessId);
  const audited = await context.env.DB.prepare(`INSERT INTO audit_events
    (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    SELECT ?,?,'staff.recovery.read',?,'business',?,'succeeded','{}',?
    WHERE EXISTS (SELECT 1 FROM staff_business_grants WHERE subject=? AND business_id=?)`)
    .bind(crypto.randomUUID(), context.get("actor").subject, businessId, businessId, new Date().toISOString(),
      context.get("actor").subject, businessId).run();
  if (audited.meta.changes !== 1) return context.json({ error: "forbidden" }, 403);
  return context.json(status);
});

router.get(business + "/media", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const query = z.object({ search: z.string().trim().max(100).default(""),
    limit: z.coerce.number().int().min(1).max(500).default(100) }).parse(context.req.query());
  const assets = await listStaffBusinessMedia(context.env.DB, {
    subject: context.get("actor").subject, businessId: context.req.param("businessId") ?? "", ...query,
  });
  return context.json({ assets });
});

router.post(business + "/branches", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({ parentPageId: identifier,
    title: z.string().trim().min(1).max(200), slug: z.string().min(1).max(200),
    language: z.enum(["en", "ar"]), templateId: z.string().min(1).max(100), timezone: z.string().min(1).max(100).optional(),
    initialProfile: z.unknown() }).strict());
  const created = await createBranchPage(context.env.DB, { parentPageId: body.parentPageId,
    title: body.title, slug: body.slug, language: body.language, templateId: body.templateId,
    initialProfile: body.initialProfile, ...(body.timezone ? { timezone: body.timezone } : {}),
    businessId: context.req.param("businessId") ?? "", actorId: context.get("actor").subject });
  return context.json({ ...created, pageKind: "branch" }, 201);
});

router.get(page + "/media", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const query = z.object({ search: z.string().trim().max(100).default(""),
    limit: z.coerce.number().int().min(1).max(500).default(100) }).parse(context.req.query());
  const assets = await listStaffPageMedia(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "", ...query,
  });
  return context.json({ assets });
});

router.get(business + "/cards", async (context) => {
  const denied = requireCapability(context, "inventory");
  if (denied) return denied;
  const query = z.object({ search: z.string().trim().max(100).default(""),
    state: z.enum(["inactive", "active", "disabled", "retired"]).optional(), pageId: identifier.optional(),
    after: z.string().min(1).max(200).optional(), limit: z.coerce.number().int().min(1).max(100).default(50) })
    .parse(context.req.query());
  return context.json(await listStaffCards(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", search: query.search, limit: query.limit,
    ...(query.state ? { state: query.state } : {}), ...(query.pageId ? { pageId: query.pageId } : {}),
    ...(query.after ? { after: query.after } : {}),
  }));
});

const batches = business + "/manufacturing/batches";
router.get(batches, async (context) => {
  const denied = requireCapability(context, "inventory");
  if (denied) return denied;
  const query = z.object({ search: z.string().trim().max(100).default(""),
    limit: z.coerce.number().int().min(1).max(100).default(50) }).parse(context.req.query());
  const rows = await listStaffManufacturingBatches(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", ...query,
  });
  return context.json({ batches: rows });
});

router.post(page + "/slug-change-requests", async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  const body = await input(context, z.object({ proposedSlug: z.string().min(1).max(200), reason: z.string().trim().min(1).max(500) }).strict());
  const proposedSlug = normalizeSlug(body.proposedSlug);
  await assertSlugRequestable(context.env.DB, proposedSlug);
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
  if (writes.some((write) => !write.success) || writes.some((write) => write.meta.changes !== 1)) throw new Error("slug_request_failed");
  return context.json({ id, status: "pending" }, 201);
});

router.get(business + "/slug-change-requests", async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  // Page title, current address and draft revision let staff read and decide a request without raw ids.
  const rows = await context.env.DB.prepare(`SELECT r.id,r.page_id AS pageId,r.requester_id AS requesterId,r.proposed_slug AS proposedSlug,
    r.reason,r.status,r.decision_actor_id AS decisionActorId,r.decision_reason AS decisionReason,r.created_at AS createdAt,r.decided_at AS decidedAt,
    p.title AS pageTitle,p.slug AS currentSlug,p.draft_revision AS pageRevision,
    (p.published_publication_id IS NOT NULL AND p.availability_state='available') AS pageLive
    FROM slug_change_requests r LEFT JOIN business_pages p ON p.id=r.page_id AND p.business_id=r.business_id
    WHERE r.business_id=? ORDER BY r.created_at DESC`)
    .bind(context.req.param("businessId")).all();
  return context.json({ requests: rows.results ?? [] });
});

router.post(business + "/slug-change-requests/:requestId/decision", async (context) => {
  const capability = await context.env.DB.prepare("SELECT 1 AS allowed FROM staff_slug_capabilities WHERE subject=?")
    .bind(context.get("actor").subject).first<{ allowed: number }>();
  if (!capability) return context.json({ error: "forbidden" }, 403);
  const body = await input(context, z.object({ decision: z.enum(["approved", "rejected"]), reason: z.string().trim().min(1).max(500), expectedRevision: revision }).strict());
  const requestId = context.req.param("requestId") ?? "";
  await decideSlugChangeRequest(context.env.DB, { requestId, businessId: context.req.param("businessId") ?? "",
    actorId: context.get("actor").subject, ...body });
  const decided = await context.env.DB.prepare("SELECT page_id AS pageId FROM slug_change_requests WHERE id = ?").bind(requestId).first<{ pageId: string }>();
  if (decided && body.decision === "approved") await refreshStaticPage(context.env, decided.pageId);
  return context.json({ id: requestId, status: body.decision });
});

export default router;
