// Owns content-addressed catalog publication, stable references, rollback, and reference repair. The stable reference
// `catalogs/<pageId>/current.json` is kept a day by the CDN, so every write of it purges its URL (repairCatalogReference);
// a failed purge leaves the reconciliation row and the cron repairs it (scheduled-work.ts).
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { activateCatalogPublication, catalogImageIds, prepareCatalogPublication } from "./catalog";
import type { PlanEntitlements } from "./entitlements";
import { CATALOG_SNAPSHOT_MAX_BYTES } from "./catalog-limits";
import { sha256Hex } from "./digests";
import { DomainError } from "./errors";
import { verifyR2Object } from "./operations";
import { loadPublicationMedia, transformCatalogMedia } from "./publication-media";
import { STATIC_PAGE_CACHE_CONTROL, purgePublicUrls, type StaticHostEnvironment } from "./public-static-host";
import { publicDerivativeStatements, writePublicDerivatives } from "./publication-media/derivatives";

export interface CatalogPublicationEnvironment extends Pick<StaticHostEnvironment, "PUBLIC_PROFILE_ORIGIN" | "CACHE_PURGE_ZONE_ID" | "CACHE_PURGE_API_TOKEN" | "fetchExternal"> {
  DB: D1Database; PUBLIC_OUTPUT: R2Bucket; PRIVATE_MEDIA: R2Bucket;
}
export interface CatalogArtifactResult {
  pageId: string; revision: number; artifactKey: string; sha256: string; byteLength: number;
  referenceKey: string; referenceStatus: "active" | "pending";
}

export async function publishCatalogArtifact(env: CatalogPublicationEnvironment, input: {
  businessId: string; pageId: string; expectedRevision: number; actorId: string; publishedAt: string;
  /** The business's plan when the caller has just read it. */
  plan?: PlanEntitlements;
}): Promise<CatalogArtifactResult> {
  const linked = await env.DB.prepare("SELECT 1 AS linked FROM branch_catalog_links WHERE page_id=?")
    .bind(input.pageId).first<{ linked: number }>();
  if (linked) throw new DomainError("linked_catalog_is_read_only", 409);
  // no link, so the menu is the page's own; the menu and the photo sources are read together
  const candidateRead = prepareCatalogPublication(env.DB, input, { ownCatalog: true, ...(input.plan ? { plan: input.plan } : {}) });
  const mediaRead = loadPublicationMedia(env.DB, input.pageId, input.businessId, []);
  await Promise.allSettled([candidateRead, mediaRead]);
  const candidate = await candidateRead;
  // Product photos are published as public derivatives exactly as page publication makes them. The stored snapshot keeps
  // private ids (page publication transforms it); only the public artifact references public ids.
  const sourceRows = await mediaRead;
  const imageIds = new Set(catalogImageIds(candidate));
  for (const asset of sourceRows) {
    if (imageIds.has(asset.id) && asset.companionAssetId) imageIds.add(asset.companionAssetId);
  }
  const sources = sourceRows.filter((asset) => imageIds.has(asset.id));
  const publicCatalog = transformCatalogMedia(candidate, new Map(sources.map((asset) => [asset.id, asset])));
  const bytes = new TextEncoder().encode(JSON.stringify(publicCatalog));
  if (bytes.byteLength > CATALOG_SNAPSHOT_MAX_BYTES) throw new DomainError("catalog_snapshot_too_large", 400);
  const sha256 = await sha256Hex(bytes);
  const artifactKey = catalogArtifactKey(input.pageId, sha256);
  await writePublicDerivatives(env, sources);
  if (sources.length > 0) await env.DB.batch(publicDerivativeStatements(env.DB, sources, input.publishedAt));
  await putAndVerify(env.PUBLIC_OUTPUT, artifactKey, bytes, sha256, "application/json", "public, max-age=31536000, immutable");
  await activateCatalogPublication(env.DB, input, candidate,
    { key: artifactKey, sha256, byteLength: bytes.byteLength });
  const referenceKey = catalogReferenceKey(input.pageId);
  const referenceStatus = await repairCatalogReference(env, input.pageId, input.publishedAt);
  return { pageId: input.pageId, revision: candidate.revision, artifactKey, sha256,
    byteLength: bytes.byteLength, referenceKey, referenceStatus };
}

export async function rollbackCatalogArtifact(env: CatalogPublicationEnvironment, input: {
  businessId: string; pageId: string; expectedPublishedRevision: number; targetRevision: number;
  actorId: string; rolledBackAt: string;
}): Promise<CatalogArtifactResult> {
  if (input.targetRevision <= 0 || input.targetRevision === input.expectedPublishedRevision) {
    throw new DomainError("invalid_catalog_rollback_target", 400);
  }
  const page = await env.DB.prepare(`SELECT p.id FROM business_pages p JOIN businesses b ON b.id=p.business_id
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL AND b.status='active'`)
    .bind(input.pageId, input.businessId).first<{ id: string }>();
  if (!page) throw new DomainError("page_not_found", 404);
  const artifact = await resolveArtifact(env.DB, input.pageId, input.targetRevision);
  if (!artifact) throw new DomainError("catalog_rollback_artifact_missing", 409);
  const checked = await verifyR2Object(env.PUBLIC_OUTPUT, artifact.key, {
    sha256: artifact.sha256, byteLength: artifact.byteLength,
  });
  if (!checked.matches) throw new DomainError("catalog_rollback_artifact_invalid", 502);
  const writes = await env.DB.batch([
    env.DB.prepare(`UPDATE page_catalogs SET published_revision=? WHERE page_id=? AND published_revision=?
      AND EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?)`)
      .bind(input.targetRevision, input.pageId, input.expectedPublishedRevision, input.pageId, input.businessId),
    env.DB.prepare(`INSERT INTO page_catalogs(page_id,revision,updated_at)
      SELECT page_id,revision,updated_at FROM page_catalogs WHERE page_id=? AND changes()=0`).bind(input.pageId),
    env.DB.prepare(`INSERT INTO catalog_reference_reconciliation
      (page_id,business_id,revision,artifact_key,artifact_sha256,artifact_bytes,attempts,last_error_code,updated_at)
      SELECT ?,?,?,?,?,?,0,NULL,? WHERE EXISTS (SELECT 1 FROM page_catalogs WHERE page_id=? AND published_revision=?)
      ON CONFLICT(page_id) DO UPDATE SET business_id=excluded.business_id,revision=excluded.revision,
        artifact_key=excluded.artifact_key,artifact_sha256=excluded.artifact_sha256,artifact_bytes=excluded.artifact_bytes,
        attempts=0,last_error_code=NULL,updated_at=excluded.updated_at`)
      .bind(input.pageId, input.businessId, input.targetRevision, artifact.key, artifact.sha256,
        artifact.byteLength, input.rolledBackAt, input.pageId, input.targetRevision),
    env.DB.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'catalog.rollback',?,'catalog',?,'succeeded',?,? WHERE EXISTS
      (SELECT 1 FROM page_catalogs WHERE page_id=? AND published_revision=?)`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.pageId,
        JSON.stringify({ fromRevision: input.expectedPublishedRevision, toRevision: input.targetRevision }),
        input.rolledBackAt, input.pageId, input.targetRevision),
  ]);
  if (writes.some((write) => !write.success) || writes[0]?.meta.changes !== 1 || writes[3]?.meta.changes !== 1) {
    throw new DomainError("revision_conflict", 409);
  }
  const referenceStatus = await repairCatalogReference(env, input.pageId, input.rolledBackAt);
  return { pageId: input.pageId, revision: input.targetRevision, artifactKey: artifact.key,
    sha256: artifact.sha256, byteLength: artifact.byteLength, referenceKey: catalogReferenceKey(input.pageId), referenceStatus };
}

export async function repairCatalogReference(
  env: CatalogPublicationEnvironment, pageId: string, now: string,
): Promise<"active" | "pending"> {
  const pending = await env.DB.prepare(`SELECT r.business_id AS businessId,r.revision,r.artifact_key AS artifactKey,
      r.artifact_sha256 AS sha256,r.artifact_bytes AS byteLength
    FROM catalog_reference_reconciliation r JOIN page_catalogs c ON c.page_id=r.page_id AND c.published_revision=r.revision
    WHERE r.page_id=?`).bind(pageId).first<{ businessId: string; revision: number; artifactKey: string; sha256: string; byteLength: number }>();
  if (!pending) return "active";
  try {
    const checked = await verifyR2Object(env.PUBLIC_OUTPUT, pending.artifactKey,
      { sha256: pending.sha256, byteLength: pending.byteLength });
    if (!checked.matches) throw new DomainError("catalog_reference_artifact_invalid", 502);
    const reference = { pageId, revision: pending.revision, artifactKey: pending.artifactKey,
      sha256: pending.sha256, byteLength: pending.byteLength };
    const bytes = new TextEncoder().encode(JSON.stringify(reference));
    const referenceKey = catalogReferenceKey(pageId);
    // R2's conditional write prevents a repair that read an older D1 outbox
    // row from replacing a pointer written by a newer publication meanwhile.
    const currentReference = await env.PUBLIC_OUTPUT.get(referenceKey);
    const referenceWrite = await env.PUBLIC_OUTPUT.put(referenceKey, bytes, {
      onlyIf: currentReference ? { etagMatches: currentReference.etag } : { etagDoesNotMatch: "*" },
      httpMetadata: { contentType: "application/json", cacheControl: STATIC_PAGE_CACHE_CONTROL },
      customMetadata: { sha256: await sha256Hex(bytes), revision: String(pending.revision) },
    });
    if (!referenceWrite) throw new DomainError("catalog_reference_write_raced", 409);
    const refHash = await sha256Hex(bytes);
    const refChecked = await verifyR2Object(env.PUBLIC_OUTPUT, referenceKey, { sha256: refHash, byteLength: bytes.byteLength });
    if (!refChecked.matches) throw new DomainError("catalog_reference_integrity_failed", 502);
    // The CDN keeps the reference a day, so its URL is purged before the repair row is cleared: a failed purge keeps the row.
    await purgePublicUrls(env, [`/${referenceKey}`]);
    const removed = await env.DB.prepare(`DELETE FROM catalog_reference_reconciliation
      WHERE page_id=? AND revision=? AND artifact_key=?`).bind(pageId, pending.revision, pending.artifactKey).run();
    if (!removed.success) throw new DomainError("catalog_reference_reconcile_update_failed", 500);
    return "active";
  } catch (error) {
    await env.DB.prepare(`UPDATE catalog_reference_reconciliation SET attempts=attempts+1,last_error_code=?,updated_at=?
      WHERE page_id=? AND revision=?`).bind(error instanceof DomainError ? error.code : "storage_failure", now,
      pageId, pending.revision).run();
    return "pending";
  }
}

function catalogArtifactKey(pageId: string, sha256: string): string {
  return `catalogs/${encodeURIComponent(pageId)}/${sha256}.json`;
}

function catalogReferenceKey(pageId: string): string {
  return `catalogs/${encodeURIComponent(pageId)}/current.json`;
}

async function resolveArtifact(db: D1Database, pageId: string, revision: number): Promise<{ key: string; sha256: string; byteLength: number } | null> {
  const saved = await db.prepare(`SELECT artifact_key AS key,artifact_sha256 AS sha256,artifact_bytes AS byteLength
    FROM catalog_publications WHERE page_id=? AND revision=? AND artifact_key IS NOT NULL`)
    .bind(pageId, revision).first<{ key: string; sha256: string; byteLength: number }>();
  if (saved) return saved;
  const publication = await db.prepare(`SELECT manifest_json FROM page_publications
    WHERE page_id=? AND catalog_revision=? ORDER BY version DESC LIMIT 1`).bind(pageId, revision)
    .first<{ manifest_json: string }>();
  if (!publication) return null;
  try {
    const manifest = JSON.parse(publication.manifest_json) as { catalog?: { key?: string; sha256?: string; byteLength?: number } };
    const catalog = manifest.catalog;
    if (!catalog?.key || !catalog.sha256 || !Number.isSafeInteger(catalog.byteLength)) return null;
    return { key: catalog.key, sha256: catalog.sha256, byteLength: catalog.byteLength! };
  } catch { return null; }
}

async function putAndVerify(bucket: R2Bucket, key: string, bytes: Uint8Array, sha256: string,
  contentType: string, cacheControl: string): Promise<void> {
  try {
    await bucket.put(key, bytes, { onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: { contentType, cacheControl }, customMetadata: { sha256, byteLength: String(bytes.byteLength) } });
    const checked = await verifyR2Object(bucket, key, { sha256, byteLength: bytes.byteLength });
    if (!checked.matches) throw new DomainError("catalog_artifact_integrity_failed", 502);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw new DomainError("catalog_artifact_write_failed", 502);
  }
}
