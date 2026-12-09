// Owns staff-authorized owner invitation administration; excludes owner page and public routes.
import { Hono } from "hono";
import { z } from "zod";
import type { Context } from "hono";
import type { AppVariables, Env } from "../env";
import { deliverInvitation, getInvitationDeliveryStatus, prepareInvitationDelivery } from "../domain/invitation-delivery";
import { issueOwnerInvitationOperation, listOwnerInvitations, resendOwnerInvitation, reissueOwnerRecoveryInvitation, revokeOwnerInvitation, revokeOwnerMembership } from "../security/invitations";

type App = { Bindings: Env; Variables: AppVariables };
type APIContext = Context<App>;
const router = new Hono<App>();
const adminBusiness = "/admin/businesses/:businessId";
const invitationPath = adminBusiness + "/owner-invitations";

router.get(invitationPath, async (context) => {
  const denied = requireStaffCapability(context, "read");
  if (denied) return denied;
  const businessId = context.req.param("businessId") ?? "";
  const state = await context.env.DB.prepare("SELECT revision FROM owner_business_grant_state WHERE business_id=?").bind(businessId).first<{ revision: number }>();
  return context.json({ invitations: await listOwnerInvitations(context.env.DB, businessId), grantRevision: state?.revision ?? 1 });
});
router.post(invitationPath, async (context) => {
  const denied = requireStaffCapability(context, "edit");
  if (denied) return denied;
  const body = await parseJson(context, z.object({ email: z.string().min(1).max(320) }).strict());
  return deliverMutation(context, "issue", body, async (fingerprint, operationId, expectedGrantRevision) => issueOwnerInvitationOperation(context.env.DB, {
    actor: { kind: "staff", actorId: context.get("actor").subject }, actorId: context.get("actor").subject,
    businessId: context.req.param("businessId") ?? "", email: body.email, membershipKind: "owner", expectedGrantRevision,
    operationId, idempotencyKey: requireIdempotencyKey(context), requestFingerprint: fingerprint,
    prepareDelivery: (delivery) => prepareInvitationDelivery(context.env, context.env.DB, delivery),
  }));
});
router.post(invitationPath + "/:invitationId/resend", async (context) => {
  const denied = requireStaffCapability(context, "edit");
  if (denied) return denied;
  return deliverMutation(context, "resend", {}, async (fingerprint, operationId, expectedGrantRevision) => resendOwnerInvitation(context.env.DB, {
    actor: { kind: "staff", actorId: context.get("actor").subject }, actorId: context.get("actor").subject,
    invitationId: context.req.param("invitationId") ?? "", expectedBusinessId: context.req.param("businessId") ?? "",
    expectedGrantRevision, operationId,
    idempotencyKey: requireIdempotencyKey(context), requestFingerprint: fingerprint,
    prepareDelivery: (delivery) => prepareInvitationDelivery(context.env, context.env.DB, delivery),
  }));
});
router.delete(invitationPath + "/:invitationId", async (context) => {
  const denied = requireStaffCapability(context, "edit");
  if (denied) return denied;
  try {
    const result = await revokeOwnerInvitation(context.env.DB, { actor: { kind: "staff", actorId: context.get("actor").subject }, actorId: context.get("actor").subject,
      invitationId: context.req.param("invitationId") ?? "", expectedBusinessId: context.req.param("businessId") ?? "",
      expectedGrantRevision: requireExpectedGrant(context), operationId: operationIdFor(context, "revoke"), idempotencyKey: requireIdempotencyKey(context), requestFingerprint: await requestFingerprint(context, {}) });
    return context.json(result);
  } catch (error) { return invitationError(context, error); }
});
router.get(invitationPath + "/:invitationId/delivery", async (context) => {
  const denied = requireStaffCapability(context, "read");
  if (denied) return denied;
  const invitation = await context.env.DB.prepare("SELECT 1 AS allowed FROM owner_invitations WHERE token_digest=? AND business_id=?").bind(context.req.param("invitationId"), context.req.param("businessId")).first();
  if (!invitation) return context.json({ error: "invitation_invalid" }, 404);
  const status = await getInvitationDeliveryStatus(context.env.DB, context.req.param("invitationId") ?? "");
  return status ? context.json(status) : context.json({ error: "delivery_not_found" }, 404);
});
router.delete(adminBusiness + "/owner-memberships/:membershipId", async (context) => {
  const denied = requireStaffCapability(context, "edit");
  if (denied) return denied;
  try {
    const result = await revokeOwnerMembership(context.env.DB, { actorId: context.get("actor").subject,
      expectedBusinessId: context.req.param("businessId") ?? "", membershipId: context.req.param("membershipId") ?? "",
      expectedGrantRevision: requireExpectedGrant(context), operationId: operationIdFor(context), idempotencyKey: requireIdempotencyKey(context), requestFingerprint: await requestFingerprint(context, {}) });
    return context.json(result);
  } catch (error) { return invitationError(context, error); }
});
router.post(adminBusiness + "/owner-recovery", async (context) => {
  const denied = requireStaffCapability(context, "edit");
  if (denied) return denied;
  const body = await parseJson(context, z.object({ identityId: z.string().min(1).max(200), email: z.string().min(1).max(320), replacementEmailVerified: z.boolean(), expectedGrantRevisions: z.record(z.string(), z.number().int().positive()) }).strict());
  return deliverMutation(context, "recovery", body, async (fingerprint, operationId) => reissueOwnerRecoveryInvitation(context.env.DB, { actorId: context.get("actor").subject, oldIdentityId: body.identityId, targetBusinessId: context.req.param("businessId") ?? "", replacementEmail: body.email, replacementEmailVerified: body.replacementEmailVerified, expectedGrantRevisions: body.expectedGrantRevisions, operationId, idempotencyKey: requireIdempotencyKey(context), requestFingerprint: fingerprint, prepareDelivery: (delivery) => prepareInvitationDelivery(context.env, context.env.DB, delivery) }));
});

async function deliverMutation<T extends { invitationId: string; token?: string; deliveryEventId: string; deliveryStatus: "pending"; replayed?: boolean }>(context: APIContext, operation: string, body: unknown, mutate: (fingerprint: string, operationId: string, expectedGrantRevision: number) => Promise<T>): Promise<Response> {
  try {
    const result = await mutate(await requestFingerprint(context, body), operationIdFor(context, operation), requireExpectedGrant(context));
    const prior = result.replayed ? await getInvitationDeliveryStatus(context.env.DB, result.invitationId) : null;
    let deliveryStatus = prior?.status ?? result.deliveryStatus;
    let deliveryError: string | undefined;
    if (prior?.status !== "sent") {
      try {
        const delivery = await deliverInvitation(context.env, context.env.DB, result.deliveryEventId);
        deliveryStatus = delivery.status;
        if (deliveryStatus !== "sent") deliveryError = "delivery_unavailable";
      } catch {
        deliveryStatus = "failed";
        deliveryError = "delivery_unavailable";
      }
    }
    const { token: _token, ...safeResult } = result;
    void _token;
    return context.json({ ...safeResult, deliveryStatus,
      ...(deliveryError ? { deliveryError } : {}) }, result.replayed ? 200 : 201);
  } catch (error) { return invitationError(context, error); }
}
async function parseJson<T>(context: APIContext, schema: z.ZodType<T>): Promise<T> { return schema.parse(await context.req.json()); }
function requireStaffCapability(context: APIContext, capability: string): Response | null { return context.get("actor").capabilities.has(capability) ? null : context.json({ error: "forbidden" }, 403); }
function requireIdempotencyKey(context: APIContext): string { const key = context.req.header("idempotency-key"); if (!key || key.length > 200) throw new Error("idempotency_key_required"); return key; }
function requireExpectedGrant(context: APIContext): number { const value = context.req.header("x-expected-grant-revision"); if (!value || !/^[1-9]\d*$/.test(value)) throw new Error("revision_required"); const revision = Number(value); if (!Number.isSafeInteger(revision)) throw new Error("revision_required"); return revision; }
function operationIdFor(context: APIContext, operation = "membership-revoke"): string { return `owner.${operation}.${context.req.param("businessId") ?? ""}`; }
async function requestFingerprint(context: APIContext, body: unknown): Promise<string> { const canonical = JSON.stringify({ method: context.req.method, path: new URL(context.req.url).pathname, body, expectedGrantRevision: context.req.header("x-expected-grant-revision") ?? null }); const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical)); return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(""); }
function invitationError(context: APIContext, error: unknown): Response { const rawCode = error instanceof Error ? error.message : "invitation_failed"; const code = /^(OWNER_INVITATION_URL_TEMPLATE_(missing|invalid)|INVITATION_TOKEN_ENCRYPTION_KEY_missing)$/.test(rawCode) ? "invitation_delivery_unavailable" : rawCode; const statuses: Record<string, number> = { invalid_email: 400, revision_conflict: 409, idempotency_conflict: 409, forbidden: 403, invitation_invalid: 404, recovery_invalid: 404, membership_invalid: 404, invalid_operation: 400, invitation_delivery_unavailable: 503, idempotency_key_required: 400, revision_required: 400 }; const status = statuses[code] ?? 500; if (code === "invitation_delivery_unavailable") console.error("invitation_delivery_unavailable"); return context.json({ error: status === 500 ? "invitation_failed" : code }, status as 400 | 403 | 404 | 409 | 500 | 503); }

export default router;
