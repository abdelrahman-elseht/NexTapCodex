import type { OrphanReconciliationFailureReason, PublicationManifestV1 } from "../../publication-contracts";
import type { D1Database } from "../../index";
import { enqueueBackupMediaPruneWork } from "../pages-target-lease";
import { sha256Hex } from "../manifest";

export type CleanupPublication = {
  id: string;
  pageId: string;
  businessId: string;
  version: number;
  createdAt: string;
  active: boolean;
  artifactKey: string;
  manifestJson: string;
};

export class OrphanReconciliationError extends Error {
  constructor(readonly reason: Exclude<OrphanReconciliationFailureReason, "orphan_reconciliation_failed">) {
    super(reason);
    this.name = "OrphanReconciliationError";
  }
}

export type CleanupStore = {
  /** Rows are ordered newest first across every page belonging to the business. */
  listBusinessPublications(businessId: string): Promise<readonly CleanupPublication[]>;
  listActivePublicMediaKeys(): Promise<ReadonlySet<string>>;
  /** Deletes publication_media rows before publication rows, and skips active pointers. */
  deleteInactivePublications(publicationIds: readonly string[]): Promise<void>;
  listSourceMediaKeys(mediaIds: readonly string[]): Promise<readonly SourceMediaMetadata[]>;
  listActiveSourceMediaIds(mediaIds: readonly string[]): Promise<ReadonlySet<string>>;
  recordReplacementMediaDeletionApprovals(records: readonly ReplacementMediaDeletionRecord[]): Promise<void>;
  markReplacementMediaDeletionsComplete(records: readonly ReplacementMediaDeletionRecord[], deletedAt: string): Promise<void>;
  enqueueBackupMediaPruneWork?(records: readonly ReplacementMediaDeletionRecord[], sourceMetadata: ReadonlyMap<string, SourceMediaMetadata>, rows: readonly CleanupPublication[]): Promise<void>;
  deleteUnreferencedSourceMedia(mediaIds: readonly string[]): Promise<readonly string[]>;
};

type SourceMediaMetadata = {
  id: string;
  key: string;
  contentType: string;
  byteLength: number;
  sha256: string | null;
};

export type ReplacementMediaDeletionRecord = {
  mediaAssetId: string;
  businessId: string;
  pageId: string;
  replacedPublicationId: string;
  replacementPublicationId: string;
  approvedAt: string;
};

export type CleanupObjectStore = {
  delete(keys: string | readonly string[]): Promise<void>;
  head?(key: string): Promise<unknown | null>;
  get?(key: string): Promise<unknown | null>;
  list?(options: { prefix: string; cursor?: string }): Promise<{
    objects: readonly { key: string; uploaded?: Date | string }[];
    truncated: boolean;
    cursor?: string;
  }>;
};

const ORPHAN_GRACE_PERIOD_MS = 24 * 60 * 60 * 1000;

export type CleanupResult = {
  retainedPublicationIds: readonly string[];
  removedPublicationIds: readonly string[];
  removedObjectKeys: readonly string[];
};

/** Reconcile partial writes and enforce the five-version business-wide retention window. */
export async function cleanupAfterActivation(input: {
  businessId: string;
  activatedPublicationId: string;
  store: CleanupStore;
  publicMedia: CleanupObjectStore;
  privateMedia: CleanupObjectStore;
  backups?: CleanupObjectStore;
}): Promise<CleanupResult> {
  const rows = await input.store.listBusinessPublications(input.businessId);
  const activated = rows.find((row) => row.id === input.activatedPublicationId);
  if (!activated?.active) throw new Error("cleanup_requires_successful_activation");

  const retained = rows.slice(0, 5);
  const retainedIds = new Set(retained.map((row) => row.id));
  const removable = rows.filter((row) => !retainedIds.has(row.id) && !row.active);
  const activeKeys = await input.store.listActivePublicMediaKeys();
  const activeReferencedKeys = new Set(activeKeys);
  const sourceMediaIds = new Set<string>();
  const historicalImageKeys: string[] = [];
  const artifactKeys: string[] = [];
  const publicationIds: string[] = [];

  for (const row of removable) {
    const manifest = parseManifest(row.manifestJson);
    if (manifest) {
      for (const media of manifest.media) {
        if (!activeReferencedKeys.has(media.key)) artifactKeys.push(media.key);
        for (const sourceId of media.sourceMediaIds) sourceMediaIds.add(sourceId);
      }
    }
    if (!activeReferencedKeys.has(row.artifactKey)) artifactKeys.push(row.artifactKey);
    publicationIds.push(row.id);
  }

  // Replaced image derivatives can belong to a publication that remains in the
  // five-version HTML recovery window. Retain its manifest, but not its bytes.
  for (const row of rows) {
    const manifest = parseManifest(row.manifestJson);
    if (!manifest) continue;
    for (const media of manifest.media) {
      for (const sourceId of media.sourceMediaIds) sourceMediaIds.add(sourceId);
      if (!activeReferencedKeys.has(media.key)) historicalImageKeys.push(media.key);
    }
  }

  const sourceRows = await input.store.listSourceMediaKeys([...sourceMediaIds]);
  const activeSourceIds = await input.store.listActiveSourceMediaIds([...sourceMediaIds]);
  const sourceKeys = sourceRows.filter((row) => !activeSourceIds.has(row.id)).map((row) => row.key);
  const uniqueKeys = [...new Set([...artifactKeys, ...historicalImageKeys, ...sourceKeys])];
  const deletableSourceIds = new Set([...sourceMediaIds].filter((id) => !activeSourceIds.has(id)));
  const replacementApprovals = await replacementDeletionRecords({
    rows,
    deletableSourceIds,
    sourceMetadata: new Map(sourceRows.map((row) => [row.id, row])),
    businessId: input.businessId,
    publicMedia: input.publicMedia,
    privateMedia: input.privateMedia,
  });
  if (replacementApprovals.length) await input.store.recordReplacementMediaDeletionApprovals(replacementApprovals);
  if (replacementApprovals.length) {
    if (!input.store.enqueueBackupMediaPruneWork) throw new Error("publication_cleanup_backup_outbox_unavailable");
    await input.store.enqueueBackupMediaPruneWork(
      replacementApprovals,
      new Map(sourceRows.map((source) => [source.id, source])),
      rows,
    );
  }

  // Remove objects while the immutable manifests still identify them. If a later
  // D1 operation fails, retrying sees the same keys and R2 deletion is idempotent.
  if (uniqueKeys.length) {
    const publicKeys = uniqueKeys.filter((key) => key.startsWith("public/"));
    if (publicKeys.length) {
      await input.publicMedia.delete(publicKeys);
      await verifyDeleted(input.publicMedia, publicKeys);
    }
    const privateKeys = uniqueKeys.filter((key) => !key.startsWith("public/"));
    if (privateKeys.length) {
      await input.privateMedia.delete(privateKeys);
      await verifyDeleted(input.privateMedia, privateKeys);
    }
    if (input.backups) {
      await input.backups.delete(uniqueKeys);
      await verifyDeleted(input.backups, uniqueKeys);
    }
  }

  if (replacementApprovals.length) {
    await input.store.markReplacementMediaDeletionsComplete(replacementApprovals, new Date().toISOString());
  }
  await input.store.deleteInactivePublications(publicationIds);
  await input.store.deleteUnreferencedSourceMedia([...sourceMediaIds]);
  return { retainedPublicationIds: retained.map((row) => row.id), removedPublicationIds: publicationIds, removedObjectKeys: uniqueKeys };
}

type PublicationRow = { id: string; page_id: string; business_id: string; version: number; created_at: string; artifact_key: string; manifest_json: string; active: number };
type MediaRow = { id: string; object_key: string; content_type: string; size_bytes: number; sha256: string | null };

/** D1 adapter for publication recovery cleanup. */
export function createD1CleanupStore(db: D1Database): CleanupStore {
  return {
    async listBusinessPublications(businessId) {
      const result = await db.prepare(`SELECT pp.id, pp.page_id, bp.business_id, pp.version, pp.created_at,
          pp.artifact_key, pp.manifest_json,
          CASE WHEN bp.published_publication_id = pp.id THEN 1 ELSE 0 END AS active
        FROM page_publications pp JOIN business_pages bp ON bp.id = pp.page_id
        WHERE bp.business_id = ? ORDER BY pp.created_at DESC, pp.id DESC`)
        .bind(businessId).all<PublicationRow>();
      requireSuccessful(result.success, "list_business_publications");
      return (result.results ?? []).map((row) => ({ id: row.id, pageId: row.page_id, businessId: row.business_id,
        version: row.version, createdAt: row.created_at, active: row.active === 1, artifactKey: row.artifact_key,
        manifestJson: row.manifest_json }));
    },
    async listActivePublicMediaKeys() {
      const result = await db.prepare(`SELECT pp.artifact_key AS object_key FROM page_publications pp
        JOIN business_pages bp ON bp.published_publication_id = pp.id
        UNION
        SELECT pm.object_key FROM publication_media pm
        JOIN business_pages bp ON bp.published_publication_id = pm.publication_id`)
        .all<{ object_key: string }>();
      requireSuccessful(result.success, "list_active_public_media_keys");
      return new Set((result.results ?? []).map((row) => row.object_key));
    },
    async deleteInactivePublications(publicationIds) {
      if (!publicationIds.length) return;
      const values = JSON.stringify([...new Set(publicationIds)]);
      const ids = `SELECT value FROM json_each(?)`;
      const results = await db.batch([
        db.prepare(`DELETE FROM publication_media WHERE publication_id IN (${ids})
          AND NOT EXISTS (SELECT 1 FROM business_pages WHERE published_publication_id = publication_media.publication_id)`).bind(values),
        db.prepare(`DELETE FROM page_publications WHERE id IN (${ids})
          AND NOT EXISTS (SELECT 1 FROM business_pages WHERE published_publication_id = page_publications.id)`).bind(values),
      ]);
      if (results.length !== 2 || results.some((result) => !result.success)) {
        throw new Error("publication_cleanup_d1_failed:delete_inactive_publications");
      }
    },
    async listSourceMediaKeys(mediaIds) {
      if (!mediaIds.length) return [];
      const result = await db.prepare("SELECT id, object_key, content_type, size_bytes, sha256 FROM media_assets WHERE id IN (SELECT value FROM json_each(?))")
        .bind(JSON.stringify([...new Set(mediaIds)])).all<MediaRow>();
      requireSuccessful(result.success, "list_source_media_keys");
      return (result.results ?? []).map((row) => ({ id: row.id, key: row.object_key, contentType: row.content_type,
        byteLength: row.size_bytes, sha256: row.sha256 }));
    },
    async listActiveSourceMediaIds(mediaIds) {
      if (!mediaIds.length) return new Set();
      const result = await db.prepare(`SELECT pp.manifest_json FROM page_publications pp
        JOIN business_pages bp ON bp.published_publication_id = pp.id`).all<{ manifest_json: string }>();
      requireSuccessful(result.success, "list_active_source_media_ids");
      const requested = new Set(mediaIds);
      const active = new Set<string>();
      for (const row of result.results ?? []) {
        const manifest = parseManifest(row.manifest_json);
        if (!manifest || !manifest.media.every((media) => Array.isArray(media.sourceMediaIds)
          && media.sourceMediaIds.every((id) => typeof id === "string"))) {
          throw new Error("publication_cleanup_active_manifest_invalid");
        }
        for (const media of manifest.media) for (const id of media.sourceMediaIds) if (requested.has(id)) active.add(id);
      }
      return active;
    },
    async recordReplacementMediaDeletionApprovals(records) {
      if (!records.length) return;
      const result = await db.prepare(`INSERT INTO replacement_media_deletions
        (media_asset_id, business_id, page_id, replaced_publication_id, replacement_publication_id, reason, approved_at)
        SELECT json_extract(record.value, '$.mediaAssetId'), json_extract(record.value, '$.businessId'),
          json_extract(record.value, '$.pageId'), json_extract(record.value, '$.replacedPublicationId'),
          json_extract(record.value, '$.replacementPublicationId'), 'approved_replacement',
          json_extract(record.value, '$.approvedAt')
        FROM json_each(?) AS record
        WHERE true
        ON CONFLICT (media_asset_id, replaced_publication_id, replacement_publication_id) DO NOTHING`)
        .bind(JSON.stringify(records)).run();
      requireSuccessful(result.success, "record_replacement_media_deletions");
    },
    async markReplacementMediaDeletionsComplete(records, deletedAt) {
      if (!records.length) return;
      const result = await db.prepare(`UPDATE replacement_media_deletions
        SET deleted_at = COALESCE(deleted_at, ?)
        WHERE EXISTS (
          SELECT 1 FROM json_each(?) AS approved
          WHERE json_extract(approved.value, '$.mediaAssetId') = replacement_media_deletions.media_asset_id
            AND json_extract(approved.value, '$.replacedPublicationId') = replacement_media_deletions.replaced_publication_id
            AND json_extract(approved.value, '$.replacementPublicationId') = replacement_media_deletions.replacement_publication_id
        )`).bind(deletedAt, JSON.stringify(records)).run();
      requireSuccessful(result.success, "complete_replacement_media_deletions");
    },
    async enqueueBackupMediaPruneWork(records, sourceMetadata, publications) {
      const publicationById = new Map(publications.map((publication) => [publication.id, publication]));
      for (const record of records) {
        const source = sourceMetadata.get(record.mediaAssetId);
        const replaced = publicationById.get(record.replacedPublicationId);
        const manifest = replaced ? parseManifest(replaced.manifestJson) : null;
        if (!source?.sha256 || !manifest) throw new Error("publication_cleanup_backup_manifest_unavailable");
        const derivatives = manifest.media.filter((media) => media.sourceMediaIds.includes(record.mediaAssetId));
        if (!derivatives.length) throw new Error("publication_cleanup_backup_media_reference_missing");
        const expectedManifestJson = JSON.stringify({
          source: { key: source.key, byteLength: source.byteLength, contentType: source.contentType, sha256: source.sha256 },
          derivatives: derivatives.map(({ key, byteLength, contentType, sha256 }) => ({ key, byteLength, contentType, sha256 })),
          replacedPublicationId: record.replacedPublicationId,
          replacementPublicationId: record.replacementPublicationId,
        });
        const queued = await enqueueBackupMediaPruneWork(db, {
          id: crypto.randomUUID(),
          mediaAssetId: record.mediaAssetId,
          replacedPublicationId: record.replacedPublicationId,
          replacementPublicationId: record.replacementPublicationId,
          expectedSourceSha256: source.sha256,
          expectedManifestJson,
          now: new Date().toISOString(),
        });
        if (!queued.ok) throw new Error("publication_cleanup_backup_outbox_write_failed");
      }
    },
    async deleteUnreferencedSourceMedia(mediaIds) {
      if (!mediaIds.length) return [];
      const result = await db.prepare(`DELETE FROM media_assets
        WHERE id IN (SELECT value FROM json_each(?))
          AND NOT EXISTS (
            SELECT 1 FROM page_publications pp
            JOIN business_pages bp ON bp.published_publication_id = pp.id
            JOIN json_each(pp.manifest_json, '$.media') media
            JOIN json_each(media.value, '$.sourceMediaIds') source
            WHERE source.value = media_assets.id
          )
        RETURNING id`).bind(JSON.stringify([...new Set(mediaIds)])).all<{ id: string }>();
      requireSuccessful(result.success, "delete_unreferenced_source_media");
      return (result.results ?? []).map((row) => row.id);
    },
  };
}

async function replacementDeletionRecords(input: {
  rows: readonly CleanupPublication[];
  deletableSourceIds: ReadonlySet<string>;
  sourceMetadata: ReadonlyMap<string, SourceMediaMetadata>;
  businessId: string;
  publicMedia: CleanupObjectStore;
  privateMedia: CleanupObjectStore;
}): Promise<ReplacementMediaDeletionRecord[]> {
  const { rows, deletableSourceIds, sourceMetadata, businessId, publicMedia, privateMedia } = input;
  if (!deletableSourceIds.size) return [];
  const activeByPage = new Map(rows.filter((row) => row.active).map((row) => [row.pageId, row]));
  const records = new Map<string, ReplacementMediaDeletionRecord>();
  for (const replaced of rows) {
    if (replaced.active) continue;
    const replacement = activeByPage.get(replaced.pageId);
    if (!replacement) continue;
    const manifest = parseManifest(replaced.manifestJson);
    if (!manifest) continue;
    for (const media of manifest.media) {
      for (const mediaAssetId of media.sourceMediaIds) {
        if (!deletableSourceIds.has(mediaAssetId)) continue;
        const source = sourceMetadata.get(mediaAssetId);
        if (!source) throw new Error(`replacement_media_source_metadata_missing:${mediaAssetId}`);
        if (!source.sha256) throw new Error(`replacement_media_source_verification_failed:${mediaAssetId}`);
        if (!await objectMatches(privateMedia, source.key, { ...source, sha256: source.sha256 })) {
          throw new Error(`replacement_media_source_verification_failed:${mediaAssetId}`);
        }
        if (!await objectMatches(publicMedia, media.key, media)) {
          throw new Error(`replacement_media_derivative_verification_failed:${media.key}`);
        }
        const record = {
          mediaAssetId,
          businessId,
          pageId: replaced.pageId,
          replacedPublicationId: replaced.id,
          replacementPublicationId: replacement.id,
          approvedAt: new Date().toISOString(),
        };
        records.set(`${mediaAssetId}\0${replaced.id}\0${replacement.id}`, record);
      }
    }
  }
  return [...records.values()];
}

async function objectMatches(
  store: CleanupObjectStore,
  key: string,
  expected: { byteLength: number; contentType: string; sha256: string },
): Promise<boolean> {
  if (!store.get) return false;
  const storageObject = await store.get(key);
  if (!storageObject || typeof storageObject !== "object" || !("body" in storageObject)) return false;
  const body = (storageObject as { body: unknown }).body;
  let bytes: Uint8Array;
  if (body instanceof Uint8Array) bytes = body;
  else if (body instanceof ArrayBuffer) bytes = new Uint8Array(body);
  else if (ArrayBuffer.isView(body)) bytes = new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  else if (body instanceof ReadableStream) bytes = new Uint8Array(await new Response(body).arrayBuffer());
  else return false;
  const contentType = (storageObject as { httpMetadata?: { contentType?: string } }).httpMetadata?.contentType;
  return bytes.byteLength === expected.byteLength && contentType === expected.contentType
    && await sha256Hex(bytes) === expected.sha256;
}

function requireSuccessful(success: boolean, operation: string): void {
  if (!success) throw new Error(`publication_cleanup_d1_failed:${operation}`);
}

async function verifyDeleted(store: CleanupObjectStore, keys: readonly string[]): Promise<void> {
  const inspect = store.head ?? store.get;
  if (!inspect) return;
  for (const key of keys) if (await inspect.call(store, key)) throw new Error(`cleanup_object_still_exists:${key}`);
}

/** Removes deterministic failed-attempt writes only when they are not referenced by an active manifest. */
export async function reconcileOrphanAttempt(input: {
  candidateId: string;
  attemptId: string;
  store: Pick<CleanupStore, "listActivePublicMediaKeys">;
  publicMedia: CleanupObjectStore;
  keys: readonly string[];
}): Promise<readonly string[]> {
  const active = await input.store.listActivePublicMediaKeys();
  const removable = input.keys.filter((key) => key.includes(`/${input.candidateId}/${input.attemptId}/`) && !active.has(key));
  if (removable.length) await input.publicMedia.delete(removable);
  return removable;
}

/** Removes old attempt artifacts left by a terminated activation before retrying a candidate. */
export async function reconcileCandidateOrphans(input: {
  candidateId: string;
  store: Pick<CleanupStore, "listActivePublicMediaKeys">;
  publicMedia: CleanupObjectStore;
  privateMedia: CleanupObjectStore;
  now?: number;
}): Promise<readonly string[]> {
  let activeKeys: ReadonlySet<string>;
  try { activeKeys = await input.store.listActivePublicMediaKeys(); }
  catch { throw new OrphanReconciliationError("active_key_lookup_failed"); }
  const olderThan = (input.now ?? Date.now()) - ORPHAN_GRACE_PERIOD_MS;
  const publicKeys = await listStaleKeys(input.publicMedia, [
    `public/publications/${input.candidateId}/`,
    `public/media/${input.candidateId}/`,
  ], olderThan, activeKeys);
  const privateKeys = await listStaleKeys(input.privateMedia, [
    `staging/publications/${input.candidateId}/`,
  ], olderThan);

  if (publicKeys.length) {
    try { await input.publicMedia.delete(publicKeys); }
    catch { throw new OrphanReconciliationError("delete_failed"); }
    try { await verifyDeleted(input.publicMedia, publicKeys); }
    catch { throw new OrphanReconciliationError("verification_failed"); }
  }
  if (privateKeys.length) {
    try { await input.privateMedia.delete(privateKeys); }
    catch { throw new OrphanReconciliationError("delete_failed"); }
    try { await verifyDeleted(input.privateMedia, privateKeys); }
    catch { throw new OrphanReconciliationError("verification_failed"); }
  }
  return [...publicKeys, ...privateKeys];
}

async function listStaleKeys(
  store: CleanupObjectStore,
  prefixes: readonly string[],
  olderThan: number,
  protectedKeys: ReadonlySet<string> = new Set(),
): Promise<string[]> {
  if (!store.list) throw new OrphanReconciliationError("list_failed");
  const stale = new Set<string>();
  for (const prefix of prefixes) {
    let cursor: string | undefined;
    do {
      let page: Awaited<ReturnType<NonNullable<CleanupObjectStore["list"]>>>;
      try { page = await store.list({ prefix, ...(cursor ? { cursor } : {}) }); }
      catch { throw new OrphanReconciliationError("list_failed"); }
      for (const object of page.objects) {
        const uploadedAt = object.uploaded instanceof Date ? object.uploaded.getTime() : Date.parse(object.uploaded ?? "");
        if (Number.isFinite(uploadedAt) && uploadedAt < olderThan && !protectedKeys.has(object.key)) stale.add(object.key);
      }
      if (page.truncated && (!page.cursor || page.cursor === cursor)) throw new OrphanReconciliationError("cursor_invalid");
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
  return [...stale];
}

function parseManifest(value: string): PublicationManifestV1 | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") return null;
    const manifest = parsed as PublicationManifestV1;
    return manifest.version === 1 && typeof manifest.candidateId === "string" && Array.isArray(manifest.media)
      ? manifest : null;
  } catch {
    return null;
  }
}
