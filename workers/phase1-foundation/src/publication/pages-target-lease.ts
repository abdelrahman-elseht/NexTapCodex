import type { D1Database } from "../index";

export type PagesTargetLeaseIdentity = {
  operationId: string;
  leaseOwner: string;
  fencingGeneration: number;
};

export type PagesTargetPhase = "preview" | "production" | "compensation";

export type PagesTargetPhaseIdentity = PagesTargetLeaseIdentity & {
  phase: PagesTargetPhase;
  attemptToken: string;
};

export type PagesTargetPhaseClaimResult =
  | { status: "claimed"; attemptToken: string }
  | { status: "in_progress"; reason?: "claim_update_raced" }
  | { status: "lease_lost"; reason: "lease_not_live" | "claim_missing" }
  | { status: "storage_unavailable"; reason: "claim_insert_failed" | "claim_storage_failed" };

type LeaseRow = {
  generation: number;
  operation_id: string | null;
  lease_owner: string | null;
  lease_expires_at: string | null;
  state: "idle" | "active";
};

/** Acquires the shared Pages target only from idle, or resumes the same live lease. */
export async function acquirePagesTargetLease(db: D1Database, input: {
  operationId: string;
  leaseOwner: string;
  now: string;
  leaseExpiresAt: string;
}): Promise<{ status: "acquired"; fencingGeneration: number } | { status: "busy" | "lease_expired" | "storage_unavailable" }> {
  try {
    const row = await acquireIdlePagesTargetLease(db, input);
    if (row) return { status: "acquired", fencingGeneration: row.generation };
    const current = await readLease(db);
    if (!current) return { status: "storage_unavailable" };
    return resolveExistingPagesLease(db, current, input);
  } catch {
    return { status: "storage_unavailable" };
  }
}

async function acquireIdlePagesTargetLease(db: D1Database, input: {
  operationId: string;
  leaseOwner: string;
  now: string;
  leaseExpiresAt: string;
}): Promise<LeaseRow | null> {
  return db.prepare(`UPDATE pages_target_lease
    SET generation = generation + 1, operation_id = ?, lease_owner = ?, lease_expires_at = ?,
      state = 'active', acquired_at = ?, updated_at = ?, last_terminal_status = NULL
    WHERE target_id = 1 AND state = 'idle' AND julianday(?) > julianday(?)
    RETURNING generation, operation_id, lease_owner, lease_expires_at, state`)
    .bind(input.operationId, input.leaseOwner, input.leaseExpiresAt, input.now, input.now,
      input.leaseExpiresAt, input.now).first<LeaseRow>();
}

async function resolveExistingPagesLease(db: D1Database, current: LeaseRow, input: {
  operationId: string;
  leaseOwner: string;
  now: string;
  leaseExpiresAt: string;
}): Promise<{ status: "acquired"; fencingGeneration: number } | { status: "busy" | "lease_expired" }> {
  if (current.state !== "active" || current.operation_id !== input.operationId || current.lease_owner !== input.leaseOwner) {
    return { status: "busy" };
  }
  if (current.lease_expires_at && await isAfter(db, current.lease_expires_at, input.now)) {
    return { status: "acquired", fencingGeneration: current.generation };
  }
  const resumed = await resumeExpiredPagesLease(db, current.generation, input);
  return resumed ? { status: "acquired", fencingGeneration: resumed.generation } : { status: "lease_expired" };
}

async function resumeExpiredPagesLease(db: D1Database, generation: number, input: {
  operationId: string;
  leaseOwner: string;
  now: string;
  leaseExpiresAt: string;
}): Promise<{ generation: number } | null> {
  return db.prepare(`UPDATE pages_target_lease SET lease_expires_at = ?, updated_at = ?
    WHERE target_id = 1 AND state = 'active' AND operation_id = ? AND lease_owner = ?
      AND generation = ? AND julianday(lease_expires_at) <= julianday(?)
      AND julianday(?) > julianday(?) RETURNING generation`)
    .bind(input.leaseExpiresAt, input.now, input.operationId, input.leaseOwner, generation,
      input.now, input.leaseExpiresAt, input.now).first<{ generation: number }>();
}

/** Renews only a currently unexpired lease held by the exact operation and generation. */
export async function renewPagesTargetLease(db: D1Database, input: PagesTargetLeaseIdentity & {
  now: string;
  leaseExpiresAt: string;
}): Promise<boolean> {
  try {
    const result = await db.prepare(`UPDATE pages_target_lease
      SET lease_expires_at = ?, updated_at = ?
      WHERE target_id = 1 AND state = 'active' AND operation_id = ? AND lease_owner = ?
        AND generation = ? AND julianday(lease_expires_at) > julianday(?)
        AND julianday(?) > julianday(?)`)
      .bind(input.leaseExpiresAt, input.now, input.operationId, input.leaseOwner, input.fencingGeneration, input.now, input.leaseExpiresAt, input.now).run();
    return result.success && result.meta.changes === 1;
  } catch {
    return false;
  }
}

/** Fails closed after expiry or any ownership/generation change. */
export async function assertPagesTargetLease(db: D1Database, input: PagesTargetLeaseIdentity & { now: string }): Promise<boolean> {
  try {
    const row = await db.prepare(`SELECT 1 AS valid FROM pages_target_lease
      WHERE target_id = 1 AND state = 'active' AND operation_id = ? AND lease_owner = ?
        AND generation = ? AND julianday(lease_expires_at) > julianday(?)`)
      .bind(input.operationId, input.leaseOwner, input.fencingGeneration, input.now).first<{ valid: number }>();
    return row?.valid === 1;
  } catch {
    return false;
  }
}

/** Releases only the exact lease after the caller has established a terminal outcome. */
export async function releaseTerminalPagesTargetLease(db: D1Database, input: PagesTargetLeaseIdentity & {
  terminalStatus: "delivered" | "failed" | "reconciled";
  now: string;
}): Promise<boolean> {
  try {
    const result = await db.prepare(`UPDATE pages_target_lease
      SET operation_id = NULL, lease_owner = NULL, lease_expires_at = NULL, acquired_at = NULL,
        state = 'idle', updated_at = ?, last_terminal_status = ?
      WHERE target_id = 1 AND state = 'active' AND operation_id = ? AND lease_owner = ? AND generation = ?`)
      .bind(input.now, input.terminalStatus, input.operationId, input.leaseOwner, input.fencingGeneration).run();
    return result.success && result.meta.changes === 1;
  } catch {
    return false;
  }
}

/** Claims one provider phase under the exact live global target generation. */
export async function claimPagesTargetPhase(db: D1Database, input: PagesTargetLeaseIdentity & {
  phase: PagesTargetPhase;
  attemptToken: string;
  now: string;
  attemptExpiresAt: string;
}): Promise<PagesTargetPhaseClaimResult> {
  try {
    if (!await assertPagesTargetLease(db, input)) return { status: "lease_lost", reason: "lease_not_live" };
    if (!await insertPagesTargetPhaseClaim(db, input)) return { status: "storage_unavailable", reason: "claim_insert_failed" };
    const claim = await readPagesTargetPhaseClaim(db, input);
    if (claim?.attempt_token === input.attemptToken) return { status: "claimed", attemptToken: input.attemptToken };
    if (!claim) return { status: "lease_lost", reason: "claim_missing" };
    if (await isAfter(db, claim.attempt_expires_at, input.now)) return { status: "in_progress" };
    return await replaceExpiredPagesTargetPhaseClaim(db, input, claim.attempt_token);
  } catch {
    return { status: "storage_unavailable", reason: "claim_storage_failed" };
  }
}

async function insertPagesTargetPhaseClaim(db: D1Database, input: PagesTargetLeaseIdentity & {
  phase: PagesTargetPhase;
  attemptToken: string;
  now: string;
  attemptExpiresAt: string;
}): Promise<boolean> {
  const result = await db.prepare(`INSERT INTO pages_target_phase_claims
    (target_id, fencing_generation, operation_id, phase, attempt_token, attempt_expires_at, updated_at)
    SELECT 1, ?, ?, ?, ?, ?, ?
    WHERE EXISTS (SELECT 1 FROM pages_target_lease WHERE target_id=1 AND state='active'
      AND operation_id=? AND lease_owner=? AND generation=? AND julianday(lease_expires_at)>julianday(?))
    ON CONFLICT (target_id, fencing_generation, operation_id, phase) DO NOTHING`)
    .bind(input.fencingGeneration, input.operationId, input.phase, input.attemptToken,
      input.attemptExpiresAt, input.now, input.operationId, input.leaseOwner, input.fencingGeneration, input.now).run();
  return result.success;
}

async function replaceExpiredPagesTargetPhaseClaim(db: D1Database, input: PagesTargetLeaseIdentity & {
  phase: PagesTargetPhase;
  attemptToken: string;
  now: string;
  attemptExpiresAt: string;
}, expiredToken: string): Promise<PagesTargetPhaseClaimResult> {
  const replacement = await db.prepare(`UPDATE pages_target_phase_claims SET attempt_token=?, attempt_expires_at=?, updated_at=?
      WHERE target_id=1 AND fencing_generation=? AND operation_id=? AND phase=?
        AND attempt_token=? AND julianday(attempt_expires_at)<=julianday(?)
        AND EXISTS (SELECT 1 FROM pages_target_lease WHERE target_id=1 AND state='active'
          AND operation_id=? AND lease_owner=? AND generation=? AND julianday(lease_expires_at)>julianday(?))`)
      .bind(input.attemptToken, input.attemptExpiresAt, input.now, input.fencingGeneration,
        input.operationId, input.phase, expiredToken, input.now,
        input.operationId, input.leaseOwner, input.fencingGeneration, input.now).run();
  if (!replacement.success) return { status: "storage_unavailable", reason: "claim_storage_failed" };
  return replacement.meta.changes === 1
    ? { status: "claimed", attemptToken: input.attemptToken }
    : { status: "in_progress", reason: "claim_update_raced" };
}

/** Confirms that the exact attempt still owns this phase and the global lease. */
export async function assertPagesTargetPhaseClaim(db: D1Database, input: PagesTargetPhaseIdentity & { now: string }): Promise<boolean> {
  try {
    const row = await db.prepare(`SELECT 1 AS valid FROM pages_target_phase_claims c
      JOIN pages_target_lease l ON l.target_id=c.target_id
      WHERE c.target_id=1 AND c.fencing_generation=? AND c.operation_id=? AND c.phase=?
        AND c.attempt_token=? AND julianday(c.attempt_expires_at)>julianday(?)
        AND l.state='active' AND l.operation_id=c.operation_id AND l.lease_owner=?
        AND l.generation=c.fencing_generation AND julianday(l.lease_expires_at)>julianday(?)`)
      .bind(input.fencingGeneration, input.operationId, input.phase, input.attemptToken,
        input.now, input.leaseOwner, input.now).first<{ valid: number }>();
    return row?.valid === 1;
  } catch {
    return false;
  }
}

/** Renews only the current phase token while its matching global lease is live. */
export async function renewPagesTargetPhaseClaim(db: D1Database, input: PagesTargetPhaseIdentity & {
  now: string;
  attemptExpiresAt: string;
}): Promise<boolean> {
  try {
    const result = await db.prepare(`UPDATE pages_target_phase_claims SET attempt_expires_at=?, updated_at=?
      WHERE target_id=1 AND fencing_generation=? AND operation_id=? AND phase=? AND attempt_token=?
        AND julianday(attempt_expires_at)>julianday(?) AND julianday(?)>julianday(?)
        AND EXISTS (SELECT 1 FROM pages_target_lease WHERE target_id=1 AND state='active'
          AND operation_id=? AND lease_owner=? AND generation=? AND julianday(lease_expires_at)>julianday(?))`)
      .bind(input.attemptExpiresAt, input.now, input.fencingGeneration, input.operationId,
        input.phase, input.attemptToken, input.now, input.attemptExpiresAt, input.now,
        input.operationId, input.leaseOwner, input.fencingGeneration, input.now).run();
    return result.success && result.meta.changes === 1;
  } catch {
    return false;
  }
}

/** Releases only the exact phase attempt after its outcome is durably handled. */
export async function releasePagesTargetPhaseClaim(db: D1Database, input: PagesTargetPhaseIdentity): Promise<boolean> {
  try {
    const result = await db.prepare(`DELETE FROM pages_target_phase_claims
      WHERE target_id=1 AND fencing_generation=? AND operation_id=? AND phase=? AND attempt_token=?
        AND EXISTS (SELECT 1 FROM pages_target_lease WHERE target_id=1 AND state='active'
          AND operation_id=? AND lease_owner=? AND generation=?)`)
      .bind(input.fencingGeneration, input.operationId, input.phase, input.attemptToken,
        input.operationId, input.leaseOwner, input.fencingGeneration).run();
    return result.success && result.meta.changes === 1;
  } catch {
    return false;
  }
}

async function readPagesTargetPhaseClaim(db: D1Database, input: Pick<PagesTargetLeaseIdentity, "operationId" | "fencingGeneration"> & {
  phase: PagesTargetPhase;
}): Promise<{ attempt_token: string; attempt_expires_at: string } | null> {
  return db.prepare(`SELECT attempt_token, attempt_expires_at FROM pages_target_phase_claims
    WHERE target_id=1 AND fencing_generation=? AND operation_id=? AND phase=?`)
    .bind(input.fencingGeneration, input.operationId, input.phase)
    .first<{ attempt_token: string; attempt_expires_at: string }>();
}

export type BackupMediaPruneWork = {
  id: string;
  mediaAssetId: string;
  replacedPublicationId: string;
  replacementPublicationId: string;
  expectedSourceSha256: string;
  expectedManifestJson: string;
  now: string;
};

export type ClaimedBackupMediaPruneWork = {
  id: string;
  mediaAssetId: string;
  replacedPublicationId: string;
  replacementPublicationId: string;
  expectedSourceSha256: string;
  expectedManifestJson: string;
  attemptCount: number;
};

/** Enqueues backup cleanup only for an already-approved replacement deletion. */
export async function enqueueBackupMediaPruneWork(db: D1Database, input: BackupMediaPruneWork): Promise<{ ok: boolean; workId?: string }> {
  if (!validBackupPruneExpectation(input)) return { ok: false };
  try {
    const result = await insertBackupPruneWork(db, input);
    if (!result.success) return { ok: false };
    const existing = await readBackupPruneWork(db, input);
    if (!existing || existing.expected_media_sha256 !== input.expectedSourceSha256.toLowerCase()
      || existing.expected_manifest_json !== input.expectedManifestJson) return { ok: false };
    return { ok: true, workId: existing.id };
  } catch {
    return { ok: false };
  }
}

function validBackupPruneExpectation(input: BackupMediaPruneWork): boolean {
  if (!/^[a-f0-9]{64}$/i.test(input.expectedSourceSha256)) return false;
  try {
    const parsed = JSON.parse(input.expectedManifestJson) as unknown;
    return parsed !== null && typeof parsed === "object"
      && new TextEncoder().encode(input.expectedManifestJson).byteLength <= 16384;
  } catch {
    return false;
  }
}

async function insertBackupPruneWork(db: D1Database, input: BackupMediaPruneWork) {
  return db.prepare(`INSERT INTO backup_media_prune_outbox
    (id, media_asset_id, replaced_publication_id, replacement_publication_id,
      expected_media_sha256, expected_manifest_json, state, next_attempt_at, created_at, updated_at)
    SELECT ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?
    WHERE EXISTS (SELECT 1 FROM replacement_media_deletions
      WHERE media_asset_id = ? AND replaced_publication_id = ? AND replacement_publication_id = ?)
    ON CONFLICT (media_asset_id, replaced_publication_id, replacement_publication_id) DO NOTHING`)
    .bind(input.id, input.mediaAssetId, input.replacedPublicationId, input.replacementPublicationId,
      input.expectedSourceSha256.toLowerCase(), input.expectedManifestJson, input.now, input.now, input.now,
      input.mediaAssetId, input.replacedPublicationId, input.replacementPublicationId).run();
}

async function readBackupPruneWork(db: D1Database, input: BackupMediaPruneWork) {
  return db.prepare(`SELECT id, expected_media_sha256, expected_manifest_json
    FROM backup_media_prune_outbox WHERE media_asset_id = ? AND replaced_publication_id = ?
      AND replacement_publication_id = ?`)
    .bind(input.mediaAssetId, input.replacedPublicationId, input.replacementPublicationId)
    .first<{ id: string; expected_media_sha256: string; expected_manifest_json: string }>();
}

/** Claims one due item; the backup runner must still validate references and recovery metadata before deletion. */
export async function claimBackupMediaPruneWork(db: D1Database, input: {
  leaseOwner: string;
  now: string;
  leaseExpiresAt: string;
}): Promise<{ status: "claimed"; work: ClaimedBackupMediaPruneWork } | { status: "empty" | "storage_unavailable" }> {
  try {
    const row = await claimDueBackupPruneRow(db, input);
    if (!row) return { status: "empty" };
    return { status: "claimed", work: mapClaimedBackupPruneWork(row) };
  } catch {
    return { status: "storage_unavailable" };
  }
}

type BackupPruneRow = {
  id: string;
  media_asset_id: string;
  replaced_publication_id: string;
  replacement_publication_id: string;
  expected_media_sha256: string;
  expected_manifest_json: string;
  attempt_count: number;
};

async function claimDueBackupPruneRow(db: D1Database, input: {
  leaseOwner: string;
  now: string;
  leaseExpiresAt: string;
}): Promise<BackupPruneRow | null> {
  return db.prepare(`UPDATE backup_media_prune_outbox
    SET state = 'leased', lease_owner = ?, lease_expires_at = ?, attempt_count = attempt_count + 1,
      last_attempt_at = ?, updated_at = ?
    WHERE id = (SELECT id FROM backup_media_prune_outbox
      WHERE next_attempt_at <= ? AND (state = 'pending' OR (state = 'leased' AND julianday(lease_expires_at) <= julianday(?)))
        AND EXISTS (SELECT 1 FROM replacement_media_deletions d
          WHERE d.media_asset_id = backup_media_prune_outbox.media_asset_id
            AND d.replaced_publication_id = backup_media_prune_outbox.replaced_publication_id
            AND d.replacement_publication_id = backup_media_prune_outbox.replacement_publication_id
            AND d.deleted_at IS NOT NULL)
      ORDER BY next_attempt_at, created_at, id LIMIT 1)
      AND julianday(?) > julianday(?)
    RETURNING id, media_asset_id, replaced_publication_id, replacement_publication_id,
      expected_media_sha256, expected_manifest_json, attempt_count`)
    .bind(input.leaseOwner, input.leaseExpiresAt, input.now, input.now, input.now, input.now,
      input.leaseExpiresAt, input.now).first<BackupPruneRow>();
}

function mapClaimedBackupPruneWork(row: BackupPruneRow): ClaimedBackupMediaPruneWork {
  return {
    id: row.id,
    mediaAssetId: row.media_asset_id,
    replacedPublicationId: row.replaced_publication_id,
    replacementPublicationId: row.replacement_publication_id,
    expectedSourceSha256: row.expected_media_sha256,
    expectedManifestJson: row.expected_manifest_json,
    attemptCount: row.attempt_count,
  };
}

/** Completes work only for its current, unexpired claim. */
export async function completeBackupMediaPruneWork(db: D1Database, input: {
  id: string;
  leaseOwner: string;
  now: string;
}): Promise<boolean> {
  try {
    const result = await db.prepare(`UPDATE backup_media_prune_outbox
      SET state = 'complete', lease_owner = NULL, lease_expires_at = NULL,
        completed_at = ?, updated_at = ?
      WHERE id = ? AND state = 'leased' AND lease_owner = ? AND julianday(lease_expires_at) > julianday(?)`)
      .bind(input.now, input.now, input.id, input.leaseOwner, input.now).run();
    return result.success && result.meta.changes === 1;
  } catch {
    return false;
  }
}

/** Returns a failed attempt to pending with bounded retry metadata. */
export async function retryBackupMediaPruneWork(db: D1Database, input: {
  id: string;
  leaseOwner: string;
  now: string;
  nextAttemptAt: string;
  errorCode: string;
}): Promise<boolean> {
  if (!/^[a-z0-9_]{1,120}$/.test(input.errorCode)) return false;
  try {
    const result = await db.prepare(`UPDATE backup_media_prune_outbox
      SET state = 'pending', lease_owner = NULL, lease_expires_at = NULL,
        next_attempt_at = ?, last_error_code = ?, updated_at = ?
      WHERE id = ? AND state = 'leased' AND lease_owner = ? AND julianday(lease_expires_at) > julianday(?)
        AND julianday(?) >= julianday(?)`)
      .bind(input.nextAttemptAt, input.errorCode, input.now, input.id, input.leaseOwner, input.now,
        input.nextAttemptAt, input.now).run();
    return result.success && result.meta.changes === 1;
  } catch {
    return false;
  }
}

async function readLease(db: D1Database): Promise<LeaseRow | null> {
  const result = await db.prepare(`SELECT generation, operation_id, lease_owner, lease_expires_at, state
    FROM pages_target_lease WHERE target_id = 1`).first<LeaseRow>();
  return result;
}

async function isAfter(db: D1Database, value: string, reference: string): Promise<boolean> {
  const row = await db.prepare("SELECT julianday(?) > julianday(?) AS valid")
    .bind(value, reference).first<{ valid: number }>();
  return row?.valid === 1;
}
