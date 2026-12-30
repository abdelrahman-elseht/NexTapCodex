// Owns shared owner-route schemas and authorization fencing; excludes route registration and domain workflows.
import type { Context } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { authorizeOwnerPage } from "../security/authorization";
import { getBusinessEntitlements } from "../domain/entitlements";
import { DomainError } from "../domain/errors";
import { localOwnerDemo } from "../security/identity";
import { MEDIA_ASSET_ID_MAX_LENGTH } from "../domain/media-slots";
import { MAX_MENU_TIMES } from "../domain/menu-times";

export type OwnerApp = { Bindings: Env; Variables: AppVariables };
export type OwnerContext = Context<OwnerApp>;
export const identifier = z.string().min(1).max(200);
/** A stored photo's id, which is longer than other ids (MEDIA_ASSET_ID_MAX_LENGTH). */
export const mediaAssetId = z.string().min(1).max(MEDIA_ASSET_ID_MAX_LENGTH);
/** The menu times a section or an item follows (domain/menu-times.ts): left out keeps the stored ones, null clears them. */
export const menuTimeIds = z.array(z.string().max(24)).max(MAX_MENU_TIMES).nullable().optional();
export const revision = z.number().int().positive();
/** Prints of the same phone's saves that had not answered when this one left (domain/drafts.ts). */
export const afterPrints = z.array(z.string().max(40)).min(1).max(16).optional();

export async function input<T>(context: OwnerContext, schema: z.ZodType<T>): Promise<T> {
  return schema.parse(await context.req.json());
}

export function readRevision(header: string | undefined): number | null {
  if (header === undefined || !/^(0|[1-9]\d*)$/.test(header)) return null;
  const value = Number(header);
  return Number.isSafeInteger(value) ? value : null;
}

/** `read` gives the revision fences: the request's headers, or for a WebSocket, which can send none, its address. */
export async function authorizeOwnerRoute(context: OwnerContext, capability: string, fenceScope?: string, pageId?: string,
  read: (name: string) => string | undefined = (name) => context.req.header(name)): Promise<Response | null> {
  const actor = context.get("ownerActor");
  if (!actor) return context.json({ error: "unauthorized" }, 401);
  if (actor.isLocalDemoOwner && (context.req.param("businessId") !== localOwnerDemo.businessId ||
    (pageId ?? context.req.param("pageId")) !== localOwnerDemo.pageId)) return context.json({ error: "forbidden" }, 403);
  const expectedGrantRevision = readRevision(read("x-owner-grant-revision"));
  const expectedServiceRevision = readRevision(read("x-owner-service-revision"));
  const expectedAssignmentRevision = readRevision(read("x-owner-assignment-revision"));
  const expectedModuleRevision = readRevision(read(fenceScope ? `x-owner-${fenceScope}-module-revision` : "x-owner-module-revision"));
  const pageGrantHeader = (fenceScope ? read(`x-owner-${fenceScope}-page-grant-revision`) : undefined) ?? read("x-owner-page-grant-revision");
  const pageGrantRevision = pageGrantHeader === undefined ? undefined : readRevision(pageGrantHeader);
  if (expectedGrantRevision === null || expectedServiceRevision === null || expectedAssignmentRevision === null || expectedModuleRevision === null || pageGrantRevision === null) return context.json({ error: "authorization_revision_required" }, 400);
  const result = await authorizeOwnerPage(context.env.DB, { actor, businessId: context.req.param("businessId") ?? "",
    pageId: pageId ?? context.req.param("pageId") ?? "", capability, expectedGrantRevision, expectedServiceRevision,
    expectedAssignmentRevision, expectedModuleRevision,
    ...(pageGrantRevision === undefined ? {} : { expectedPageGrantRevision: pageGrantRevision }) });
  if (result.pageGone) return context.json({ error: "not_found" }, 404);
  if (!result.allowed) return context.json({ error: result.staleRevision ? "stale_revision" : "forbidden" }, 403);
  context.header("x-owner-grant-revision", String(result.grantRevision));
  context.header("x-owner-service-revision", String(result.serviceRevision));
  context.header("x-owner-assignment-revision", String(result.assignmentRevision));
  context.header(fenceScope ? `x-owner-${fenceScope}-module-revision` : "x-owner-module-revision", String(result.moduleRevision));
  context.header(fenceScope ? `x-owner-${fenceScope}-page-grant-revision` : "x-owner-page-grant-revision", String(result.pageGrantRevision ?? 0));
  return null;
}

/** The business's plan must hold the menu (catalog); refused with catalog_not_entitled otherwise. */
export async function requireCatalogEntitlement(context: OwnerContext) {
  const entitlements = await getBusinessEntitlements(context.env.DB, context.req.param("businessId") ?? "");
  if (entitlements.catalog) return entitlements; else throw new DomainError("catalog_not_entitled", 403);
}

/** True when the signed-in owner-app user is the business's owner (not a collaborator with page access). One D1 read. */
export async function isBusinessOwner(context: OwnerContext): Promise<boolean> {
  const actor = context.get("ownerActor");
  if (!actor) return false;
  return !!await context.env.DB.prepare(`SELECT 1 AS owner FROM owner_identities i
    JOIN owner_memberships m ON m.identity_id=i.id AND m.business_id=? AND m.active=1 AND m.membership_kind='owner'
    WHERE i.id=? AND i.issuer=? AND i.subject=? AND i.active=1`)
    .bind(context.req.param("businessId") ?? "", actor.identityId, actor.issuer, actor.subject).first();
}

/**
 * For a route that only the business's owner may use (cashier PINs and staff phones, guests' stamp counts), after
 * authorizeOwnerRoute: a collaborator with page access is refused.
 */
export async function requireBusinessOwner(context: OwnerContext): Promise<Response | null> {
  if (!context.get("ownerActor")) return context.json({ error: "unauthorized" }, 401);
  return await isBusinessOwner(context) ? null : context.json({ error: "owner_only" }, 403);
}

/**
 * For a route the owner may hand to a collaborator with one page grant (loyalty:manage), after authorizeOwnerRoute or
 * branchAccess checked the fences: the owner, or a collaborator holding that grant on this page, active. One D1 read for
 * the owner check, one more for a collaborator. Answers who it was, for the audit row.
 */
export async function ownerOrGrant(context: OwnerContext, capability: string): Promise<{ denied: Response } | { role: "owner" | "collaborator" }> {
  const actor = context.get("ownerActor");
  if (!actor) return { denied: context.json({ error: "unauthorized" }, 401) };
  if (await isBusinessOwner(context)) return { role: "owner" };
  const granted = await context.env.DB.prepare(`SELECT 1 AS granted FROM owner_identities i
    JOIN owner_memberships m ON m.identity_id=i.id AND m.business_id=? AND m.active=1 AND m.membership_kind='staff'
    JOIN owner_page_grants g ON g.membership_id=m.id AND g.business_id=m.business_id AND g.page_id=? AND g.capability=? AND g.active=1
    WHERE i.id=? AND i.issuer=? AND i.subject=? AND i.active=1`)
    .bind(context.req.param("businessId") ?? "", context.req.param("pageId") ?? "", capability, actor.identityId, actor.issuer, actor.subject).first();
  return granted ? { role: "collaborator" } : { denied: context.json({ error: "owner_only" }, 403) };
}

/** Read-only iframe authorization uses the mapped identity and page:read grant without revision headers. */
export async function authorizeOwnerPreview(context: OwnerContext): Promise<Response | null> {
  const actor = context.get("ownerActor");
  if (!actor) return context.json({ error: "unauthorized" }, 401);
  const businessId = context.req.param("businessId") ?? "";
  const pageId = context.req.param("pageId") ?? "";
  if (actor.isLocalDemoOwner && (businessId !== localOwnerDemo.businessId || pageId !== localOwnerDemo.pageId)) return context.json({ error: "forbidden" }, 403);
  const allowed = await context.env.DB.prepare(`SELECT 1 AS allowed FROM owner_identities i
    JOIN owner_memberships m ON m.identity_id=i.id AND m.business_id=? AND m.active=1
    JOIN owner_service_settings s ON s.business_id=m.business_id AND s.enabled=1
    JOIN business_pages p ON p.id=? AND p.business_id=m.business_id AND p.deleted_at IS NULL AND p.archived_at IS NULL
    LEFT JOIN owner_page_grants g ON g.membership_id=m.id AND g.page_id=p.id AND g.capability='page:read' AND g.active=1
    WHERE i.id=? AND i.issuer=? AND i.subject=? AND i.active=1
      AND (m.membership_kind='owner' OR g.page_id IS NOT NULL)`)
    .bind(businessId, pageId, actor.identityId, actor.issuer, actor.subject).first();
  return allowed ? null : context.json({ error: "forbidden" }, 403);
}

/** A plain "no" to a second right goes out under a code that names it; a stale or missing fence goes back as it is. */
export async function namedRefusal(context: OwnerContext, denied: Response, need: string): Promise<Response> {
  const plain = denied.status === 403 && (await denied.clone().json() as { error?: string }).error !== "stale_revision";
  return plain ? context.json({ error: need }, 403) : denied;
}
