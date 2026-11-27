import type { D1Database, Env } from "../index";
import { resolveAccessOwner } from "../access-jwt";
import type { OwnerAccessEnvironment } from "../access-jwt";
import type { OwnerAccessIdentity } from "./authorization";
import type { PagesPendingReason, PagesProjectSnapshot, PagesPromotionProvider, RouteDiagnostic } from "../publication/static-pages/promotion";
import { buildPagesProjectSnapshot, normalizeDiagnosticContentType } from "../publication/static-pages/promotion";
import { buildAllBusinessPagesExport } from "../publication/static-pages/source";
import { activatePublication } from "../publication/activation";
import { createWorkerImageTransformer } from "../publication/media/worker-transformer";
import { createPagesPublicationHooks } from "./publication-hooks";
import { createOwnerPublicationCandidate } from "./publication";
import { handleOwnerScheduleRoute } from "./schedules";
import { handleOwnerCatalogRoute } from "./catalog";
import { readOwnerAnalytics } from "./analytics";
import { redeemOwnerInvitation } from "./invitations";
import { sendOwnerInvitation } from "./invitation-delivery";
import {
  acquirePagesTargetLease,
  assertPagesTargetLease,
  assertPagesTargetPhaseClaim,
  claimPagesTargetPhase,
  releasePagesTargetPhaseClaim,
  releaseTerminalPagesTargetLease,
  renewPagesTargetLease,
  renewPagesTargetPhaseClaim,
} from "../publication/pages-target-lease";
import {
  authorizeOwnerPageOperation,
  canGrantCapabilities,
  OWNER_PAGE_CAPABILITIES,
  type OwnerExpectedRevisions,
  type OwnerPageCapability,
} from "./authorization";
import { uploadPrivateMedia } from "./media-upload";
import {
  loadOwnerPage,
  ownerPageRevisions,
  projectOwnerSections,
  saveOwnerDraft,
  sectionEditCapability,
  isWithinOwnerDraftLimits,
  validateOwnerDraftPatch,
} from "./page-draft";

export type OwnerServiceEnvironment = Pick<Env, "APP_ENV" | "NEXTAP_DB" | "NEXTAP_PRIVATE_MEDIA" | "NEXTAP_PUBLIC_MEDIA" | "NEXTAP_IMAGES" | "NEXTAP_PUBLIC_MEDIA_BASE_URL" | "CLOUDFLARE_WEB_ANALYTICS_TOKEN" | "RESEND_API_KEY" | "OWNER_INVITATION_FROM"> & OwnerAccessEnvironment;
export type OwnerIdentityResolver = (request: Request, env: OwnerServiceEnvironment) => Promise<OwnerAccessIdentity | null>;

const CAPABILITIES = new Set<string>(OWNER_PAGE_CAPABILITIES);
const PAGES_LEASE_TTL_MS = 5 * 60 * 1000;
const PRIVATE_HEADERS = {
  "cache-control": "private, no-store, max-age=0",
  "content-type": "application/json; charset=utf-8",
  "pragma": "no-cache",
  "referrer-policy": "no-referrer",
  "vary": "cookie, cf-access-jwt-assertion",
  "x-content-type-options": "nosniff",
};

export async function handleOwnerRoute(
  request: Request,
  env: OwnerServiceEnvironment,
  resolveIdentity: OwnerIdentityResolver = resolveAccessOwner,
  pagesPromotion?: PagesPromotionProvider,
): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/owner" && !url.pathname.startsWith("/owner/")) return null;
  if (request.method === "OPTIONS") return json({ error: "method_not_allowed" }, 405, { allow: "GET, POST, PUT, PATCH, DELETE" });
  const identity = await resolveIdentity(request, env).catch(() => null);
  if (!identity) return json({ error: "unauthorized" }, 401);
  const route = url.pathname.replace(/\/$/, "");
  try {
    const operationMatch = route.match(/^\/owner\/operations\/([^/]+)$/);
    if (operationMatch && request.method === "GET") {
      return await ownerPublicationStatus(env, identity, decodeURIComponent(operationMatch[1]), pagesPromotion);
    }
    if (route === "/owner/pages" && request.method === "GET") return await listPages(env.NEXTAP_DB, identity);
    if (route === "/owner/staff" && request.method === "GET") {
      const businessId = url.searchParams.get("businessId") ?? "";
      return await listStaff(env.NEXTAP_DB, identity, businessId);
    }
    if (route === "/owner/invitations/redeem" && request.method === "POST") {
      if (typeof identity.email !== "string") return json({ error: "unauthorized" }, 401);
      const redemption = await redeemOwnerInvitation(request, env.NEXTAP_DB, { ...identity, email: identity.email });
      return json(redemption.body, redemption.status);
    }
    if (route === "/owner/invitations" && request.method === "POST") return await issueInvitation(request, env, identity);
    const mediaPreviewMatch = route.match(/^\/owner\/media\/([^/]+)$/);
    if (mediaPreviewMatch && request.method === "GET") {
      return await readPrivateMedia(env, identity, decodeURIComponent(mediaPreviewMatch[1]),
        url.searchParams.get("businessId"), url.searchParams.get("pageId"));
    }
    const membershipMatch = route.match(/^\/owner\/businesses\/([^/]+)\/memberships\/([^/]+)$/);
    if (membershipMatch && request.method === "DELETE") {
      return await revokeStaffMembership(request, env.NEXTAP_DB, identity,
        decodeURIComponent(membershipMatch[1]), decodeURIComponent(membershipMatch[2]));
    }
    const schedulesMatch = route.match(/^\/owner\/pages\/([^/]+)\/schedules(?:\/([^/]+)(?:\/(draft|publish|cancel))?)?$/);
    if (schedulesMatch) {
      const pageId = decodeURIComponent(schedulesMatch[1]);
      const scheduleId = schedulesMatch[2] ? decodeURIComponent(schedulesMatch[2]) : undefined;
      const action = schedulesMatch[3] ?? (scheduleId ? "read" : request.method === "POST" ? "create" : "list");
      const scheduleAction = action === "read" ? "list" : action;
      if (scheduleAction === "list" || scheduleAction === "create" || scheduleAction === "draft"
        || scheduleAction === "publish" || scheduleAction === "cancel") {
        return await handleOwnerScheduleRoute({
          request, db: env.NEXTAP_DB, identity, pageId, action: scheduleAction,
          ...(scheduleId ? { scheduleId } : {}),
        });
      }
    }
    const catalogMatch = route.match(/^\/owner\/pages\/([^/]+)\/catalog$/);
    if (catalogMatch) {
      const pageId = decodeURIComponent(catalogMatch[1]);
      const action = request.method === "GET" ? "read" : request.method === "PUT" ? "save" : "";
      if (action) {
        const catalogResponse = await handleOwnerCatalogRoute({ request, db: env.NEXTAP_DB, identity, pageId, action });
        if (catalogResponse) return catalogResponse;
      }
    }
    const analyticsMatch = route.match(/^\/owner\/pages\/([^/]+)\/analytics$/);
    if (analyticsMatch && request.method === "GET") {
      const month = url.searchParams.get("month") ?? new Date().toISOString().slice(0, 7);
      const result = await readOwnerAnalytics({
        db: env.NEXTAP_DB,
        identity,
        pageId: decodeURIComponent(analyticsMatch[1]),
        businessId: url.searchParams.get("businessId") ?? "",
        month,
      });
      return json(result.body, result.status);
    }
    const pageMatch = route.match(/^\/owner\/pages\/([^/]+)(?:\/(draft|preview|media|publish))?$/);
    if (pageMatch) {
      const pageId = decodeURIComponent(pageMatch[1]);
      const action = pageMatch[2] ?? "read";
      if (action === "read" && request.method === "GET") return await readPage(env.NEXTAP_DB, identity, pageId, url.searchParams.get("businessId"), false);
      if (action === "preview" && request.method === "GET") return await readPage(env.NEXTAP_DB, identity, pageId, url.searchParams.get("businessId"), true);
      if (action === "draft" && request.method === "PUT") return await saveDraft(request, env.NEXTAP_DB, identity, pageId);
      if (action === "media" && request.method === "POST") return await uploadMedia(request, env, identity, pageId);
      if (action === "publish" && request.method === "POST") {
        const body = await request.json().catch(() => null) as Record<string, unknown> | null;
        if (!body || typeof body.businessId !== "string" || !isRevisionSet(body.expectedRevisions)) {
          return json({ error: "invalid_request" }, 400);
        }
        const auth = await authorizeOwnerPageOperation({
          db: env.NEXTAP_DB, identity, businessId: body.businessId, pageId,
          requiredCapabilities: ["page:publish"], operation: "mutation", expectedRevisions: body.expectedRevisions,
        });
        if (!auth.ok) return authorizationError(auth.code);
        if (!pagesPromotion) return json({ error: "promotion_unavailable", recoverable: true }, 503);
        return await publishOwnerPage(request, env, identity, pageId, body.businessId, body.expectedRevisions, pagesPromotion);
      }
    }
    const grantsMatch = route.match(/^\/owner\/staff\/([^/]+)\/grants$/);
    if (grantsMatch && request.method === "PATCH") {
      return await updateStaffGrants(request, env.NEXTAP_DB, identity, decodeURIComponent(grantsMatch[1]));
    }
    if (route === "/owner/invitations" && request.method === "GET") {
      const businessId = url.searchParams.get("businessId") ?? "";
      return await listInvitations(env.NEXTAP_DB, identity, businessId);
    }
    const invitationMatch = route.match(/^\/owner\/invitations\/([^/]+)(?:\/(resend))?$/);
    if (invitationMatch) {
      if (invitationMatch[2] === "resend" && request.method === "POST") {
        return await resendInvitation(request, env, identity, decodeURIComponent(invitationMatch[1]));
      }
      if (!invitationMatch[2] && request.method === "DELETE") {
        return await cancelInvitation(request, env.NEXTAP_DB, identity, decodeURIComponent(invitationMatch[1]));
      }
    }
    return json({ error: "not_found" }, 404);
  } catch {
    return json({ error: "storage_unavailable" }, 503);
  }
}

type OwnerOperationReceipt = {
  operationId: string;
  entityId: string;
  resultJson: string;
};

async function publishOwnerPage(
  request: Request,
  env: OwnerServiceEnvironment,
  identity: OwnerAccessIdentity,
  pageId: string,
  businessId: string,
  expectedRevisions: OwnerExpectedRevisions,
  pagesPromotion: PagesPromotionProvider,
): Promise<Response> {
  const idempotencyKey = request.headers.get("idempotency-key") ?? "";
  if (!idempotencyKey || idempotencyKey.length > 160) return json({ error: "idempotency_key_required" }, 400);
  if (!pagesPromotion.isProductionConfigured()) return json({ error: "promotion_unavailable", recoverable: true }, 503);
  const candidate = await createOwnerPublicationCandidate({
    db: env.NEXTAP_DB,
    identity,
    businessId,
    pageId,
    expectedRevisions,
    idempotencyKey,
    catalogStaging: {
      privateBucket: env.NEXTAP_PRIVATE_MEDIA,
      transformer: env.NEXTAP_IMAGES ? createWorkerImageTransformer(env.NEXTAP_IMAGES) : undefined,
      mediaBaseUrl: env.NEXTAP_PUBLIC_MEDIA_BASE_URL,
    },
  });
  if (!candidate.ok) return candidateError(candidate.code);
  return await advanceOwnerPublication(env, identity, candidate.operationId, pagesPromotion);
}

async function ownerPublicationStatus(
  env: OwnerServiceEnvironment,
  identity: OwnerAccessIdentity,
  operationId: string,
  pagesPromotion?: PagesPromotionProvider,
): Promise<Response> {
  if (!pagesPromotion) return json({ error: "promotion_unavailable", recoverable: true }, 503);
  const receipt = await loadOwnerOperationReceipt(env.NEXTAP_DB, identity.subject, operationId);
  if (!receipt) return json({ error: "not_found" }, 404);
  const stored = parseOwnerOperationResult(receipt.resultJson);
  if (!stored) return json({ error: "storage_unavailable" }, 503);
  const intent = await env.NEXTAP_DB.prepare(`SELECT oi.business_id AS businessId,oi.page_id AS pageId,
      oi.draft_revision AS draftRevision,oi.grant_revision AS grantRevision,
      oi.assignment_revision AS assignmentRevision,c.page_revision AS pageRevision
    FROM owner_publication_intents oi JOIN publication_candidates c ON c.id=oi.candidate_id
    WHERE oi.operation_id=? AND oi.created_by_subject=?`)
    .bind(operationId, identity.subject).first<{ businessId: string; pageId: string; draftRevision: number; grantRevision: number; assignmentRevision: number; pageRevision: number }>();
  if (!intent) return json({ error: "not_found" }, 404);
  if (stored.status === "delivered") {
    const authorization = await authorizeOwnerPageOperation({
      db: env.NEXTAP_DB,
      identity,
      businessId: intent.businessId,
      pageId: intent.pageId,
      requiredCapabilities: ["page:publish"],
      operation: "read",
    });
    if (!authorization.ok) return authorizationError(authorization.code);
    return json({ ok: true, candidateId: stored.candidateId, operationId, status: "delivered", publicationId: stored.publicationId });
  }
  if (stored.status === "compensation_pending" || stored.status === "production_pending") {
    return advanceOwnerPublication(env, identity, operationId, pagesPromotion);
  }
  const authorization = await authorizeOwnerPageOperation({
    db: env.NEXTAP_DB,
    identity,
    businessId: intent.businessId,
    pageId: intent.pageId,
    requiredCapabilities: ["page:publish"],
    operation: "mutation",
    expectedRevisions: { draft: intent.draftRevision, page: intent.pageRevision, grant: intent.grantRevision, assignment: intent.assignmentRevision },
  });
  if (!authorization.ok) return authorizationError(authorization.code);
  return advanceOwnerPublication(env, identity, operationId, pagesPromotion);
}

async function advanceOwnerPublication(
  env: OwnerServiceEnvironment,
  identity: OwnerAccessIdentity,
  operationId: string,
  pagesPromotion: PagesPromotionProvider,
): Promise<Response> {
  const receipt = await loadOwnerOperationReceipt(env.NEXTAP_DB, identity.subject, operationId);
  if (!receipt) return json({ error: "not_found" }, 404);
  const stored = parseOwnerOperationResult(receipt.resultJson);
  if (!stored) return json({ error: "storage_unavailable" }, 503);
  let operationState = stored;
  if (stored.status === "delivered" && stored.publicationId) {
    return json({ ok: true, candidateId: stored.candidateId, operationId, status: "delivered", publicationId: stored.publicationId });
  }
  if (stored.status === "failed") return json({ error: "publication_failed", recoverable: true }, 503);
  if (stored.status === "compensation_pending") return advanceOwnerCompensation(env, identity, receipt, stored, pagesPromotion);
  const intent = await env.NEXTAP_DB.prepare(`SELECT oi.business_id AS businessId,oi.page_id AS pageId,
      oi.grant_revision AS grantRevision,oi.assignment_revision AS assignmentRevision,
      oi.draft_revision AS draftRevision,c.page_revision AS pageRevision
    FROM owner_publication_intents oi JOIN publication_candidates c ON c.id=oi.candidate_id
    WHERE oi.operation_id=? AND oi.candidate_id=? AND oi.created_by_subject=?`)
    .bind(operationId, receipt.entityId, identity.subject)
    .first<{ businessId: string; pageId: string; grantRevision: number; assignmentRevision: number; draftRevision: number; pageRevision: number }>();
  if (!intent) return json({ error: "not_found" }, 404);
  const leaseOwner = identity.subject;
  const leaseNow = new Date().toISOString();
  const lease = await acquirePagesTargetLease(env.NEXTAP_DB, {
    operationId,
    leaseOwner,
    now: leaseNow,
    leaseExpiresAt: leaseExpiresAt(leaseNow),
  });
  if (lease.status === "busy") {
    operationState = { ...stored, pendingReason: "pages_target_busy" };
    await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, operationState);
    return json({ ok: true, candidateId: receipt.entityId, operationId, status: "in_progress", promotionId: stored.promotionId ?? receipt.entityId,
      ...(stored.routeDiagnostic ? { routeDiagnostic: stored.routeDiagnostic } : {}),
      pendingReason: operationState.pendingReason }, 202);
  }
  if (lease.status !== "acquired") return json({ error: "publication_failed", recoverable: true }, 503);
  operationState = { ...operationState, leaseOwner, fencingGeneration: lease.fencingGeneration };
  await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, operationState);
  const assertLease = () => assertCurrentPagesLease(env.NEXTAP_DB, operationId, leaseOwner, lease.fencingGeneration);
  const renewLease = () => renewCurrentPagesLease(env.NEXTAP_DB, operationId, leaseOwner, lease.fencingGeneration);
  const publicationHooks = createPagesPublicationHooks({
    env,
    provider: pagesPromotion,
    operationId,
    leaseOwner,
    fencingGeneration: lease.fencingGeneration,
    assertLease,
    renewLease,
  });
  let operationTerminal = false;
  const result = await activatePublication({
    db: env.NEXTAP_DB,
    publicMedia: env.NEXTAP_PUBLIC_MEDIA,
    privateMedia: env.NEXTAP_PRIVATE_MEDIA,
    actorSubject: identity.subject,
    idempotencyKey: operationId,
    transformer: env.NEXTAP_IMAGES ? createWorkerImageTransformer(env.NEXTAP_IMAGES) : undefined,
    mediaBaseUrl: env.NEXTAP_PUBLIC_MEDIA_BASE_URL,
    webAnalyticsToken: env.CLOUDFLARE_WEB_ANALYTICS_TOKEN,
    ownerFence: {
      issuer: identity.issuer,
      subject: identity.subject,
      operationId,
      grantRevision: intent.grantRevision,
      draftRevision: intent.draftRevision,
      assignmentRevision: intent.assignmentRevision,
      leaseOwner,
      fencingGeneration: lease.fencingGeneration,
    },
    beforeCommit: async (activation) => {
      if (!await renewLease()) return { ok: false, code: "pages_lease_lost" };
      const attemptToken = crypto.randomUUID();
      const phaseClaim = await claimPagesTargetPhase(env.NEXTAP_DB, {
        operationId, leaseOwner, fencingGeneration: lease.fencingGeneration,
        phase: "preview", attemptToken, now: new Date().toISOString(),
        attemptExpiresAt: leaseExpiresAt(new Date().toISOString()),
      });
      if (phaseClaim.status === "in_progress") return { ok: true, pending: true, phase: "preview", promotionId: operationState.promotionId ?? receipt.entityId };
      if (phaseClaim.status !== "claimed") return { ok: false, code: "pages_lease_lost" };
      const renewProviderLease = createOwnerPhaseLeaseRenewer(env.NEXTAP_DB, {
        operationId,
        leaseOwner,
        fencingGeneration: lease.fencingGeneration,
        phase: "preview",
        attemptToken: phaseClaim.attemptToken,
      }, () => operationTerminal);
      try {
      const project = await publicationHooks.buildProject({ pageId: intent.pageId, candidateId: activation.candidate.id,
        pageRevision: activation.candidate.page_revision, publicationId: activation.publicationId,
        snapshot: activation.snapshot, html: activation.html, mediaReferences: activation.mediaReferences });
      if (!project) return { ok: false, code: "candidate_slug_missing" };
      const promotion = operationState.previewDeploymentId
        ? await publicationHooks.getStatus({ phase: "preview", operationId, leaseOwner, fencingGeneration: lease.fencingGeneration, promotionId: operationState.promotionId!, deploymentId: operationState.previewDeploymentId, expectedRoutes: project.expectedRoutes, verifiedRouteCount: operationState.previewVerifiedRouteCount, renewLease: renewProviderLease })
        : await publicationHooks.prepare({
          pageId: intent.pageId,
          candidateId: activation.candidate.id,
          pageRevision: activation.candidate.page_revision,
          publicationId: activation.publicationId,
          expectedCurrentPublicationId: activation.expectedCurrent.activePublication.publicationId,
          artifacts: project.artifacts,
          expectedRoutes: project.expectedRoutes,
          renewLease: renewProviderLease,
        });
      if (!await assertLease()) return { ok: false, code: "pages_lease_lost" };
      if (!await assertCurrentPhaseClaim(env.NEXTAP_DB, operationId, leaseOwner, lease.fencingGeneration, "preview", phaseClaim.attemptToken)) {
        return { ok: false, code: "pages_lease_lost" };
      }
      if (promotion.status === "failed") {
        operationTerminal = true;
        await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, { ...stored, status: "failed", promotionId: promotion.promotionId, ...(promotion.previewDeploymentId ? { previewDeploymentId: promotion.previewDeploymentId } : {}), ...(promotion.errorCode ? { failureCode: promotion.errorCode } : {}), ...(promotion.errorStatus ? { failureStatus: promotion.errorStatus } : {}) });
        return { ok: false, code: providerFailureCode(promotion.errorCode, promotion.errorStatus, "pages_preview_failed") };
      }
      const previewDeploymentId = promotion.previewDeploymentId ?? operationState.previewDeploymentId;
      const verifiedRouteCount = promotion.verifiedRouteCount ?? operationState.previewVerifiedRouteCount ?? 0;
      operationState = {
        ...operationState,
        status: promotion.status === "prepared" ? "production_pending" : "preview_pending",
        promotionId: promotion.promotionId,
        previousPublicationId: activation.expectedCurrent.activePublication.publicationId,
        ...(previewDeploymentId ? { previewDeploymentId } : {}),
        previewVerifiedRouteCount: verifiedRouteCount,
        pendingReason: promotion.pendingReason,
      };
      await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, operationState);
      if (promotion.status !== "prepared") return { ok: true, pending: true, phase: "preview", promotionId: promotion.promotionId, ...(previewDeploymentId ? { deploymentId: previewDeploymentId } : {}) };
      return { ok: true, promotionId: promotion.promotionId, ...(previewDeploymentId ? { deploymentId: previewDeploymentId } : {}) };
      } finally {
        await releasePagesTargetPhaseClaim(env.NEXTAP_DB, {
          operationId, leaseOwner, fencingGeneration: lease.fencingGeneration, phase: "preview", attemptToken,
        });
      }
    },
    afterCommit: async (activation) => {
      if (!await renewLease()) return { ok: false, code: "pages_lease_lost" };
      const attemptToken = crypto.randomUUID();
      const phaseClaim = await claimPagesTargetPhase(env.NEXTAP_DB, {
        operationId, leaseOwner, fencingGeneration: lease.fencingGeneration,
        phase: "production", attemptToken, now: new Date().toISOString(),
        attemptExpiresAt: leaseExpiresAt(new Date().toISOString()),
      });
      if (phaseClaim.status === "in_progress") {
        if (phaseClaim.reason) operationState = { ...operationState, failureCode: phaseClaim.reason, failurePhase: "production" };
        return { ok: true, pending: true, promotionId: operationState.promotionId ?? receipt.entityId,
        ...(operationState.routeDiagnostic ? { routeDiagnostic: operationState.routeDiagnostic } : {}),
        ...(operationState.pendingReason ? { pendingReason: operationState.pendingReason } : {}) };
      }
      if (phaseClaim.status !== "claimed") {
        operationState = { ...operationState, failureCode: phaseClaim.reason, failurePhase: "production" };
        return { ok: false, code: "pages_lease_lost" };
      }
      const renewProviderLease = createOwnerPhaseLeaseRenewer(env.NEXTAP_DB, {
        operationId,
        leaseOwner,
        fencingGeneration: lease.fencingGeneration,
        phase: "production",
        attemptToken: phaseClaim.attemptToken,
      }, () => operationTerminal);
      try {
      const project = await publicationHooks.buildProject({ pageId: intent.pageId, candidateId: activation.candidate.id,
        pageRevision: activation.candidate.page_revision, publicationId: activation.publicationId,
        snapshot: activation.snapshot, html: activation.html, mediaReferences: activation.mediaReferences });
      if (!project || !operationState.previewDeploymentId) return { ok: false, code: "verified_preview_missing" };
      const promotion = operationState.productionDeploymentId
        ? await publicationHooks.getStatus({ phase: "production", operationId, leaseOwner, fencingGeneration: lease.fencingGeneration, promotionId: operationState.promotionId!, deploymentId: operationState.productionDeploymentId, expectedRoutes: project.expectedRoutes, verifiedRouteCount: operationState.productionVerifiedRouteCount, renewLease: renewProviderLease })
        : await publicationHooks.promoteProduction({
          pageId: intent.pageId,
          candidateId: activation.candidate.id,
          pageRevision: activation.candidate.page_revision,
          publicationId: activation.publicationId,
          expectedCurrentPublicationId: operationState.previousPublicationId ?? null,
          artifacts: project.artifacts,
          expectedRoutes: project.expectedRoutes,
          previewDeploymentId: operationState.previewDeploymentId,
          verifiedRouteCount: operationState.previewVerifiedRouteCount ?? 0,
          renewLease: renewProviderLease,
        });
      if (!await assertLease()) return { ok: false, code: "pages_lease_lost" };
      if (!await assertCurrentPhaseClaim(env.NEXTAP_DB, operationId, leaseOwner, lease.fencingGeneration, "production", phaseClaim.attemptToken)) {
        return { ok: false, code: "pages_lease_lost" };
      }
      if (promotion.status === "failed") {
        if (!activation.html) {
          const pendingReason = promotion.routeDiagnostic
            ? "production_route_mismatch"
            : activePublicationFailureReason({ code: promotion.errorCode ?? "promotion_unavailable" });
          operationState = { ...operationState, status: "production_pending", promotionId: promotion.promotionId,
            ...(promotion.deploymentId ? { productionDeploymentId: promotion.deploymentId } : {}),
            productionVerifiedRouteCount: promotion.verifiedRouteCount ?? operationState.productionVerifiedRouteCount ?? 0,
            routeDiagnostic: promotion.routeDiagnostic,
            pendingReason,
            ...providerFailureDetails(promotion.errorCode, promotion.errorStatus) };
          await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, operationState);
          return { ok: true, pending: true, promotionId: promotion.promotionId,
            ...(promotion.routeDiagnostic ? { routeDiagnostic: promotion.routeDiagnostic } : {}), pendingReason };
        }
        const reverted = await rollbackOwnerActivation(env.NEXTAP_DB, identity.subject, intent, activation.publicationId, activation.expectedCurrent.activePublication.publicationId);
        if (!reverted) return { ok: false, code: "activation_compensation_conflict" };
        operationState = { ...operationState, status: "compensation_pending", promotionId: promotion.promotionId,
          ...(promotion.deploymentId ? { productionDeploymentId: promotion.deploymentId } : {}),
          previousPublicationId: activation.expectedCurrent.activePublication.publicationId,
          compensationCode: providerFailureCode(promotion.errorCode, promotion.errorStatus, "pages_production_failed"),
          routeDiagnostic: undefined };
        await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, operationState);
        await advanceOwnerCompensation(env, identity, receipt, operationState, pagesPromotion);
        return { ok: true, pending: true, promotionId: operationState.compensationPromotionId ?? promotion.promotionId };
      }
      if (promotion.status !== "delivered") {
        operationState = { ...operationState, status: "production_pending", promotionId: promotion.promotionId,
          ...(promotion.deploymentId ? { productionDeploymentId: promotion.deploymentId } : {}),
          productionVerifiedRouteCount: promotion.verifiedRouteCount ?? 0,
          routeDiagnostic: promotion.routeDiagnostic,
          pendingReason: promotion.pendingReason ?? (promotion.routeDiagnostic ? undefined : "production_verification_pending") };
        await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, operationState);
        return { ok: true, pending: true, promotionId: promotion.promotionId, ...(promotion.deploymentId ? { deploymentId: promotion.deploymentId } : {}),
          ...(promotion.routeDiagnostic ? { routeDiagnostic: promotion.routeDiagnostic } : {}),
          ...(operationState.pendingReason ? { pendingReason: operationState.pendingReason } : {}) };
      }
      operationState = { ...operationState, productionVerifiedRouteCount: promotion.verifiedRouteCount ?? project.expectedRoutes.length,
        routeDiagnostic: undefined, pendingReason: undefined };
      return { ok: true, promotionId: promotion.promotionId, ...(promotion.deploymentId ? { deploymentId: promotion.deploymentId } : {}) };
      } finally {
        await releasePagesTargetPhaseClaim(env.NEXTAP_DB, {
          operationId, leaseOwner, fencingGeneration: lease.fencingGeneration, phase: "production", attemptToken,
        });
      }
    },
  }, receipt.entityId);
  if (result.ok && "pending" in result) {
    await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, operationState);
    return json({ ok: true, candidateId: receipt.entityId, operationId, status: "in_progress", promotionId: result.promotionId,
      ...(result.routeDiagnostic ? { routeDiagnostic: result.routeDiagnostic } : {}),
      ...(result.pendingReason ? { pendingReason: result.pendingReason } : {}) }, 202);
  }
  if (!result.ok) {
    if (result.error.code === "artifact_upload_failed" && result.error.reason === "pages_lease_lost") {
      await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, operationState);
      return json({ ok: true, candidateId: receipt.entityId, operationId, status: "in_progress",
        promotionId: operationState.promotionId ?? receipt.entityId, pendingReason: "pages_lease_lost" }, 202);
    }
    const active = await env.NEXTAP_DB.prepare("SELECT published_publication_id AS publicationId FROM business_pages WHERE id=? AND business_id=?")
      .bind(intent.pageId, intent.businessId).first<{ publicationId: string | null }>();
    if (active?.publicationId === `pub_${receipt.entityId}`) {
      const pendingReason = activePublicationFailureReason(result.error);
      const failureDetails = publicationFailureDetails(result.error);
      operationState = { ...operationState, status: "production_pending", pendingReason,
        ...(failureDetails.failureCode && !operationState.failureCode
          ? { failureCode: failureDetails.failureCode, failurePhase: "production" as const }
          : {}),
        ...(result.error.code === "artifact_upload_failed"
          ? providerFailureDetails(result.error.providerErrorCode, result.error.providerErrorStatus)
          : {}) };
      if (await assertLease()) await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, operationState);
      console.warn("owner_publication_reconciliation_pending", {
        operationId,
        candidateId: receipt.entityId,
        publicationErrorCode: result.error.code,
        ...(failureDetails.failureCode ? { publicationFailureReason: failureDetails.failureCode } : {}),
        pendingReason,
      });
      return json({ ok: true, candidateId: receipt.entityId, operationId, status: "in_progress", promotionId: operationState.promotionId,
        ...(operationState.routeDiagnostic ? { routeDiagnostic: operationState.routeDiagnostic } : {}),
        pendingReason }, 202);
    }
    const failed = { ...stored, status: "failed" as const, routeDiagnostic: undefined, ...publicationFailureDetails(result.error) };
    operationTerminal = true;
    await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, failed);
    await releaseTargetLease(env.NEXTAP_DB, operationId, leaseOwner, lease.fencingGeneration, "failed");
    const failure = publicationFailureDetails(result.error);
    if (failure.failureCode) console.warn("owner_publication_provider_failed", {
      operationId,
      candidateId: receipt.entityId,
      providerErrorCode: failure.failureCode,
      ...(failure.failureStatus ? { providerStatus: failure.failureStatus } : {}),
    });
    return json({ error: result.error.code === "publication_conflict" ? "revision_conflict" : "publication_failed", recoverable: true, ...(failure.failureCode ? { providerError: { code: failure.failureCode, ...(failure.failureStatus ? { status: failure.failureStatus } : {}) } } : {}) },
      result.error.code === "publication_conflict" ? 409 : 503);
  }
  const delivered = { ...operationState, status: "delivered" as const, publicationId: result.publicationId, routeDiagnostic: undefined };
  operationTerminal = true;
  await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, delivered);
  await releaseTargetLease(env.NEXTAP_DB, operationId, leaseOwner, lease.fencingGeneration, "delivered");
  return json({ ok: true, candidateId: receipt.entityId, operationId, status: "delivered", publicationId: result.publicationId });
}

async function advanceOwnerCompensation(
  env: OwnerServiceEnvironment,
  identity: OwnerAccessIdentity,
  receipt: OwnerOperationReceipt,
  stored: OwnerOperationResult,
  pagesPromotion: PagesPromotionProvider,
): Promise<Response> {
  const leaseOwner = identity.subject;
  const leaseNow = new Date().toISOString();
  const lease = await acquirePagesTargetLease(env.NEXTAP_DB, {
    operationId: receipt.operationId,
    leaseOwner,
    now: leaseNow,
    leaseExpiresAt: leaseExpiresAt(leaseNow),
  });
  if (lease.status === "busy") {
    return json({ ok: true, candidateId: stored.candidateId, operationId: receipt.operationId, status: "in_progress", promotionId: stored.compensationPromotionId ?? stored.promotionId ?? stored.candidateId }, 202);
  }
  if (lease.status !== "acquired") return json({ error: "publication_failed", recoverable: true }, 503);
  const fencingGeneration = lease.fencingGeneration;
  const assertLease = () => assertCurrentPagesLease(env.NEXTAP_DB, receipt.operationId, leaseOwner, fencingGeneration);
  const pending = () => json({ ok: true, candidateId: stored.candidateId, operationId: receipt.operationId,
    status: "in_progress", promotionId: stored.compensationPromotionId ?? stored.promotionId ?? stored.candidateId }, 202);
  if (!await renewCurrentPagesLease(env.NEXTAP_DB, receipt.operationId, leaseOwner, fencingGeneration)) return pending();
  const project = await buildCurrentPagesProject(env);
  const intent = await env.NEXTAP_DB.prepare(`SELECT business_id AS businessId,page_id AS pageId
    FROM owner_publication_intents WHERE operation_id=? AND created_by_subject=?`)
    .bind(receipt.operationId, identity.subject).first<{ businessId: string; pageId: string }>();
  if (!intent || !project || !await assertLease()) return pending();
  const restoreCandidateId = `restore-${stored.candidateId}`;
  const restorePublicationId = stored.previousPublicationId ?? `inactive-${intent.pageId}`;
  const input = {
    operationId: receipt.operationId,
    leaseOwner,
    fencingGeneration,
    pageId: intent.pageId,
    candidateId: restoreCandidateId,
    publicationId: restorePublicationId,
    expectedCurrentPublicationId: `pub_${stored.candidateId}`,
    artifacts: project.artifacts,
    expectedRoutes: project.expectedRoutes,
  };
  const previewToken = crypto.randomUUID();
  const previewClaim = await claimPagesTargetPhase(env.NEXTAP_DB, {
    operationId: receipt.operationId, leaseOwner, fencingGeneration, phase: "compensation",
    attemptToken: previewToken, now: new Date().toISOString(), attemptExpiresAt: leaseExpiresAt(new Date().toISOString()),
  });
  if (previewClaim.status !== "claimed") return pending();
  const renewCompensation = createOwnerPhaseLeaseRenewer(env.NEXTAP_DB, {
    operationId: receipt.operationId, leaseOwner, fencingGeneration, phase: "compensation", attemptToken: previewClaim.attemptToken,
  }, () => false);
  let preview: Awaited<ReturnType<PagesPromotionProvider["prepare"]>>;
  try {
    preview = stored.compensationPreviewDeploymentId
      ? await pagesPromotion.getStatus({ phase: "preview", operationId: receipt.operationId, leaseOwner, fencingGeneration,
        promotionId: stored.compensationPromotionId!, deploymentId: stored.compensationPreviewDeploymentId,
        expectedRoutes: project.expectedRoutes, verifiedRouteCount: stored.compensationPreviewVerifiedRouteCount, renewLease: renewCompensation })
      : await pagesPromotion.prepare({ ...input, renewLease: renewCompensation });
    if (!await assertLease() || !await assertCurrentPhaseClaim(env.NEXTAP_DB, receipt.operationId, leaseOwner, fencingGeneration,
      "compensation", previewClaim.attemptToken)) return pending();
    if (preview.status === "failed") {
      await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, {
        ...stored, status: "compensation_pending", compensationError: preview.errorCode ?? "pages_restore_preview_failed",
      });
    } else {
      const previewDeploymentId = preview.previewDeploymentId ?? stored.compensationPreviewDeploymentId;
      const operationState: OwnerOperationResult = {
        ...stored,
        status: "compensation_pending",
        compensationPromotionId: preview.promotionId,
        ...(previewDeploymentId ? { compensationPreviewDeploymentId: previewDeploymentId } : {}),
        compensationPreviewVerifiedRouteCount: preview.verifiedRouteCount ?? stored.compensationPreviewVerifiedRouteCount ?? 0,
      };
      await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, operationState);
    }
  } finally {
    await releasePagesTargetPhaseClaim(env.NEXTAP_DB, {
      operationId: receipt.operationId, leaseOwner, fencingGeneration, phase: "compensation", attemptToken: previewToken,
    });
  }
  if (preview.status === "failed") return pending();
  const previewDeploymentId = preview.previewDeploymentId ?? stored.compensationPreviewDeploymentId;
  const compensationPromotionId = preview.promotionId;
  const previewCount = preview.verifiedRouteCount ?? stored.compensationPreviewVerifiedRouteCount ?? 0;
  let operationState: OwnerOperationResult = {
    ...stored,
    status: "compensation_pending",
    compensationPromotionId,
    ...(previewDeploymentId ? { compensationPreviewDeploymentId: previewDeploymentId } : {}),
    compensationPreviewVerifiedRouteCount: previewCount,
  };
  if (preview.status !== "prepared" || !previewDeploymentId) {
    return pending();
  }
  const productionToken = crypto.randomUUID();
  const productionClaim = await claimPagesTargetPhase(env.NEXTAP_DB, {
    operationId: receipt.operationId, leaseOwner, fencingGeneration, phase: "compensation",
    attemptToken: productionToken, now: new Date().toISOString(), attemptExpiresAt: leaseExpiresAt(new Date().toISOString()),
  });
  if (productionClaim.status !== "claimed") return pending();
  const renewProduction = createOwnerPhaseLeaseRenewer(env.NEXTAP_DB, {
    operationId: receipt.operationId, leaseOwner, fencingGeneration, phase: "compensation", attemptToken: productionClaim.attemptToken,
  }, () => false);
  let production: Awaited<ReturnType<PagesPromotionProvider["promoteProduction"]>>;
  try {
    production = stored.compensationProductionDeploymentId
      ? await pagesPromotion.getStatus({ phase: "production", operationId: receipt.operationId, leaseOwner, fencingGeneration,
        promotionId: compensationPromotionId, deploymentId: stored.compensationProductionDeploymentId,
        expectedRoutes: project.expectedRoutes, verifiedRouteCount: stored.compensationProductionVerifiedRouteCount, renewLease: renewProduction })
      : await pagesPromotion.promoteProduction({ ...input, previewDeploymentId, verifiedRouteCount: previewCount, renewLease: renewProduction });
    if (!await assertLease() || !await assertCurrentPhaseClaim(env.NEXTAP_DB, receipt.operationId, leaseOwner, fencingGeneration,
      "compensation", productionClaim.attemptToken)) return pending();
    if (production.status === "delivered") {
      await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, { ...operationState, status: "failed" });
      await releaseTargetLease(env.NEXTAP_DB, receipt.operationId, leaseOwner, fencingGeneration, "failed");
    } else if (production.status === "failed") {
      await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, {
        ...operationState, status: "compensation_pending", compensationError: production.errorCode ?? "pages_restore_failed",
      });
    } else {
      await saveOwnerOperationResult(env.NEXTAP_DB, identity.subject, receipt, {
        ...operationState,
        status: "compensation_pending",
        ...(production.deploymentId ? { compensationProductionDeploymentId: production.deploymentId } : {}),
        compensationProductionVerifiedRouteCount: production.verifiedRouteCount ?? 0,
      });
    }
  } finally {
    await releasePagesTargetPhaseClaim(env.NEXTAP_DB, {
      operationId: receipt.operationId, leaseOwner, fencingGeneration, phase: "compensation", attemptToken: productionToken,
    });
  }
  if (production.status === "delivered") {
    return json({ error: "publication_failed", recoverable: true }, 503);
  }
  return pending();
}

async function buildCurrentPagesProject(env: OwnerServiceEnvironment): Promise<PagesProjectSnapshot | null> {
  const active = await buildAllBusinessPagesExport({
    db: env.NEXTAP_DB,
    publicMedia: env.NEXTAP_PUBLIC_MEDIA,
    mediaBaseUrl: env.NEXTAP_PUBLIC_MEDIA_BASE_URL,
    webAnalyticsToken: env.CLOUDFLARE_WEB_ANALYTICS_TOKEN,
  });
  return buildPagesProjectSnapshot(active.publications, active.recoveryHtml);
}

async function loadOwnerOperationReceipt(db: D1Database, actorSubject: string, operationId: string): Promise<OwnerOperationReceipt | null> {
  return db.prepare(`SELECT operation_id AS operationId,entity_id AS entityId,result_json AS resultJson
    FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.create_publication_candidate' AND operation_id=?`)
    .bind(actorSubject, operationId).first<OwnerOperationReceipt>();
}

async function saveOwnerOperationResult(
  db: D1Database,
  actorSubject: string,
  receipt: OwnerOperationReceipt,
  result: OwnerOperationResult,
): Promise<void> {
  await db.prepare(`UPDATE owner_operation_receipts SET result_json=?
    WHERE actor_subject=? AND operation='owner.create_publication_candidate' AND operation_id=? AND entity_id=?`)
    .bind(JSON.stringify(result), actorSubject, receipt.operationId, receipt.entityId).run();
}

function leaseExpiresAt(now: string): string {
  return new Date(Date.parse(now) + PAGES_LEASE_TTL_MS).toISOString();
}

async function assertCurrentPagesLease(
  db: D1Database,
  operationId: string,
  leaseOwner: string,
  fencingGeneration: number,
): Promise<boolean> {
  return assertPagesTargetLease(db, { operationId, leaseOwner, fencingGeneration, now: new Date().toISOString() });
}

async function assertCurrentPhaseClaim(
  db: D1Database,
  operationId: string,
  leaseOwner: string,
  fencingGeneration: number,
  phase: "preview" | "production" | "compensation",
  attemptToken: string,
): Promise<boolean> {
  return assertPagesTargetPhaseClaim(db, {
    operationId,
    leaseOwner,
    fencingGeneration,
    phase,
    attemptToken,
    now: new Date().toISOString(),
  });
}

async function renewCurrentPagesLease(
  db: D1Database,
  operationId: string,
  leaseOwner: string,
  fencingGeneration: number,
): Promise<boolean> {
  const now = new Date().toISOString();
  return renewPagesTargetLease(db, {
    operationId,
    leaseOwner,
    fencingGeneration,
    now,
    leaseExpiresAt: leaseExpiresAt(now),
  });
}

function createOwnerPhaseLeaseRenewer(
  db: D1Database,
  identity: {
    operationId: string;
    leaseOwner: string;
    fencingGeneration: number;
    phase: "preview" | "production" | "compensation";
    attemptToken: string;
  },
  isTerminal: () => boolean,
): () => Promise<boolean> {
  return async () => {
    if (isTerminal()) return false;
    const now = new Date().toISOString();
    const leaseRenewed = await renewPagesTargetLease(db, {
      operationId: identity.operationId,
      leaseOwner: identity.leaseOwner,
      fencingGeneration: identity.fencingGeneration,
      now,
      leaseExpiresAt: leaseExpiresAt(now),
    });
    if (!leaseRenewed || isTerminal()) return false;
    return renewPagesTargetPhaseClaim(db, {
      ...identity,
      now,
      attemptExpiresAt: leaseExpiresAt(now),
    });
  };
}

async function releaseTargetLease(
  db: D1Database,
  operationId: string,
  leaseOwner: string,
  fencingGeneration: number,
  terminalStatus: "delivered" | "failed" | "reconciled",
): Promise<void> {
  await releaseTerminalPagesTargetLease(db, {
    operationId,
    leaseOwner,
    fencingGeneration,
    terminalStatus,
    now: new Date().toISOString(),
  });
}

type OwnerOperationResult = {
  candidateId: string;
  operationId: string;
  businessRevision: number;
  pageRevision: number;
  status: "candidate_ready" | "preview_pending" | "production_pending" | "compensation_pending" | "failed" | "delivered";
  promotionId?: string;
  previewDeploymentId?: string;
  productionDeploymentId?: string;
  previewVerifiedRouteCount?: number;
  productionVerifiedRouteCount?: number;
  routeDiagnostic?: RouteDiagnostic;
  pendingReason?: PagesPendingReason;
  publicationId?: string;
  previousPublicationId?: string | null;
  compensationPromotionId?: string;
  compensationPreviewDeploymentId?: string;
  compensationProductionDeploymentId?: string;
  compensationPreviewVerifiedRouteCount?: number;
  compensationProductionVerifiedRouteCount?: number;
  compensationCode?: string;
  compensationError?: string;
  failureCode?: string;
  failureStatus?: number;
  failurePhase?: "production";
  leaseOwner?: string;
  fencingGeneration?: number;
};

function providerFailureCode(code: string | undefined, status: number | undefined, fallback: string): string {
  const safeCode = code && /^[a-z0-9_]{1,100}$/.test(code) ? code : fallback;
  return Number.isInteger(status) && status! >= 100 && status! <= 599 ? `${safeCode}_${status}` : safeCode;
}

function providerFailureDetails(code: string | undefined, status: number | undefined): Pick<OwnerOperationResult, "failureCode" | "failureStatus" | "failurePhase"> {
  const failureCode = code && /^[a-z0-9_]{1,100}$/.test(code) ? code : undefined;
  const failureStatus = Number.isInteger(status) && status! >= 100 && status! <= 599 ? status : undefined;
  return failureCode || failureStatus
    ? { ...(failureCode ? { failureCode } : {}), ...(failureStatus ? { failureStatus } : {}), failurePhase: "production" }
    : {};
}

function publicationFailureDetails(error: { code: string; reason?: string }): { failureCode?: string; failureStatus?: number } {
  const reason = typeof error.reason === "string" && /^[a-z0-9_]{1,120}$/.test(error.reason) ? error.reason : undefined;
  const match = reason?.match(/^(.*)_([1-5][0-9]{2})$/);
  return match ? { failureCode: match[1], failureStatus: Number(match[2]) } : reason ? { failureCode: reason } : {};
}

function activePublicationFailureReason(error: { code: string; reason?: string }): PagesPendingReason {
  if (error.code === "artifact_upload_failed" && error.reason === "verified_preview_missing") return "verified_preview_missing";
  if (error.code === "artifact_upload_failed" && error.reason === "pages_lease_lost") return "pages_lease_lost";
  return "production_verification_unavailable";
}

function parseOwnerOperationResult(source: string): OwnerOperationResult | null {
  try {
    const result: unknown = JSON.parse(source);
    if (!result || typeof result !== "object" || Array.isArray(result)) return null;
    const value = result as Record<string, unknown>;
    if (typeof value.candidateId !== "string" || typeof value.operationId !== "string"
      || !Number.isSafeInteger(value.businessRevision) || !Number.isSafeInteger(value.pageRevision)
      || !["candidate_ready", "preview_pending", "production_pending", "compensation_pending", "failed", "delivered"].includes(String(value.status))) return null;
    const routeDiagnostic = value.routeDiagnostic === undefined ? null : parseRouteDiagnostic(value.routeDiagnostic);
    if (value.routeDiagnostic !== undefined && (value.status !== "production_pending" || !routeDiagnostic)) return null;
    const pendingReason = value.pendingReason === undefined ? null : parsePagesPendingReason(value.pendingReason);
    if (value.pendingReason !== undefined && (!pendingReason
      || !["candidate_ready", "preview_pending", "production_pending"].includes(String(value.status)))) return null;
    const allowedFields = [
      "promotionId", "previewDeploymentId", "productionDeploymentId", "previewVerifiedRouteCount",
      "productionVerifiedRouteCount", "publicationId", "previousPublicationId", "compensationPromotionId",
      "compensationPreviewDeploymentId", "compensationProductionDeploymentId", "compensationPreviewVerifiedRouteCount",
      "compensationProductionVerifiedRouteCount", "compensationCode", "compensationError", "leaseOwner", "fencingGeneration",
    ] as const;
    const operation: Record<string, unknown> = {
      candidateId: value.candidateId,
      operationId: value.operationId,
      businessRevision: value.businessRevision,
      pageRevision: value.pageRevision,
      status: value.status,
      ...Object.fromEntries(allowedFields.flatMap((field) => value[field] === undefined ? [] : [[field, value[field]]])),
      ...(routeDiagnostic ? { routeDiagnostic } : {}),
      ...(pendingReason ? { pendingReason } : {}),
    };
    if (typeof value.failureCode === "string" && /^[a-z0-9_]{1,100}$/.test(value.failureCode)) {
      operation.failureCode = value.failureCode;
    }
    if (Number.isInteger(value.failureStatus) && Number(value.failureStatus) >= 100 && Number(value.failureStatus) <= 599) {
      operation.failureStatus = value.failureStatus;
    }
    if (value.failurePhase === "production") operation.failurePhase = value.failurePhase;
    return operation as OwnerOperationResult;
  } catch {
    return null;
  }
}

function parsePagesPendingReason(value: unknown): PagesPendingReason | null {
  return value === "deployment_lookup_incomplete" || value === "deployment_stage_pending"
    || value === "production_verification_pending" || value === "production_verification_unavailable"
    || value === "production_route_mismatch"
    || value === "verified_preview_missing" || value === "pages_lease_lost" || value === "pages_target_busy" ? value : null;
}

function parseRouteDiagnostic(value: unknown): RouteDiagnostic | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const diagnostic = value as Record<string, unknown>;
  const codes = ["route_verification_unavailable", "route_not_yet_visible", "route_content_type_mismatch",
    "route_cache_control_mismatch", "route_body_hash_not_yet_visible"];
  if (!codes.includes(String(diagnostic.code)) || !Number.isSafeInteger(diagnostic.routeIndex)
      || Number(diagnostic.routeIndex) < 0 || Number(diagnostic.routeIndex) > 9_999
      || (diagnostic.status !== undefined && (!Number.isInteger(diagnostic.status) || Number(diagnostic.status) < 100 || Number(diagnostic.status) > 599))
      || (diagnostic.contentType !== undefined && (typeof diagnostic.contentType !== "string"
        || diagnostic.contentType !== normalizeDiagnosticContentType(diagnostic.contentType)))) return null;
  return {
    code: diagnostic.code as RouteDiagnostic["code"],
    routeIndex: diagnostic.routeIndex as number,
    ...(diagnostic.status !== undefined ? { status: diagnostic.status as number } : {}),
    ...(diagnostic.contentType !== undefined ? { contentType: diagnostic.contentType as string } : {}),
  };
}

async function rollbackOwnerActivation(
  db: D1Database,
  actorSubject: string,
  intent: { businessId: string; pageId: string },
  candidatePublicationId: string,
  previousPublicationId: string | null,
): Promise<boolean> {
  const now = new Date().toISOString();
  const pointerPredicate = previousPublicationId === null ? "published_publication_id IS NULL" : "published_publication_id=?";
  const pointerValues = previousPublicationId === null ? [] : [previousPublicationId];
  const batch = await db.batch([
    db.prepare(`UPDATE business_pages SET published_publication_id=?,is_active=?,updated_at=?
      WHERE id=? AND business_id=? AND published_publication_id=?`)
      .bind(previousPublicationId, previousPublicationId === null ? 0 : 1, now, intent.pageId, intent.businessId, candidatePublicationId),
    db.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'owner.publication_activation_reverted','business_page',?,?,? WHERE EXISTS (
        SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND ${pointerPredicate})`)
      .bind(crypto.randomUUID(), actorSubject, intent.pageId,
        JSON.stringify({ businessId: intent.businessId, candidatePublicationId, previousPublicationId }), now,
        intent.pageId, intent.businessId, ...pointerValues),
  ]);
  return batch[0]?.meta.changes === 1 && batch[1]?.meta.changes === 1;
}

function candidateError(code: string): Response {
  const status = code === "not_found" ? 404
    : code === "too_large" || code === "invalid_content" ? 422
      : code === "revision_conflict" || code === "idempotency_conflict" || code === "publication_in_progress" ? 409
        : code === "identity_inactive" || code === "membership_inactive" || code === "forbidden" ? 403
          : code === "service_disabled" || code === "storage_unavailable" ? 503 : 500;
  return json({ error: code, ...(code === "too_large" ? { recoverable: true } : {}) }, status);
}

async function listPages(db: D1Database, identity: OwnerAccessIdentity): Promise<Response> {
  const result = await db.prepare(`SELECT p.id AS pageId,p.business_id AS businessId,p.page_type AS pageType,
      p.branch_name AS name,p.published_publication_id AS publicationId
    FROM owner_identities i JOIN owner_memberships m ON m.identity_id=i.id AND m.active=1
    JOIN business_pages p ON p.business_id=m.business_id
    WHERE i.issuer=? AND i.subject=? AND i.active=1 ORDER BY p.business_id,p.page_type,p.branch_name`)
    .bind(identity.issuer, identity.subject).all<{ pageId: string; businessId: string; pageType: "main" | "branch"; name: string | null; publicationId: string | null }>();
  if (!result.success) return json({ error: "storage_unavailable" }, 503);
  const pages = [];
  for (const row of result.results ?? []) {
    const auth = await authorizeOwnerPageOperation({
      db, identity, businessId: row.businessId, pageId: row.pageId,
      requiredCapabilities: ["page:read"], operation: "read",
    });
    if (!auth.ok) continue;
    const projection = await loadOwnerPage(db, identity, row.businessId, row.pageId);
    if (!projection) continue;
    const revisions = ownerPageRevisions(projection.page);
    pages.push({
      businessId: row.businessId,
      pageId: row.pageId,
      pageType: row.pageType,
      name: row.pageType === "main" ? "Main page" : row.name,
      published: Boolean(row.publicationId),
      enabled: projection.page.enabled === 1,
      revisions,
      capabilities: auth.context.capabilities,
    });
  }
  return json({ pages });
}

async function readPage(db: D1Database, identity: OwnerAccessIdentity, pageId: string, requestedBusinessId: string | null, preview: boolean): Promise<Response> {
  if (!requestedBusinessId) return json({ error: "not_found" }, 404);
  const scope = await findPageScope(db, identity, pageId);
  if (!scope || scope.businessId !== requestedBusinessId) return json({ error: "not_found" }, 404);
  const auth = await authorizeOwnerPageOperation({
    db, identity, businessId: scope.businessId, pageId,
    requiredCapabilities: preview ? ["page:preview"] : [], operation: "read",
  });
  if (!auth.ok) return authorizationError(auth.code);
  const page = await loadOwnerPage(db, identity, scope.businessId, pageId);
  if (!page) return json({ error: "not_found" }, 404);
  return json(pageProjection(page, auth.context.capabilities, auth.context.assignments));
}

async function readPrivateMedia(
  env: OwnerServiceEnvironment,
  identity: OwnerAccessIdentity,
  assetId: string,
  businessId: string | null,
  pageId: string | null,
): Promise<Response> {
  if (!businessId || !pageId) return json({ error: "not_found" }, 404);
  const authorization = await authorizeOwnerPageOperation({
    db: env.NEXTAP_DB, identity, businessId, pageId,
    requiredCapabilities: ["page:preview"], operation: "read",
  });
  if (!authorization.ok) return authorizationError(authorization.code);
  const asset = await env.NEXTAP_DB.prepare(`SELECT object_key AS objectKey,content_type AS contentType,size_bytes AS sizeBytes
    FROM media_assets WHERE id=? AND business_id=? AND (owner_page_id=? OR owner_page_id IS NULL)`)
    .bind(assetId, businessId, pageId)
    .first<{ objectKey: string; contentType: string; sizeBytes: number }>();
  if (!asset || !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(asset.contentType)) {
    return json({ error: "not_found" }, 404);
  }
  const object = await env.NEXTAP_PRIVATE_MEDIA.get(asset.objectKey);
  if (!object || object.key !== asset.objectKey || object.size !== asset.sizeBytes) return json({ error: "not_found" }, 404);
  return new Response(object.body, {
    headers: {
      ...PRIVATE_HEADERS,
      "content-type": asset.contentType,
      "content-length": String(asset.sizeBytes),
      "content-security-policy": "default-src 'none'; sandbox",
      "x-frame-options": "DENY",
    },
  });
}

async function saveDraft(
  request: Request,
  db: D1Database,
  identity: OwnerAccessIdentity,
  pageId: string,
): Promise<Response> {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.businessId !== "string" || !isRevisionSet(body.expectedRevisions)
    || !body.patch || typeof body.patch !== "object" || Array.isArray(body.patch)) {
    return json({ error: "invalid_request" }, 400);
  }
  const idempotencyKey = request.headers.get("idempotency-key") ?? "";
  if (!idempotencyKey || idempotencyKey.length > 160) return json({ error: "idempotency_key_required" }, 400);
  const scope = body.businessId;
  const expected = body.expectedRevisions;
  const auth = await authorizeOwnerPageOperation({ db, identity, businessId: scope, pageId, requiredCapabilities: [], operation: "read" });
  if (!auth.ok) return authorizationError(auth.code);
  const currentPage = await loadOwnerPage(db, identity, scope, pageId);
  if (!currentPage) return json({ error: "not_found" }, 404);
  const patch = validateOwnerDraftPatch(body.patch, currentPage.sections, auth.context.capabilities, auth.context.assignments);
  if (!patch) return json({ error: "invalid_content" }, 422);
  const effectivePatch = mergeDraftPatch(currentPage.overlay, patch);
  const fingerprint = await sha256(JSON.stringify({ businessId: scope, pageId, expectedRevisions: expected, patch: effectivePatch }));
  const prior = await db.prepare(`SELECT request_fingerprint AS fingerprint,result_json AS result
    FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.save_draft' AND idempotency_key=?`)
    .bind(identity.subject, idempotencyKey).first<{ fingerprint: string; result: string }>();
  if (prior) {
    if (prior.fingerprint !== fingerprint) return json({ error: "idempotency_conflict" }, 409);
    const recorded = JSON.parse(prior.result) as { revisions: OwnerExpectedRevisions };
    return json({ ok: true, ...pageProjection(currentPage, auth.context.capabilities, auth.context.assignments), revisions: recorded.revisions });
  }
  if (!isWithinOwnerDraftLimits(effectivePatch)) return json({ error: "invalid_content" }, 422);
  const requiredCapabilities = new Set<OwnerPageCapability>();
  for (const sectionPatch of patch.sections ?? []) {
    const section = currentPage.sections.find((row) => row.id === sectionPatch.sectionId);
    const capability = section ? sectionEditCapability(section.kind) : undefined;
    if (capability) requiredCapabilities.add(capability);
  }
  if (patch.order) requiredCapabilities.add("page:reorder");
  const mutationAuth = await authorizeOwnerPageOperation({
    db, identity, businessId: scope, pageId, requiredCapabilities: [...requiredCapabilities],
    operation: "mutation", expectedRevisions: expected,
  });
  if (!mutationAuth.ok) return authorizationError(mutationAuth.code);
  const operationId = crypto.randomUUID();
  const result = await saveOwnerDraft({
    db, identity, businessId: scope, pageId, expectedRevisions: expected,
    currentRevisions: ownerPageRevisions(currentPage.page), patch: effectivePatch,
    idempotencyKey, operationId, fingerprint, now: new Date().toISOString(),
  });
  if (!result.ok) return result.code === "revision_conflict" ? json({ error: result.code }, 409)
    : result.code === "idempotency_conflict" ? json({ error: result.code }, 409)
      : json({ error: result.code }, 503);
  const refreshed = await loadOwnerPage(db, identity, scope, pageId);
  if (!refreshed) return json({ error: "not_found" }, 404);
  return json({ ok: true, ...pageProjection(refreshed, mutationAuth.context.capabilities, mutationAuth.context.assignments) });
}

async function uploadMedia(request: Request, env: OwnerServiceEnvironment, identity: OwnerAccessIdentity, pageId: string): Promise<Response> {
  const url = new URL(request.url);
  const moduleId = url.searchParams.get("moduleId") ?? "";
  const businessId = url.searchParams.get("businessId") ?? "";
  const expectedRevisions = revisionHeaders(request);
  const targetCapability = uploadCapability(moduleId);
  if (!businessId || !targetCapability || !expectedRevisions) return json({ error: "invalid_request" }, 400);
  const auth = await authorizeOwnerPageOperation({
    db: env.NEXTAP_DB, identity, businessId, pageId,
    requiredCapabilities: ["media:upload", targetCapability],
    requiredModuleId: moduleId,
    operation: "mutation", expectedRevisions,
  });
  if (!auth.ok) return authorizationError(auth.code);
  const result = await uploadPrivateMedia({
    db: env.NEXTAP_DB,
    bucket: env.NEXTAP_PRIVATE_MEDIA,
    authorizedContext: auth.context,
    actorSubject: identity.subject,
    request,
    images: env.NEXTAP_IMAGES,
    expectedRevisions,
    expectedTargetModule: moduleId,
    requiredTargetCapability: targetCapability,
  });
  if (result.ok) return json({ ok: true, mediaAsset: result.mediaAsset });
  if (result.status === 503) return json({ error: "upload_failed" }, 503);
  return json({ error: result.code }, result.status);
}

async function listStaff(db: D1Database, identity: OwnerAccessIdentity, businessId: string): Promise<Response> {
  if (!businessId) return json({ error: "business_scope_required" }, 400);
  const page = await db.prepare("SELECT id FROM business_pages WHERE business_id=? ORDER BY page_type='branch',created_at LIMIT 1")
    .bind(businessId).first<{ id: string }>();
  if (!page) return json({ error: "not_found" }, 404);
  const auth = await authorizeOwnerPageOperation({
    db, identity, businessId, pageId: page.id, requiredCapabilities: ["business:staff_manage"], operation: "read",
  });
  if (!auth.ok || auth.context.role !== "owner") return auth.ok ? json({ error: "forbidden" }, 403) : authorizationError(auth.code);
  const staffResult = await db.prepare(`SELECT m.id AS membershipId,i.email,m.active FROM owner_memberships m
    JOIN owner_identities i ON i.id=m.identity_id WHERE m.business_id=? AND m.role='staff' ORDER BY i.email`)
    .bind(businessId).all<{ membershipId: string; email: string; active: number }>();
  const grantResult = await db.prepare(`SELECT g.membership_id AS membershipId,g.page_id AS pageId,g.capability
    FROM owner_page_grants g JOIN owner_memberships m ON m.id=g.membership_id
    WHERE m.business_id=? AND m.role='staff' ORDER BY g.membership_id,g.page_id,g.capability`).bind(businessId)
    .all<{ membershipId: string; pageId: string; capability: OwnerPageCapability }>();
  if (!staffResult.success || !grantResult.success) return json({ error: "storage_unavailable" }, 503);
  const staff = (staffResult.results ?? []).map((member) => ({
    ...member,
    grants: (grantResult.results ?? []).filter((grant) => grant.membershipId === member.membershipId)
      .map(({ pageId, capability }) => ({ pageId, capability })),
  }));
  return json({ staff, grantRevision: auth.context.grantRevision });
}

async function updateStaffGrants(request: Request, db: D1Database, identity: OwnerAccessIdentity, membershipId: string): Promise<Response> {
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.businessId !== "string" || typeof body.pageId !== "string"
    || !Number.isInteger(body.expectedGrantRevision) || !Array.isArray(body.capabilities)
    || !body.capabilities.every((capability) => typeof capability === "string" && CAPABILITIES.has(capability))) {
    return json({ error: "invalid_request" }, 400);
  }
  const key = request.headers.get("idempotency-key") ?? "";
  if (!key || key.length > 160) return json({ error: "idempotency_key_required" }, 400);
  const capabilities = [...new Set(body.capabilities as OwnerPageCapability[])];
  if (capabilities.includes("page:read")) capabilities.splice(capabilities.indexOf("page:read"), 1);
  const { businessId, pageId, expectedGrantRevision } = body as { businessId: string; pageId: string; expectedGrantRevision: number };
  const auth = await authorizeOwnerPageOperation({
    db, identity, businessId, pageId, requiredCapabilities: ["business:staff_manage"], operation: "read",
  });
  if (!auth.ok || auth.context.role !== "owner") return auth.ok ? json({ error: "forbidden" }, 403) : authorizationError(auth.code);
  if (!canGrantCapabilities(auth.context, capabilities)) return json({ error: "forbidden" }, 403);
  const target = await db.prepare("SELECT id FROM owner_memberships WHERE id=? AND business_id=? AND role='staff'")
    .bind(membershipId, businessId).first<{ id: string }>();
  if (!target) return json({ error: "membership_invalid" }, 404);
  const fingerprint = await sha256(JSON.stringify({ membershipId, businessId, pageId, expectedGrantRevision, capabilities }));
  const prior = await db.prepare(`SELECT request_fingerprint AS fingerprint,result_json AS result
    FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.update_grant' AND idempotency_key=?`)
    .bind(identity.subject, key).first<{ fingerprint: string; result: string }>();
  if (prior) return prior.fingerprint === fingerprint ? json(JSON.parse(prior.result)) : json({ error: "idempotency_conflict" }, 409);
  const op = crypto.randomUUID();
  const now = new Date().toISOString();
  const resultBody = { ok: true, membershipId, pageId, grantRevision: expectedGrantRevision + 1, capabilities };
  const gate = `EXISTS (SELECT 1 FROM owner_identities i JOIN owner_memberships actor ON actor.identity_id=i.id
      JOIN owner_service_settings s ON s.business_id=actor.business_id
      WHERE i.issuer=? AND i.subject=? AND i.active=1 AND actor.business_id=? AND actor.role='owner' AND actor.active=1
        AND s.enabled=1 AND s.grant_revision=? AND EXISTS(SELECT 1 FROM business_pages p WHERE p.id=? AND p.business_id=actor.business_id))`;
  const statements = [
    db.prepare(`UPDATE owner_service_settings SET grant_revision=grant_revision+1,updated_by_subject=?,updated_at=?
      WHERE business_id=? AND grant_revision=? AND enabled=1 AND ${gate}`)
      .bind(identity.subject, now, businessId, expectedGrantRevision, identity.issuer, identity.subject, businessId, expectedGrantRevision, pageId),
    db.prepare(`DELETE FROM owner_page_grants WHERE membership_id=? AND business_id=? AND page_id=? AND EXISTS(
      SELECT 1 FROM owner_service_settings WHERE business_id=? AND grant_revision=? AND updated_by_subject=? AND updated_at=?)`)
      .bind(membershipId, businessId, pageId, businessId, expectedGrantRevision + 1, identity.subject, now),
    ...capabilities.map((capability) => db.prepare(`INSERT INTO owner_page_grants
      (membership_id,business_id,page_id,capability,granted_by_subject,created_at)
      SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM owner_service_settings WHERE business_id=? AND grant_revision=? AND updated_by_subject=? AND updated_at=?)
        AND EXISTS (SELECT 1 FROM owner_memberships WHERE id=? AND business_id=? AND role='staff' AND active=1)
      ON CONFLICT(membership_id,page_id,capability) DO UPDATE SET granted_by_subject=excluded.granted_by_subject,created_at=excluded.created_at`)
      .bind(membershipId, businessId, pageId, capability, identity.subject, now, businessId,
        expectedGrantRevision + 1, identity.subject, now, membershipId, businessId)),
    db.prepare(`INSERT INTO owner_operation_receipts (actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      SELECT ?,'owner.update_grant',?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM owner_service_settings
        WHERE business_id=? AND grant_revision=? AND updated_by_subject=? AND updated_at=?)`)
      .bind(identity.subject, key, fingerprint, op, membershipId, JSON.stringify(resultBody), now,
        businessId, expectedGrantRevision + 1, identity.subject, now),
    db.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'owner.grant_updated','membership',?,?,? WHERE EXISTS(SELECT 1 FROM owner_operation_receipts
        WHERE actor_subject=? AND operation='owner.update_grant' AND idempotency_key=? AND operation_id=?)`)
      .bind(op, identity.subject, membershipId, JSON.stringify({ businessId, pageId, capabilityCount: capabilities.length }), now,
        identity.subject, key, op),
  ];
  try {
    const results = await db.batch(statements);
    if (results[0]?.meta.changes !== 1 || results.at(-2)?.meta.changes !== 1 || results.at(-1)?.meta.changes !== 1) {
      return json({ error: "revision_conflict" }, 409);
    }
    return json(resultBody);
  } catch {
    return json({ error: "storage_unavailable" }, 503);
  }
}

async function issueInvitation(request: Request, env: OwnerServiceEnvironment, identity: OwnerAccessIdentity): Promise<Response> {
  const db = env.NEXTAP_DB;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.businessId !== "string" || body.role !== "staff" || !validEmail(body.email)
    || !Array.isArray(body.pageIds) || body.pageIds.length < 1 || body.pageIds.length > 40
    || !body.pageIds.every((pageId) => typeof pageId === "string")
    || !Array.isArray(body.capabilities) || !body.capabilities.every((capability) => typeof capability === "string" && CAPABILITIES.has(capability))
    || !Number.isInteger(body.expectedGrantRevision)) return json({ error: "invalid_request" }, 400);
  const pageIds = [...new Set(body.pageIds as string[])];
  const capabilities = [...new Set(body.capabilities as OwnerPageCapability[])];
  if (capabilities.includes("business:staff_manage")) return json({ error: "forbidden" }, 403);
  const key = request.headers.get("idempotency-key") ?? "";
  if (!/^[A-Za-z0-9._:-]{1,160}$/.test(key)) return json({ error: "invalid_request" }, 400);
  const emailKey = canonicalInvitationEmail(body.email as string);
  if (!emailKey) return json({ error: "invalid_request" }, 400);
  const pages = await db.prepare("SELECT id FROM business_pages WHERE business_id=? ORDER BY page_type,created_at")
    .bind(body.businessId).all<{ id: string }>();
  if (!pages.success) return json({ error: "storage_unavailable" }, 503);
  const validPages = new Set((pages.results ?? []).map((page) => page.id));
  if (pageIds.some((pageId) => !validPages.has(pageId))) return json({ error: "page_not_found" }, 404);
  let revisionMismatch = false;
  for (const pageId of pageIds) {
    const auth = await authorizeOwnerPageOperation({
      db, identity, businessId: body.businessId, pageId,
      requiredCapabilities: ["business:staff_manage"], operation: "read",
    });
    if (!auth.ok || auth.context.role !== "owner") return auth.ok ? json({ error: "forbidden" }, 403) : authorizationError(auth.code);
    if (!canGrantCapabilities(auth.context, capabilities)) return json({ error: "forbidden" }, 403);
    revisionMismatch ||= auth.context.grantRevision !== body.expectedGrantRevision;
  }
  const fingerprint = await sha256(JSON.stringify({ businessId: body.businessId, emailKey, pageIds, capabilities,
    expectedGrantRevision: body.expectedGrantRevision }));
  const prior = await db.prepare(`SELECT request_fingerprint AS fingerprint, result_json AS result
    FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.issue_invitation' AND idempotency_key=?`)
    .bind(identity.subject, key).first<{ fingerprint: string; result: string }>();
  if (prior) {
    if (prior.fingerprint !== fingerprint) return json({ error: "idempotency_conflict" }, 409);
    const result = JSON.parse(prior.result) as { invitationId: string; expiresAt: string; deliveryStatus: string };
    return result.deliveryStatus === "delivered"
      ? json({ ok: true, invitationId: result.invitationId, expiresAt: result.expiresAt })
      : json({ error: "delivery_unavailable" }, 503);
  }
  if (revisionMismatch) return json({ error: "revision_conflict" }, 409);

  const invitationId = crypto.randomUUID();
  const operationId = crypto.randomUUID();
  const token = invitationToken();
  const tokenDigest = await sha256(token);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const result = { invitationId, expiresAt, deliveryStatus: "pending" };
  const receiptExists = "EXISTS (SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.issue_invitation' AND idempotency_key=? AND operation_id=?)";
  const writes = await db.batch([
    db.prepare(`INSERT INTO owner_operation_receipts
        (actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      SELECT ?,'owner.issue_invitation',?,?,?,?,?,? FROM owner_service_settings s
      WHERE s.business_id=? AND s.enabled=1 AND s.grant_revision=? AND EXISTS (
        SELECT 1 FROM owner_identities i JOIN owner_memberships m ON m.identity_id=i.id
        WHERE i.issuer=? AND i.subject=? AND i.active=1 AND m.business_id=s.business_id AND m.active=1 AND m.role='owner')
      ON CONFLICT(actor_subject,operation,idempotency_key) DO NOTHING`)
      .bind(identity.subject, key, fingerprint, operationId, invitationId, JSON.stringify(result), now,
        body.businessId, body.expectedGrantRevision, identity.issuer, identity.subject),
    db.prepare(`UPDATE owner_service_settings SET grant_revision=grant_revision+1,updated_by_subject=?,updated_at=?
      WHERE business_id=? AND enabled=1 AND grant_revision=? AND ${receiptExists}`)
      .bind(identity.subject, now, body.businessId, body.expectedGrantRevision, identity.subject, key, operationId),
    db.prepare(`UPDATE owner_invitations SET revoked_at=? WHERE business_id=? AND email_key=? AND role='staff'
      AND redeemed_at IS NULL AND revoked_at IS NULL AND ${receiptExists}`)
      .bind(now, body.businessId, emailKey, identity.subject, key, operationId),
    db.prepare(`INSERT INTO owner_invitations(id,business_id,email,email_key,role,token_sha256,invited_by_subject,expires_at,created_at)
      SELECT ?,?,?,?,?,?,?,?,? WHERE ${receiptExists}`)
      .bind(invitationId, body.businessId, body.email, emailKey, "staff", tokenDigest, identity.subject, expiresAt, now,
        identity.subject, key, operationId),
    db.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'owner.invitation_issued','invitation',?,?,? WHERE ${receiptExists}`)
      .bind(operationId, identity.subject, invitationId, JSON.stringify({ businessId: body.businessId, role: "staff" }), now,
        identity.subject, key, operationId),
  ]);
  if (writes[0]?.meta.changes !== 1 || writes[1]?.meta.changes !== 1 || writes[3]?.meta.changes !== 1) {
    const raced = await db.prepare(`SELECT request_fingerprint AS fingerprint,result_json AS result
      FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.issue_invitation' AND idempotency_key=?`)
      .bind(identity.subject, key).first<{ fingerprint: string; result: string }>();
    if (raced?.fingerprint === fingerprint) return json({ error: "delivery_unavailable" }, 503);
    return json({ error: raced ? "idempotency_conflict" : "revision_conflict" }, raced ? 409 : 409);
  }

  let delivered = false;
  try {
    delivered = await sendOwnerInvitation(env, { email: body.email as string, token, invitationId });
  } catch {
    delivered = false;
  }
  if (!delivered) {
    await db.prepare(`UPDATE owner_operation_receipts SET result_json=?
      WHERE actor_subject=? AND operation='owner.issue_invitation' AND idempotency_key=? AND operation_id=?`)
      .bind(JSON.stringify({ ...result, deliveryStatus: "failed" }), identity.subject, key, operationId).run();
    return json({ error: "delivery_unavailable" }, 503);
  }

  const deliveredResult = JSON.stringify({ ...result, deliveryStatus: "delivered" });
  const marked = await db.prepare(`UPDATE owner_operation_receipts SET result_json=?
    WHERE actor_subject=? AND operation='owner.issue_invitation' AND idempotency_key=? AND operation_id=?`)
    .bind(deliveredResult, identity.subject, key, operationId).run();
  return marked.success && marked.meta.changes === 1
    ? json({ ok: true, invitationId, expiresAt })
    : json({ error: "delivery_unavailable" }, 503);
}

async function listInvitations(db: D1Database, identity: OwnerAccessIdentity, businessId: string): Promise<Response> {
  if (!businessId) return json({ error: "business_scope_required" }, 400);
  const page = await db.prepare("SELECT id FROM business_pages WHERE business_id=? ORDER BY page_type,created_at LIMIT 1")
    .bind(businessId).first<{ id: string }>();
  if (!page) return json({ error: "not_found" }, 404);
  const auth = await authorizeOwnerPageOperation({
    db, identity, businessId, pageId: page.id,
    requiredCapabilities: ["business:staff_manage"], operation: "read",
  });
  if (!auth.ok || auth.context.role !== "owner") return auth.ok ? json({ error: "forbidden" }, 403) : authorizationError(auth.code);
  const result = await db.prepare(`SELECT id,email,role,expires_at AS expiresAt,created_at AS createdAt,
      redeemed_at IS NOT NULL AS redeemed
    FROM owner_invitations WHERE business_id=? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 100`)
    .bind(businessId).all<{ id: string; email: string; role: "owner" | "staff"; expiresAt: string; createdAt: string; redeemed: number }>();
  return result.success ? json({ invitations: result.results ?? [], grantRevision: auth.context.grantRevision })
    : json({ error: "storage_unavailable" }, 503);
}

async function resendInvitation(request: Request, env: OwnerServiceEnvironment, identity: OwnerAccessIdentity, invitationId: string): Promise<Response> {
  const db = env.NEXTAP_DB;
  const key = request.headers.get("idempotency-key") ?? "";
  const expectedGrantRevision = Number(request.headers.get("x-owner-expected-grant-revision"));
  if (!/^[A-Za-z0-9._:-]{1,160}$/.test(key) || !Number.isInteger(expectedGrantRevision) || expectedGrantRevision < 0) {
    return json({ error: "invalid_request" }, 400);
  }
  const checkedAt = new Date().toISOString();
  const invitation = await db.prepare(`SELECT business_id AS businessId,role,redeemed_at AS redeemedAt,
      revoked_at AS revokedAt,expires_at AS expiresAt FROM owner_invitations WHERE id=?`)
    .bind(invitationId).first<{ businessId: string; role: "owner" | "staff"; redeemedAt: string | null; revokedAt: string | null; expiresAt: string }>();
  if (!invitation || invitation.role !== "staff") return json({ error: "invitation_invalid" }, 404);
  const page = await db.prepare("SELECT id FROM business_pages WHERE business_id=? ORDER BY page_type,created_at LIMIT 1")
    .bind(invitation.businessId).first<{ id: string }>();
  if (!page) return json({ error: "invitation_invalid" }, 404);
  const auth = await authorizeOwnerPageOperation({
    db, identity, businessId: invitation.businessId, pageId: page.id,
    requiredCapabilities: ["business:staff_manage"], operation: "read",
  });
  if (!auth.ok || auth.context.role !== "owner") return auth.ok ? json({ error: "forbidden" }, 403) : authorizationError(auth.code);
  const prior = await db.prepare(`SELECT request_fingerprint AS fingerprint,result_json AS result FROM owner_operation_receipts
    WHERE actor_subject=? AND operation='owner.resend_invitation' AND idempotency_key=?`)
    .bind(identity.subject, key).first<{ fingerprint: string; result: string }>();
  const fingerprint = await sha256(JSON.stringify({ invitationId, expectedGrantRevision }));
  if (prior) {
    if (prior.fingerprint !== fingerprint) return json({ error: "idempotency_conflict" }, 409);
    const result = JSON.parse(prior.result) as { invitationId: string; expiresAt: string; deliveryStatus: string };
    return result.deliveryStatus === "delivered"
      ? json({ ok: true, invitationId: result.invitationId, expiresAt: result.expiresAt })
      : json({ error: "delivery_unavailable" }, 503);
  }
  if (invitation.redeemedAt || invitation.revokedAt || invitation.expiresAt <= checkedAt) {
    return json({ error: "invitation_invalid" }, 404);
  }
  if (auth.context.grantRevision !== expectedGrantRevision) return json({ error: "revision_conflict" }, 409);
  const email = await db.prepare("SELECT email,email_key AS emailKey FROM owner_invitations WHERE id=?")
    .bind(invitationId).first<{ email: string; emailKey: string }>();
  if (!email) return json({ error: "invitation_invalid" }, 404);
  const replacementId = crypto.randomUUID();
  const operationId = crypto.randomUUID();
  const token = invitationToken();
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const result = { invitationId: replacementId, expiresAt, deliveryStatus: "pending" };
  const receiptGate = `EXISTS(SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.resend_invitation' AND idempotency_key=? AND operation_id=?)`;
  const writes = await db.batch([
    db.prepare(`INSERT INTO owner_operation_receipts(actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      SELECT ?,'owner.resend_invitation',?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM owner_service_settings WHERE business_id=? AND enabled=1 AND grant_revision=?)
      ON CONFLICT(actor_subject,operation,idempotency_key) DO NOTHING`)
      .bind(identity.subject, key, fingerprint, operationId, replacementId, JSON.stringify(result), now, invitation.businessId, expectedGrantRevision),
    db.prepare(`UPDATE owner_service_settings SET grant_revision=grant_revision+1,updated_by_subject=?,updated_at=?
      WHERE business_id=? AND enabled=1 AND grant_revision=? AND ${receiptGate}`)
      .bind(identity.subject, now, invitation.businessId, expectedGrantRevision, identity.subject, key, operationId),
    db.prepare(`UPDATE owner_invitations SET revoked_at=? WHERE id=? AND redeemed_at IS NULL AND revoked_at IS NULL
      AND expires_at>? AND ${receiptGate}`)
      .bind(now, invitationId, now, identity.subject, key, operationId),
    db.prepare(`INSERT INTO owner_invitations(id,business_id,email,email_key,role,token_sha256,invited_by_subject,expires_at,created_at)
      SELECT ?,?,?,?,?,?,?,?,? WHERE ${receiptGate}`)
      .bind(replacementId, invitation.businessId, email.email, email.emailKey, "staff", await sha256(token), identity.subject, expiresAt, now,
        identity.subject, key, operationId),
    db.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'owner.invitation_resent','invitation',?,?,? WHERE ${receiptGate}`)
      .bind(operationId, identity.subject, replacementId, JSON.stringify({ businessId: invitation.businessId, role: "staff" }), now,
        identity.subject, key, operationId),
  ]);
  if (writes[0]?.meta.changes !== 1 || writes[1]?.meta.changes !== 1 || writes[2]?.meta.changes !== 1 || writes[3]?.meta.changes !== 1) {
    return json({ error: "revision_conflict" }, 409);
  }
  let delivered = false;
  try { delivered = await sendOwnerInvitation(env, { email: email.email, token, invitationId: replacementId }); }
  catch { delivered = false; }
  if (!delivered) {
    await db.prepare(`UPDATE owner_operation_receipts SET result_json=?
      WHERE actor_subject=? AND operation='owner.resend_invitation' AND idempotency_key=? AND operation_id=?`)
      .bind(JSON.stringify({ ...result, deliveryStatus: "failed" }), identity.subject, key, operationId).run();
    return json({ error: "delivery_unavailable" }, 503);
  }
  const marked = await db.prepare("UPDATE owner_operation_receipts SET result_json=? WHERE actor_subject=? AND operation='owner.resend_invitation' AND idempotency_key=? AND operation_id=?")
    .bind(JSON.stringify({ ...result, deliveryStatus: "delivered" }), identity.subject, key, operationId).run();
  return marked.success && marked.meta.changes === 1
    ? json({ ok: true, invitationId: replacementId, expiresAt })
    : json({ error: "delivery_unavailable" }, 503);
}

async function revokeStaffMembership(
  request: Request,
  db: D1Database,
  identity: OwnerAccessIdentity,
  businessId: string,
  membershipId: string,
): Promise<Response> {
  const expectedGrantRevision = Number(request.headers.get("x-owner-expected-grant-revision"));
  const key = request.headers.get("idempotency-key") ?? "";
  if (!Number.isInteger(expectedGrantRevision) || expectedGrantRevision < 0 || !/^[A-Za-z0-9._:-]{1,160}$/.test(key)) {
    return json({ error: "invalid_request" }, 400);
  }
  const page = await db.prepare("SELECT id FROM business_pages WHERE business_id=? ORDER BY page_type,created_at LIMIT 1")
    .bind(businessId).first<{ id: string }>();
  if (!page) return json({ error: "membership_invalid" }, 404);
  const auth = await authorizeOwnerPageOperation({
    db, identity, businessId, pageId: page.id,
    requiredCapabilities: ["business:staff_manage"], operation: "read",
  });
  if (!auth.ok || auth.context.role !== "owner") return auth.ok ? json({ error: "forbidden" }, 403) : authorizationError(auth.code);
  const target = await db.prepare(`SELECT m.id,m.identity_id AS identityId,i.email_key AS emailKey
    FROM owner_memberships m JOIN owner_identities i ON i.id=m.identity_id
    WHERE m.id=? AND m.business_id=? AND m.role='staff' AND m.identity_id<>?`)
    .bind(membershipId, businessId, auth.context.identityId).first<{ id: string; identityId: string; emailKey: string }>();
  if (!target) return json({ error: "membership_invalid" }, 404);
  const fingerprint = await sha256(JSON.stringify({ businessId, membershipId, expectedGrantRevision }));
  const prior = await db.prepare(`SELECT request_fingerprint AS fingerprint,result_json AS result FROM owner_operation_receipts
    WHERE actor_subject=? AND operation='owner.revoke_membership' AND idempotency_key=?`)
    .bind(identity.subject, key).first<{ fingerprint: string; result: string }>();
  if (prior) {
    if (prior.fingerprint !== fingerprint) return json({ error: "idempotency_conflict" }, 409);
    try { return json(JSON.parse(prior.result)); }
    catch { return json({ error: "storage_unavailable" }, 503); }
  }
  if (auth.context.grantRevision !== expectedGrantRevision) return json({ error: "revision_conflict" }, 409);
  const stillActive = await db.prepare("SELECT active FROM owner_memberships WHERE id=? AND business_id=? AND role='staff'")
    .bind(membershipId, businessId).first<{ active: number }>();
  if (stillActive?.active !== 1) return json({ error: "membership_invalid" }, 404);
  const operationId = crypto.randomUUID();
  const now = new Date().toISOString();
  const resultBody = { ok: true, membershipId, grantRevision: expectedGrantRevision + 1 };
  const gate = `EXISTS (SELECT 1 FROM owner_identities i JOIN owner_memberships actor ON actor.identity_id=i.id
    JOIN owner_service_settings s ON s.business_id=actor.business_id WHERE i.issuer=? AND i.subject=? AND i.active=1
      AND actor.business_id=? AND actor.active=1 AND actor.role='owner' AND s.enabled=1 AND s.grant_revision=?)`;
  const results = await db.batch([
    db.prepare(`UPDATE owner_service_settings SET grant_revision=grant_revision+1,updated_by_subject=?,updated_at=?
      WHERE business_id=? AND enabled=1 AND grant_revision=? AND ${gate} AND EXISTS (
        SELECT 1 FROM owner_memberships m WHERE m.id=? AND m.business_id=? AND m.role='staff' AND m.active=1 AND m.identity_id<>?
      )`).bind(identity.subject, now, businessId, expectedGrantRevision, identity.issuer, identity.subject,
      businessId, expectedGrantRevision, membershipId, businessId, auth.context.identityId),
    db.prepare(`UPDATE owner_memberships SET active=0,updated_at=? WHERE id=? AND business_id=?
      AND role='staff' AND active=1 AND EXISTS(SELECT 1 FROM owner_service_settings WHERE business_id=? AND grant_revision=? AND updated_by_subject=? AND updated_at=?)`)
      .bind(now, membershipId, businessId, businessId, expectedGrantRevision + 1, identity.subject, now),
    db.prepare(`DELETE FROM owner_page_grants WHERE membership_id=? AND business_id=? AND EXISTS(
      SELECT 1 FROM owner_service_settings WHERE business_id=? AND grant_revision=? AND updated_by_subject=? AND updated_at=?)`)
      .bind(membershipId, businessId, businessId, expectedGrantRevision + 1, identity.subject, now),
    db.prepare(`UPDATE owner_identities SET active=0,updated_at=? WHERE id=? AND NOT EXISTS(
      SELECT 1 FROM owner_memberships WHERE identity_id=? AND active=1)`)
      .bind(now, target.identityId, target.identityId),
    db.prepare(`UPDATE owner_invitations SET revoked_at=? WHERE business_id=? AND email_key=? AND redeemed_at IS NULL AND revoked_at IS NULL
      AND EXISTS(SELECT 1 FROM owner_service_settings WHERE business_id=? AND grant_revision=? AND updated_by_subject=? AND updated_at=?)`)
      .bind(now, businessId, target.emailKey, businessId, expectedGrantRevision + 1, identity.subject, now),
    db.prepare(`INSERT INTO owner_operation_receipts(actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      SELECT ?,'owner.revoke_membership',?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM owner_memberships WHERE id=? AND business_id=? AND active=0)
        AND EXISTS(SELECT 1 FROM owner_service_settings WHERE business_id=? AND grant_revision=? AND updated_by_subject=? AND updated_at=?)`)
      .bind(identity.subject, key, fingerprint, operationId, membershipId, JSON.stringify(resultBody), now,
        membershipId, businessId, businessId, expectedGrantRevision + 1, identity.subject, now),
    db.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'owner.membership_revoked','membership',?,?,? WHERE EXISTS(SELECT 1 FROM owner_operation_receipts
        WHERE actor_subject=? AND operation='owner.revoke_membership' AND idempotency_key=? AND operation_id=?)`)
      .bind(operationId, identity.subject, membershipId, JSON.stringify({ businessId }), now, identity.subject, key, operationId),
  ]);
  if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1
    || results[5]?.meta.changes !== 1 || results[6]?.meta.changes !== 1) return json({ error: "revision_conflict" }, 409);
  return json(resultBody);
}

async function cancelInvitation(request: Request, db: D1Database, identity: OwnerAccessIdentity, invitationId: string): Promise<Response> {
  const invitation = await db.prepare("SELECT id,business_id AS businessId FROM owner_invitations WHERE id=?")
    .bind(invitationId).first<{ id: string; businessId: string }>();
  if (!invitation) return json({ error: "invitation_invalid" }, 404);
  const page = await db.prepare("SELECT id FROM business_pages WHERE business_id=? ORDER BY page_type='branch',created_at LIMIT 1")
    .bind(invitation.businessId).first<{ id: string }>();
  if (!page) return json({ error: "invitation_invalid" }, 404);
  const auth = await authorizeOwnerPageOperation({
    db, identity, businessId: invitation.businessId, pageId: page.id,
    requiredCapabilities: ["business:staff_manage"], operation: "read",
  });
  if (!auth.ok || auth.context.role !== "owner") return auth.ok ? json({ error: "forbidden" }, 403) : authorizationError(auth.code);
  const key = request.headers.get("idempotency-key") ?? "";
  const expectedGrantRevision = Number(request.headers.get("x-owner-expected-grant-revision"));
  if (!/^[A-Za-z0-9._:-]{1,160}$/.test(key) || !Number.isInteger(expectedGrantRevision) || expectedGrantRevision < 0) {
    return json({ error: "invalid_request" }, 400);
  }
  const fingerprint = await sha256(JSON.stringify({ invitationId, businessId: invitation.businessId, expectedGrantRevision }));
  const prior = await db.prepare(`SELECT request_fingerprint AS fingerprint,result_json AS result FROM owner_operation_receipts
    WHERE actor_subject=? AND operation='owner.cancel_invitation' AND idempotency_key=?`)
    .bind(identity.subject, key).first<{ fingerprint: string; result: string }>();
  if (prior) return prior.fingerprint === fingerprint ? json(JSON.parse(prior.result)) : json({ error: "idempotency_conflict" }, 409);
  const pending = await db.prepare("SELECT id FROM owner_invitations WHERE id=? AND redeemed_at IS NULL AND revoked_at IS NULL")
    .bind(invitationId).first<{ id: string }>();
  if (!pending) return json({ error: "invitation_invalid" }, 404);
  if (expectedGrantRevision !== auth.context.grantRevision) return json({ error: "revision_conflict" }, 409);
  const now = new Date().toISOString();
  const operationId = crypto.randomUUID();
  const resultBody = { ok: true, invitationId, grantRevision: expectedGrantRevision + 1 };
  const results = await db.batch([
    db.prepare(`UPDATE owner_service_settings SET grant_revision=grant_revision+1,updated_by_subject=?,updated_at=?
      WHERE business_id=? AND enabled=1 AND grant_revision=? AND EXISTS (
        SELECT 1 FROM owner_identities i JOIN owner_memberships m ON m.identity_id=i.id
        WHERE i.issuer=? AND i.subject=? AND i.active=1 AND m.business_id=? AND m.role='owner' AND m.active=1
      ) AND EXISTS(SELECT 1 FROM owner_invitations WHERE id=? AND business_id=? AND redeemed_at IS NULL AND revoked_at IS NULL)`)
      .bind(identity.subject, now, invitation.businessId, expectedGrantRevision, identity.issuer, identity.subject,
        invitation.businessId, invitationId, invitation.businessId),
    db.prepare(`UPDATE owner_invitations SET revoked_at=? WHERE id=? AND business_id=? AND redeemed_at IS NULL AND revoked_at IS NULL
      AND EXISTS(SELECT 1 FROM owner_service_settings WHERE business_id=? AND grant_revision=? AND updated_by_subject=? AND updated_at=?)`)
      .bind(now, invitationId, invitation.businessId, invitation.businessId, expectedGrantRevision + 1, identity.subject, now),
    db.prepare(`INSERT INTO owner_operation_receipts(actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
      SELECT ?,'owner.cancel_invitation',?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM owner_invitations WHERE id=? AND revoked_at=?)
        AND EXISTS(SELECT 1 FROM owner_service_settings WHERE business_id=? AND grant_revision=? AND updated_by_subject=? AND updated_at=?)`)
      .bind(identity.subject, key, fingerprint, operationId, invitationId, JSON.stringify(resultBody), now, invitationId, now,
        invitation.businessId, expectedGrantRevision + 1, identity.subject, now),
    db.prepare(`INSERT INTO audit_events(id,actor_subject,action,entity_type,entity_id,details_json,created_at)
      SELECT ?,?,'owner.invitation_cancelled','invitation',?,?,? WHERE EXISTS(SELECT 1 FROM owner_operation_receipts
        WHERE actor_subject=? AND operation='owner.cancel_invitation' AND idempotency_key=? AND operation_id=?)`)
      .bind(operationId, identity.subject, invitationId, JSON.stringify({ businessId: invitation.businessId }), now,
        identity.subject, key, operationId),
  ]);
  if (results[0]?.meta.changes !== 1 || results[1]?.meta.changes !== 1
    || results[2]?.meta.changes !== 1 || results[3]?.meta.changes !== 1) return json({ error: "invitation_invalid" }, 404);
  return json(resultBody);
}

async function findPageScope(db: D1Database, identity: OwnerAccessIdentity, pageId: string): Promise<{ businessId: string } | null> {
  return db.prepare(`SELECT p.business_id AS businessId FROM business_pages p WHERE p.id=? AND EXISTS(
    SELECT 1 FROM owner_identities i JOIN owner_memberships m ON m.identity_id=i.id
    WHERE i.issuer=? AND i.subject=? AND i.active=1 AND m.business_id=p.business_id AND m.active=1
  )`).bind(pageId, identity.issuer, identity.subject).first<{ businessId: string }>();
}

function pageProjection(
  page: NonNullable<Awaited<ReturnType<typeof loadOwnerPage>>>,
  capabilities: readonly OwnerPageCapability[],
  assignments: Readonly<Record<string, { assigned: boolean; revision: number }>>,
) {
  return {
    businessId: page.page.businessId,
    pageId: page.page.id,
    pageType: page.page.pageType,
    name: page.page.pageType === "main" ? "Main page" : page.page.branchName,
    publishedPublicationId: page.page.publishedPublicationId,
    published: page.page.published === 1 || page.page.publishedPublicationId !== null,
    publishedVersion: page.page.publishedVersion,
    publishedPageRevision: page.page.publishedPageRevision,
    revisions: ownerPageRevisions(page.page),
    capabilities,
    assignments,
    sections: projectOwnerSections(page.sections, page.overlay, capabilities, assignments),
  };
}

function mergeDraftPatch(current: { sections?: Array<{ sectionId: string; content: Record<string, unknown> }>; order?: string[] },
  patch: { sections?: Array<{ sectionId: string; content: Record<string, unknown> }>; order?: string[] }) {
  const sections = new Map((current.sections ?? []).map((section) => [section.sectionId, section.content]));
  for (const section of patch.sections ?? []) {
    sections.set(section.sectionId, { ...(sections.get(section.sectionId) ?? {}), ...section.content });
  }
  return {
    ...(sections.size ? { sections: [...sections].map(([sectionId, content]) => ({ sectionId, content })) } : {}),
    ...(patch.order ?? current.order ? { order: patch.order ?? current.order } : {}),
  };
}

function uploadCapability(moduleId: string): OwnerPageCapability | undefined {
  if (moduleId === "profile") return "profile:details_edit";
  if (moduleId === "gallery") return "gallery:edit";
  if (moduleId === "branches") return "branches:edit";
  if (moduleId === "catalog") return "catalog:products_edit";
  return undefined;
}

function isRevisionSet(value: unknown): value is OwnerExpectedRevisions {
  return Boolean(value && typeof value === "object" && !Array.isArray(value)
    && ["draft", "page", "grant", "assignment"].every((key) => Number.isInteger((value as Record<string, unknown>)[key])));
}

function revisionHeaders(request: Request): OwnerExpectedRevisions | null {
  const revisions = ["draft", "page", "grant", "assignment"].map((name) => Number(request.headers.get(`x-owner-expected-${name}-revision`)));
  return revisions.every(Number.isInteger)
    ? { draft: revisions[0], page: revisions[1], grant: revisions[2], assignment: revisions[3] }
    : null;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function validEmail(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 320 || value.trim() !== value) return false;
  const parts = value.split("@");
  return parts.length === 2 && parts[0].length > 0 && parts[0].length <= 64
    && parts[1].length <= 255 && /^[^\s@]+\.[^\s@]+$/.test(parts[1]);
}

function canonicalInvitationEmail(email: string): string | null {
  if (!validEmail(email)) return null;
  const [local, domain] = email.split("@");
  return `${local}@${domain.toLowerCase()}`;
}

function invitationToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function authorizationError(code: string): Response {
  const status = code === "identity_inactive" || code === "membership_inactive" ? 403
    : code === "page_not_found" ? 404
      : code === "revision_conflict" ? 409
        : code === "service_disabled" || code === "storage_unavailable" ? 503 : 403;
  return json({ error: code }, status);
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...PRIVATE_HEADERS, ...extra } });
}
