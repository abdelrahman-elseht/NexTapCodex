import type { D1Database } from "../../index";

export type OwnerAccessIdentity = {
  issuer: string;
  subject: string;
  email?: string;
};

export type OwnerRole = "owner" | "staff";

export const OWNER_PAGE_CAPABILITIES = [
  "page:read",
  "page:preview",
  "page:reorder",
  "page:publish",
  "media:upload",
  "profile:details_edit",
  "links:edit",
  "contact:edit",
  "payments:edit",
  "gallery:edit",
  "faq:edit",
  "testimonials:edit",
  "services:edit",
  "featured_items:edit",
  "branches:edit",
  "reviews:edit",
  "hours:weekly_edit",
  "hours:override_edit",
  "hours:emergency_manage",
  "announcements:edit",
  "catalog:products_edit",
  "catalog:taxonomy_edit",
  "catalog:offers_edit",
] as const;

export type OwnerPageCapability = (typeof OWNER_PAGE_CAPABILITIES)[number] | "business:staff_manage";

export type OwnerExpectedRevisions = {
  draft: number;
  page: number;
  grant: number;
  assignment: number;
};

export type OwnerAuthorizationContext = {
  identityId: string;
  membershipId: string;
  role: OwnerRole;
  businessId: string;
  pageId: string;
  capabilities: readonly OwnerPageCapability[];
  draftRevision: number;
  pageRevision: number;
  grantRevision: number;
  assignmentRevision: number;
  assignments: Readonly<Record<string, { assigned: boolean; revision: number }>>;
};

export type OwnerAuthorizationDenialCode =
  | "service_disabled"
  | "identity_inactive"
  | "membership_inactive"
  | "page_not_found"
  | "forbidden"
  | "module_unassigned"
  | "revision_conflict"
  | "storage_unavailable";

export type OwnerAuthorizationResult =
  | { ok: true; context: OwnerAuthorizationContext }
  | { ok: false; code: OwnerAuthorizationDenialCode };

type AuthorizeOwnerPageOperationBase = {
  db: D1Database;
  identity: OwnerAccessIdentity;
  businessId: string;
  pageId: string;
  requiredCapabilities: readonly OwnerPageCapability[];
  requiredModuleId?: string;
};

export type AuthorizeOwnerPageOperationInput = AuthorizeOwnerPageOperationBase & (
  | { operation: "read"; expectedRevisions?: Partial<OwnerExpectedRevisions> }
  | { operation: "mutation"; expectedRevisions: OwnerExpectedRevisions }
);

type IdentityRow = { id: string; active: number };
type MembershipRow = {
  id: string;
  role: OwnerRole;
  active: number;
  enabled: number | null;
  grantRevision: number | null;
  pageRevision: number;
  draftRevision: number;
  ownerDraftRevision: number | null;
};
type GrantRow = { capability: OwnerPageCapability };
type AssignmentRow = { moduleId: string; assigned: number; revision: number };

const ownerCapabilities = [...OWNER_PAGE_CAPABILITIES, "business:staff_manage"] as const;

export async function authorizeOwnerPageOperation(
  input: AuthorizeOwnerPageOperationInput,
): Promise<OwnerAuthorizationResult> {
  try {
    const identityRow = await loadIdentity(input.db, input.identity);
    if (!identityRow || identityRow.active !== 1) return { ok: false, code: "identity_inactive" };
    const membership = await loadMembership(input, identityRow.id);
    if (!membership) return { ok: false, code: "page_not_found" };
    if (membership.active !== 1) return { ok: false, code: "membership_inactive" };
    if (membership.enabled !== 1 || membership.grantRevision === null) {
      return { ok: false, code: "service_disabled" };
    }
    const facts = await loadPageAuthorizationFacts(input.db, input, membership);
    const context = buildContext(input, identityRow, membership, facts);
    if (!hasRequiredCapabilities(context, input.requiredCapabilities)) return { ok: false, code: "forbidden" };
    if (!hasRequiredModule(context, input.requiredModuleId)) return { ok: false, code: "module_unassigned" };
    if (input.operation === "mutation" && hasMissingMutationRevisions(input.expectedRevisions)) {
      return { ok: false, code: "revision_conflict" };
    }
    if (hasStaleExpectedRevisions(input.expectedRevisions, context)) return { ok: false, code: "revision_conflict" };
    return { ok: true, context };
  } catch {
    return { ok: false, code: "storage_unavailable" };
  }
}

async function loadIdentity(db: D1Database, identity: OwnerAccessIdentity): Promise<IdentityRow | null> {
  return db.prepare("SELECT id, active FROM owner_identities WHERE issuer = ? AND subject = ?")
    .bind(identity.issuer, identity.subject)
    .first<IdentityRow>();
}

async function loadMembership(
  input: AuthorizeOwnerPageOperationInput,
  identityId: string,
): Promise<MembershipRow | null> {
  return input.db.prepare(`SELECT m.id, m.role, m.active, s.enabled, s.grant_revision AS grantRevision,
      p.draft_revision AS pageRevision, COALESCE(d.revision, 0) AS ownerDraftRevision
    FROM owner_memberships m
    LEFT JOIN owner_service_settings s ON s.business_id = m.business_id
    JOIN business_pages p ON p.business_id = m.business_id AND p.id = ?
    LEFT JOIN owner_page_drafts d ON d.business_id = p.business_id AND d.page_id = p.id
    WHERE m.identity_id = ? AND m.business_id = ?`)
    .bind(input.pageId, identityId, input.businessId)
    .first<MembershipRow>();
}

async function loadPageAuthorizationFacts(
  db: D1Database,
  input: AuthorizeOwnerPageOperationInput,
  membership: MembershipRow,
): Promise<{ grants: OwnerPageCapability[]; assignments: AssignmentRow[]; assignmentRevision: number }> {
  const [grants, assignments, assignmentRevision] = await Promise.all([
    db.prepare("SELECT capability FROM owner_page_grants WHERE membership_id = ? AND business_id = ? AND page_id = ?")
      .bind(membership.id, input.businessId, input.pageId)
      .all<GrantRow>(),
    db.prepare(`SELECT module_id AS moduleId, assigned, revision
      FROM page_module_assignments WHERE page_id = ? AND business_id = ?`)
      .bind(input.pageId, input.businessId)
      .all<AssignmentRow>(),
    db.prepare(`SELECT COALESCE((SELECT revision FROM page_assignment_revisions
      WHERE page_id = ? AND business_id = ?), 0) AS revision`)
      .bind(input.pageId, input.businessId)
      .first<{ revision: number }>(),
  ]);
  if (!grants.success || !assignments.success || !assignmentRevision) throw new Error("Owner authorization query failed");
  return {
    grants: (grants.results ?? []).map((row) => row.capability),
    assignments: assignments.results ?? [],
    assignmentRevision: assignmentRevision.revision,
  };
}

function buildContext(
  input: AuthorizeOwnerPageOperationInput,
  identity: IdentityRow,
  membership: MembershipRow,
  facts: { grants: OwnerPageCapability[]; assignments: AssignmentRow[]; assignmentRevision: number },
): OwnerAuthorizationContext {
  const assignments: Record<string, { assigned: boolean; revision: number }> = {};
  for (const assignment of facts.assignments) {
    if (assignment.moduleId) {
      assignments[assignment.moduleId] = { assigned: assignment.assigned === 1, revision: assignment.revision };
    }
  }
  return {
    identityId: identity.id,
    membershipId: membership.id,
    role: membership.role,
    businessId: input.businessId,
    pageId: input.pageId,
    capabilities: membership.role === "owner" ? ownerCapabilities : facts.grants,
    draftRevision: membership.ownerDraftRevision ?? 0,
    pageRevision: membership.pageRevision,
    grantRevision: membership.grantRevision ?? 0,
    assignmentRevision: facts.assignmentRevision,
    assignments,
  };
}

function hasRequiredCapabilities(
  context: OwnerAuthorizationContext,
  requiredCapabilities: readonly OwnerPageCapability[],
): boolean {
  return ["page:read", ...requiredCapabilities]
    .every((capability) => context.capabilities.includes(capability as OwnerPageCapability));
}

function hasRequiredModule(context: OwnerAuthorizationContext, moduleId: string | undefined): boolean {
  return !moduleId || context.assignments[moduleId]?.assigned === true;
}

function hasStaleExpectedRevisions(
  expected: Partial<OwnerExpectedRevisions> | undefined,
  context: OwnerAuthorizationContext,
): boolean {
  return hasStaleRevision(expected?.draft, context.draftRevision)
    || hasStaleRevision(expected?.page, context.pageRevision)
    || hasStaleRevision(expected?.grant, context.grantRevision)
    || hasStaleRevision(expected?.assignment, context.assignmentRevision);
}

function hasMissingMutationRevisions(expected: Partial<OwnerExpectedRevisions>): boolean {
  return expected.draft === undefined
    || expected.page === undefined
    || expected.grant === undefined
    || expected.assignment === undefined;
}

export function canGrantCapabilities(
  actor: OwnerAuthorizationContext,
  capabilities: readonly OwnerPageCapability[],
): boolean {
  return actor.role === "owner"
    && actor.capabilities.includes("business:staff_manage")
    && capabilities.every((capability) => actor.capabilities.includes(capability));
}

function hasStaleRevision(expected: number | undefined, actual: number): boolean {
  return expected !== undefined && expected !== actual;
}
