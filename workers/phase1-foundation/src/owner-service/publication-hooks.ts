import type { Env } from "../index";
import type { ActivationOptions, AcceptedScheduleWork, AcceptedScheduleWorkLease } from "../publication/activation";
import { claimPagesTargetPhase, releasePagesTargetPhaseClaim, renewPagesTargetLease, renewPagesTargetPhaseClaim } from "../publication/pages-target-lease";
import type { PagesPromotionInput, PagesPromotionProvider, PagesPromotionResult, PagesProjectSnapshot } from "../publication/static-pages/promotion";
import { buildPagesProjectSnapshot } from "../publication/static-pages/promotion";
import { unavailablePagesHtml } from "../publication/static-pages/source";
import { serializeContactVCard } from "../publication/contact/vcard";
import { renderPublicationHtml } from "../publication/renderer";
import type { RendererMediaReference } from "../publication-contracts";
import type { PublicationSnapshotInput } from "../publication-snapshot";

export type PagesPublicationEnvironment = Pick<Env, "NEXTAP_DB" | "NEXTAP_PUBLIC_MEDIA" | "NEXTAP_PUBLIC_MEDIA_BASE_URL" | "CLOUDFLARE_WEB_ANALYTICS_TOKEN">;

export type PagesPublicationHooks = {
  assertLease(): Promise<boolean>;
  buildProject(input: {
    pageId: string;
    candidateId: string;
    pageRevision: number;
    publicationId: string;
    snapshot: PublicationSnapshotInput;
    html: string;
    mediaReferences: readonly RendererMediaReference[];
  }): Promise<PagesProjectSnapshot | null>;
  prepare(input: Omit<PagesPromotionInput, "operationId" | "leaseOwner" | "fencingGeneration"> & { leaseOwner?: string; pageRevision?: number }): Promise<PagesPromotionResult>;
  promoteProduction(input: Omit<PagesPromotionInput, "operationId" | "leaseOwner" | "fencingGeneration"> & { leaseOwner?: string; pageRevision?: number; previewDeploymentId: string; verifiedRouteCount: number }): Promise<PagesPromotionResult>;
  getStatus(input: Parameters<PagesPromotionProvider["getStatus"]>[0]): Promise<PagesPromotionResult>;
};

export type SchedulePagesLease = { leaseOwner: string; fencingGeneration: number };
export type SchedulePublicationCallbacks = Pick<ActivationOptions, "beforeCommit" | "afterCommit">;

export async function createSchedulePublicationHooks(input: {
  env: PagesPublicationEnvironment;
  provider: PagesPromotionProvider;
  work: AcceptedScheduleWork;
  lease: AcceptedScheduleWorkLease;
  pagesLease: SchedulePagesLease;
  assertLease: () => Promise<boolean>;
  now?: () => string;
}): Promise<SchedulePublicationCallbacks> {
  const now = input.now ?? (() => new Date().toISOString());
  const hooks = createPagesPublicationHooks({
    env: input.env,
    provider: input.provider,
    operationId: input.work.operationId,
    leaseOwner: input.pagesLease.leaseOwner,
    fencingGeneration: input.pagesLease.fencingGeneration,
    assertLease: input.assertLease,
  });
  let preview: { promotionId: string; deploymentId: string; verifiedRouteCount: number } | undefined;

  async function withPhase<T>(phase: "preview" | "production", run: (renewLease: () => Promise<boolean>) => Promise<T>): Promise<T | { ok: false; code: string }> {
    const attemptToken = crypto.randomUUID();
    const startedAt = now();
    const claim = await claimPagesTargetPhase(input.env.NEXTAP_DB, {
      operationId: input.work.operationId,
      leaseOwner: input.pagesLease.leaseOwner,
      fencingGeneration: input.pagesLease.fencingGeneration,
      phase,
      attemptToken,
      now: startedAt,
      attemptExpiresAt: scheduleLeaseExpiresAt(startedAt),
    });
    if (claim.status !== "claimed") return { ok: false, code: claim.status === "in_progress" ? "pages_phase_in_progress" : "pages_lease_lost" };
    const renewLease = async () => {
      const renewedAt = now();
      const leaseRenewed = await renewPagesTargetLease(input.env.NEXTAP_DB, {
        operationId: input.work.operationId,
        leaseOwner: input.pagesLease.leaseOwner,
        fencingGeneration: input.pagesLease.fencingGeneration,
        now: renewedAt,
        leaseExpiresAt: scheduleLeaseExpiresAt(renewedAt),
      });
      return leaseRenewed && await renewPagesTargetPhaseClaim(input.env.NEXTAP_DB, {
        operationId: input.work.operationId,
        leaseOwner: input.pagesLease.leaseOwner,
        fencingGeneration: input.pagesLease.fencingGeneration,
        phase,
        attemptToken: claim.attemptToken,
        now: renewedAt,
        attemptExpiresAt: scheduleLeaseExpiresAt(renewedAt),
      });
    };
    try {
      const result = await run(renewLease);
      if (!await input.assertLease()) return { ok: false, code: "pages_lease_lost" };
      return result;
    } finally {
      await releasePagesTargetPhaseClaim(input.env.NEXTAP_DB, {
        operationId: input.work.operationId,
        leaseOwner: input.pagesLease.leaseOwner,
        fencingGeneration: input.pagesLease.fencingGeneration,
        phase,
        attemptToken: claim.attemptToken,
      });
    }
  }

  const beforeCommit: NonNullable<ActivationOptions["beforeCommit"]> = async (activation) => {
    const result = await withPhase("preview", async (renewLease) => {
      const project = await hooks.buildProject({ pageId: input.work.pageId, candidateId: activation.candidate.id,
        pageRevision: activation.candidate.page_revision, publicationId: activation.publicationId,
        snapshot: activation.snapshot, html: activation.html, mediaReferences: activation.mediaReferences });
      if (!project) return { ok: false as const, code: "candidate_slug_missing" };
      const promotion = await hooks.prepare({
        pageId: input.work.pageId,
        candidateId: activation.candidate.id,
        pageRevision: activation.candidate.page_revision,
        publicationId: activation.publicationId,
        expectedCurrentPublicationId: activation.expectedCurrent.activePublication.publicationId,
        artifacts: project.artifacts,
        expectedRoutes: project.expectedRoutes,
        renewLease,
      });
      if (promotion.status === "failed") return { ok: false as const, code: promotion.errorCode ?? "pages_preview_failed" };
      if (promotion.status !== "prepared" || !promotion.previewDeploymentId) {
        return { ok: true as const, pending: true, phase: "preview" as const, promotionId: promotion.promotionId,
          ...(promotion.previewDeploymentId ? { deploymentId: promotion.previewDeploymentId } : {}) };
      }
      preview = { promotionId: promotion.promotionId, deploymentId: promotion.previewDeploymentId,
        verifiedRouteCount: promotion.verifiedRouteCount ?? 0 };
      return { ok: true as const, promotionId: promotion.promotionId, deploymentId: promotion.previewDeploymentId };
    });
    return "ok" in result ? result : result;
  };

  const afterCommit: NonNullable<ActivationOptions["afterCommit"]> = async (activation) => {
    const result = await withPhase("production", async (renewLease) => {
      const project = await hooks.buildProject({ pageId: input.work.pageId, candidateId: activation.candidate.id,
        pageRevision: activation.candidate.page_revision, publicationId: activation.publicationId,
        snapshot: activation.snapshot, html: activation.html, mediaReferences: activation.mediaReferences });
      if (!project) return { ok: false as const, code: "candidate_slug_missing" };
      if (!preview) {
        const prepared = await hooks.prepare({
          pageId: input.work.pageId,
          candidateId: activation.candidate.id,
          pageRevision: activation.candidate.page_revision,
          publicationId: activation.publicationId,
          expectedCurrentPublicationId: activation.expectedCurrent.activePublication.publicationId,
          artifacts: project.artifacts,
          expectedRoutes: project.expectedRoutes,
          renewLease,
        });
        if (prepared.status !== "prepared" || !prepared.previewDeploymentId) {
          if (prepared.status === "failed") return { ok: false as const, code: prepared.errorCode ?? "pages_preview_failed" };
          return { ok: true as const, pending: true, promotionId: prepared.promotionId,
            phase: "preview" as const,
            ...(prepared.previewDeploymentId ? { deploymentId: prepared.previewDeploymentId } : {}) };
        }
        preview = { promotionId: prepared.promotionId, deploymentId: prepared.previewDeploymentId,
          verifiedRouteCount: prepared.verifiedRouteCount ?? 0 };
      }
      const promotion = await hooks.promoteProduction({
        pageId: input.work.pageId,
        candidateId: activation.candidate.id,
        pageRevision: activation.candidate.page_revision,
        publicationId: activation.publicationId,
        expectedCurrentPublicationId: activation.expectedCurrent.activePublication.publicationId,
        artifacts: project.artifacts,
        expectedRoutes: project.expectedRoutes,
        previewDeploymentId: preview.deploymentId,
        verifiedRouteCount: preview.verifiedRouteCount,
        renewLease,
      });
      if (promotion.status === "failed") return { ok: false as const, code: promotion.errorCode ?? "pages_production_failed" };
      if (promotion.status !== "delivered") return { ok: true as const, pending: true, promotionId: promotion.promotionId,
        ...(promotion.deploymentId ? { deploymentId: promotion.deploymentId } : {}) };
      return { ok: true as const, promotionId: promotion.promotionId, ...(promotion.deploymentId ? { deploymentId: promotion.deploymentId } : {}) };
    });
    return "ok" in result ? result : result;
  };

  return { beforeCommit, afterCommit };
}

function scheduleLeaseExpiresAt(now: string): string {
  return new Date(Date.parse(now) + 90_000).toISOString();
}

export function createPagesPublicationHooks(input: {
  env: PagesPublicationEnvironment;
  provider: PagesPromotionProvider;
  operationId: string;
  leaseOwner: string;
  fencingGeneration: number;
  assertLease: () => Promise<boolean>;
  renewLease?: () => Promise<boolean>;
}): PagesPublicationHooks {
  const lease = {
    operationId: input.operationId,
    leaseOwner: input.leaseOwner,
    fencingGeneration: input.fencingGeneration,
  };
  const renewLease = input.renewLease;

  async function buildProject(project: Parameters<PagesPublicationHooks["buildProject"]>[0]): Promise<PagesProjectSnapshot | null> {
    const requestId = crypto.randomUUID();
    logOwnerPublicationEvent("owner_publication_build_started", {
      operationId: input.operationId, requestId, candidateId: project.candidateId, pageId: project.pageId,
      pageRevision: project.pageRevision, stage: "build", outcome: "started",
    });
    try {
      const snapshot = await buildOwnerPagesProject(input.env, project);
      logOwnerPublicationEvent("owner_publication_build_completed", {
        operationId: input.operationId, requestId, candidateId: project.candidateId, pageId: project.pageId,
        pageRevision: project.pageRevision, stage: "build", outcome: snapshot ? "built" : "failed",
        ...(snapshot ? describeOwnerArtifacts(snapshot.artifacts, snapshot.expectedRoutes.length) : {}),
      });
      return snapshot;
    } catch (error) {
      logOwnerPublicationEvent("owner_publication_build_completed", {
        operationId: input.operationId, requestId, candidateId: project.candidateId, pageId: project.pageId,
        pageRevision: project.pageRevision, stage: "build", outcome: "failed",
      });
      throw error;
    }
  }

  async function runPromotionStage<T extends PagesPromotionResult>(
    eventPrefix: "candidate_verification" | "promotion",
    phase: "preview" | "production",
    promotion: Omit<PagesPromotionInput, "operationId" | "leaseOwner" | "fencingGeneration"> & { leaseOwner?: string; pageRevision?: number },
    run: (requestId: string) => Promise<T>,
  ): Promise<T> {
    const requestId = crypto.randomUUID();
    const context = {
      operationId: input.operationId, requestId, candidateId: promotion.candidateId, pageId: promotion.pageId,
      pageRevision: promotion.pageRevision,
      phase, stage: eventPrefix, artifactCount: promotion.artifacts.length,
      expectedRouteCount: promotion.expectedRoutes.length,
    };
    const artifacts = describeOwnerArtifacts(promotion.artifacts, promotion.expectedRoutes.length);
    logOwnerPublicationEvent(`owner_publication_${eventPrefix}_started`, { ...context, ...artifacts, outcome: "started" });
    try {
      const result = await run(requestId);
      logOwnerPublicationEvent(`owner_publication_${eventPrefix}_completed`, {
        ...context, ...artifacts, outcome: result.status, promotionId: result.promotionId,
        verifiedRouteCount: result.verifiedRouteCount ?? 0,
      });
      return result;
    } catch (error) {
      logOwnerPublicationEvent(`owner_publication_${eventPrefix}_completed`, { ...context, ...artifacts, outcome: "failed" });
      throw error;
    }
  }

  return {
    assertLease: input.assertLease,
    buildProject,
    prepare: (promotion) => runPromotionStage("candidate_verification", "preview", promotion,
      (requestId) => { const { pageRevision, ...providerPromotion } = promotion;
        void pageRevision;
        return input.provider.prepare({ ...providerPromotion, ...lease, requestId, renewLease: promotion.renewLease ?? renewLease }); }),
    promoteProduction: (promotion) => runPromotionStage("promotion", "production", promotion,
      (requestId) => { const { pageRevision, ...providerPromotion } = promotion;
        void pageRevision;
        return input.provider.promoteProduction({ ...providerPromotion, ...lease, requestId, renewLease: promotion.renewLease ?? renewLease }); }),
    getStatus: (status) => input.provider.getStatus({ ...status, ...lease, renewLease }),
  };
}

function logOwnerPublicationEvent(event: string, fields: Record<string, unknown>): void {
  console.info(JSON.stringify({ subsystem: "publication", event, ...fields }));
}

function describeOwnerArtifacts(artifacts: PagesProjectSnapshot["artifacts"], expectedRouteCount: number) {
  const artifactIds = artifacts.map(({ path }, artifactIndex) => ({
    artifactIndex,
    category: path === "_headers" ? "headers"
      : path === "_redirects" ? "redirects"
        : path === "404.html" ? "recovery_html"
          : path.startsWith("pages/") ? "page_html"
            : path.startsWith("b/") && path.endsWith("/contact.vcf") ? "contact_vcf" : "other",
  }));
  return {
    artifactCount: artifacts.length,
    pageArtifactCount: artifactIds.filter((artifact) => artifact.category === "page_html").length,
    artifactIds,
    expectedRouteCount,
  };
}

export async function buildOwnerPagesProject(
  env: PagesPublicationEnvironment,
  input: {
    pageId: string;
    publicationId: string;
    snapshot: PublicationSnapshotInput;
    html: string;
    mediaReferences: readonly RendererMediaReference[];
  },
): Promise<PagesProjectSnapshot | null> {
  const canonical = typeof input.snapshot.page.slug === "string" ? input.snapshot.page.slug : "";
  const slugs = await env.NEXTAP_DB.prepare(`SELECT slug,kind FROM slug_registry
    WHERE page_id=? AND kind IN ('canonical','alias') ORDER BY CASE kind WHEN 'canonical' THEN 0 ELSE 1 END,slug`)
    .bind(input.pageId).all<{ slug: string; kind: "canonical" | "alias" }>();
  if (!slugs.success || !canonical) return null;
  const aliasSlugs = (slugs.results ?? []).filter((slug) => slug.kind === "alias").map((slug) => slug.slug);
  let verifiedReferences = input.mediaReferences;
  let candidateHtml = input.html;
  if (!candidateHtml) {
    const publication = await env.NEXTAP_DB.prepare("SELECT manifest_json FROM page_publications WHERE id=? AND page_id=?")
      .bind(input.publicationId, input.pageId).first<{ manifest_json: string }>();
    const manifest = publication ? parseManifestMedia(publication.manifest_json) : null;
    if (!manifest) return null;
    verifiedReferences = manifest.references;
    candidateHtml = renderPublicationHtml(input.snapshot, { mediaBaseUrl: env.NEXTAP_PUBLIC_MEDIA_BASE_URL, mediaReferences: verifiedReferences, webAnalyticsToken: env.CLOUDFLARE_WEB_ANALYTICS_TOKEN });
  }
  const candidatePage = {
    pageId: input.pageId,
    active: true as const,
    canonicalSlug: canonical,
    aliasSlugs,
    html: candidateHtml,
    ...(input.snapshot.contactProjection
      ? { contactVcf: serializeContactVCard(input.snapshot.contactProjection) ?? undefined }
      : {}),
  };
  return buildPagesProjectSnapshot([candidatePage], unavailablePagesHtml());
}

function parseManifestMedia(source: string): { references: RendererMediaReference[] } | null {
  try {
    const manifest: unknown = JSON.parse(source);
    if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) return null;
    const media = (manifest as Record<string, unknown>).media;
    if (!Array.isArray(media)) return null;
    const references: RendererMediaReference[] = [];
    for (const entry of media) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
      const item = entry as Record<string, unknown>;
      if (typeof item.key !== "string"
        || !/^public\/media\/(?:[a-z0-9-]+\/[a-z0-9-]+\/)?[a-f0-9]{64}(?:-\d+)?\.[a-z0-9]+$/.test(item.key)
        || !Array.isArray(item.sourceMediaIds)) return null;
      for (const sourceMediaId of item.sourceMediaIds) {
        if (typeof sourceMediaId !== "string") return null;
        references.push({ sourceMediaId, slot: sourceMediaId, publicKey: item.key as `public/media/${string}.${string}`,
          ...(Number.isSafeInteger(item.width) && Number.isSafeInteger(item.height)
            ? { width: Number(item.width), height: Number(item.height) } : {}) });
      }
    }
    return { references };
  } catch {
    return null;
  }
}
