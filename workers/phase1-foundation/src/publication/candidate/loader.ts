import type { D1Database } from "../../index";
import { serializePublicationSnapshot } from "../../publication-snapshot";
import type {
  ActivePublicationPointer,
  CurrentPublicationRevision,
  OwnedPrivateMediaReference,
  PublicationCandidate,
  PublicationError,
} from "../../publication-contracts";
import type { PublicationSnapshotInput } from "../../publication-snapshot";

type CandidateRow = PublicationCandidate;
type RevisionRow = {
  business_id: string;
  page_id: string;
  business_revision: number;
  page_revision: number;
  published_publication_id: string | null;
  publication_version: number | null;
};
type MediaRow = OwnedPrivateMediaReference & { ownerPageId: string | null };

export type LoadedPublicationCandidate = {
  candidate: PublicationCandidate;
  snapshot: PublicationSnapshotInput;
  expectedCurrent: CurrentPublicationRevision;
  media: readonly OwnedPrivateMediaReference[];
};

export type CandidateLoadResult =
  | { ok: true; value: LoadedPublicationCandidate }
  | { ok: false; error: PublicationError };

/** Loads only immutable pending candidates and their private D1 metadata. */
export async function loadPublicationCandidate(
  db: D1Database,
  candidateId: string,
  options: { allowAcceptedSnapshotRevisions?: boolean } = {},
): Promise<CandidateLoadResult> {
  const candidate = await db.prepare(`SELECT id, business_id, page_id, business_revision, page_revision,
      snapshot_json, created_by_subject, created_at, status
    FROM publication_candidates WHERE id = ? AND status = 'pending_artifacts'`).bind(candidateId).first<CandidateRow>();
  if (!candidate) return { ok: false, error: { code: "candidate_not_found", candidateId } };

  const current = await db.prepare(`SELECT b.id AS business_id, p.id AS page_id,
      b.draft_revision AS business_revision, p.draft_revision AS page_revision,
      p.published_publication_id,
      (SELECT version FROM page_publications WHERE id = p.published_publication_id AND page_id = p.id) AS publication_version
    FROM businesses b JOIN business_pages p ON p.business_id = b.id
    WHERE b.id = ? AND p.id = ?`).bind(candidate.business_id, candidate.page_id).first<RevisionRow>();
  if (!current) return invalid(candidateId, "candidate owner or page no longer exists");

  if (!validCandidateRow(candidate)) return invalid(candidateId, "candidate record is malformed");
  const candidateAlreadyActive = current.published_publication_id === `pub_${candidate.id}`;
  if (!options.allowAcceptedSnapshotRevisions && !candidateAlreadyActive
    && (candidate.business_revision !== current.business_revision || candidate.page_revision !== current.page_revision)) {
    return { ok: false, error: { code: "publication_conflict", conflict: {
      kind: "stale_candidate",
      expectedBusinessRevision: candidate.business_revision,
      actualBusinessRevision: current.business_revision,
      expectedPageRevision: candidate.page_revision,
      actualPageRevision: current.page_revision,
    } } };
  }

  let snapshot: PublicationSnapshotInput;
  try {
    const parsed: unknown = JSON.parse(candidate.snapshot_json);
    if (!isSnapshot(parsed, candidate)) return invalid(candidateId, "snapshot is incomplete or does not match candidate");
    const hasMenu = parsed.page.hasMenu;
    if (typeof hasMenu !== "boolean") return invalid(candidateId, "snapshot page menu flag is malformed");
    snapshot = { ...parsed, page: { ...parsed.page, has_menu: hasMenu } };
    // The existing serializer defines the stored snapshot representation.
    if (serializePublicationSnapshot(snapshot) !== candidate.snapshot_json) return invalid(candidateId, "snapshot is not in canonical serialized form");
  } catch {
    return invalid(candidateId, "snapshot JSON is malformed");
  }

  const mediaIds = referencedMediaIds(snapshot, candidateId);
  if (!mediaIds.ok) return mediaIds;
  const heroError = validateHeroUrls(snapshot, candidateId);
  if (heroError) return { ok: false, error: heroError };

  let media: MediaRow[] = [];
  if (mediaIds.ids.length) {
    const result = await db.prepare(`SELECT id AS mediaId, business_id AS businessId, owner_page_id AS ownerPageId,
        object_key AS privateObjectKey,
        sha256, size_bytes AS byteLength, content_type AS contentType
      FROM media_assets WHERE id IN (SELECT value FROM json_each(?)) ORDER BY id`)
      .bind(JSON.stringify(mediaIds.ids))
      .all<MediaRow & { businessId: string; ownerPageId: string | null }>();
    media = result.results ?? [];
    const byId = new Map(media.map((item) => [item.mediaId, item]));
    for (const id of mediaIds.ids) {
      const item = byId.get(id);
      if (!item) return { ok: false, error: { code: "media_missing", mediaId: id } };
      if (item.businessId !== candidate.business_id) return { ok: false, error: {
        code: "media_owner_mismatch", mediaId: id,
        expectedBusinessId: candidate.business_id, actualBusinessId: item.businessId,
      } };
      if (item.ownerPageId && item.ownerPageId !== candidate.page_id) return invalid(candidateId, `media_owner_page_mismatch:${id}`);
      if (!validMediaMetadata(item)) return invalid(candidateId, `media metadata is malformed for ${id}`);
    }
  }

  const activePublication: ActivePublicationPointer = {
    publicationId: current.published_publication_id,
    version: current.published_publication_id === null ? null : current.publication_version,
  };
  if (activePublication.publicationId !== null && activePublication.version === null) {
    return invalid(candidateId, "active publication pointer is inconsistent");
  }
  return { ok: true, value: {
    candidate,
    snapshot,
    expectedCurrent: {
      businessId: candidate.business_id,
      pageId: candidate.page_id,
      businessRevision: current.business_revision,
      pageRevision: current.page_revision,
      activePublication,
    },
    media: media.map(({ mediaId, businessId: _businessId, ownerPageId: _ownerPageId, ...owned }) => ({ ...owned, mediaId, businessId: candidate.business_id })),
  } };
}

function validCandidateRow(candidate: CandidateRow): boolean {
  return typeof candidate.id === "string" && candidate.id.length > 0
    && typeof candidate.business_id === "string" && candidate.business_id.length > 0
    && typeof candidate.page_id === "string" && candidate.page_id.length > 0
    && Number.isSafeInteger(candidate.business_revision) && candidate.business_revision >= 0
    && Number.isSafeInteger(candidate.page_revision) && candidate.page_revision >= 0
    && typeof candidate.snapshot_json === "string"
    && typeof candidate.created_by_subject === "string" && typeof candidate.created_at === "string"
    && candidate.status === "pending_artifacts";
}

function isSnapshot(value: unknown, candidate: CandidateRow): value is PublicationSnapshotInput {
  if (!isRecord(value) || !isRecord(value.business) || !isRecord(value.page) || !Array.isArray(value.sections)) return false;
  if (value.business.id !== candidate.business_id || value.page.id !== candidate.page_id
    || value.page.businessId !== candidate.business_id || typeof value.page.hasMenu !== "boolean") return false;
  if (value.sections.some((section) => !isRecord(section) || typeof section.kind !== "string"
    || typeof section.enabled !== "boolean" || !Number.isInteger(section.position) || !isRecord(section.content))) return false;
  if (value.providerProfiles !== undefined && !isRecord(value.providerProfiles)) return false;
  return true;
}

function referencedMediaIds(snapshot: PublicationSnapshotInput, candidateId: string): { ok: true; ids: string[] } | { ok: false; error: PublicationError } {
  const ids = new Set<string>();
  for (const section of snapshot.sections ?? []) {
    const content = section.content;
    if (!isRecord(content)) return { ok: false, error: { code: "candidate_invalid", candidateId, reason: "section content is malformed" } };
    if (section.kind === "hero") {
      for (const key of ["coverMediaId", "logoMediaId"]) {
        const id = content[key];
        if (id !== undefined && id !== "") {
          if (typeof id !== "string") return { ok: false, error: { code: "candidate_invalid", candidateId, reason: `Hero ${key} is malformed` } };
          ids.add(id);
        }
      }
    }
    if (section.kind === "services") {
      const cards = Array.isArray(content.cards) && content.cards.length > 0
        ? content.cards
        : Array.isArray(content.items) ? content.items : [];
      for (const card of cards) {
        if (!isRecord(card)) return { ok: false, error: { code: "candidate_invalid", candidateId, reason: "service card is malformed" } };
        if (card.imageMediaId !== undefined) {
          if (typeof card.imageMediaId !== "string" || !card.imageMediaId) return { ok: false, error: { code: "candidate_invalid", candidateId, reason: "service media ID is malformed" } };
          ids.add(card.imageMediaId);
        }
      }
    }
    if (section.kind === "gallery" && Array.isArray(content.items)) {
      for (const item of content.items) {
        if (!isRecord(item)) return { ok: false, error: { code: "candidate_invalid", candidateId, reason: "gallery item is malformed" } };
        const mediaId = galleryMediaId(item);
        if (mediaId !== undefined) {
          if (typeof mediaId !== "string" || !mediaId) return { ok: false, error: { code: "candidate_invalid", candidateId, reason: "gallery media ID is malformed" } };
          ids.add(mediaId);
        }
      }
    }
  }
  return { ok: true, ids: [...ids].sort() };
}

function validateHeroUrls(snapshot: PublicationSnapshotInput, candidateId: string): PublicationError | null {
  for (const section of snapshot.sections ?? []) {
    if (section.kind !== "hero" || !isRecord(section.content)) continue;
    for (const [urlKey, idKey] of [["coverUrl", "coverMediaId"], ["logoUrl", "logoMediaId"]] as const) {
      const value = section.content[urlKey];
      if (typeof value !== "string" || !value) continue;
      if (typeof section.content[idKey] !== "string" || !section.content[idKey]) {
        return { code: "candidate_invalid", candidateId, reason: `Hero ${urlKey} requires an owned media ID` };
      }
    }
  }
  for (const section of snapshot.sections ?? []) {
    if (section.kind !== "gallery" || !isRecord(section.content) || !Array.isArray(section.content.items)) continue;
    for (const item of section.content.items) {
      if (!isRecord(item) || typeof item.url !== "string" || !item.url) continue;
      if (galleryMediaId(item) === undefined) {
        return { code: "candidate_invalid", candidateId, reason: "gallery_media_migration_required: gallery images require an owned private media ID" };
      }
    }
  }
  return null;
}

function galleryMediaId(item: Record<string, unknown>): unknown {
  return item.mediaId !== undefined ? item.mediaId : item.imageMediaId;
}

function validMediaMetadata(value: MediaRow): boolean {
  return typeof value.privateObjectKey === "string" && value.privateObjectKey.length > 0
    && typeof value.sha256 === "string" && /^[a-f0-9]{64}$/i.test(value.sha256)
    && Number.isSafeInteger(value.byteLength) && value.byteLength > 0
    && typeof value.contentType === "string" && value.contentType.startsWith("image/");
}

function invalid(candidateId: string, reason: string): CandidateLoadResult {
  return { ok: false, error: { code: "candidate_invalid", candidateId, reason } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
