export type PagesArtifact = {
  path: string;
  contentType: string;
  bytes: Uint8Array;
};

export type PagesExpectedRoute = { path: string; sha256: string; contentType?: string; cacheControl?: string };

export type StaticPagePublication = {
  pageId: string;
  active: true;
  canonicalSlug: string;
  aliasSlugs: readonly string[];
  html: string;
  contactVcf?: string;
};

export type PagesProjectSnapshot = {
  artifacts: readonly PagesArtifact[];
  expectedRoutes: readonly PagesExpectedRoute[];
};

export type PagesPromotionLease = {
  operationId: string;
  leaseOwner: string;
  fencingGeneration: number;
};

export type PagesPromotionInput = PagesPromotionLease & {
  requestId?: string;
  renewLease?: () => Promise<boolean>;
  pageId: string;
  candidateId: string;
  publicationId: string;
  expectedCurrentPublicationId: string | null;
  artifacts: readonly PagesArtifact[];
  expectedRoutes: readonly PagesExpectedRoute[];
};

export type PagesPromotionResult = {
  status: "prepared" | "acknowledged" | "in_progress" | "delivered" | "failed";
  promotionId: string;
  deploymentId?: string;
  previewDeploymentId?: string;
  previewOrigin?: string;
  verifiedRouteCount?: number;
  errorCode?: string;
  /** Redacted upstream HTTP status for operator diagnostics. */
  errorStatus?: number;
  routeDiagnostic?: RouteDiagnostic;
  pendingReason?: PagesPendingReason;
};

export type PagesPendingReason = "deployment_lookup_incomplete" | "deployment_stage_pending" | "production_verification_pending"
  | "production_verification_unavailable" | "production_route_mismatch" | "verified_preview_missing" | "pages_lease_lost"
  | "pages_target_busy";

export type RouteDiagnostic = {
  code: "route_verification_unavailable" | "route_not_yet_visible" | "route_content_type_mismatch" | "route_cache_control_mismatch" | "route_body_hash_not_yet_visible";
  routeIndex: number;
  status?: number;
  contentType?: string;
};

export type PagesPromotionProvider = {
  isProductionConfigured(): boolean;
  prepare(input: PagesPromotionInput): Promise<PagesPromotionResult>;
  promoteProduction(input: PagesPromotionInput & { previewDeploymentId: string; verifiedRouteCount: number }): Promise<PagesPromotionResult>;
  getStatus(input: {
    phase: "preview" | "production";
    operationId: string;
    leaseOwner: string;
    fencingGeneration: number;
    promotionId: string;
    requestId?: string;
    deploymentId?: string;
    expectedRoutes: readonly PagesExpectedRoute[];
    verifiedRouteCount?: number;
    renewLease?: () => Promise<boolean>;
  }): Promise<PagesPromotionResult>;
};

type PagesPromotionRequestContext = PagesPromotionLease & Pick<PagesPromotionInput, "renewLease"> & Partial<Pick<PagesPromotionInput, "candidateId" | "pageId">> & { requestId?: string };

const HTML_CONTENT_TYPE = "text/html; charset=utf-8";
const DIAGNOSTIC_CONTENT_TYPES = new Set([
  HTML_CONTENT_TYPE,
  "application/json",
  "text/css",
  "application/javascript",
  "text/javascript",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/svg+xml",
  "image/x-icon",
  "text/vcard; charset=utf-8",
]);
const ROUTE_PATTERN = /^\/b\/[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])?(?:\/contact\.vcf)?$/;
const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])?$/;
const MAX_FILES = 20_000;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_POLL_ATTEMPTS = 8;
const MAX_POLL_DELAY_MS = 1_000;
const MAX_ROUTES_PER_CHECK = 32;
const MAX_DEPLOYMENT_PAGES = 100;
const DEPLOYMENT_PAGE_SIZE = 20;
const API_BASE = "https://api.cloudflare.com/client/v4";

/** Replaces exactly one page while retaining every other active page and all its aliases. */
export async function composePagesProjectSnapshot(input: {
  publications: readonly StaticPagePublication[];
  candidatePageId: string;
  candidate: StaticPagePublication;
  recoveryHtml: string;
}): Promise<PagesProjectSnapshot> {
  if (!input.candidatePageId || input.candidate.pageId !== input.candidatePageId) throw new Error("candidate_page_identity_mismatch");
  const matches = input.publications.filter((publication) => publication.pageId === input.candidatePageId);
  if (matches.length > 1) throw new Error("candidate_page_has_multiple_active_publications");
  const publications = matches.length
    ? input.publications.map((publication) => publication.pageId === input.candidatePageId ? input.candidate : publication)
    : [...input.publications, input.candidate];
  return buildPagesProjectSnapshot(publications, input.recoveryHtml);
}

/** Composes an entire Pages project, including static canonical and historical alias routes. */
export async function buildPagesProjectSnapshot(
  publications: readonly StaticPagePublication[],
  recoveryHtml: string,
): Promise<PagesProjectSnapshot> {
  if (!recoveryHtml.trim()) throw new Error("recovery_html_required");
  const files = new Map<string, PagesArtifact>();
  const owners = new Set<string>();
  addArtifact(files, { path: "404.html", contentType: HTML_CONTENT_TYPE, bytes: encode(recoveryHtml) });

  for (const publication of publications) {
    if (publication.active !== true || !publication.pageId || !publication.html.trim()) throw new Error("active_publication_invalid");
    if (!Array.isArray(publication.aliasSlugs)) throw new Error("alias_slugs_must_be_an_array");
    const slugs = [publication.canonicalSlug, ...publication.aliasSlugs];
    const ownSlugs = new Set<string>();
    for (const slug of slugs) {
      if (!SLUG_PATTERN.test(slug)) throw new Error("invalid_slug");
      if (ownSlugs.has(slug) || owners.has(slug)) throw new Error("duplicate_slug_assignment");
      ownSlugs.add(slug);
      owners.add(slug);
    }
    const htmlBytes = encode(publication.html);
    for (const slug of slugs) {
      addArtifact(files, { path: `pages/${slug}`, contentType: HTML_CONTENT_TYPE, bytes: htmlBytes });
      if (publication.contactVcf !== undefined) {
        if (!publication.contactVcf.trim()) throw new Error("invalid_contact_vcf");
        addArtifact(files, { path: `b/${slug}/contact.vcf`, contentType: "text/vcard; charset=utf-8", bytes: encode(publication.contactVcf) });
      }
    }
  }

  const redirects = [...owners].sort().map((slug) => `/b/${slug} /pages/${slug} 200`).join("\n") + "\n";
  addArtifact(files, { path: "_redirects", contentType: "text/plain; charset=utf-8", bytes: encode(redirects) });
  const headerLines: string[] = [];
  for (const slug of [...owners].sort()) {
    headerLines.push(`/b/${slug}`, `  Content-Type: ${HTML_CONTENT_TYPE}`, "  Cache-Control: public, max-age=0, must-revalidate", "  X-Content-Type-Options: nosniff", "");
    if (files.has(`b/${slug}/contact.vcf`)) {
      headerLines.push(`/b/${slug}/contact.vcf`, "  Content-Type: text/vcard; charset=utf-8", "  Cache-Control: public, max-age=0, must-revalidate", "  X-Content-Type-Options: nosniff", "  Content-Disposition: inline; filename=\"business-contact.vcf\"", "  X-Robots-Tag: noindex", "  Referrer-Policy: no-referrer", "");
    }
  }
  addArtifact(files, { path: "_headers", contentType: "text/plain; charset=utf-8", bytes: encode(`${headerLines.join("\n")}\n`) });

  if (files.size > MAX_FILES || [...files.values()].some((artifact) => artifact.bytes.byteLength > MAX_FILE_BYTES)) {
    throw new Error("pages_upload_limit_exceeded");
  }
  const artifacts = [...files.values()].sort((left, right) => left.path.localeCompare(right.path));
  const routeArtifacts: { artifact: PagesArtifact; path: string }[] = [];
  for (const artifact of artifacts) {
    if (artifact.path.startsWith("pages/")) routeArtifacts.push({ artifact, path: `/b/${artifact.path.slice("pages/".length)}` });
    if (artifact.path.startsWith("b/") && artifact.path.endsWith("/contact.vcf")) {
      routeArtifacts.push({ artifact, path: `/${artifact.path}` });
    }
  }
  const expectedRoutes = await Promise.all(routeArtifacts.map(async ({ artifact, path }) => ({
    path,
    sha256: await sha256Hex(artifact.bytes),
    contentType: artifact.contentType,
    cacheControl: "public, max-age=0, must-revalidate",
  })));
  return { artifacts, expectedRoutes };
}

export type PagesPromotionConfig = {
  accountId?: string;
  projectName?: string;
  apiToken?: string;
  publicOrigin?: string;
  assertLease: (input: PagesPromotionLease) => Promise<boolean>;
  fetch?: typeof fetch;
  sleep?: (milliseconds: number) => Promise<void>;
};

/** Direct Upload adapter. It requires caller-persisted deployment IDs to resume after isolate eviction. */
export function createPagesPromotionProvider(config: PagesPromotionConfig): PagesPromotionProvider {
  const fetcher = config.fetch ?? fetch;
  const promotionStates = new Map<string, {
    previewDeploymentId?: string;
    previewOrigin?: string;
    productionDeploymentId?: string;
    expectedRoutes: readonly PagesExpectedRoute[];
    verifiedRouteCount: number;
  }>();
  const configured = Boolean(config.accountId && config.projectName && config.apiToken && isHttpsOrigin(config.publicOrigin));
  const basePath = configured
    ? `/accounts/${encodeURIComponent(config.accountId!)}/pages/projects/${encodeURIComponent(config.projectName!)}`
    : "";

  function logProviderEvent(event: string, input: PagesPromotionRequestContext, details: Record<string, unknown> = {}): void {
    console.info(JSON.stringify({ event: `owner_publication_provider_${event}`, subsystem: "publication", operationId: input.operationId,
      ...(input.requestId ? { requestId: input.requestId } : {}),
      ...(input.candidateId ? { candidateId: input.candidateId } : {}), ...(input.pageId ? { pageId: input.pageId } : {}), ...details }));
  }

  return {
    isProductionConfigured() { return configured; },
    async prepare(input) {
      input = { ...input, requestId: input.requestId ?? crypto.randomUUID() };
      const promotionId = await stablePromotionId(input.operationId, input.candidateId);
      const artifactIds = describeArtifacts(input.artifacts);
      logProviderEvent("artifacts_prepared", input, { phase: "preview", stage: "artifact_upload", artifactCount: input.artifacts.length,
        pageArtifactCount: countPageArtifacts(artifactIds), expectedRouteCount: input.expectedRoutes.length, artifactIds });
      if (!configured) return { status: "failed", promotionId, errorCode: "pages_provider_not_configured" };
      if (!await refreshLease(config, input)) return {
        status: input.renewLease ? "in_progress" : "failed",
        promotionId,
        errorCode: "pages_target_lease_lost",
      };
      let branch: string;
      try { branch = await getVerifiedPreviewBranch(promotionId, input); }
      catch (error) {
        const errorCode = safeErrorCode(error);
        return { status: errorCode === "pages_target_lease_lost" ? "in_progress" : "failed", promotionId, errorCode, ...providerErrorStatus(error) };
      }
      let state = promotionStates.get(promotionId);
      if (!state?.previewDeploymentId || !state.previewOrigin) {
        let existing: Awaited<ReturnType<typeof findDeployment>>;
        try { existing = await findDeployment(promotionId, "preview", input); }
        catch (error) {
          const errorCode = safeErrorCode(error);
          return { status: errorCode === "pages_target_lease_lost" ? "in_progress" : "failed", promotionId, errorCode, ...providerErrorStatus(error) };
        }
        if (existing) state = { ...state, previewDeploymentId: existing.deploymentId, previewOrigin: existing.origin, expectedRoutes: input.expectedRoutes, verifiedRouteCount: 0 };
      }
      if (state?.previewDeploymentId && state.previewOrigin) {
        promotionStates.set(promotionId, state);
        const current = await pollDeployment(promotionId, state.previewDeploymentId, input.expectedRoutes, state.verifiedRouteCount, "preview", state.previewOrigin, input);
        return previewResult(current, state.previewOrigin);
      }
      let response: Response;
      try {
        logProviderEvent("upload_started", input, { phase: "preview", stage: "upload", artifactCount: input.artifacts.length, routeCount: input.expectedRoutes.length });
        response = await uploadAndCreateDeployment(input.artifacts, `NexTap preview ${promotionId}`, branch, input);
      } catch (error) {
        if (safeErrorCode(error) === "pages_target_lease_lost") return { status: "in_progress", promotionId, errorCode: "pages_target_lease_lost" };
        return { status: "failed", promotionId, errorCode: safeErrorCode(error), ...providerErrorStatus(error) };
      }
      const envelope = await readJson(response);
      const created = isRecord(envelope) && isRecord(envelope.result) ? envelope.result : undefined;
      const deploymentId = created && typeof created.id === "string" ? created.id : "";
      const previewOrigin = created && typeof created.url === "string" ? created.url : "";
      logProviderEvent("deployment_created", input, { phase: "preview", stage: "deployment_creation",
        outcome: response.ok && deploymentId && previewOrigin ? "accepted" : "rejected",
        deploymentId: safeInternalId(deploymentId) ? deploymentId : undefined });
      if (!response.ok || !created || !deploymentId || !previewOrigin) return { status: "failed", promotionId, errorCode: "pages_upload_rejected", errorStatus: response.status };
      if (created.environment !== "preview") return { status: "failed", promotionId, errorCode: "pages_deployment_environment_mismatch" };
      state = { ...state, previewDeploymentId: deploymentId, previewOrigin, expectedRoutes: input.expectedRoutes, verifiedRouteCount: 0 };
      promotionStates.set(promotionId, state);
      const checked = await pollDeployment(promotionId, deploymentId, input.expectedRoutes, 0, "preview", previewOrigin, input);
      return previewResult(checked, previewOrigin);
    },
    async promoteProduction(input) {
      input = { ...input, requestId: input.requestId ?? crypto.randomUUID() };
      const promotionId = await stablePromotionId(input.operationId, input.candidateId);
      const artifactIds = describeArtifacts(input.artifacts);
      logProviderEvent("artifacts_prepared", input, { phase: "production", stage: "artifact_upload", artifactCount: input.artifacts.length,
        pageArtifactCount: countPageArtifacts(artifactIds), expectedRouteCount: input.expectedRoutes.length, artifactIds });
      if (!configured) return { status: "failed", promotionId, errorCode: "pages_provider_not_configured" };
      if (!config.publicOrigin) return { status: "failed", promotionId, errorCode: "pages_production_origin_not_configured" };
      if (!input.previewDeploymentId || input.verifiedRouteCount !== input.expectedRoutes.length) {
        return { status: "failed", promotionId, errorCode: "verified_preview_required" };
      }
      let preview: Record<string, unknown> | undefined;
      try { preview = await readDeployment(input.previewDeploymentId, input); }
      catch (error) {
        if (safeErrorCode(error) === "pages_target_lease_lost") return { status: "in_progress", promotionId, errorCode: "pages_target_lease_lost" };
        throw error;
      }
      if (!preview || preview.environment !== "preview") return { status: "failed", promotionId, errorCode: "verified_preview_unavailable" };
      let state = promotionStates.get(promotionId);
      let productionDeploymentId = state?.productionDeploymentId;
      if (!productionDeploymentId) {
        try { productionDeploymentId = (await findDeployment(promotionId, "production", input))?.deploymentId; }
        catch (error) {
          const errorCode = safeErrorCode(error);
          if (errorCode === "pages_deployment_lookup_incomplete") return { status: "in_progress", promotionId, pendingReason: "deployment_lookup_incomplete" };
          return { status: errorCode === "pages_target_lease_lost" ? "in_progress" : "failed", promotionId, errorCode, ...providerErrorStatus(error) };
        }
      }
      if (!productionDeploymentId) {
        let response: Response;
        try {
          logProviderEvent("upload_started", input, { phase: "production", stage: "upload", artifactCount: input.artifacts.length, routeCount: input.expectedRoutes.length });
          response = await uploadAndCreateDeployment(input.artifacts, `NexTap production ${promotionId}`, undefined, input);
        }
        catch (error) {
          const errorCode = safeErrorCode(error);
          return { status: errorCode === "pages_target_lease_lost" ? "in_progress" : "failed", promotionId, errorCode, ...providerErrorStatus(error) };
        }
        const envelope = await readJson(response);
        const created = isRecord(envelope) && isRecord(envelope.result) ? envelope.result : undefined;
        productionDeploymentId = created && typeof created.id === "string" ? created.id : undefined;
        logProviderEvent("deployment_created", input, { phase: "production", stage: "deployment_creation",
          outcome: response.ok && productionDeploymentId ? "accepted" : "rejected",
          deploymentId: safeInternalId(productionDeploymentId) ? productionDeploymentId : undefined });
        if (!response.ok || !productionDeploymentId) return { status: "failed", promotionId, errorCode: "pages_upload_rejected", errorStatus: response.status };
      }
      state = {
        ...state,
        previewDeploymentId: input.previewDeploymentId,
        productionDeploymentId,
        expectedRoutes: input.expectedRoutes,
        verifiedRouteCount: 0,
      };
      promotionStates.set(promotionId, state);
      return pollDeployment(promotionId, productionDeploymentId, input.expectedRoutes, 0, "production", config.publicOrigin, input);
    },
    async getStatus(input) {
      input = { ...input, requestId: input.requestId ?? crypto.randomUUID() };
      if (!configured) return { status: "failed", promotionId: input.promotionId, errorCode: "pages_provider_not_configured" };
      let recovered: Awaited<ReturnType<typeof findDeployment>>;
      try { recovered = input.deploymentId ? undefined : await findDeployment(input.promotionId, input.phase, input); }
      catch (error) {
        const errorCode = safeErrorCode(error);
        if (errorCode === "pages_deployment_lookup_incomplete") return { status: "in_progress", promotionId: input.promotionId, pendingReason: "deployment_lookup_incomplete" };
        return { status: errorCode === "pages_target_lease_lost" ? "in_progress" : "failed", promotionId: input.promotionId, errorCode, ...providerErrorStatus(error) };
      }
      const deploymentId = input.deploymentId ?? recovered?.deploymentId;
      let deployment: Record<string, unknown> | undefined;
      try { deployment = deploymentId ? await readDeployment(deploymentId, input) : undefined; }
      catch (error) {
        if (safeErrorCode(error) === "pages_target_lease_lost") return { status: "in_progress", promotionId: input.promotionId, errorCode: "pages_target_lease_lost" };
        throw error;
      }
      const origin = input.phase === "preview"
        ? (typeof deployment?.url === "string" ? deployment.url : undefined)
        : config.publicOrigin;
      if (!deploymentId || !origin) return { status: "failed", promotionId: input.promotionId, errorCode: "promotion_state_unavailable" };
      const checked = await pollDeployment(input.promotionId, deploymentId, input.expectedRoutes, input.verifiedRouteCount ?? 0, input.phase, origin, input);
      return input.phase === "preview" ? previewResult(checked, origin) : checked;
    },
  };

  async function pollDeployment(
    promotionId: string,
    deploymentId: string,
    expectedRoutes: readonly PagesExpectedRoute[],
    verifiedRouteCount: number,
    phase: "preview" | "production",
    origin: string,
    lease: PagesPromotionRequestContext,
  ): Promise<PagesPromotionResult> {
    let deployment: Record<string, unknown> | undefined;
    for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
      let response: Response | null;
      try {
        response = await safeFetch(`${API_BASE}${basePath}/deployments/${encodeURIComponent(deploymentId)}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${config.apiToken}` },
        }, lease);
      } catch (error) {
        if (safeErrorCode(error) === "pages_target_lease_lost") return { status: "in_progress", promotionId, deploymentId, errorCode: "pages_target_lease_lost" };
        throw error;
      }
      if (!response) return { status: "in_progress", promotionId, deploymentId };
      const envelope = await readJson(response);
      if (!response.ok || !isRecord(envelope) || !isRecord(envelope.result)) {
        return { status: "failed", promotionId, deploymentId, errorCode: "pages_deployment_status_failed" };
      }
      deployment = envelope.result;
      const latestStage = isRecord(deployment.latest_stage) ? deployment.latest_stage : undefined;
      const stageStatus = safeDeploymentStage(latestStage?.status);
      logProviderEvent("deployment_stage", lease, { phase, stage: "deployment", outcome: stageStatus,
        deploymentId: safeInternalId(deploymentId) ? deploymentId : undefined });
      if (deployment.environment !== phase) return { status: "failed", promotionId, deploymentId, errorCode: "pages_deployment_environment_mismatch" };
      if (stageStatus === "failure" || stageStatus === "canceled") return { status: "failed", promotionId, deploymentId, errorCode: "pages_deployment_failed" };
      if (stageStatus === "success") break;
      if (attempt < MAX_POLL_ATTEMPTS - 1 && !await waitWithLease(lease, Math.min(100 * 2 ** attempt, MAX_POLL_DELAY_MS))) {
        return { status: "in_progress", promotionId, deploymentId, errorCode: "pages_target_lease_lost" };
      }
    }
    const latestStage = deployment && isRecord(deployment.latest_stage) ? deployment.latest_stage : undefined;
    if (latestStage?.status !== "success") return { status: "in_progress", promotionId, deploymentId, pendingReason: "deployment_stage_pending" };
    const routeCheck = await verifyRoutes(expectedRoutes, verifiedRouteCount, origin, lease);
    logProviderEvent("verification_completed", lease, { phase, stage: "route_verification", expectedRouteCount: expectedRoutes.length,
      observedRouteCount: routeCheck.verifiedRouteCount, verified: routeCheck.ok, outcome: routeCheck.ok ? "verified" : "pending_or_failed" });
    const current = promotionStates.get(promotionId);
    if (current) current.verifiedRouteCount = routeCheck.verifiedRouteCount;
    if (!routeCheck.ok) return {
      status: routeCheck.retryable ? "in_progress" : "failed",
      promotionId,
      deploymentId,
      verifiedRouteCount: routeCheck.verifiedRouteCount,
      ...(routeCheck.routeDiagnostic ? { routeDiagnostic: routeCheck.routeDiagnostic } : {}),
      ...(routeCheck.retryable ? {} : { errorCode: routeCheck.errorCode }),
    };
    if (!await refreshLease(config, lease)) return { status: "in_progress", promotionId, deploymentId, verifiedRouteCount: routeCheck.verifiedRouteCount, errorCode: "pages_target_lease_lost" };
    return { status: "delivered", promotionId, deploymentId, verifiedRouteCount: routeCheck.verifiedRouteCount };
  }

  async function safeFetch(url: string, init: RequestInit, lease: PagesPromotionRequestContext): Promise<Response | null> {
    if (!await refreshLease(config, lease)) throw new Error("pages_target_lease_lost");
    try {
      const response = await fetcher(url, init);
      if (!await refreshLease(config, lease)) throw new Error("pages_target_lease_lost");
      return response;
    }
    catch (error) {
      if (error instanceof Error && error.message === "pages_target_lease_lost") throw error;
      return null;
    }
  }

  async function waitWithLease(lease: PagesPromotionRequestContext, milliseconds: number): Promise<boolean> {
    if (!await refreshLease(config, lease)) return false;
    await (config.sleep ?? defaultSleep)(milliseconds);
    return refreshLease(config, lease);
  }

  async function uploadAndCreateDeployment(artifacts: readonly PagesArtifact[], commitMessage: string, branch: string | undefined, lease: PagesPromotionRequestContext): Promise<Response> {
    const manifest: Record<string, string> = {};
    const assets: { key: string; contentType: string; bytes: Uint8Array }[] = [];
    const configurationFiles = new Map<string, PagesArtifact>();
    const artifactPaths = new Set<string>();
    for (const artifact of artifacts) {
      validateArtifact(artifact);
      if (artifact.bytes.byteLength > MAX_FILE_BYTES || artifactPaths.has(artifact.path)) throw new Error("pages_artifact_invalid");
      artifactPaths.add(artifact.path);
      if (artifact.path === "_headers" || artifact.path === "_redirects") {
        configurationFiles.set(artifact.path, artifact);
        continue;
      }
      const hash = md5Hex(artifact.bytes);
      manifest[`/${artifact.path}`] = hash;
      assets.push({ key: hash, contentType: artifact.contentType, bytes: artifact.bytes });
    }
    if (!assets.length || assets.length > MAX_FILES) throw new Error("pages_upload_limit_exceeded");

    const tokenResponse = await requestJson("/upload-token", {
      method: "GET",
      headers: { Authorization: `Bearer ${config.apiToken}` },
    }, "pages_upload_token_failed", lease);
    if (!isRecord(tokenResponse) || typeof tokenResponse.jwt !== "string" || !tokenResponse.jwt) throw new Error("pages_upload_token_invalid");
    const jwt = tokenResponse.jwt;
    const missingResponse = await requestJson("/pages/assets/check-missing", {
      method: "POST",
      headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
      body: JSON.stringify({ hashes: assets.map((asset) => asset.key) }),
    }, "pages_asset_check_failed", lease);
    const missing = Array.isArray(missingResponse) ? new Set(missingResponse.filter((hash): hash is string => typeof hash === "string")) : null;
    if (!missing) throw new Error("pages_asset_check_invalid");
    const pending = assets.filter((asset) => missing.has(asset.key));
    for (const pendingBatch of chunkAssets(pending)) {
      const batch = pendingBatch.map((asset) => ({
        key: asset.key,
        value: bytesToBase64(asset.bytes),
        metadata: { contentType: asset.contentType },
        base64: true as const,
      }));
      await requestJson("/pages/assets/upload", {
        method: "POST",
        headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
        body: JSON.stringify(batch),
      }, "pages_asset_upload_failed", lease);
    }
    await requestJson("/pages/assets/upsert-hashes", {
      method: "POST",
      headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
      body: JSON.stringify({ hashes: assets.map((asset) => asset.key) }),
    }, "pages_asset_manifest_failed", lease);
    logProviderEvent("assets_uploaded", lease, { assetCount: assets.length, uploadedCount: pending.length, alreadyPresentCount: assets.length - pending.length });

    const form = new FormData();
    form.append("manifest", JSON.stringify(manifest));
    form.append("commit_message", commitMessage);
    if (branch) form.append("branch", branch);
    for (const path of ["_headers", "_redirects"] as const) {
      const artifact = configurationFiles.get(path);
      if (artifact) form.append(path, new Blob([new TextDecoder().decode(artifact.bytes)], { type: "text/plain" }), path);
    }
    const response = await safeFetch(`${API_BASE}${basePath}/deployments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiToken}` },
      body: form,
    }, lease);
    if (!response) throw new Error("pages_upload_request_failed");
    return response;
  }

  async function requestJson(path: string, init: RequestInit, errorCode: string, lease: PagesPromotionRequestContext): Promise<unknown> {
    const response = await safeFetch(path.startsWith("/pages/") || path.startsWith("/accounts/")
      ? `${API_BASE}${path}`
      : `${API_BASE}${basePath}${path}`, init, lease);
    if (!response || !response.ok) throw providerError(errorCode, response?.status);
    const envelope = await readJson(response);
    if (isRecord(envelope) && envelope.success === false) throw providerError(errorCode, response.status);
    return isRecord(envelope) && "result" in envelope ? envelope.result : envelope;
  }

  async function verifyRoutes(
    routes: readonly PagesExpectedRoute[],
    verifiedRouteCount: number,
    origin: string,
    lease: PagesPromotionRequestContext,
  ): Promise<{ ok: true; verifiedRouteCount: number } | { ok: false; retryable: boolean; errorCode: string; verifiedRouteCount: number; routeDiagnostic?: RouteDiagnostic }> {
    if (!routes.length || routes.some((route) => !ROUTE_PATTERN.test(route.path) || !/^[a-f0-9]{64}$/.test(route.sha256))) {
      return { ok: false, retryable: false, errorCode: "expected_route_set_invalid", verifiedRouteCount };
    }
    if (!Number.isSafeInteger(verifiedRouteCount) || verifiedRouteCount < 0 || verifiedRouteCount > routes.length) {
      return { ok: false, retryable: false, errorCode: "verified_route_count_invalid", verifiedRouteCount: 0 };
    }
    const end = Math.min(verifiedRouteCount + MAX_ROUTES_PER_CHECK, routes.length);
    for (let index = verifiedRouteCount; index < end; index += 1) {
      const route = routes[index];
      let response: Response | null;
      try { response = await safeFetch(new URL(route.path, origin).toString(), { method: "GET", redirect: "manual" }, lease); }
      catch (error) {
        if (safeErrorCode(error) === "pages_target_lease_lost") return { ok: false, retryable: true, errorCode: "pages_target_lease_lost", verifiedRouteCount: index };
        throw error;
      }
      if (!response) return { ok: false, retryable: true, errorCode: "route_verification_unavailable", verifiedRouteCount: index,
        routeDiagnostic: { code: "route_verification_unavailable", routeIndex: index } };
      if (response.status !== 200) return { ok: false, retryable: true, errorCode: "route_not_yet_visible", verifiedRouteCount: index,
        routeDiagnostic: { code: "route_not_yet_visible", routeIndex: index, status: response.status } };
      const rawContentType = response.headers.get("content-type");
      const contentType = rawContentType?.trim().toLowerCase();
      if (contentType !== (route.contentType ?? HTML_CONTENT_TYPE).toLowerCase()) return {
        ok: false,
        retryable: false,
        errorCode: "route_content_type_mismatch",
        verifiedRouteCount: index,
        routeDiagnostic: { code: "route_content_type_mismatch", routeIndex: index, status: response.status },
      };
      if (route.cacheControl && response.headers.get("cache-control")?.trim().toLowerCase() !== route.cacheControl.toLowerCase()) {
        return { ok: false, retryable: false, errorCode: "route_cache_control_mismatch", verifiedRouteCount: index,
          routeDiagnostic: { code: "route_cache_control_mismatch", routeIndex: index, status: response.status } };
      }
      const bodyHash = await sha256Hex(new Uint8Array(await response.arrayBuffer()));
      const hashEqual = bodyHash === route.sha256;
      logProviderEvent("route_hash_checked", lease, { phase: origin === config.publicOrigin ? "production" : "preview",
        routeIndex: index, expectedHashEqualsObserved: hashEqual });
      if (!hashEqual) return { ok: false, retryable: true, errorCode: "route_body_hash_not_yet_visible", verifiedRouteCount: index,
        routeDiagnostic: { code: "route_body_hash_not_yet_visible", routeIndex: index, status: response.status,
          ...(rawContentType ? { contentType: normalizeDiagnosticContentType(rawContentType) } : {}) } };
    }
    if (end < routes.length) return { ok: false, retryable: true, errorCode: "route_verification_incomplete", verifiedRouteCount: end };
    return { ok: true, verifiedRouteCount: end };
  }

  async function findDeployment(promotionId: string, phase: "preview" | "production", lease: PagesPromotionRequestContext) {
    const environment = phase === "preview" ? "preview" : "production";
    const headers = { Authorization: `Bearer ${config.apiToken}` };
    const commitMessage = `NexTap ${phase} ${promotionId}`;
    let totalPages: number | undefined;
    for (let page = 1; page <= MAX_DEPLOYMENT_PAGES; page += 1) {
      const response = await safeFetch(`${API_BASE}${basePath}/deployments?env=${environment}&per_page=${DEPLOYMENT_PAGE_SIZE}&page=${page}`, { method: "GET", headers }, lease);
      if (!response?.ok) throw new Error("pages_deployment_lookup_incomplete");
      const pageResult = parseDeploymentPage(await readJson(response), page);
      if (pageResult.totalPages !== undefined) {
        if (totalPages !== undefined && totalPages !== pageResult.totalPages) throw new Error("pages_deployment_lookup_incomplete");
        totalPages = pageResult.totalPages;
      }
      if (totalPages !== undefined && page < totalPages && pageResult.deployments.length !== DEPLOYMENT_PAGE_SIZE) {
        throw new Error("pages_deployment_lookup_incomplete");
      }
      const deployment = pageResult.deployments.find((item) => isRecord(item)
        && isRecord(item.deployment_trigger)
        && isRecord(item.deployment_trigger.metadata)
        && item.deployment_trigger.metadata.commit_message === commitMessage
        && typeof item.id === "string");
      if (isRecord(deployment) && typeof deployment.id === "string" && typeof deployment.url === "string") {
        return { deploymentId: deployment.id, origin: deployment.url };
      }
      if (totalPages !== undefined ? page >= totalPages : !pageResult.hasMore) return undefined;
    }
    throw new Error("pages_deployment_lookup_incomplete");
  }

  async function readDeployment(deploymentId: string, lease: PagesPromotionRequestContext): Promise<Record<string, unknown> | undefined> {
    const response = await safeFetch(`${API_BASE}${basePath}/deployments/${encodeURIComponent(deploymentId)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${config.apiToken}` },
    }, lease);
    if (!response?.ok) return undefined;
    const envelope = await readJson(response);
    return isRecord(envelope) && isRecord(envelope.result) ? envelope.result : undefined;
  }

  async function getVerifiedPreviewBranch(promotionId: string, lease: PagesPromotionRequestContext): Promise<string> {
    const response = await safeFetch(`${API_BASE}${basePath}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${config.apiToken}` },
    }, lease);
    if (!response?.ok) throw new Error("pages_project_preflight_failed");
    const envelope = await readJson(response);
    const project = isRecord(envelope) && isRecord(envelope.result) ? envelope.result : undefined;
    if (!project || typeof project.production_branch !== "string" || !project.production_branch.trim()) {
      throw new Error("pages_production_branch_unavailable");
    }
    const branch = previewBranch(promotionId);
    if (branch === project.production_branch) throw new Error("preview_branch_matches_production");
    return branch;
  }
}

function previewResult(result: PagesPromotionResult, previewOrigin: string): PagesPromotionResult {
  return {
    ...result,
    status: result.status === "delivered" ? "prepared" : result.status,
    ...(result.deploymentId ? { previewDeploymentId: result.deploymentId } : {}),
    previewOrigin,
  };
}

export function normalizeDiagnosticContentType(contentType: string): string {
  if (contentType.length > 120) return "unknown";
  const normalized = contentType.trim().toLowerCase().replace(/\s+/g, " ");
  return DIAGNOSTIC_CONTENT_TYPES.has(normalized) ? normalized : "unknown";
}

function previewBranch(promotionId: string): string {
  return `preview-${promotionId.replace(/^pages_/, "")}`;
}

function isHttpsOrigin(value?: string): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === value.replace(/\/$/, "");
  } catch {
    return false;
  }
}

function chunkAssets(assets: { key: string; contentType: string; bytes: Uint8Array }[]) {
  const batches: typeof assets[] = [];
  let batch: typeof assets = [];
  let batchBytes = 0;
  for (const asset of assets) {
    const bytes = asset.bytes.byteLength;
    if (batch.length >= 100 || batchBytes + bytes > 6 * 1024 * 1024) {
      batches.push(batch);
      batch = [];
      batchBytes = 0;
    }
    batch.push(asset);
    batchBytes += bytes;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function validateArtifact(artifact: PagesArtifact): void {
  if (!artifact || !(artifact.bytes instanceof Uint8Array) || !artifact.contentType.trim()) throw new Error("pages_artifact_invalid");
  if (!artifact.path || artifact.path.startsWith("/") || artifact.path.includes("\\")
      || artifact.path.split("/").some((part) => !part || part === "." || part === "..")) throw new Error("pages_artifact_invalid");
}

function addArtifact(files: Map<string, PagesArtifact>, artifact: PagesArtifact): void {
  if (files.has(artifact.path)) throw new Error("duplicate_artifact_path");
  files.set(artifact.path, artifact);
}

function encode(value: string): Uint8Array { return new TextEncoder().encode(value); }

function describeArtifacts(artifacts: readonly PagesArtifact[]): readonly { artifactIndex: number; category: string }[] {
  return artifacts.map((artifact, artifactIndex) => {
    const category = artifact.path === "_headers" ? "headers"
      : artifact.path === "_redirects" ? "redirects"
        : artifact.path === "404.html" ? "recovery_html"
          : artifact.path.startsWith("pages/") ? "page_html"
            : artifact.path.startsWith("b/") && artifact.path.endsWith("/contact.vcf") ? "contact_vcf" : "other";
    return { artifactIndex, category };
  });
}

function countPageArtifacts(artifacts: readonly { category: string }[]): number {
  return artifacts.filter((artifact) => artifact.category === "page_html" || artifact.category === "contact_vcf").length;
}

function safeInternalId(value?: string): boolean {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value));
}

function safeDeploymentStage(value: unknown): "success" | "failure" | "canceled" | "pending" | "unknown" {
  return value === "success" || value === "failure" || value === "canceled" || value === "pending" ? value : "unknown";
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
    const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes).buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function md5Hex(bytes: Uint8Array): string {
  const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const bitLength = bytes.length * 8;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, bitLength >>> 0, true);
  view.setUint32(paddedLength - 4, Math.floor(bitLength / 0x1_0000_0000), true);

  const shifts = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const constants = Array.from({ length: 64 }, (_, index) => Math.floor(Math.abs(Math.sin(index + 1)) * 0x1_0000_0000) >>> 0);
  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < paddedLength; offset += 64) {
    const words = Array.from({ length: 16 }, (_, index) => view.getUint32(offset + index * 4, true));
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let index = 0; index < 64; index += 1) {
      let mixed: number;
      let wordIndex: number;
      let shiftIndex: number;
      if (index < 16) {
        mixed = (b & c) | (~b & d);
        wordIndex = index;
        shiftIndex = index % 4;
      } else if (index < 32) {
        mixed = (d & b) | (~d & c);
        wordIndex = (5 * index + 1) % 16;
        shiftIndex = 4 + (index % 4);
      } else if (index < 48) {
        mixed = b ^ c ^ d;
        wordIndex = (3 * index + 5) % 16;
        shiftIndex = 8 + (index % 4);
      } else {
        mixed = c ^ (b | ~d);
        wordIndex = (7 * index) % 16;
        shiftIndex = 12 + (index % 4);
      }
      const sum = (a + mixed + constants[index] + words[wordIndex]) >>> 0;
      const rotated = (sum << shifts[shiftIndex]) | (sum >>> (32 - shifts[shiftIndex]));
      [a, b, c, d] = [d, (b + rotated) >>> 0, b, c];
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  return [a0, b0, c0, d0].flatMap((word) => [0, 8, 16, 24].map((shift) => ((word >>> shift) & 0xff).toString(16).padStart(2, "0"))).join("");
}

async function stablePromotionId(operationId: string, candidateId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${operationId}:${candidateId}`));
  const prefix = [...new Uint8Array(digest).slice(0, 12)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `pages_${prefix}`;
}

type ProviderError = Error & { providerStatus?: number };

function providerError(code: string, status?: number): ProviderError {
  const error = new Error(code) as ProviderError;
  if (Number.isInteger(status) && status! >= 100 && status! <= 599) error.providerStatus = status;
  return error;
}

function providerErrorStatus(error: unknown): { errorStatus?: number } {
  const status = error && typeof error === "object" && "providerStatus" in error ? (error as { providerStatus?: unknown }).providerStatus : undefined;
  return typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599 ? { errorStatus: status } : {};
}

function safeErrorCode(error: unknown): string {
  return error instanceof Error && /^[a-z0-9_]+$/.test(error.message) ? error.message : "pages_artifact_invalid";
}

async function refreshLease(config: PagesPromotionConfig, lease: PagesPromotionRequestContext): Promise<boolean> {
  try {
    if (lease.renewLease && !await lease.renewLease()) return false;
    return await config.assertLease(lease);
  }
  catch { return false; }
}

async function readJson(response: Response): Promise<unknown> {
  try { return await response.json(); }
  catch { return null; }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseDeploymentPage(envelope: unknown, page: number): { deployments: unknown[]; totalPages?: number; hasMore: boolean } {
  if (!isRecord(envelope) || envelope.success !== true || !Array.isArray(envelope.result)) {
    throw new Error("pages_deployment_lookup_incomplete");
  }
  const info = envelope.result_info;
  if (info !== undefined && !isRecord(info)) throw new Error("pages_deployment_lookup_incomplete");
  const reportedPage = optionalPageNumber(info, "page");
  const perPage = optionalPageNumber(info, "per_page");
  const count = optionalPageNumber(info, "count");
  const totalCount = optionalPageNumber(info, "total_count");
  const reportedPages = optionalPageNumber(info, "total_pages");
  if (reportedPage !== undefined && reportedPage !== page) throw new Error("pages_deployment_lookup_incomplete");
  if (perPage !== undefined && perPage !== DEPLOYMENT_PAGE_SIZE) throw new Error("pages_deployment_lookup_incomplete");
  if (envelope.result.length > DEPLOYMENT_PAGE_SIZE || (count !== undefined && count !== envelope.result.length)
      || (totalCount !== undefined && (totalCount < envelope.result.length || (totalCount > 0 && envelope.result.length === 0)))) {
    throw new Error("pages_deployment_lookup_incomplete");
  }
  if (reportedPages === 0 && (page !== 1 || envelope.result.length > 0 || (totalCount !== undefined && totalCount > 0))) {
    throw new Error("pages_deployment_lookup_incomplete");
  }
  if (reportedPages !== undefined && totalCount !== undefined && totalCount > 0
      && reportedPages !== Math.ceil(totalCount / DEPLOYMENT_PAGE_SIZE)) {
    throw new Error("pages_deployment_lookup_incomplete");
  }
  const totalPages = reportedPages ?? (totalCount === undefined ? undefined : Math.ceil(totalCount / DEPLOYMENT_PAGE_SIZE));
  if (totalPages !== undefined && totalPages > MAX_DEPLOYMENT_PAGES) throw new Error("pages_deployment_lookup_incomplete");
  if (totalPages !== undefined && page > totalPages && !(totalPages === 0 && page === 1)) {
    throw new Error("pages_deployment_lookup_incomplete");
  }
  if (totalPages !== undefined && page < totalPages && envelope.result.length !== DEPLOYMENT_PAGE_SIZE) {
    throw new Error("pages_deployment_lookup_incomplete");
  }
  return { deployments: envelope.result, totalPages, hasMore: totalPages === undefined ? envelope.result.length === DEPLOYMENT_PAGE_SIZE : page < totalPages };
}

function optionalPageNumber(info: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = info?.[key];
  if (value === undefined) return undefined;
  if (!Number.isSafeInteger(value) || (value as number) < 0) throw new Error("pages_deployment_lookup_incomplete");
  return value as number;
}

function defaultSleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
