import type { PublicationSnapshotInput } from "./publication-snapshot";

export type PublicationCandidate = {
  id: string;
  business_id: string;
  page_id: string;
  business_revision: number;
  page_revision: number;
  snapshot_json: string;
  created_by_subject: string;
  created_at: string;
  status: "pending_artifacts";
};

export type ActivePublicationPointer = {
  publicationId: string | null;
  version: number | null;
};

export type CurrentPublicationRevision = {
  businessId: string;
  pageId: string;
  businessRevision: number;
  pageRevision: number;
  activePublication: ActivePublicationPointer;
};

export type PublicationArtifactScope = {
  candidateId: string;
  attemptId: string;
};

export type PublicationHtmlKey = `public/publications/${string}/${string}/index.html`;
export type PublicationMediaKey = `public/media/${string}.${string}`;

export type PublicationArtifactKeys = {
  htmlKeyFor(scope: PublicationArtifactScope): PublicationHtmlKey;
  mediaKey(sha256: string, extension: string): PublicationMediaKey;
};

export type PublicationManifestMediaV1 = {
  kind: "media";
  key: PublicationMediaKey;
  byteLength: number;
  contentType: string;
  sha256: string;
  sourceMediaIds: readonly string[];
  width?: number;
  height?: number;
};

export type PublicationManifestHtmlV1 = {
  kind: "html";
  key: string;
  byteLength: number;
  contentType: "text/html; charset=utf-8";
  sha256: string;
};

export type PublicationManifestV1 = {
  version: 1;
  candidateId: string;
  publicationId: string;
  publicationVersion: number;
  html: PublicationManifestHtmlV1;
  media: readonly PublicationManifestMediaV1[];
};

export type RendererMediaReference = {
  sourceMediaId: string;
  slot: string;
  publicKey: PublicationMediaKey;
  width?: number;
  height?: number;
};

export type PublicationRenderResult = {
  html: string;
  mediaReferences: readonly RendererMediaReference[];
};

/** Private source bytes are supplied by trusted R2/D1 resolution, never fetched from a URL. */
export type OwnedPrivateMediaReference = {
  mediaId: string;
  businessId: string;
  privateObjectKey: string;
  sha256: string;
  byteLength: number;
  contentType: string;
};

export type ImageTransformerInput = {
  source: OwnedPrivateMediaReference;
  bytes: Uint8Array;
  outputFormat?: "webp" | "avif";
  maxWidth?: number;
  maxHeight?: number;
};

export type ImageTransformerOutput = {
  bytes: Uint8Array;
  format: "webp" | "avif";
  contentType: "image/webp" | "image/avif";
  extension: "webp" | "avif";
};

export type ImageTransformer = {
  transform(input: ImageTransformerInput): Promise<ImageTransformerOutput>;
};

export type PreparedPublication = {
  candidate: PublicationCandidate;
  snapshot: PublicationSnapshotInput;
  publicationId: string;
  publicationVersion: number;
  expectedCurrent: CurrentPublicationRevision;
  idempotencyKey: string;
  artifactScope: PublicationArtifactScope;
  keys: PublicationArtifactKeys;
  manifest: PublicationManifestV1;
};

export type VerifiedPublication = PreparedPublication & {
  verification: {
    verifiedAt: string;
    manifestJson: string;
    manifestSha256: string;
    verifiedObjectKeys: readonly string[];
  };
};

export type PublicationConflict =
  | { kind: "stale_candidate"; expectedBusinessRevision: number; actualBusinessRevision: number; expectedPageRevision: number; actualPageRevision: number }
  | { kind: "active_pointer_changed"; expected: ActivePublicationPointer; actual: ActivePublicationPointer }
  | { kind: "publication_version_conflict"; publicationId: string; expectedVersion: number; actualVersion: number | null }
  | { kind: "candidate_already_consumed"; candidateId: string; publicationId: string };

export type OrphanReconciliationFailureReason =
  | "list_failed"
  | "cursor_invalid"
  | "delete_failed"
  | "verification_failed"
  | "active_key_lookup_failed"
  | "orphan_reconciliation_failed";

export type PublicationError =
  | { code: "candidate_not_found"; candidateId: string }
  | { code: "candidate_invalid"; candidateId: string; reason: string }
  | { code: "media_missing"; mediaId: string }
  | { code: "media_owner_mismatch"; mediaId: string; expectedBusinessId: string; actualBusinessId: string }
  | { code: "media_hash_mismatch"; mediaId: string }
  | { code: "media_transform_failed"; mediaId: string; reason: string }
  | { code: "avif_decode_unavailable"; mediaId: string; reason: "entitlement_required" | "decoder_unavailable" }
  | { code: "render_failed"; reason: string }
  | { code: "artifact_upload_failed"; key: string; reason: string; providerErrorCode?: string; providerErrorStatus?: number }
  | { code: "manifest_verification_failed"; key?: string; reason: string }
  | { code: "publication_conflict"; conflict: PublicationConflict }
  | { code: "storage_unavailable"; store: "d1" | "r2"; operation: string; reason?: OrphanReconciliationFailureReason };
