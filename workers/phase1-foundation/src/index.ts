import { Hono } from "hono";
import { ZodError } from "zod";
import domainRoutes from "./routes/domain";
import type { AppVariables, Env } from "./env";
import type { Context } from "hono";
import { authenticateStaff, requireCapability } from "./security/identity";
import { safeRequestPath } from "./security/redaction";
import { logRequestCompleted, logRequestFailure } from "./security/logger";
import type { BusinessProfileViewModel } from "./profile-ui/profile-renderer";
import { deliveryCart, northsideCatalog, northsideProfile, onsiteCart, pickupCart } from "./profile-ui/demo-fixtures";
import { getProfileTemplate } from "./profile-templates";
import { DomainError } from "./domain/errors";
import { expireWifiLeads, trackingSelectionForPublication } from "./domain/owner-features";
import { createBusiness, createPage, renamePage } from "./domain/pages";
import { updateSection } from "./domain/drafts";
import { getEntitlements } from "./domain/entitlements";
import { publishPage, rollbackPublication } from "./domain/publication";
import { repairCatalogReference } from "./domain/catalog-publication";
import { claimDueScheduleWork, finishScheduleTransition } from "./domain/schedules";
import { authorizeBusinessScope, requireBusinessGrant } from "./security/authorization";

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

app.use("*", async (context, next) => {
  const startedAt = Date.now();
  const requestId = context.req.header("cf-ray") ?? crypto.randomUUID();
  context.set("requestId", requestId.slice(0, 80));
  context.set("requestStartedAt", startedAt);
  context.set("requestFailed", false);
  await next();
  context.header("x-request-id", context.get("requestId"));
  if (!context.get("requestFailed")) logRequestCompleted({ requestId: context.get("requestId"), method: context.req.method,
    pathname: new URL(context.req.url).pathname, statusCode: context.res.status, elapsedMs: Date.now() - startedAt });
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
  const ready = d1Ready && publicR2Ready && privateR2Ready && kvReady;
  return context.json({
    status: ready ? "ok" : "degraded",
    environment: context.env.APP_ENV,
    supabaseEnabled: context.env.SUPABASE_ENABLED === "true",
    dependencies: { d1: d1Ready ? "ok" : "error", publicR2: publicR2Ready ? "ok" : "error",
      privateR2: privateR2Ready ? "ok" : "error", kv: kvReady ? "ok" : "error" },
    durationMs: Date.now() - startedAt,
  }, ready ? 200 : 503);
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
  const asset = await context.env.ASSETS.fetch(context.req.url);
  return new Response(await asset.arrayBuffer(), { status: asset.status, headers: asset.headers });
});

app.get("/local/preview/demo", authenticateStaff, (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  if (context.env.APP_ENV !== "local") return context.json({ error: "not_found" }, 404);
  return context.html(getDefaultTemplate().renderProfile(northsideProfile));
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
  return context.html(getDefaultTemplate().renderCatalog(northsideCatalog));
});

app.get("/local/preview/cart/:mode", authenticateStaff, (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  if (context.env.APP_ENV !== "local") return context.json({ error: "not_found" }, 404);
  const carts = { onsite: onsiteCart, delivery: deliveryCart, pickup: pickupCart };
  const cart = carts[context.req.param("mode") as keyof typeof carts];
  if (!cart) return context.json({ error: "preview_not_found" }, 404);
  return context.html(getDefaultTemplate().renderCart(cart));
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
  if (!assetFile.endsWith(".avif")) return context.notFound();
  const assetId = assetFile.slice(0, -5);
  const asset = await context.env.DB.prepare(`SELECT object_key, content_type, byte_length, sha256
    FROM media_assets WHERE id = ? AND business_id = ? AND page_id = ? AND privacy = 'private'
      AND media_role IN ('original','draft') AND deleted_at IS NULL`)
    .bind(assetId, page.business_id, pageId)
    .first<{ object_key: string; content_type: string; byte_length: number; sha256: string }>();
  if (!asset || asset.content_type !== "image/avif" || !/^[a-f0-9]{64}$/.test(asset.sha256)
    || !Number.isSafeInteger(asset.byte_length) || asset.byte_length < 0
    || !asset.object_key.startsWith(`private/${page.business_id}/${pageId}/`)) return context.notFound();

  const object = await context.env.PRIVATE_MEDIA.get(asset.object_key);
  if (!object) return context.notFound();
  const bytes = await object.arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes))),
    (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (digest !== asset.sha256 || bytes.byteLength !== asset.byte_length) return context.notFound();
  return new Response(bytes, { headers: {
    "content-type": "image/avif",
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
  } });
});

app.get("/local/preview/:pageId", authenticateStaff, async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  if (context.env.APP_ENV !== "local") return context.json({ error: "not_found" }, 404);
  const pageId = context.req.param("pageId");
  const row = await context.env.DB.prepare(`SELECT bp.id, bp.template_id, bp.business_id, b.plan_tier, ps.content_json FROM business_pages bp
    JOIN businesses b ON b.id = bp.business_id
    JOIN page_sections ps ON ps.page_id = bp.id AND ps.section_kind = 'profile-view'
    WHERE bp.id = ? AND bp.deleted_at IS NULL`).bind(pageId)
    .first<{ id: string; template_id: string; business_id: string; plan_tier: string | null; content_json: string }>();
  if (!row) return context.json({ error: "preview_not_found" }, 404);
  const grantDenied = await authorizeBusinessScope(context, row.business_id);
  if (grantDenied) return grantDenied;
  const template = getProfileTemplate(row.template_id);
  if (!template) return context.json({ error: "unknown_template" }, 422);
  try {
    const model = JSON.parse(row.content_json) as BusinessProfileViewModel;
    validateProfileModel(model);
    model.catalogEnabled = getEntitlements(row.plan_tier).catalog;
    model.mediaBasePath = `/local/preview/${encodeURIComponent(pageId)}/media`;
    const tracking = await trackingSelectionForPublication(context.env.DB, {
      businessId: row.business_id, pageId: row.id, eligibleProductIds: [],
    });
    model.analyticsPageId = row.id;
    model.analyticsActions = tracking.actions.filter((action): action is "phone" | "whatsapp" | "directions" =>
      action === "phone" || action === "whatsapp" || action === "directions");
    return context.html(template.renderProfile(model));
  } catch {
    return context.json({ error: "invalid_profile_view" }, 422);
  }
});

app.get("/admin/businesses/:businessId/pages/:pageId", authenticateStaff, async (context) => {
  const denied = requireCapability(context, "read");
  if (denied) return denied;
  const row = await context.env.DB.prepare(`SELECT p.id, p.business_id AS businessId, p.parent_page_id AS parentPageId,
    p.page_kind AS pageKind, p.title, p.slug, p.language, p.template_id AS templateId, p.has_menu AS hasMenu,
    b.plan_tier AS planTier,
    draft_revision AS draftRevision, publication_version AS publicationVersion, availability_state AS availabilityState
    FROM business_pages p JOIN businesses b ON b.id = p.business_id
    WHERE p.id = ? AND p.business_id = ? AND p.deleted_at IS NULL`)
    .bind(context.req.param("pageId"), context.req.param("businessId")).first();
  if (!row) return context.json({ error: "page_not_found" }, 404);
  const entitlements = getEntitlements((row as { planTier: string | null }).planTier);
  return context.json({ ...row, catalogEnabled: entitlements.catalog, cartEnabled: entitlements.cart });
});

app.post("/admin/businesses", authenticateStaff, async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  try {
    const body = await context.req.json<{ businessId: string; name: string; imagePlanTier: "T1" | "T2" | "T3" | "T4" }>();
    await createBusiness(context.env.DB, {
      ...body,
      actorId: context.get("actor").subject,
    });
    return context.json({ businessId: body.businessId }, 201);
  } catch (error) {
    return domainErrorResponse(context, error);
  }
});

app.post("/admin/businesses/:businessId/pages", authenticateStaff, async (context) => {
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  try {
    const body = await context.req.json<{ pageId: string; parentPageId?: string; title: string; slug: string; language: "en" | "ar"; templateId: string; initialProfile: unknown }>();
    await createPage(context.env.DB, { ...body, businessId: context.req.param("businessId"), actorId: context.get("actor").subject });
    return context.json({ pageId: body.pageId }, 201);
  } catch (error) {
    return domainErrorResponse(context, error);
  }
});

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
  const denied = requireCapability(context, "edit");
  if (denied) return denied;
  try {
    const body = await context.req.json<{ slug: string; expectedRevision: number }>();
    await renamePage(context.env.DB, {
      pageId: context.req.param("pageId"), businessId: context.req.param("businessId"),
      slug: body.slug, expectedRevision: body.expectedRevision, actorId: context.get("actor").subject,
    });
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

app.route("/", domainRoutes);

app.notFound((context) => context.json({ error: "not_found", requestId: context.get("requestId") }, 404));
app.onError((error, context) => {
  context.set("requestFailed", true);
  const errorCode = error instanceof DomainError ? error.code : error instanceof SyntaxError || error instanceof ZodError ? "invalid_request" : undefined;
  logRequestFailure({ requestId: context.get("requestId") ?? "unknown", method: context.req.method,
    pathname: new URL(context.req.url).pathname,
    statusCode: error instanceof DomainError ? error.status : error instanceof SyntaxError || error instanceof ZodError ? 400 : 500,
    elapsedMs: Date.now() - (context.get("requestStartedAt") ?? Date.now()),
    ...(errorCode ? { errorCode } : {}), errorName: error instanceof Error ? error.name : "unknown" });
  if (error instanceof DomainError || error instanceof SyntaxError || error instanceof ZodError) return domainErrorResponse(context, error);
  return context.json({ error: "internal_error", requestId: context.get("requestId") }, 500);
});

export default app;

export const scheduled: ExportedHandlerScheduledHandler<Env> = async (controller, env, context) => {
  context.waitUntil(processScheduledWork(env, controller.scheduledTime));
};

async function processScheduledWork(env: Env, scheduledAt: number): Promise<void> {
  const db = env.DB;
  await expireWifiLeads(db, new Date(scheduledAt).toISOString());
  const catalogRepairs = await db.prepare(`SELECT page_id AS pageId FROM catalog_reference_reconciliation
    ORDER BY updated_at LIMIT 50`).all<{ pageId: string }>();
  for (const repair of catalogRepairs.results ?? []) {
    await repairCatalogReference(env, repair.pageId, new Date(scheduledAt).toISOString());
  }
  const work = await claimDueScheduleWork(db, { nowUtc: new Date(scheduledAt).toISOString(), limit: 50 });
  for (const item of work) {
    try {
      const target = await db.prepare(`SELECT p.business_id, p.id AS page_id, p.draft_revision FROM page_schedules s
        JOIN business_pages p ON p.id = s.page_id
        JOIN page_schedule_work w ON w.schedule_id = s.id AND w.page_id = s.page_id AND w.generation = s.generation
        WHERE w.id = ? AND w.generation = ? AND w.state = 'claimed' AND s.state IN ('scheduled','active')`)
        .bind(item.id, item.generation).first<{ business_id: string; page_id: string; draft_revision: number }>();
      if (!target) throw new Error("stale_schedule_generation");
      if (item.transition !== "start" && item.transition !== "end") throw new Error("invalid_schedule_transition");
      await publishPage(env, {
        actorId: "system:scheduler", businessId: target.business_id, pageId: target.page_id,
        expectedDraftRevision: target.draft_revision, operationId: `schedule:${item.operationId}`,
        idempotencyKey: item.operationId,
        scheduledTransition: {
          workId: item.id, scheduleId: item.scheduleId, generation: item.generation,
          transition: item.transition,
        },
      });
    } catch (error) {
      await finishScheduleTransition(db, {
        workId: item.id, generation: item.generation, completedAt: new Date().toISOString(),
        success: false, errorCode: error instanceof Error ? error.name : "transition_failed",
      });
    }
  }
}


function validateProfileModel(value: BusinessProfileViewModel): void {
  if (!value || typeof value !== "object" || !["en", "ar"].includes(value.language) ||
    !["ltr", "rtl"].includes(value.direction) || !value.businessName || !Array.isArray(value.services) ||
    !Array.isArray(value.topPicks) || !value.contact || typeof value.contact.phone !== "string") {
    throw new DomainError("invalid_profile_view", 422);
  }
}

function domainErrorResponse(context: Context<{ Bindings: Env; Variables: AppVariables }>, error: unknown): Response {
  if (error instanceof DomainError) return context.json({ error: error.code }, error.status as 400 | 404 | 409 | 413 | 415 | 422);
  if (error instanceof SyntaxError || error instanceof ZodError) return context.json({ error: "invalid_request" }, 400);
  throw error;
}

function getDefaultTemplate() {
  const template = getProfileTemplate("profile-default");
  if (!template) throw new Error("default_profile_template_missing");
  return template;
}

