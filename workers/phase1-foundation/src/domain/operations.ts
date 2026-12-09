import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { DomainError } from "./errors";

export interface OperationInput {
  actorId: string;
  businessId: string;
  operationId: string;
  idempotencyKey: string;
  operation: string;
  entityType: string;
  entityId: string;
  request: unknown;
  response: unknown;
  outcome?: "succeeded" | "denied" | "failed";
}

export interface IntegrityExpectation {
  sha256: string;
  byteLength: number;
}

export interface IntegrityResult {
  key: string;
  exists: boolean;
  matches: boolean;
  actualSha256: string | null;
  actualByteLength: number | null;
}

export interface SchemaCoverageResult {
  missingFromBackupAllowlist: string[];
  unknownInBackupAllowlist: string[];
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Verify an R2 artifact's stored bytes without relying on object metadata alone. */
export async function verifyR2Object(
  bucket: R2Bucket,
  key: string,
  expected: IntegrityExpectation,
): Promise<IntegrityResult> {
  const object = await bucket.get(key);
  if (!object) {
    return { key, exists: false, matches: false, actualSha256: null, actualByteLength: null };
  }
  const bytes = new Uint8Array(await object.arrayBuffer());
  const actualSha256 = toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
  return {
    key,
    exists: true,
    matches: actualSha256 === expected.sha256 && bytes.byteLength === expected.byteLength,
    actualSha256,
    actualByteLength: bytes.byteLength,
  };
}

/** Compare an explicit backup table allowlist with the live D1 application schema. */
export async function inspectBackupSchemaCoverage(
  db: D1Database,
  backupAllowlist: readonly string[],
): Promise<SchemaCoverageResult> {
  const result = await db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  ).all<{ name: string }>();
  if (!result.success) throw new Error("schema_inventory_failed");
  const schemaTables = new Set((result.results ?? []).map((row) => row.name));
  const backupTables = new Set(backupAllowlist);
  return {
    missingFromBackupAllowlist: [...schemaTables].filter((name) => !backupTables.has(name)).sort(),
    unknownInBackupAllowlist: [...backupTables].filter((name) => !schemaTables.has(name)).sort(),
  };
}

export async function requestDigest(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function readIdempotentResult<T>(
  db: D1Database,
  actorId: string,
  operationId: string,
  key: string,
  request: unknown,
): Promise<T | null> {
  const receipt = await db.prepare(
    "SELECT request_sha256, response_json FROM operation_receipts WHERE actor_id = ? AND operation_id = ? AND idempotency_key = ?",
  ).bind(actorId, operationId, key).first<{ request_sha256: string; response_json: string }>();
  if (!receipt) return null;
  if (receipt.request_sha256 !== await requestDigest(request)) throw new DomainError("idempotency_conflict", 409);
  return JSON.parse(receipt.response_json) as T;
}

export async function recordOperation(db: D1Database, input: OperationInput): Promise<void> {
  const now = new Date().toISOString();
  const results = await db.batch([
    db.prepare(`INSERT INTO operation_receipts (actor_id, operation_id, idempotency_key, request_sha256, response_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(input.actorId, input.operationId, input.idempotencyKey, await requestDigest(input.request), JSON.stringify(input.response), now),
    db.prepare(`INSERT INTO audit_events (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), input.actorId, input.operation, input.businessId, input.entityType, input.entityId,
        input.outcome ?? "succeeded", JSON.stringify({ operationId: input.operationId }), now),
  ]);
  if (results.some((result) => !result.success)) throw new Error("operation_record_failed");
}
