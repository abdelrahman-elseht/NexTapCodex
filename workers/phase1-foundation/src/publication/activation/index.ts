import type { D1Database, D1PreparedStatement, R2Bucket } from "../../index";
import { loadPublicationCandidate } from "../candidate/loader";
import { renderPublicationHtml } from "../renderer";
import { buildPublicationManifest, hashSerializedManifest, sha256Hex, verifyPublicationManifest } from "../manifest";
import type { CurrentPublicationRevision, ImageTransformer, OrphanReconciliationFailureReason, PublicationError, PublicationManifestV1, PublicationArtifactKeys, PublicationCandidate, RendererMediaReference } from "../../publication-contracts";
import type { PublicationSnapshotInput } from "../../publication-snapshot";
import type { PagesPendingReason, RouteDiagnostic } from "../static-pages/promotion";
import { preparePublicationMedia, MediaPreparationFailure } from "../media/prepare";
import { cleanupAfterActivation, createD1CleanupStore, OrphanReconciliationError, reconcileCandidateOrphans } from "../recovery/cleanup";
import { acquirePagesTargetLease, assertPagesTargetLease, releaseTerminalPagesTargetLease } from "../pages-target-lease";
import { publishStagedCatalogPayload } from "../../owner-service/catalog-publication";
import type { CatalogPayloadImageArtifact, CatalogPayloadReference, StagedCatalogPayloadReference } from "../../owner-service/catalog-publication";

export type ActivationResult = { ok: true; publicationId: string; version: number; artifactKey: string }
  | { ok: true; pending: true; phase: "preview" | "production"; promotionId: string; deploymentId?: string; routeDiagnostic?: RouteDiagnostic; pendingReason?: PagesPendingReason }
  | { ok: false; error: PublicationError };
export type ActivationOptions = {
  db: D1Database; publicMedia: R2Bucket; privateMedia: R2Bucket; actorSubject: string;
  idempotencyKey: string; now?: () => string; transformer?: ImageTransformer; attemptId?: () => string;
  mediaBaseUrl?: string;
  webAnalyticsToken?: string;
  render?: typeof renderPublicationHtml;
  ownerFence?: { issuer: string; subject: string; operationId: string; grantRevision: number; draftRevision: number; assignmentRevision: number; leaseOwner: string; fencingGeneration: number };
  beforeCommit?: (input: { candidate: PublicationCandidate; snapshot: PublicationSnapshotInput; html: string; mediaReferences: readonly RendererMediaReference[]; expectedCurrent: CurrentPublicationRevision; publicationId: string; version: number }) => Promise<{ ok: true; promotionId?: string; deploymentId?: string; phase?: "preview" | "production"; pending?: boolean } | { ok: false; code: string }>;
  afterCommit?: (input: { candidate: PublicationCandidate; snapshot: PublicationSnapshotInput; html: string; mediaReferences: readonly RendererMediaReference[]; expectedCurrent: CurrentPublicationRevision; publicationId: string; version: number }) => Promise<{ ok: true; promotionId?: string; deploymentId?: string; pending?: boolean; routeDiagnostic?: RouteDiagnostic; pendingReason?: PagesPendingReason } | { ok: false; code: string; providerErrorCode?: string; providerErrorStatus?: number }>;
};

type AcceptedScheduleActivationFence = {
  workId: string;
  scheduleId: string;
  generation: number;
  workOperationId: string;
  workLeaseOwner: string;
  workClaimToken: string;
  acceptedBySubject: string;
  draftRevision: number;
  grantRevision: number;
  assignmentRevision: number;
  acceptedScheduleRevision: number;
  pagesLeaseOwner: string;
  pagesFencingGeneration: number;
};

export type AcceptedScheduleWork = {
  id: string;
  scheduleId: string;
  generation: number;
  operationId: string;
  candidateId: string | null;
  businessId: string;
  pageId: string;
};

export type AcceptedScheduleWorkLease = { owner: string; token: string; expiresAt: string };

export type AcceptedSchedulePublicationHookFactory = (input: {
  work: AcceptedScheduleWork;
  lease: AcceptedScheduleWorkLease;
  pagesLease: { leaseOwner: string; fencingGeneration: number };
  assertLease(): Promise<boolean>;
}) => Promise<Pick<ActivationOptions, "beforeCommit" | "afterCommit">>;

type InternalActivationOptions = ActivationOptions & { scheduleFence?: AcceptedScheduleActivationFence };

/** Activates only the immutable candidate bound to an already accepted, currently claimed schedule work item. */
export async function activateAcceptedScheduleWork(
  options: Omit<ActivationOptions, "actorSubject" | "ownerFence" | "scheduleFence">,
  input: { work: AcceptedScheduleWork; lease: AcceptedScheduleWorkLease; now: string; createPublicationHooks?: AcceptedSchedulePublicationHookFactory },
): Promise<ActivationResult> {
  const { work, lease } = input;
  if (!work.candidateId) return { ok: false, error: { code: "storage_unavailable", store: "d1", operation: "schedule_candidate_missing" } };
  const pagesLeaseOwner = `schedule:${lease.owner}:${work.id}`;
  const leaseNow = (options.now ?? (() => new Date().toISOString()))();
  const acquired = await acquirePagesTargetLease(options.db, {
    operationId: work.operationId,
    leaseOwner: pagesLeaseOwner,
    now: leaseNow,
    leaseExpiresAt: new Date(Date.parse(leaseNow) + 90_000).toISOString(),
  });
  if (acquired.status !== "acquired") return storageError("d1", "schedule_pages_lease");

  let acceptedIntent: { acceptedBySubject: string; draftRevision: number; grantRevision: number; assignmentRevision: number; acceptedScheduleRevision: number } | null = null;
  try {
    const accepted = await options.db.prepare(`SELECT pg.accepted_by_subject AS acceptedBySubject,
        oi.draft_revision AS draftRevision,oi.grant_revision AS grantRevision,
        oi.assignment_revision AS assignmentRevision,w.accepted_schedule_revision AS acceptedScheduleRevision
      FROM page_schedule_generations g JOIN page_schedule_work w
        ON w.schedule_id=g.schedule_id AND w.generation=g.generation
      JOIN page_schedule_page_generations pg
        ON pg.page_id=g.page_id AND pg.business_id=g.business_id
        AND pg.accepted_revision=w.accepted_schedule_revision
      JOIN owner_publication_intents oi
        ON oi.candidate_id=? AND oi.business_id=g.business_id AND oi.page_id=g.page_id
        AND oi.created_by_subject=pg.accepted_by_subject
      WHERE g.schedule_id=? AND g.generation=? AND w.id=? AND w.candidate_id=?`)
      .bind(work.candidateId, work.scheduleId, work.generation, work.id, work.candidateId)
      .first<{ acceptedBySubject: string; draftRevision: number; grantRevision: number; assignmentRevision: number; acceptedScheduleRevision: number }>();
    acceptedIntent = accepted;
  } catch {
    await releaseTerminalPagesTargetLease(options.db, {
      operationId: work.operationId, leaseOwner: pagesLeaseOwner,
      fencingGeneration: acquired.fencingGeneration, terminalStatus: "failed", now: leaseNow,
    });
    return storageError("d1", "schedule_acceptance_lookup");
  }
  if (!acceptedIntent) {
    await releaseTerminalPagesTargetLease(options.db, {
      operationId: work.operationId, leaseOwner: pagesLeaseOwner,
      fencingGeneration: acquired.fencingGeneration, terminalStatus: "failed", now: leaseNow,
    });
    return { ok: false, error: { code: "publication_conflict", conflict: { kind: "candidate_already_consumed", candidateId: work.candidateId, publicationId: `pub_${work.candidateId}` } } };
  }

  const workLeaseCurrent = async () => {
    const row = await options.db.prepare(`SELECT 1 AS valid FROM page_schedule_work
      WHERE id=? AND schedule_id=? AND generation=? AND candidate_id=? AND operation_id=?
        AND state='claimed' AND lease_owner=? AND claim_token=? AND julianday(lease_expires_at)>julianday(?)`)
      .bind(work.id, work.scheduleId, work.generation, work.candidateId, work.operationId,
        lease.owner, lease.token, (options.now ?? (() => new Date().toISOString()))())
      .first<{ valid: number }>();
    return row?.valid === 1;
  };
  const scheduleFence: AcceptedScheduleActivationFence = {
    workId: work.id,
    scheduleId: work.scheduleId,
    generation: work.generation,
    workOperationId: work.operationId,
    workLeaseOwner: lease.owner,
    workClaimToken: lease.token,
    acceptedBySubject: acceptedIntent.acceptedBySubject,
    draftRevision: acceptedIntent.draftRevision,
    grantRevision: acceptedIntent.grantRevision,
    assignmentRevision: acceptedIntent.assignmentRevision,
    acceptedScheduleRevision: acceptedIntent.acceptedScheduleRevision,
    pagesLeaseOwner,
    pagesFencingGeneration: acquired.fencingGeneration,
  };
  const assertLease = async () => await workLeaseCurrent() && await assertPagesTargetLease(options.db, {
    operationId: work.operationId, leaseOwner: pagesLeaseOwner,
    fencingGeneration: acquired.fencingGeneration,
    now: (options.now ?? (() => new Date().toISOString()))(),
  });
  const hooks = input.createPublicationHooks
    ? await input.createPublicationHooks({
      work, lease,
      pagesLease: { leaseOwner: pagesLeaseOwner, fencingGeneration: acquired.fencingGeneration },
      assertLease,
    })
    : {};
  const beforeCommit = hooks.beforeCommit;
  const afterCommit = hooks.afterCommit;
  const result = await activatePublicationWithFence({
    ...options,
    actorSubject: acceptedIntent.acceptedBySubject,
    scheduleFence,
    beforeCommit: async (activation) => {
      if (!await assertLease()) return { ok: false, code: "schedule_or_pages_lease_lost" };
      if (beforeCommit) {
        const result = await beforeCommit(activation);
        return await assertLease() ? result : { ok: false, code: "schedule_or_pages_lease_lost" };
      }
      return options.beforeCommit ? options.beforeCommit(activation) : { ok: true };
    },
    afterCommit: async (activation) => {
      if (!await assertLease()) return { ok: false, code: "schedule_or_pages_lease_lost" };
      if (afterCommit) {
        const result = await afterCommit(activation);
        return await assertLease() ? result : { ok: false, code: "schedule_or_pages_lease_lost" };
      }
      return options.afterCommit ? options.afterCommit(activation) : { ok: true };
    },
  }, work.candidateId);
  await releaseTerminalPagesTargetLease(options.db, {
    operationId: work.operationId,
    leaseOwner: pagesLeaseOwner,
    fencingGeneration: acquired.fencingGeneration,
    terminalStatus: result.ok ? "delivered" : "failed",
    now: (options.now ?? (() => new Date().toISOString()))(),
  });
  return result;
}

const keys: PublicationArtifactKeys = {
  htmlKeyFor: ({ candidateId, attemptId }) => `public/publications/${candidateId}/${attemptId}/index.html`,
  mediaKey: (hash, extension) => `public/media/${hash}.${extension}`,
};

/** Prepares immutable R2 artifacts, verifies every byte, then commits the publication pointer. */
export async function activatePublication(options: ActivationOptions, candidateId: string): Promise<ActivationResult> {
  return activatePublicationWithFence(options, candidateId);
}

type CatalogActivationArtifact = {
  reference: CatalogPayloadReference;
  staged: StagedCatalogPayloadReference;
  images: CatalogPayloadImageArtifact[];
  privateKey?: string;
  privateKeysToDelete: string[];
};

type CatalogResolution =
  | { ok: true; value: CatalogActivationArtifact | null }
  | { ok: false; error: PublicationError };

async function resolveCatalogActivationArtifact(
  options: ActivationOptions,
  businessId: string,
  pageId: string,
  rawReference: PublicationSnapshotInput["catalogPayload"],
): Promise<CatalogResolution> {
  if (!rawReference) return { ok: true, value: null };
  if (!isCatalogPayloadReference(rawReference, businessId, pageId)) {
    return { ok: false, error: { code: "candidate_invalid", candidateId: "catalog", reason: "catalog_payload_reference_invalid" } };
  }
  const row = await options.db.prepare(`SELECT revision,payload_key AS payloadKey,private_payload_key AS privatePayloadKey,
      payload_sha256 AS payloadSha256,payload_byte_length AS payloadByteLength,payload_revision AS payloadRevision,
      payload_images_json AS payloadImagesJson
    FROM page_catalogs WHERE business_id=? AND page_id=?`).bind(businessId,pageId)
    .first<{ revision:number; payloadKey:string|null; privatePayloadKey:string|null; payloadSha256:string|null; payloadByteLength:number|null; payloadRevision:number|null; payloadImagesJson:string|null }>();
  if (!row) return { ok: false, error: { code: "storage_unavailable", store: "d1", operation: "catalog_payload_stage_lookup" } };
  if (row.payloadKey !== rawReference.key || row.payloadSha256 !== rawReference.sha256
    || row.payloadByteLength !== rawReference.byteLength || row.payloadRevision !== rawReference.catalogRevision) {
    const published = await verifyCatalogArtifact(options.publicMedia, rawReference);
    return published
      ? { ok: true, value: { reference: rawReference, staged: { ...rawReference, privateKey: "", publicKey: rawReference.key, images: [] }, images: [], privateKeysToDelete: [] } }
      : { ok: false, error: { code: "candidate_invalid", candidateId: "catalog", reason: "catalog_payload_revision_stale" } };
  }
  if (!row.privatePayloadKey) {
    if (!await verifyCatalogArtifact(options.publicMedia, rawReference)) {
      return { ok: false, error: { code: "manifest_verification_failed", key: rawReference.key, reason: "catalog_payload_missing" } };
    }
    return { ok: true, value: { reference: rawReference, staged: { ...rawReference, privateKey: "", publicKey: rawReference.key, images: [] }, images: [], privateKeysToDelete: [] } };
  }
  let images: CatalogPayloadImageArtifact[];
  try {
    const parsed: unknown = JSON.parse(row.payloadImagesJson ?? "[]");
    if (!Array.isArray(parsed) || !parsed.every(isCatalogImageArtifact)) throw new TypeError("catalog_image_manifest_invalid");
    images = parsed;
  } catch {
    return { ok: false, error: { code: "candidate_invalid", candidateId: "catalog", reason: "catalog_image_manifest_invalid" } };
  }
  const staged: StagedCatalogPayloadReference = {
    ...rawReference, privateKey: row.privatePayloadKey, publicKey: rawReference.key, images,
  };
  return { ok: true, value: {
    reference: rawReference,
    staged,
    images,
    privateKey: row.privatePayloadKey,
    privateKeysToDelete: [row.privatePayloadKey, ...images.map((image) => image.privateKey)],
  } };
}

async function verifyCatalogArtifact(bucket: R2Bucket, reference: CatalogPayloadReference): Promise<boolean> {
  try {
    const object = await bucket.get(reference.key);
    if (!object || object.size !== reference.byteLength || object.httpMetadata?.contentType !== "application/json; charset=utf-8") return false;
    const bytes = new Uint8Array(await new Response(object.body).arrayBuffer());
    return bytes.byteLength === reference.byteLength && await sha256Hex(bytes) === reference.sha256;
  } catch {
    return false;
  }
}

function isCatalogPayloadReference(value: unknown, businessId: string, pageId: string): value is CatalogPayloadReference {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const reference = value as Record<string, unknown>;
  return reference.key === `catalog/${businessId}/${pageId}/${String(reference.sha256)}.json`
    && typeof reference.sha256 === "string" && /^[a-f0-9]{64}$/.test(reference.sha256)
    && Number.isSafeInteger(reference.byteLength) && Number(reference.byteLength) >= 0
    && Number.isSafeInteger(reference.catalogRevision) && Number(reference.catalogRevision) >= 0;
}

function isCatalogImageArtifact(value: unknown): value is CatalogPayloadImageArtifact {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const image = value as Record<string, unknown>;
  return typeof image.privateKey === "string" && image.privateKey.startsWith("staging/publications/")
    && typeof image.publicKey === "string" && image.publicKey.startsWith("public/media/")
    && typeof image.sha256 === "string" && /^[a-f0-9]{64}$/.test(image.sha256)
    && Number.isSafeInteger(image.byteLength) && Number(image.byteLength) > 0
    && image.contentType === "image/webp";
}

async function activatePublicationWithFence(options: InternalActivationOptions, candidateId: string): Promise<ActivationResult> {
  let loaded;
  try { loaded = await loadPublicationCandidate(options.db, candidateId, { allowAcceptedSnapshotRevisions: Boolean(options.scheduleFence) }); }
  catch { return storageError("d1", "load_candidate"); }
  if (!loaded.ok) return loaded;
  const { candidate, snapshot, expectedCurrent, media } = loaded.value;
  if (options.ownerFence && !options.scheduleFence) {
    const catalogState = await options.db.prepare(`SELECT oi.catalog_revision AS candidateCatalogRevision,
        pc.revision AS currentCatalogRevision
      FROM owner_publication_intents oi LEFT JOIN page_catalogs pc
        ON pc.page_id=oi.page_id AND pc.business_id=oi.business_id
      WHERE oi.candidate_id=? AND oi.operation_id=?`)
      .bind(candidate.id,options.ownerFence.operationId)
      .first<{candidateCatalogRevision:number|null;currentCatalogRevision:number|null}>();
    if (!catalogState) return storageError("d1","owner_catalog_revision_lookup");
    if (catalogState.candidateCatalogRevision !== null
      && catalogState.candidateCatalogRevision !== catalogState.currentCatalogRevision) {
      return { ok: false, error: { code: "candidate_invalid", candidateId:candidate.id, reason:"catalog_revision_stale" } };
    }
  }
  const publicationId = `pub_${candidate.id}`;
  let prior: { id: string; version: number; artifact_key: string } | null;
  try {
    prior = await options.db.prepare("SELECT id, version, artifact_key FROM page_publications WHERE id = ?")
      .bind(publicationId).first<{ id: string; version: number; artifact_key: string }>();
  } catch {
    return storageError("d1", "check_prior_publication");
  }
  if (prior) {
    let pointer: { published_publication_id: string | null } | null;
    try {
      pointer = await options.db.prepare("SELECT published_publication_id FROM business_pages WHERE id = ?")
        .bind(candidate.page_id).first<{ published_publication_id: string | null }>();
    } catch {
      return storageError("d1", "check_active_pointer");
    }
    if (pointer?.published_publication_id === publicationId) {
      const orphanFailure = await reconcileOrphans(options, candidateId);
      if (orphanFailure) return storageError("r2", "orphan_reconciliation", orphanFailure);
      if (options.afterCommit) {
        const delivery = await options.afterCommit({ candidate, snapshot, html: "", mediaReferences: [], expectedCurrent, publicationId, version: prior.version })
          .catch(() => ({ ok: false as const, code: "promotion_unavailable" }));
        if (!delivery.ok) return { ok: false, error: { code: "artifact_upload_failed", key: prior.artifact_key, reason: delivery.code } };
        if (delivery.pending) return { ok: true, pending: true, phase: "production", promotionId: delivery.promotionId ?? "", ...(delivery.deploymentId ? { deploymentId: delivery.deploymentId } : {}), ...(delivery.routeDiagnostic ? { routeDiagnostic: delivery.routeDiagnostic } : {}), ...(delivery.pendingReason ? { pendingReason: delivery.pendingReason } : {}) };
      }
      if (!await cleanupCommitted(options, candidate.business_id, publicationId)) return storageError("d1", "activation_cleanup");
      return { ok: true, publicationId, version: prior.version, artifactKey: prior.artifact_key };
    }
    return { ok: false, error: { code: "publication_conflict", conflict: { kind: "candidate_already_consumed", candidateId, publicationId } } };
  }
  let current: Awaited<ReturnType<typeof readCurrent>>;
  try { current = await readCurrent(options.db, candidate); }
  catch { return storageError("d1", "read_current_revision"); }
  if (!current) return storageError("d1", "read_current_revision");
  if (!options.scheduleFence && (current.businessRevision !== expectedCurrent.businessRevision || current.pageRevision !== expectedCurrent.pageRevision)) return stale(candidate, current);
  if (!samePointer(current.activePublication, expectedCurrent.activePublication)) return pointerConflict(expectedCurrent.activePublication, current.activePublication);
  const orphanFailure = await reconcileOrphans(options, candidateId);
  if (orphanFailure) return storageError("r2", "orphan_reconciliation", orphanFailure);
  const publicationVersion = (expectedCurrent.activePublication.version ?? 0) + 1;
  const scope = { candidateId, attemptId: options.attemptId ? options.attemptId() : crypto.randomUUID() };
  const htmlKey = keys.htmlKeyFor(scope);
  const privateAttemptKeys = new Set<string>();
  const publicAttemptKeys = new Set<string>();
  const attemptPrivateMedia = {
    get: (key: string) => options.privateMedia.get(key),
    async put(key: string, value: Parameters<R2Bucket["put"]>[1], putOptions?: Parameters<R2Bucket["put"]>[2]) {
      privateAttemptKeys.add(key);
      return options.privateMedia.put(key, value, putOptions);
    },
  } as R2Bucket;
  const failedAttempt = async (result: ActivationResult): Promise<ActivationResult> => {
    try {
      await Promise.all([options.privateMedia.delete([...privateAttemptKeys]), options.publicMedia.delete([...publicAttemptKeys])]);
    } catch (cleanupError) {
      console.error("publication_attempt_cleanup_failed", { candidateId, attemptId: scope.attemptId, error: message(cleanupError) });
    }
    return result;
  };
  if (media.length && (!options.mediaBaseUrl || !/^https:\/\//.test(options.mediaBaseUrl))) return { ok: false, error: { code: "media_transform_failed", mediaId: media[0].mediaId, reason: "public media base URL is not configured" } };
  const refs: { sourceMediaId: string; slot: string; publicKey: `public/media/${string}.${string}`; width: number; height: number }[] = [];
  const prepared: { key: `public/media/${string}.${string}`; stagingKey: string; bytes: Uint8Array; contentType: string; sourceMediaIds: string[]; width: number; height: number }[] = [];
  for (const source of media) {
    if (!options.transformer) return { ok: false, error: { code: "media_transform_failed", mediaId: source.mediaId, reason: "image transformer is not configured" } };
    let variants;
    try { variants = await preparePublicationMedia(source, candidate.business_id, scope, options.privateMedia, attemptPrivateMedia, options.transformer); }
    catch (error) { return privateAttemptKeys.size ? failedAttempt({ ok: false, error: mapMediaError(error, source.mediaId) }) : { ok: false, error: mapMediaError(error, source.mediaId) }; }
    for (const variant of variants) {
      const key = variant.key as `public/media/${string}.${string}`;
      const stagingKey = variants.find((variant) => variant.key === key)?.stagingKey;
      const object = stagingKey ? await options.privateMedia.get(stagingKey).catch(() => null) : null;
      if (!object || object.size !== variant.byteLength) return failedAttempt({ ok: false, error: { code: "manifest_verification_failed", key, reason: "prepared derivative could not be read" } });
      let bytes: Uint8Array;
      try { bytes = new Uint8Array(await new Response(object.body).arrayBuffer()); }
      catch (error) { return failedAttempt({ ok: false, error: { code: "manifest_verification_failed", key, reason: message(error) } }); }
      privateAttemptKeys.add(stagingKey!);
      prepared.push({ key, stagingKey: stagingKey!, bytes, contentType: variant.contentType, sourceMediaIds: [source.mediaId], width: variant.width, height: variant.height });
      refs.push({ sourceMediaId: source.mediaId, slot: source.mediaId, publicKey: key, width: variant.width, height: variant.height });
    }
  }
  let html: string;
  try { html = (options.render ?? renderPublicationHtml)(snapshot, { mediaReferences: refs, mediaBaseUrl: options.mediaBaseUrl, webAnalyticsToken: options.webAnalyticsToken }); }
  catch (error) { return failedAttempt({ ok: false, error: { code: "render_failed", reason: message(error) } }); }
  const htmlBytes = new TextEncoder().encode(html);
  const stagingHtmlKey = `staging/publications/${candidateId}/${scope.attemptId}/index.html`;
  privateAttemptKeys.add(stagingHtmlKey);
  try { await options.privateMedia.put(stagingHtmlKey, htmlBytes, { httpMetadata: { contentType: "text/html; charset=utf-8", cacheControl: "private, no-store" } }); }
  catch (error) { return failedAttempt({ ok: false, error: { code: "artifact_upload_failed", key: htmlKey, reason: message(error) } }); }
  let manifest: PublicationManifestV1;
  let hashed: { manifestJson: string; manifestSha256: string };
  try {
    manifest = await buildPublicationManifest({ identity: { candidateId, publicationId, publicationVersion }, htmlKey, htmlBytes, media: prepared });
    hashed = await hashSerializedManifest(manifest);
    const privateKeys = new Map<string, string>([[htmlKey, stagingHtmlKey], ...prepared.map((item) => [item.key, item.stagingKey] as [string, string])]);
    const stagedBucket = { get: (key: string) => options.privateMedia.get(privateKeys.get(key) ?? key) };
    await verifyPublicationManifest(stagedBucket, manifest, refs, options.mediaBaseUrl);
  } catch (error) { return failedAttempt({ ok: false, error: { code: "manifest_verification_failed", reason: message(error) } }); }
  try {
    for (const artifact of [{ key: htmlKey, stagingKey: stagingHtmlKey, bytes: htmlBytes, contentType: "text/html; charset=utf-8" }, ...prepared]) {
      publicAttemptKeys.add(artifact.key);
      await options.publicMedia.put(artifact.key, artifact.bytes, { httpMetadata: { contentType: artifact.contentType, cacheControl: artifact.contentType.startsWith("text/html") ? "public, max-age=60" : "public, max-age=31536000, immutable" } });
    }
    await verifyPublicationManifest(options.publicMedia, manifest, refs, options.mediaBaseUrl);
  } catch (error) { return failedAttempt({ ok: false, error: { code: "manifest_verification_failed", reason: message(error) } }); }
  const verifiedAt = (options.now ?? (() => new Date().toISOString()))();
  if (options.beforeCommit) {
    const promotion = await options.beforeCommit({
      candidate,
      snapshot,
      html,
      mediaReferences: refs,
      expectedCurrent,
      publicationId,
      version: publicationVersion,
    }).catch((error) => {
      console.error("publication_precommit_hook_failed", { candidateId, error: message(error) });
      return { ok: false as const, code: "promotion_unavailable" };
    });
    if (!promotion.ok) return failedAttempt({ ok: false, error: { code: "artifact_upload_failed", key: htmlKey, reason: promotion.code } });
    if (promotion.pending) {
      try { await options.privateMedia.delete([...privateAttemptKeys]); }
      catch (error) { console.error("publication_private_staging_cleanup_failed", { candidateId, attemptId: scope.attemptId, error: message(error) }); }
      return { ok: true, pending: true, phase: promotion.phase ?? "preview", promotionId: promotion.promotionId ?? "", ...(promotion.deploymentId ? { deploymentId: promotion.deploymentId } : {}) };
    }
  }
  const catalogArtifact = await resolveCatalogActivationArtifact(options, candidate.business_id, candidate.page_id, snapshot.catalogPayload);
  if (!catalogArtifact.ok) return failedAttempt({ ok: false, error: catalogArtifact.error });
  if (catalogArtifact.value) {
    if (catalogArtifact.value.privateKey) {
      const expectedKeys = [...catalogArtifact.value.images.map((image) => image.publicKey), catalogArtifact.value.reference.key];
      const existing = new Set<string>();
      for (const key of expectedKeys) if (await options.publicMedia.head(key)) existing.add(key);
      for (const key of expectedKeys) if (!existing.has(key)) publicAttemptKeys.add(key);
      const published = await publishStagedCatalogPayload({
        privateBucket: options.privateMedia,
        publicBucket: options.publicMedia,
        publication: catalogArtifact.value.staged,
      });
      if (!published.ok) return failedAttempt({ ok: false, error: { code: "manifest_verification_failed", reason: `catalog_payload_${published.code}` } });
    } else if (!await verifyCatalogArtifact(options.publicMedia, catalogArtifact.value.reference)) {
      return { ok: false, error: { code: "manifest_verification_failed", key: catalogArtifact.value.reference.key, reason: "catalog_payload_missing" } };
    }
  }
  const commit = await commitActivation(options.db, { candidate, expectedCurrent, publicationId, publicationVersion, htmlKey, snapshotJson: candidate.snapshot_json, manifest, manifestJson: hashed.manifestJson, manifestSha256: hashed.manifestSha256, actor: options.actorSubject, verifiedAt, ownerFence: options.ownerFence, scheduleFence: options.scheduleFence,
    ...(catalogArtifact.value ? { catalogPublication: catalogArtifact.value.reference } : {}),
    ...(catalogArtifact.value?.privateKey ? { clearCatalogStage: catalogArtifact.value.privateKey } : {}),
  });
  if (!commit.ok) return failedAttempt(commit);
  if (catalogArtifact.ok && catalogArtifact.value?.privateKeysToDelete.length) {
    await options.privateMedia.delete(catalogArtifact.value.privateKeysToDelete).catch((error) => {
      console.warn("catalog_private_stage_cleanup_failed", { objectCount: catalogArtifact.value!.privateKeysToDelete.length, error: message(error) });
    });
  }
  if (options.afterCommit) {
    const delivery = await options.afterCommit({ candidate, snapshot, html, mediaReferences: refs, expectedCurrent, publicationId, version: publicationVersion })
      .catch((error: unknown) => ({ ok: false as const, code: "promotion_unavailable", ...providerErrorDetails(error) }));
    if (!delivery.ok) return { ok: false, error: { code: "artifact_upload_failed", key: htmlKey, reason: delivery.code,
      ...(delivery.providerErrorCode ? { providerErrorCode: delivery.providerErrorCode } : {}),
      ...(delivery.providerErrorStatus ? { providerErrorStatus: delivery.providerErrorStatus } : {}) } };
    if (delivery.pending) return { ok: true, pending: true, phase: "production", promotionId: delivery.promotionId ?? "", ...(delivery.deploymentId ? { deploymentId: delivery.deploymentId } : {}), ...(delivery.routeDiagnostic ? { routeDiagnostic: delivery.routeDiagnostic } : {}), ...(delivery.pendingReason ? { pendingReason: delivery.pendingReason } : {}) };
  }
  try { await options.privateMedia.delete([...privateAttemptKeys]); }
  catch (error) { console.error("publication_private_staging_cleanup_failed", { candidateId, attemptId: scope.attemptId, error: message(error) }); }
  if (!await cleanupCommitted(options, candidate.business_id, publicationId)) return storageError("d1", "activation_cleanup");
  return { ok: true, publicationId, version: publicationVersion, artifactKey: htmlKey };
}

function providerErrorDetails(error: unknown): { providerErrorCode?: string; providerErrorStatus?: number } {
  if (!error || typeof error !== "object") return {};
  const details = error as Record<string, unknown>;
  const messageCode = error instanceof Error && /^[a-z0-9_]{1,100}$/.test(error.message) ? error.message : undefined;
  const code = typeof details.errorCode === "string" && /^[a-z0-9_]{1,100}$/.test(details.errorCode)
    ? details.errorCode
    : messageCode;
  const status = details.errorStatus ?? details.providerStatus;
  return {
    ...(code ? { providerErrorCode: code } : {}),
    ...(Number.isInteger(status) && Number(status) >= 100 && Number(status) <= 599 ? { providerErrorStatus: Number(status) } : {}),
  };
}

async function cleanupCommitted(options: ActivationOptions, businessId: string, publicationId: string): Promise<boolean> {
  try {
    await cleanupAfterActivation({
      businessId,
      activatedPublicationId: publicationId,
      store: createD1CleanupStore(options.db),
      publicMedia: {
        delete: (keys) => options.publicMedia.delete([...keys]),
        head: (key) => options.publicMedia.head(key),
      },
      privateMedia: {
        delete: (keys) => options.privateMedia.delete([...keys]),
        head: (key) => options.privateMedia.head(key),
      },
    });
    return true;
  } catch {
    return false;
  }
}

async function reconcileOrphans(options: ActivationOptions, candidateId: string): Promise<OrphanReconciliationFailureReason | null> {
  try {
    await reconcileCandidateOrphans({
      candidateId,
      store: createD1CleanupStore(options.db),
      publicMedia: options.publicMedia,
      privateMedia: options.privateMedia,
    });
    return null;
  } catch (error) {
    const reason = error instanceof OrphanReconciliationError ? error.reason : "orphan_reconciliation_failed";
    console.error("publication_orphan_reconciliation_failed", { reason });
    return reason;
  }
}

async function commitActivation(db: D1Database, x: { candidate: PublicationCandidate; expectedCurrent: Awaited<ReturnType<typeof readCurrent>> extends infer T ? NonNullable<T> : never; publicationId: string; publicationVersion: number; htmlKey: string; snapshotJson: string; manifest: PublicationManifestV1; manifestJson: string; manifestSha256: string; actor: string; verifiedAt: string; ownerFence?: ActivationOptions["ownerFence"]; scheduleFence?: AcceptedScheduleActivationFence; catalogPublication?: CatalogPayloadReference; clearCatalogStage?: string }): Promise<ActivationResult> {
  const { candidate: c, expectedCurrent: expected } = x;
  const pointer = expected.activePublication.publicationId;
  const pointerSql = pointer === null ? "published_publication_id IS NULL" : "published_publication_id = ?";
  const pointerParams = pointer === null ? [] : [pointer];
  const ownerGuard = x.ownerFence ? `AND EXISTS (SELECT 1 FROM owner_publication_intents oi
      JOIN owner_identities i ON i.issuer=? AND i.subject=? AND i.active=1
      JOIN owner_memberships m ON m.identity_id=i.id AND m.business_id=oi.business_id AND m.active=1
      JOIN owner_service_settings ss ON ss.business_id=oi.business_id AND ss.enabled=1 AND ss.grant_revision=?
      JOIN pages_target_lease l ON l.target_id=1 AND l.state='active' AND l.operation_id=?
        AND l.lease_owner=? AND l.generation=? AND l.lease_expires_at>?
      WHERE oi.candidate_id=? AND oi.operation_id=? AND oi.grant_revision=? AND oi.draft_revision=? AND oi.assignment_revision=?
        AND (m.role='owner' OR EXISTS (SELECT 1 FROM owner_page_grants g WHERE g.membership_id=m.id
          AND g.business_id=oi.business_id AND g.page_id=oi.page_id AND g.capability='page:publish'))
        AND COALESCE((SELECT revision FROM owner_page_drafts WHERE page_id=oi.page_id AND business_id=oi.business_id),0)=oi.draft_revision
        AND COALESCE((SELECT revision FROM page_assignment_revisions WHERE page_id=oi.page_id AND business_id=oi.business_id),0)=?
        AND (oi.catalog_revision IS NULL OR EXISTS (SELECT 1 FROM page_catalogs pc
          WHERE pc.page_id=oi.page_id AND pc.business_id=oi.business_id AND pc.revision=oi.catalog_revision)))` : "";
  const ownerValues = x.ownerFence ? [x.ownerFence.issuer,x.ownerFence.subject,x.ownerFence.grantRevision,
    x.ownerFence.operationId,x.ownerFence.leaseOwner,x.ownerFence.fencingGeneration,x.verifiedAt,
    c.id,x.ownerFence.operationId,x.ownerFence.grantRevision,x.ownerFence.draftRevision,x.ownerFence.assignmentRevision,x.ownerFence.assignmentRevision] : [];
  const scheduleGuard = x.scheduleFence ? `AND EXISTS (SELECT 1 FROM page_schedule_work w
      JOIN page_schedule_jobs j ON j.id=w.schedule_id
      JOIN page_schedule_generations g ON g.schedule_id=w.schedule_id AND g.generation=w.generation
      JOIN page_schedule_page_generations pg ON pg.page_id=g.page_id AND pg.business_id=g.business_id
        AND pg.accepted_revision=w.accepted_schedule_revision
      JOIN page_schedule_pages sp ON sp.page_id=g.page_id AND sp.business_id=g.business_id
      JOIN owner_publication_intents oi ON oi.candidate_id=w.candidate_id
      JOIN publication_candidates c ON c.id=w.candidate_id AND c.business_id=g.business_id AND c.page_id=g.page_id
      JOIN business_pages p ON p.id=g.page_id AND p.business_id=g.business_id
      JOIN pages_target_lease l ON l.target_id=1
      WHERE w.id=? AND w.schedule_id=? AND w.generation=? AND w.candidate_id=?
        AND w.operation_id=? AND w.state='claimed' AND w.lease_owner=? AND w.claim_token=?
        AND julianday(w.lease_expires_at)>julianday(?)
        AND j.generation=w.generation AND j.state IN ('scheduled','live')
        AND j.business_id=c.business_id AND j.page_id=c.page_id
        AND w.accepted_schedule_revision=?
        AND pg.accepted_revision=w.accepted_schedule_revision
        AND sp.accepted_revision=w.accepted_schedule_revision
        AND pg.accepted_by_subject=? AND pg.business_id=? AND pg.page_id=?
        AND pg.owner_timezone=p.owner_timezone
        AND pg.business_revision=? AND pg.page_revision=?
        AND oi.business_id=g.business_id AND oi.page_id=g.page_id
        AND oi.created_by_subject=pg.accepted_by_subject
        AND oi.draft_revision=pg.draft_revision AND oi.grant_revision=pg.grant_revision
        AND oi.assignment_revision=pg.assignment_revision
        AND c.created_by_subject=pg.accepted_by_subject AND c.business_revision=? AND c.page_revision=?
        AND l.state='active' AND l.operation_id=? AND l.lease_owner=?
        AND l.generation=? AND julianday(l.lease_expires_at)>julianday(?))` : "";
  const scheduleValues = x.scheduleFence ? [x.scheduleFence.workId,x.scheduleFence.scheduleId,x.scheduleFence.generation,
    c.id,x.scheduleFence.workOperationId,x.scheduleFence.workLeaseOwner,x.scheduleFence.workClaimToken,x.verifiedAt,
    x.scheduleFence.acceptedScheduleRevision,x.scheduleFence.acceptedBySubject,c.business_id,c.page_id,
    c.business_revision,c.page_revision,
    c.business_revision,c.page_revision,x.scheduleFence.workOperationId,
    x.scheduleFence.pagesLeaseOwner,x.scheduleFence.pagesFencingGeneration,x.verifiedAt] : [];
  const activationGuard = x.scheduleFence ? scheduleGuard : ownerGuard;
  const activationValues = x.scheduleFence ? scheduleValues : ownerValues;
  const catalogRecord = x.catalogPublication ? db.prepare(`INSERT INTO owner_catalog_publications
      (publication_id,page_id,catalog_revision,payload_key,byte_length,content_sha256,verified_at)
    SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM page_publications WHERE id=? AND page_id=?)
      ON CONFLICT(publication_id) DO NOTHING`)
    .bind(x.publicationId,c.page_id,x.catalogPublication.catalogRevision,x.catalogPublication.key,
      x.catalogPublication.byteLength,x.catalogPublication.sha256,x.verifiedAt,x.publicationId,c.page_id) : null;
  const batch: D1PreparedStatement[] = [
    db.prepare(`INSERT INTO page_publications (id,page_id,version,snapshot_json,artifact_key,manifest_json,manifest_sha256,published_by_subject,verified_at,created_at)
      SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM publication_candidates WHERE id=? AND status='pending_artifacts')
      AND EXISTS (SELECT 1 FROM businesses WHERE id=?${x.scheduleFence ? "" : " AND draft_revision=?"})
      AND EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?${x.scheduleFence ? "" : " AND draft_revision=?"} AND ${pointerSql}) ${activationGuard}`)
      .bind(x.publicationId,c.page_id,x.publicationVersion,x.snapshotJson,x.htmlKey,x.manifestJson,x.manifestSha256,x.actor,x.verifiedAt,x.verifiedAt,c.id,
        ...(x.scheduleFence ? [c.business_id] : [c.business_id,c.business_revision]),c.page_id,c.business_id,
        ...(x.scheduleFence ? [] : [c.page_revision]),...pointerParams,...activationValues),
    db.prepare(`UPDATE business_pages SET published_publication_id=?, is_active=1, updated_at=? WHERE id=? AND business_id=?${x.scheduleFence ? "" : " AND draft_revision=?"} AND ${pointerSql}
      AND EXISTS (SELECT 1 FROM businesses WHERE id=?${x.scheduleFence ? "" : " AND draft_revision=?"})
      AND EXISTS (SELECT 1 FROM publication_candidates WHERE id=? AND status='pending_artifacts')
      AND EXISTS (SELECT 1 FROM page_publications WHERE id=? AND page_id=?) ${activationGuard}`)
      .bind(x.publicationId,x.verifiedAt,c.page_id,c.business_id,...(x.scheduleFence ? [] : [c.page_revision]),...pointerParams,
        c.business_id,...(x.scheduleFence ? [] : [c.business_revision]),c.id,x.publicationId,c.page_id,...activationValues),
    ...x.manifest.media.map(item => db.prepare("INSERT INTO publication_media (publication_id,object_key,sha256) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND published_publication_id=?)")
      .bind(x.publicationId,item.key,item.sha256,c.page_id,x.publicationId)),
    ...(catalogRecord ? [catalogRecord] : []),
    ...(x.clearCatalogStage ? [db.prepare(`UPDATE page_catalogs SET private_payload_key=NULL
      WHERE page_id=? AND revision=? AND payload_key=? AND private_payload_key=?
        AND EXISTS(SELECT 1 FROM business_pages WHERE id=? AND published_publication_id=?)`)
      .bind(c.page_id,x.catalogPublication!.catalogRevision,x.catalogPublication!.key,x.clearCatalogStage,c.page_id,x.publicationId)] : []),
    db.prepare("INSERT INTO audit_events (id,actor_subject,action,entity_type,entity_id,details_json,created_at) SELECT ?,?,'publication.activated','page_publication',?,?,? WHERE EXISTS (SELECT 1 FROM business_pages WHERE id=? AND published_publication_id=?)")
      .bind(crypto.randomUUID(),x.actor,x.publicationId,JSON.stringify({ pageId:c.page_id, version:x.publicationVersion, candidateId:c.id }),x.verifiedAt,c.page_id,x.publicationId),
  ];
  try {
    const result = await db.batch(batch);
    // D1 batches may succeed while a conditional statement changes zero rows.
    if (result.some(item => !item.success)) return storageError("d1", "activation_batch");
    if (result[0]?.meta.changes !== 1 || result[1]?.meta.changes !== 1
      || (catalogRecord && result[2 + x.manifest.media.length]?.meta.changes !== 1)
      || result[result.length - 1]?.meta.changes !== 1) {
      let current: Awaited<ReturnType<typeof readCurrent>>;
      try { current = await readCurrent(db,c); }
      catch { return storageError("d1", "read_current_revision_after_conflict"); }
      if (!current) return storageError("d1", "read_current_revision_after_conflict");
      if (current && (current.businessRevision !== c.business_revision || current.pageRevision !== c.page_revision)) return stale(c,current);
      if (current && !samePointer(current.activePublication,expected.activePublication)) return pointerConflict(expected.activePublication,current.activePublication);
      return { ok: false, error: { code: "publication_conflict", conflict: { kind: "candidate_already_consumed", candidateId:c.id, publicationId:x.publicationId } } };
    }
    return { ok: true, publicationId:x.publicationId, version:x.publicationVersion, artifactKey:x.htmlKey };
  } catch { return storageError("d1", "activation_batch"); }
}

async function readCurrent(db:D1Database,c:PublicationCandidate) {
  const row = await db.prepare(`SELECT b.draft_revision businessRevision,p.draft_revision pageRevision,p.published_publication_id publicationId,(SELECT version FROM page_publications WHERE id=p.published_publication_id AND page_id=p.id) version FROM businesses b JOIN business_pages p ON p.business_id=b.id WHERE b.id=? AND p.id=?`)
    .bind(c.business_id,c.page_id)
    .first<{businessRevision:number;pageRevision:number;publicationId:string|null;version:number|null}>();
  return row ? {businessRevision:row.businessRevision,pageRevision:row.pageRevision,activePublication:{publicationId:row.publicationId,version:row.publicationId===null?null:row.version}} : null;
}
function stale(c:PublicationCandidate,current:NonNullable<Awaited<ReturnType<typeof readCurrent>>>):ActivationResult{return {ok:false,error:{code:"publication_conflict",conflict:{kind:"stale_candidate",expectedBusinessRevision:c.business_revision,actualBusinessRevision:current.businessRevision,expectedPageRevision:c.page_revision,actualPageRevision:current.pageRevision}}};}
function pointerConflict(expected:NonNullable<Awaited<ReturnType<typeof readCurrent>>>["activePublication"],actual:NonNullable<Awaited<ReturnType<typeof readCurrent>>>["activePublication"]):ActivationResult{return {ok:false,error:{code:"publication_conflict",conflict:{kind:"active_pointer_changed",expected,actual}}};}
function samePointer(a:{publicationId:string|null;version:number|null},b:{publicationId:string|null;version:number|null}){return a.publicationId===b.publicationId&&a.version===b.version;}
function storageError(store:"d1"|"r2",operation:string,reason?:OrphanReconciliationFailureReason):ActivationResult{return {ok:false,error:{code:"storage_unavailable",store,operation,...(reason?{reason}:{})}};}
function message(error:unknown){return error instanceof Error?error.message:String(error);}
function mapMediaError(error: unknown, mediaId: string): PublicationError {
  if (error instanceof MediaPreparationFailure) {
    const detail = error.detail;
    if (detail.code === "media_missing" || detail.code === "media_owner_mismatch" || detail.code === "media_hash_mismatch" || detail.code === "media_transform_failed" || detail.code === "avif_decode_unavailable" || detail.code === "artifact_upload_failed") return detail;
    return { code: "manifest_verification_failed", key: "key" in detail ? detail.key : undefined, reason: detail.code };
  }
  return { code: "media_transform_failed", mediaId, reason: message(error) };
}
