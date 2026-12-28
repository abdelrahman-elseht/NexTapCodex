// Owns rolling a page back to one of its earlier verified publications: the integrity checks of its R2 manifest, HTML,
// photos and catalog, and the revision-fenced pointer swap with its audit event and operation receipt. Moved unchanged
// out of publication.ts, which owns publishing and re-exports rollbackPublication.
import type { D1PreparedStatement, R2Bucket } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { readIdempotentResult, requestDigest, verifyR2Object } from "./operations";
import { sha256Hex } from "./digests";
import { queueStaticPageStatement, refreshStaticPage } from "./public-static-host";
import { restoreSnapshot, SNAPSHOT_WHOLE } from "./publication-archive";
import type { PublicationEnvironment } from "./publication";

interface PublicationRow {
  id: string;
  page_id: string;
  business_id: string;
  version: number;
  html_key: string;
  html_sha256: string;
  html_bytes: number;
  manifest_json: string;
  manifest_key: string | null;
  manifest_sha256: string | null;
  manifest_bytes: number | null;
}

export async function rollbackPublication(
  env: PublicationEnvironment,
  input: { actorId: string; businessId: string; pageId: string; publicationId: string; expectedVersion: number; operationId: string; idempotencyKey: string },
  /** Taking back a page refresh (page-refresh.ts), whose publication holds the same photos: they are live now, so they are not
   *  read from R2 again. `alongside` is written in the same batch as the pointer. */
  undo?: { alongside: D1PreparedStatement[]; auditOperation: string },
): Promise<{ publicationId: string; version: number }> {
  const request = { businessId: input.businessId, pageId: input.pageId, publicationId: input.publicationId, expectedVersion: input.expectedVersion };
  const replay = await readIdempotentResult<{ publicationId: string; version: number }>(
    env.DB, input.actorId, input.operationId, input.idempotencyKey, request,
  );
  if (replay) return replay;
  const prior = await env.DB.prepare(`SELECT id, page_id, business_id, version, html_key, html_sha256, html_bytes, manifest_json,
    manifest_key, manifest_sha256, manifest_bytes
    FROM page_publications WHERE id = ? AND page_id = ? AND business_id = ?`)
    .bind(input.publicationId, input.pageId, input.businessId).first<PublicationRow>();
  if (!prior) throw new DomainError("publication_not_found", 404);
  if (!prior.manifest_key || !prior.manifest_sha256 || prior.manifest_bytes === null) {
    throw new DomainError("publication_manifest_unverifiable", 409);
  }
  // The R2 copy is the full manifest (D1 keeps a slim one since job 7 item 1).
  const full = await readFullManifest(env.PUBLIC_OUTPUT, prior.manifest_key, prior.manifest_sha256, prior.manifest_bytes);
  if (!full) throw new DomainError("publication_manifest_integrity_failed", 502);
  const manifest = full as { artifacts?: Array<{ key: string; sha256: string; byteLength: number }> };
  const artifact = manifest.artifacts?.find((entry) => entry.key === prior.html_key);
  if (!artifact) throw new DomainError("publication_manifest_invalid", 409);
  const integrity = await verifyR2Object(env.PUBLIC_OUTPUT, artifact.key, artifact);
  if (!integrity.matches) throw new DomainError("publication_artifact_integrity_failed", 502);
  const parsedManifest = manifest as {
    media?: Array<{ key: string; sha256: string; byteLength: number; contentType?: string }>;
    catalog?: { key: string; sha256: string; byteLength: number } | null;
  };
  for (const asset of undo ? [] : parsedManifest.media ?? []) {
    const checked = await verifyR2Object(env.PUBLIC_OUTPUT, asset.key, asset);
    if (!checked.matches) throw new DomainError("publication_media_integrity_failed", 502);
  }
  if (parsedManifest.catalog) {
    const checked = await verifyR2Object(env.PUBLIC_OUTPUT, parsedManifest.catalog.key, parsedManifest.catalog);
    if (!checked.matches) throw new DomainError("publication_catalog_integrity_failed", 502);
  }
  const current = await env.DB.prepare(`SELECT p.published_publication_id, a.version
    FROM business_pages p JOIN page_publications a ON a.id = p.published_publication_id
    WHERE p.id = ? AND p.business_id = ? AND p.availability_state != 'takedown'`)
    .bind(input.pageId, input.businessId).first<{ published_publication_id: string; version: number }>();
  if (!current || current.version !== input.expectedVersion) throw new DomainError("revision_conflict", 409);
  if (current.published_publication_id === prior.id) return { publicationId: prior.id, version: prior.version };

  const now = new Date().toISOString();
  const manifestMedia = parsedManifest.media ?? [];
  // An old version's snapshot may be in R2 (publication-archive.ts): it comes back in the same batch, ahead of the pointer, which moves
  // only to a whole one (the cleanup may have moved it since this read; the next try then brings it back).
  const restored = await restoreSnapshot(env, prior.id);
  const results = await env.DB.batch([
    ...(restored ? [restored] : []),
    env.DB.prepare(`UPDATE business_pages SET published_publication_id = ?, updated_at = ?
      WHERE id = ? AND business_id = ? AND published_publication_id = ? AND availability_state != 'takedown' AND EXISTS
        (SELECT 1 FROM page_publications WHERE id = ? AND page_id = ? AND verified_at IS NOT NULL AND ${SNAPSHOT_WHOLE})`)
      .bind(prior.id, now, input.pageId, input.businessId, current.published_publication_id, prior.id, input.pageId),
    queueStaticPageStatement(env.DB, input.pageId, now),
    ...(undo?.alongside ?? []),
    ...(undo ? [] : manifestMedia).map((asset) => env.DB.prepare(`INSERT OR IGNORE INTO publication_media
      (publication_id, media_asset_id, object_key, sha256, byte_length)
      SELECT ?, m.id, ?, ?, ? FROM media_assets m WHERE m.page_id = ? AND m.deleted_at IS NULL
        AND m.id = (SELECT source_asset_id FROM media_assets WHERE object_key = ? AND privacy = 'public')`)
      .bind(prior.id, asset.key, asset.sha256, asset.byteLength, input.pageId, asset.key)),
    env.DB.prepare(`INSERT INTO audit_events
      (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, ?, ?, ?, 'publication', ?, 'succeeded', ?, ? WHERE EXISTS
        (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND published_publication_id = ?)`)
      .bind(crypto.randomUUID(), input.actorId, undo?.auditOperation ?? "publication.rollback", input.businessId, prior.id,
        JSON.stringify({ pageId: input.pageId, version: prior.version }), now, input.pageId, input.businessId, prior.id),
    env.DB.prepare(`INSERT INTO operation_receipts (actor_id, operation_id, idempotency_key, request_sha256, response_json, created_at)
      SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS
        (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND published_publication_id = ?)`)
      .bind(input.actorId, input.operationId, input.idempotencyKey, await requestDigest(request),
        JSON.stringify({ publicationId: prior.id, version: prior.version }), now, input.pageId, input.businessId, prior.id),
  ]);
  if (results.some((result) => !result.success) || results[restored ? 1 : 0]?.meta.changes !== 1 || results.at(-2)?.meta.changes !== 1 ||
      results.at(-1)?.meta.changes !== 1) {
    throw new DomainError("revision_conflict", 409);
  }
  await refreshStaticPage(env, input.pageId);
  return { publicationId: prior.id, version: prior.version };
}

/** The publication's full manifest from R2, only when its bytes match the hash and size the row recorded. */
export async function readFullManifest(bucket: R2Bucket, key: string, sha256: string, byteLength: number): Promise<unknown | null> {
  const object = await bucket.get(key);
  if (!object) return null;
  const bytes = new Uint8Array(await object.arrayBuffer());
  if (bytes.byteLength !== byteLength || await sha256Hex(bytes) !== sha256) return null;
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
}
