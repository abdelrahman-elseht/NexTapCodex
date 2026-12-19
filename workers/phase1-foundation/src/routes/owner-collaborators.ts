// Owns owner business collaborator and invitation routes; excludes page content and staff routes.
import { Hono } from "hono";
import type { Context } from "hono";
import { z } from "zod";
import type { AppVariables, Env, OwnerActor } from "../env";
import { authorizeOwnerBusinessCapability, currentOwnerBusinessFences } from "../security/authorization";
import { localOwnerDemo } from "../security/identity";
import { deliverInvitation, getInvitationDeliveryStatus, prepareInvitationDelivery } from "../domain/invitation-delivery";
import { updateGrant, ownerDelegableCapabilities } from "../domain/owner-grants";
import { issueOwnerInvitationOperation, listOwnerInvitations, resendOwnerInvitation, revokeOwnerInvitation } from "../security/invitations";
import { identifier, input, readRevision, revision } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
type APIContext = Context<App>;
const router = new Hono<App>();
const ownerBusiness = "/owner/businesses/:businessId";

router.get(ownerBusiness + "/collaborators", async (context) => {
  const denied = await authorizeOwnerBusinessRoute(context);
  if (denied) return denied;
  const businessId = context.req.param("businessId") ?? "";
  const [memberships, invitations] = await Promise.all([
    context.env.DB.prepare(`SELECT m.id AS membershipId,i.verified_email AS email,m.active,
      m.grant_revision AS membershipRevision,m.created_at AS createdAt
      FROM owner_memberships m JOIN owner_identities i ON i.id=m.identity_id
      WHERE m.business_id=? AND m.membership_kind='staff' ORDER BY m.created_at DESC LIMIT 200`)
      .bind(businessId).all(),
    listOwnerInvitations(context.env.DB, businessId),
  ]);
  const members = memberships.results ?? [];
  const grants = members.length ? await context.env.DB.prepare(`SELECT membership_id AS membershipId,page_id AS pageId,
    capability,revision,active FROM owner_page_grants WHERE business_id=? AND membership_id IN (${members.map(() => "?").join(",")})`)
    .bind(businessId, ...members.map((row) => row.membershipId)).all() : { results: [] };
  return context.json({ collaborators: members.map((member) => ({ ...member,
    grants: (grants.results ?? []).filter((grant) => grant.membershipId === member.membershipId) })), invitations });
});

router.post(ownerBusiness + "/collaborator-invitations", async (context) => {
  const denied = await authorizeOwnerBusinessRoute(context);
  if (denied) return denied;
  const body = await input(context, z.object({ email: z.string().min(3).max(320) }).strict());
  const actor = context.get("ownerActor")!;
  const businessId = context.req.param("businessId") ?? "";
  const expectedGrantRevision = readRevision(context.req.header("x-expected-grant-revision"));
  const idempotencyKey = context.req.header("idempotency-key");
  if (expectedGrantRevision === null || !idempotencyKey || idempotencyKey.length > 200) return context.json({ error: "revision_or_idempotency_key_required" }, 400);
  const result = await runInvitationMutation(context, async () => issueOwnerInvitationOperation(context.env.DB, {
    actor: { kind: "owner", identityId: actor.identityId, issuer: actor.issuer, subject: actor.subject },
    actorId: actor.identityId, businessId, email: body.email, membershipKind: "staff", expectedGrantRevision,
    operationId: `owner.collaborator-invite.${businessId}`, idempotencyKey,
    requestFingerprint: await mutationFingerprint(context, body, expectedGrantRevision),
    prepareDelivery: (delivery) => prepareInvitationDelivery(context.env, context.env.DB, delivery),
  }));
  return result;
});

router.put(ownerBusiness + "/collaborators/:membershipId/grants", async (context) => {
  const denied = await authorizeOwnerBusinessRoute(context);
  if (denied) return denied;
  const capabilitySchema = z.enum(Object.keys(ownerDelegableCapabilities) as [keyof typeof ownerDelegableCapabilities, ...(keyof typeof ownerDelegableCapabilities)[]]);
  const body = await input(context, z.object({ pageId: identifier, expectedMembershipRevision: revision,
    capabilities: z.array(capabilitySchema).max(Object.keys(ownerDelegableCapabilities).length) }).strict());
  const expectedGrantRevision = readRevision(context.req.header("x-expected-grant-revision"));
  const idempotencyKey = context.req.header("idempotency-key");
  if (expectedGrantRevision === null || !idempotencyKey || idempotencyKey.length > 200) return context.json({ error: "revision_or_idempotency_key_required" }, 400);
  const actor = context.get("ownerActor")!;
  const businessId = context.req.param("businessId") ?? "";
  try {
    const result = await updateGrant(context.env.DB, { actor: { identityId: actor.identityId, issuer: actor.issuer, subject: actor.subject },
      businessId, membershipId: context.req.param("membershipId") ?? "", ...body, expectedGrantRevision,
      operationId: `owner.collaborator-grants.${businessId}`, idempotencyKey,
      requestFingerprint: await mutationFingerprint(context, body, expectedGrantRevision) });
    await refreshFences(context);
    return context.json(result);
  } catch (error) { return invitationResponseError(context, error); }
});

router.post(ownerBusiness + "/collaborator-invitations/:invitationId/resend", async (context) => {
  const denied = await authorizeOwnerBusinessRoute(context);
  if (denied) return denied;
  return ownerInvitationMutation(context, "resend", async (actor, common) => resendOwnerInvitation(context.env.DB, {
    ...common, invitationId: context.req.param("invitationId") ?? "", expectedBusinessId: context.req.param("businessId") ?? "",
    actor: { kind: "owner", identityId: actor.identityId, issuer: actor.issuer, subject: actor.subject },
    prepareDelivery: (delivery) => prepareInvitationDelivery(context.env, context.env.DB, delivery),
  }));
});

router.delete(ownerBusiness + "/collaborator-invitations/:invitationId", async (context) => {
  const denied = await authorizeOwnerBusinessRoute(context);
  if (denied) return denied;
  return ownerInvitationMutation(context, "revoke", async (actor, common) => revokeOwnerInvitation(context.env.DB, {
    ...common, invitationId: context.req.param("invitationId") ?? "", expectedBusinessId: context.req.param("businessId") ?? "",
    actor: { kind: "owner", identityId: actor.identityId, issuer: actor.issuer, subject: actor.subject },
  }));
});

export async function authorizeOwnerBusinessRoute(context: APIContext): Promise<Response | null> {
  const actor = context.get("ownerActor");
  if (!actor) return context.json({ error: "unauthorized" }, 401);
  if (actor.isLocalDemoOwner && context.req.param("businessId") !== localOwnerDemo.businessId) return context.json({ error: "forbidden" }, 403);
  const grantRevision = readRevision(context.req.header("x-owner-grant-revision"));
  const serviceRevision = readRevision(context.req.header("x-owner-service-revision"));
  if (grantRevision === null || serviceRevision === null) return context.json({ error: "authorization_revision_required" }, 400);
  const result = await authorizeOwnerBusinessCapability(context.env.DB, { actor, businessId: context.req.param("businessId") ?? "",
    capability: "business:staff_manage", expectedGrantRevision: grantRevision, expectedServiceRevision: serviceRevision });
  if (!result.allowed) return context.json({ error: result.staleRevision ? "stale_revision" : "forbidden" }, 403);
  context.header("x-owner-grant-revision", String(result.grantRevision));
  context.header("x-owner-service-revision", String(result.serviceRevision));
  context.header("x-owner-business-grant-revision", String(result.businessGrantRevision ?? 0));
  return null;
}

async function ownerInvitationMutation(context: APIContext, operation: string,
  mutate: (actor: OwnerActor, common: { actorId: string; operationId: string; idempotencyKey: string; requestFingerprint: string; expectedGrantRevision: number }) => Promise<unknown>): Promise<Response> {
  const actor = context.get("ownerActor");
  const expectedGrantRevision = readRevision(context.req.header("x-expected-grant-revision"));
  const idempotencyKey = context.req.header("idempotency-key");
  if (!actor) return context.json({ error: "unauthorized" }, 401);
  if (expectedGrantRevision === null || !idempotencyKey || idempotencyKey.length > 200) return context.json({ error: "revision_or_idempotency_key_required" }, 400);
  const businessId = context.req.param("businessId") ?? "";
  try {
    const result = await mutate(actor, { actorId: actor.identityId,
      operationId: `owner.collaborator-${operation}.${businessId}`, idempotencyKey, expectedGrantRevision,
      requestFingerprint: await mutationFingerprint(context, {}, expectedGrantRevision) });
    if (isInvitationResult(result)) {
      const prior = result.replayed ? await getInvitationDeliveryStatus(context.env.DB, result.invitationId) : null;
      const delivery = prior?.status === "sent" ? null : await deliverOrReportFailure(context, result.deliveryEventId);
      await refreshFences(context);
      if (delivery && delivery.status !== "sent") return context.json({ error: "delivery_unavailable", invitationId: result.invitationId }, 503);
      return context.json({ ...result, deliveryStatus: delivery?.status ?? prior?.status ?? "pending" });
    }
    await refreshFences(context);
    return context.json(result);
  } catch (error) { return invitationResponseError(context, error); }
}

function isInvitationResult(value: unknown): value is { invitationId: string; deliveryEventId: string; deliveryStatus: "pending"; replayed?: boolean } {
  return typeof value === "object" && value !== null && "invitationId" in value && typeof value.invitationId === "string" &&
    "deliveryEventId" in value && typeof value.deliveryEventId === "string" && "deliveryStatus" in value;
}

async function runInvitationMutation<T extends { invitationId: string; deliveryEventId: string; deliveryStatus: "pending"; token?: string; replayed?: boolean }>(context: APIContext,
  mutate: () => Promise<T>): Promise<Response> {
  try {
    const result = await mutate();
    await refreshFences(context);
    const prior = result.replayed ? await getInvitationDeliveryStatus(context.env.DB, result.invitationId) : null;
    const delivery = prior?.status === "sent" ? null : await deliverOrReportFailure(context, result.deliveryEventId);
    if (delivery && delivery.status !== "sent") return context.json({ error: "delivery_unavailable", invitationId: result.invitationId }, 503);
    const { token: _token, ...safeResult } = result;
    void _token;
    return context.json({ ...safeResult, deliveryStatus: delivery?.status ?? prior?.status ?? "pending" }, result.replayed ? 200 : 201);
  } catch (error) { return invitationResponseError(context, error); }
}

/** The invitation is already saved here, so missing email settings mean "made, but not emailed" (the owner can resend later), not a failed invite. */
async function deliverOrReportFailure(context: APIContext, eventId: string): Promise<{ status: string }> {
  try { return await deliverInvitation(context.env, context.env.DB, eventId); }
  catch { return { status: "failed" }; }
}

/** A change to people or invitations moves the owner's own grant revision, so the response sends the new value;
 * without it the app's next request carries the old one and is refused. */
async function refreshFences(context: APIContext): Promise<void> {
  const actor = context.get("ownerActor");
  if (!actor) return;
  const fences = await currentOwnerBusinessFences(context.env.DB, { actor, businessId: context.req.param("businessId") ?? "" });
  if (!fences) return;
  context.header("x-owner-grant-revision", String(fences.grantRevision));
  context.header("x-owner-service-revision", String(fences.serviceRevision));
  context.header("x-owner-business-grant-revision", String(fences.businessGrantRevision));
}

async function mutationFingerprint(context: APIContext, body: unknown, expectedGrantRevision: number): Promise<string> {
  const canonical = JSON.stringify({ method: context.req.method, path: new URL(context.req.url).pathname, body, expectedGrantRevision });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function invitationResponseError(context: APIContext, error: unknown): Response {
  const raw = error instanceof Error ? error.message : "invitation_failed";
  // Missing or broken email settings (RESEND_*, OWNER_INVITATION_URL_TEMPLATE, the token key) mean invites can't be sent yet.
  const code = /^(?:RESEND_|OWNER_INVITATION_URL_TEMPLATE_|INVITATION_TOKEN_ENCRYPTION_KEY_)/.test(raw) ? "invitation_delivery_unavailable" : raw;
  const status = ({ invalid_email: 400, revision_conflict: 409, idempotency_conflict: 409, forbidden: 403,
    invitation_invalid: 404, membership_invalid: 404, page_invalid: 404, invalid_grant_set: 400,
    page_read_required: 400, page_edit_required: 400, module_unassigned: 409, invalid_operation: 400,
    invitation_delivery_unavailable: 503 } as Record<string, number>)[code] ?? 500;
  return context.json({ error: status === 500 ? "invitation_failed" : code }, status as 400 | 403 | 404 | 409 | 500 | 503);
}

export default router;
