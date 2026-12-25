import type { Context } from "hono";
import type { D1Database } from "@cloudflare/workers-types";
import type { AppVariables, Env, OwnerActor } from "../env";
import { ownerDelegableCapabilities } from "../domain/owner-grants";

export const ownerCapabilityModule: Readonly<Record<string, string>> = ownerDelegableCapabilities;

/** A collaborator's page fence: one number for all their grants on the page, so the app can learn it from discovery or any
 * answer and send it to every route. It is only a staleness check beside the membership's grant_revision (which every
 * grant change also moves); whether a route is allowed is decided by that capability's own active grant. */
export const pageFenceSql = (membershipId: string, pageId: string): string =>
  `(SELECT MAX(revision) FROM owner_page_grants f WHERE f.membership_id = ${membershipId} AND f.page_id = ${pageId})`;

export interface OwnerAuthorizationInput {
  actor: OwnerActor;
  businessId: string;
  pageId: string;
  capability: string;
  expectedGrantRevision: number;
  expectedServiceRevision: number;
  expectedAssignmentRevision: number;
  expectedModuleRevision: number;
  expectedPageGrantRevision?: number;
}

export interface OwnerAuthorizationResult {
  allowed: boolean;
  staleRevision?: boolean;
  /** The page was deleted or archived by NexTap staff. */
  pageGone?: boolean;
  grantRevision?: number;
  /** Business-wide revision that people and invitation changes are fenced on (separate from the owner's own grant revision). */
  businessGrantRevision?: number;
  serviceRevision?: number;
  assignmentRevision?: number;
  moduleRevision?: number;
  pageGrantRevision?: number;
}

/** Fail-closed owner authorization; staff authentication and grants are intentionally not consulted. A deleted or archived
 * page (both set by NexTap staff) cannot be read or changed from the owner app. */
export async function authorizeOwnerPage(db: D1Database, input: OwnerAuthorizationInput): Promise<OwnerAuthorizationResult> {
  const moduleId = ownerCapabilityModule[input.capability];
  if (!moduleId || !Number.isInteger(input.expectedGrantRevision) || !Number.isInteger(input.expectedServiceRevision) ||
    !Number.isInteger(input.expectedAssignmentRevision) || !Number.isInteger(input.expectedModuleRevision)) return { allowed: false };

  const row = await db.prepare(`SELECT m.id AS membership_id, m.membership_kind, m.grant_revision,
      s.enabled AS service_enabled, s.grant_revision AS service_revision,
      p.id AS page_id, p.business_id, p.deleted_at, p.archived_at,
      a.revision AS assignment_revision, ma.assigned, ma.revision AS module_revision,
      g.active AS page_grant_active, read_grant.active AS page_read_active,
      ${pageFenceSql("m.id", "p.id")} AS page_fence
    FROM owner_identities i
    JOIN owner_memberships m ON m.identity_id = i.id AND m.business_id = ? AND m.active = 1
    JOIN owner_service_settings s ON s.business_id = m.business_id AND s.enabled = 1
    JOIN business_pages p ON p.id = ? AND p.business_id = m.business_id
    JOIN owner_page_assignment_state a ON a.page_id = p.id
    JOIN owner_page_module_assignments ma ON ma.page_id = p.id AND ma.module_id = ?
    LEFT JOIN owner_page_grants g ON g.membership_id = m.id AND g.page_id = p.id AND g.capability = ?
    LEFT JOIN owner_page_grants read_grant ON read_grant.membership_id = m.id AND read_grant.page_id = p.id AND read_grant.capability = 'page:read'
    WHERE i.id = ? AND i.issuer = ? AND i.subject = ? AND i.active = 1`)
    .bind(input.businessId, input.pageId, moduleId, input.capability, input.actor.identityId, input.actor.issuer, input.actor.subject)
    .first<{
      membership_id: string; membership_kind: "owner" | "staff"; grant_revision: number;
      service_enabled: number; service_revision: number; page_id: string; business_id: string;
      deleted_at: string | null; archived_at: string | null;
      assignment_revision: number; assigned: number; module_revision: number;
      page_grant_active: number | null; page_read_active: number | null; page_fence: number | null;
    }>();
  if (!row || row.service_enabled !== 1) return { allowed: false };
  // Only a member of this business learns that the page is gone; the owner app shows that as not found.
  if (row.deleted_at || row.archived_at) return { allowed: false, pageGone: true };
  if (row.grant_revision !== input.expectedGrantRevision || row.service_revision !== input.expectedServiceRevision ||
    row.assignment_revision !== input.expectedAssignmentRevision || row.module_revision !== input.expectedModuleRevision) {
    return { allowed: false, staleRevision: true };
  }
  if (row.assigned !== 1) return { allowed: false };

  const owner = row.membership_kind === "owner";
  if (!owner && (row.page_read_active !== 1 || row.page_grant_active !== 1)) return { allowed: false };
  if (!owner && row.page_fence !== input.expectedPageGrantRevision) return { allowed: false, staleRevision: true };
  if (owner && input.expectedPageGrantRevision !== undefined && input.expectedPageGrantRevision !== 0) return { allowed: false };
  return {
    allowed: true,
    grantRevision: row.grant_revision,
    serviceRevision: row.service_revision,
    assignmentRevision: row.assignment_revision,
    moduleRevision: row.module_revision,
    pageGrantRevision: owner ? 0 : row.page_fence ?? 0,
  };
}

export async function authorizeOwnerBusinessCapability(
  db: D1Database,
  input: { actor: OwnerActor; businessId: string; capability: "business:staff_manage"; expectedGrantRevision: number; expectedServiceRevision: number },
): Promise<OwnerAuthorizationResult> {
  if (input.capability !== "business:staff_manage") return { allowed: false };
  const row = await db.prepare(`SELECT m.grant_revision, s.grant_revision AS service_revision, g.revision AS business_grant_revision
    FROM owner_identities i
    JOIN owner_memberships m ON m.identity_id = i.id AND m.business_id = ? AND m.active = 1 AND m.membership_kind = 'owner'
    JOIN owner_service_settings s ON s.business_id = m.business_id AND s.enabled = 1
    LEFT JOIN owner_business_grant_state g ON g.business_id = m.business_id
    WHERE i.id = ? AND i.issuer = ? AND i.subject = ? AND i.active = 1`)
    .bind(input.businessId, input.actor.identityId, input.actor.issuer, input.actor.subject)
    .first<{ grant_revision: number; service_revision: number; business_grant_revision: number | null }>();
  if (!row) return { allowed: false };
  // The owner still has access; only the copy the app holds is old. Saying so lets the app refresh and retry.
  if (row.grant_revision !== input.expectedGrantRevision || row.service_revision !== input.expectedServiceRevision) return { allowed: false, staleRevision: true };
  return { allowed: true, grantRevision: row.grant_revision, serviceRevision: row.service_revision, businessGrantRevision: row.business_grant_revision ?? 0 };
}

/** The owner's current business fences, read after a change that moved them, so the response carries values that still work. */
export async function currentOwnerBusinessFences(db: D1Database, input: { actor: OwnerActor; businessId: string }): Promise<{ grantRevision: number; serviceRevision: number; businessGrantRevision: number } | null> {
  const row = await db.prepare(`SELECT m.grant_revision, s.grant_revision AS service_revision, g.revision AS business_grant_revision
    FROM owner_identities i
    JOIN owner_memberships m ON m.identity_id = i.id AND m.business_id = ? AND m.active = 1 AND m.membership_kind = 'owner'
    JOIN owner_service_settings s ON s.business_id = m.business_id AND s.enabled = 1
    LEFT JOIN owner_business_grant_state g ON g.business_id = m.business_id
    WHERE i.id = ? AND i.issuer = ? AND i.subject = ? AND i.active = 1`)
    .bind(input.businessId, input.actor.identityId, input.actor.issuer, input.actor.subject)
    .first<{ grant_revision: number; service_revision: number; business_grant_revision: number | null }>();
  return row ? { grantRevision: row.grant_revision, serviceRevision: row.service_revision, businessGrantRevision: row.business_grant_revision ?? 0 } : null;
}

export async function authorizeBusiness(
  context: Context<{ Bindings: Env; Variables: AppVariables }>,
  businessId: string,
  capability: string,
): Promise<Response | null> {
  if (!context.get("actor").capabilities.has(capability)) return context.json({ error: "forbidden" }, 403);
  const grant = await context.env.DB.prepare(`SELECT 1 AS allowed FROM staff_business_grants
    WHERE subject = ? AND business_id = ?`)
    .bind(context.get("actor").subject, businessId).first<{ allowed: number }>();
  return grant?.allowed === 1 ? null : context.json({ error: "forbidden" }, 403);
}

export async function authorizeBusinessScope(
  context: Context<{ Bindings: Env; Variables: AppVariables }>,
  businessId: string,
): Promise<Response | null> {
  const grant = await context.env.DB.prepare(`SELECT 1 AS allowed FROM staff_business_grants
    WHERE subject = ? AND business_id = ?`)
    .bind(context.get("actor").subject, businessId).first<{ allowed: number }>();
  return grant?.allowed === 1 ? null : context.json({ error: "forbidden" }, 403);
}

export async function requireBusinessGrant(
  context: Context<{ Bindings: Env; Variables: AppVariables }>,
  next: () => Promise<void>,
): Promise<Response | void> {
  const businessId = context.req.param("businessId");
  if (!businessId) return context.json({ error: "forbidden" }, 403);
  const denied = await authorizeBusinessScope(context, businessId);
  if (denied) return denied;
  await next();
}
