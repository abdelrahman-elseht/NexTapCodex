import type { D1Database, R2Bucket } from "../index";
import type { CloudflareImagesBinding } from "../publication/media/prepare";
import { inspectStillRaster } from "../../../../src/lib/media/inspect";
import { BodyLimitError, MissingBodyError, readBoundedBody } from "../../../../src/lib/security/bounded-body";
import type {
  OwnerAuthorizationContext,
  OwnerExpectedRevisions,
  OwnerPageCapability,
} from "./authorization";

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const MAX_DIMENSION = 4096;
const MAX_PIXELS = 4_000_000;
const OPERATION = "media.upload";

type MediaAssetResult = {
  id: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  width: number;
  height: number;
};

export type UploadPrivateMediaResult =
  | { ok: true; mediaAsset: MediaAssetResult }
  | { ok: false; code: string; status: number; assetId?: string };

export type UploadPrivateMediaInput = {
  db: D1Database;
  bucket: R2Bucket;
  actorSubject: string;
  authorizedContext: OwnerAuthorizationContext;
  request: Request;
  images: CloudflareImagesBinding | undefined;
  expectedRevisions: OwnerExpectedRevisions;
  expectedTargetModule: string;
  requiredTargetCapability: OwnerPageCapability;
};

type UploadReceipt = {
  request_fingerprint: string;
  result_json: string;
};

type ValidatedImage = {
  bytes: Uint8Array;
  contentType: string;
  width: number;
  height: number;
  sha256: string;
};

type PendingUpload = {
  assetId: string;
  objectKey: string;
  operationId: string;
  mediaAsset: MediaAssetResult;
  resultJson: string;
  createdAt: string;
};

type UploadCommit = {
  result: UploadPrivateMediaResult;
  created: boolean;
};

const UPLOAD_EDIT_CAPABILITIES = new Set<OwnerPageCapability>([
  "profile:details_edit", "links:edit", "contact:edit", "payments:edit", "gallery:edit",
  "faq:edit", "testimonials:edit", "services:edit", "featured_items:edit", "branches:edit",
  "reviews:edit", "hours:weekly_edit", "hours:override_edit", "hours:emergency_manage",
  "announcements:edit", "catalog:products_edit", "catalog:taxonomy_edit", "catalog:offers_edit",
]);

export async function uploadPrivateMedia(
  input: UploadPrivateMediaInput,
): Promise<UploadPrivateMediaResult> {
  const idempotencyKey = input.request.headers.get("idempotency-key") ?? "";
  const authorizationError = validateUploadAuthorization(input, idempotencyKey);
  if (authorizationError) return authorizationError;
  const imageResult = await readValidatedImage(input.request, input.images);
  if (!imageResult.ok) return imageResult;
  const image = imageResult.image;
  const fingerprint = await uploadFingerprint(input, image);
  const prior = await readReceipt(input.db, input.actorSubject, idempotencyKey);
  if (prior) return replayReceipt(prior, fingerprint) ?? failure("idempotency_conflict", 409);

  return persistPrivateUpload(input, idempotencyKey, fingerprint, image);
}

function validateUploadAuthorization(
  input: UploadPrivateMediaInput,
  idempotencyKey: string,
): UploadPrivateMediaResult | null {
  const context = input.authorizedContext;
  if (!/^[A-Za-z0-9._:-]{1,160}$/.test(idempotencyKey)) return failure("invalid_idempotency_key", 400);
  if (!revisionsMatch(context, input.expectedRevisions)) return failure("revision_conflict", 409);
  if (!UPLOAD_EDIT_CAPABILITIES.has(input.requiredTargetCapability)
    || !context.capabilities.includes("media:upload")
    || !context.capabilities.includes(input.requiredTargetCapability)
    || context.assignments[input.expectedTargetModule]?.assigned !== true) return failure("forbidden", 403);
  return null;
}

async function readValidatedImage(request: Request, images: CloudflareImagesBinding | undefined): Promise<
  | { ok: true; image: ValidatedImage }
  | { ok: false; code: string; status: number }
> {
  let bytes: Uint8Array;
  try { bytes = await readBoundedBody(request, MAX_UPLOAD_BYTES); }
  catch (error) {
    if (error instanceof BodyLimitError) return { ok: false, code: "payload_too_large", status: 413 };
    if (error instanceof MissingBodyError) return { ok: false, code: "missing_image", status: 400 };
    return { ok: false, code: "upload_failed", status: 503 };
  }
  const validated = validateImageBytes(bytes, request.headers.get("content-type") ?? "");
  if (!validated.ok) return validated;
  if (!images) return { ok: false, code: "image_decode_unavailable", status: 503 };
  try {
    const source = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close(); } });
    const output = await images.input(source).transform({ width: validated.image.width, height: validated.image.height })
      .output({ format: "image/webp", quality: 82, anim: false });
    const decoded = await output.response();
    if (!decoded.ok || decoded.headers.get("content-type")?.split(";", 1)[0] !== "image/webp") {
      return { ok: false, code: "invalid_still_image", status: 422 };
    }
    const decodedBytes = await decoded.arrayBuffer();
    if (decodedBytes.byteLength < 1) return { ok: false, code: "invalid_still_image", status: 422 };
  } catch {
    return { ok: false, code: "image_decoder_unavailable", status: 503 };
  }
  return { ok: true, image: { ...validated.image, sha256: await sha256Bytes(bytes) } };
}

function validateImageBytes(bytes: Uint8Array, declaredHeader: string):
  | { ok: true; image: Omit<ValidatedImage, "sha256"> }
  | { ok: false; code: string; status: number } {
  const contentType = sniffStillImage(bytes);
  const declaredType = declaredHeader.split(";", 1)[0].trim().toLowerCase();
  const dimensions = contentType ? inspectStillRaster(bytes) : null;
  if (!contentType || contentType !== declaredType || !dimensions) {
    return { ok: false, code: "invalid_still_image", status: 422 };
  }
  if (!dimensions.width || !dimensions.height || dimensions.width > MAX_DIMENSION
    || dimensions.height > MAX_DIMENSION || dimensions.width * dimensions.height > MAX_PIXELS) {
    return { ok: false, code: "image_dimensions_exceeded", status: 422 };
  }
  return { ok: true, image: { bytes, contentType, width: dimensions.width, height: dimensions.height } };
}

async function uploadFingerprint(input: UploadPrivateMediaInput, image: ValidatedImage): Promise<string> {
  return requestFingerprint({
    actorSubject: input.actorSubject,
    businessId: input.authorizedContext.businessId,
    pageId: input.authorizedContext.pageId,
    targetModule: input.expectedTargetModule,
    requiredTargetCapability: input.requiredTargetCapability,
    expectedRevisions: input.expectedRevisions,
    contentType: image.contentType,
    sizeBytes: image.bytes.byteLength,
    sha256: image.sha256,
  });
}

async function persistPrivateUpload(
  input: UploadPrivateMediaInput,
  idempotencyKey: string,
  fingerprint: string,
  image: ValidatedImage,
): Promise<UploadPrivateMediaResult> {
  const pending = createPendingUpload(input, image);
  try {
    await input.bucket.put(pending.objectKey, image.bytes, {
      httpMetadata: { contentType: image.contentType, cacheControl: "private, no-store" },
    });
  } catch {
    return failure("storage_unavailable", 503);
  }

  const saved = await commitUploadMetadata(input, idempotencyKey, fingerprint, image, pending);
  if (saved.created) return saved.result;
  const cleaned = await compensate(input.bucket, pending.objectKey, pending.assetId);
  return cleaned ? saved.result : failure("cleanup_failed", 503, pending.assetId);
}

function createPendingUpload(input: UploadPrivateMediaInput, image: ValidatedImage): PendingUpload {
  const assetId = crypto.randomUUID();
  const mediaAsset: MediaAssetResult = {
    id: assetId,
    contentType: image.contentType,
    sizeBytes: image.bytes.byteLength,
    sha256: image.sha256,
    width: image.width,
    height: image.height,
  };
  return {
    assetId,
    objectKey: `pending/${input.authorizedContext.businessId}/${assetId}`,
    operationId: crypto.randomUUID(),
    mediaAsset,
    resultJson: JSON.stringify(mediaAsset),
    createdAt: new Date().toISOString(),
  };
}

async function commitUploadMetadata(
  input: UploadPrivateMediaInput,
  idempotencyKey: string,
  fingerprint: string,
  image: ValidatedImage,
  pending: PendingUpload,
): Promise<UploadCommit> {
  try {
    const results = await input.db.batch(uploadMetadataStatements(input, idempotencyKey, fingerprint, image, pending));
    if (results.every((result) => result.success)
      && results[0].meta.changes === 1 && results[1].meta.changes === 1
      && results[2].meta.changes === 1) {
      return { result: { ok: true, mediaAsset: pending.mediaAsset }, created: true };
    }
    return { result: failure("revision_conflict", 409), created: false };
  } catch {
    const receipt = await safeReadReceipt(input.db, input.actorSubject, idempotencyKey);
    const replay = receipt ? replayReceipt(receipt, fingerprint) : null;
    return { result: replay ?? failure("storage_unavailable", 503), created: false };
  }
}

function uploadMetadataStatements(
  input: UploadPrivateMediaInput,
  idempotencyKey: string,
  fingerprint: string,
  image: ValidatedImage,
  pending: PendingUpload,
) {
  return [
    mediaAssetStatement(input, image, pending),
    uploadReceiptStatement(input, idempotencyKey, fingerprint, pending),
    uploadAuditStatement(input, image, pending),
  ];
}

function mediaAssetStatement(input: UploadPrivateMediaInput, image: ValidatedImage, pending: PendingUpload) {
  return input.db.prepare(`INSERT INTO media_assets
    (id, business_id, owner_page_id, object_key, content_type, size_bytes, sha256, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${currentAuthorizationPredicate()}`)
    .bind(pending.assetId, input.authorizedContext.businessId, input.authorizedContext.pageId, pending.objectKey,
      image.contentType, image.bytes.byteLength, image.sha256, pending.createdAt, ...authorizationBindings(input));
}

function uploadReceiptStatement(
  input: UploadPrivateMediaInput,
  idempotencyKey: string,
  fingerprint: string,
  pending: PendingUpload,
) {
  return input.db.prepare(`INSERT INTO owner_operation_receipts
    (actor_subject, operation, idempotency_key, request_fingerprint, operation_id, entity_id, result_json, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS
      (SELECT 1 FROM media_assets WHERE id = ? AND object_key = ?)`)
    .bind(input.actorSubject, OPERATION, idempotencyKey, fingerprint, pending.operationId, pending.assetId,
      pending.resultJson, pending.createdAt, pending.assetId, pending.objectKey);
}

function uploadAuditStatement(input: UploadPrivateMediaInput, image: ValidatedImage, pending: PendingUpload) {
  const auditDetails = JSON.stringify({
    businessId: input.authorizedContext.businessId,
    pageId: input.authorizedContext.pageId,
    moduleId: input.expectedTargetModule,
    contentType: image.contentType,
    sizeBytes: image.bytes.byteLength,
    sha256: image.sha256,
    width: image.width,
    height: image.height,
  });
  return input.db.prepare(`INSERT INTO audit_events
    (id, actor_subject, action, entity_type, entity_id, details_json, created_at)
    SELECT ?, ?, 'media.uploaded', 'media_asset', ?, ?, ? WHERE EXISTS
      (SELECT 1 FROM media_assets WHERE id = ? AND object_key = ?)`)
    .bind(crypto.randomUUID(), input.actorSubject, pending.assetId, auditDetails, pending.createdAt,
      pending.assetId, pending.objectKey);
}

function currentAuthorizationPredicate(): string {
  return `EXISTS (
    SELECT 1
    FROM owner_identities i
    JOIN owner_memberships m ON m.identity_id = i.id
    JOIN owner_service_settings s ON s.business_id = m.business_id
    JOIN business_pages p ON p.id = ? AND p.business_id = m.business_id
    LEFT JOIN owner_page_drafts d ON d.page_id = p.id AND d.business_id = p.business_id
    JOIN page_assignment_revisions ar ON ar.page_id = p.id AND ar.business_id = p.business_id
    JOIN page_module_assignments a ON a.page_id = p.id AND a.business_id = p.business_id
      AND a.module_id = ? AND a.assigned = 1
    WHERE i.id = ? AND i.active = 1 AND m.id = ? AND m.active = 1
      AND s.enabled = 1 AND s.grant_revision = ?
      AND p.draft_revision = ? AND COALESCE(d.revision, 0) = ?
      AND ar.revision = ?
      AND (? = 'owner' OR EXISTS (
        SELECT 1 FROM owner_page_grants g
        WHERE g.membership_id = m.id AND g.business_id = m.business_id
          AND g.page_id = p.id AND g.capability = 'media:upload'
      ))
      AND (? = 'owner' OR EXISTS (
        SELECT 1 FROM owner_page_grants g
        WHERE g.membership_id = m.id AND g.business_id = m.business_id
          AND g.page_id = p.id AND g.capability = ?
      ))
  )`;
}

function authorizationBindings(input: UploadPrivateMediaInput): (string | number)[] {
  const { authorizedContext: context, expectedRevisions } = input;
  return [
    context.pageId,
    input.expectedTargetModule,
    context.identityId,
    context.membershipId,
    expectedRevisions.grant,
    expectedRevisions.page,
    expectedRevisions.draft,
    expectedRevisions.assignment,
    context.role,
    context.role,
    input.requiredTargetCapability,
  ];
}

function revisionsMatch(context: OwnerAuthorizationContext, expected: OwnerExpectedRevisions): boolean {
  return Number.isInteger(expected.draft) && expected.draft === context.draftRevision
    && Number.isInteger(expected.page) && expected.page === context.pageRevision
    && Number.isInteger(expected.grant) && expected.grant === context.grantRevision
    && Number.isInteger(expected.assignment) && expected.assignment === context.assignmentRevision;
}

function sniffStillImage(bytes: Uint8Array): string | null {
  if (bytes.length >= 8 && equalBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "image/webp";
  if (bytes.length < 16 || ascii(bytes, 4, 4) !== "ftyp") return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size32 = view.getUint32(0);
  const headerSize = size32 === 1 ? 16 : 8;
  const boxSize = size32 === 1 ? Number(view.getBigUint64(8)) : size32 === 0 ? bytes.length : size32;
  if (!Number.isSafeInteger(boxSize) || boxSize < headerSize + 8 || boxSize > bytes.length) return null;
  const brands = [ascii(bytes, headerSize, 4)];
  for (let offset = headerSize + 8; offset + 4 <= boxSize; offset += 4) brands.push(ascii(bytes, offset, 4));
  return brands.includes("avif") && !brands.includes("avis") ? "image/avif" : null;
}

function equalBytes(bytes: Uint8Array, expected: number[]): boolean {
  return expected.every((value, index) => bytes[index] === value);
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

async function sha256Bytes(bytes: Uint8Array): Promise<string> {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

async function requestFingerprint(fingerprintInput: unknown): Promise<string> {
  const serialized = JSON.stringify(fingerprintInput);
  return sha256Bytes(new TextEncoder().encode(serialized));
}

async function readReceipt(db: D1Database, actorSubject: string, key: string): Promise<UploadReceipt | null> {
  return db.prepare(`SELECT request_fingerprint, result_json FROM owner_operation_receipts
    WHERE actor_subject = ? AND operation = ? AND idempotency_key = ?`)
    .bind(actorSubject, OPERATION, key)
    .first<UploadReceipt>();
}

async function safeReadReceipt(db: D1Database, actorSubject: string, key: string): Promise<UploadReceipt | null> {
  try { return await readReceipt(db, actorSubject, key); }
  catch { return null; }
}

function replayReceipt(receipt: UploadReceipt, fingerprint: string): UploadPrivateMediaResult | null {
  if (receipt.request_fingerprint !== fingerprint) return failure("idempotency_conflict", 409);
  try {
    const mediaAsset = JSON.parse(receipt.result_json) as MediaAssetResult;
    if (!mediaAsset || typeof mediaAsset.id !== "string" || !mediaAsset.id
      || !["image/png", "image/jpeg", "image/webp", "image/avif"].includes(mediaAsset.contentType)
      || !Number.isInteger(mediaAsset.sizeBytes) || mediaAsset.sizeBytes < 1
      || !/^[a-f0-9]{64}$/.test(mediaAsset.sha256)
      || !Number.isInteger(mediaAsset.width) || !Number.isInteger(mediaAsset.height)) return null;
    return { ok: true, mediaAsset };
  } catch {
    return null;
  }
}

async function compensate(bucket: R2Bucket, objectKey: string, assetId: string): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await bucket.delete(objectKey);
    } catch {
      // A failed response can still follow a successful delete, so verify below.
    }
    try {
      if (await bucket.head(objectKey) === null) return true;
    } catch {
      // Retry once when object absence cannot be confirmed.
    }
  }
  console.error("Private media cleanup failed after metadata write failure", assetId);
  return false;
}

function failure(code: string, status: number, assetId?: string): UploadPrivateMediaResult {
  return { ok: false, code, status, ...(assetId ? { assetId } : {}) };
}
