import type { PublicationManifestV1 } from "../../publication-contracts";
import type { PublicationSnapshotInput } from "../../publication-snapshot";
import type { D1Database } from "../../index";
import { hashSerializedManifest, sha256Hex } from "../manifest";
import { renderPublicationHtml } from "../renderer";

export type RecoveryObject = { bytes: Uint8Array; contentType: string };
export type RecoveryObjectStore = { get(key: string): Promise<RecoveryObject | null> };

export type RetainedPublication = {
  id: string;
  businessId: string;
  pageId: string;
  version: number;
  snapshotJson: string;
  manifestJson: string;
  manifestSha256: string;
};

export type RollbackResult =
  | { ok: true; html: Uint8Array; manifest: PublicationManifestV1; missingMediaIds: readonly string[]; staffInstructions: readonly string[] }
  | { ok: false; code: "publication_not_retained" | "publication_corrupt" | "storage_unavailable"; reason?: string };

export type RollbackAdapter = {
  getPublication(publicationId: string): Promise<RetainedPublication | null>;
  getObject(key: string): Promise<RecoveryObject | null>;
  wasDeletedUnderReplacementPolicy(media: PublicationManifestV1["media"][number]): Promise<boolean>;
  /** Called only when approved-deleted media is missing; it creates new immutable artifacts. */
  republish(input: { publication: RetainedPublication; snapshot: PublicationSnapshotInput; manifest: PublicationManifestV1; availableMediaIds: ReadonlySet<string>; availableMedia: readonly PublicationManifestV1["media"][number][] }): Promise<{
    html: Uint8Array;
    manifest: PublicationManifestV1;
  }>;
};

/** Verify immutable recovery inputs; missing policy-deleted media is restored by rendering without it. */
export async function prepareRollback(adapter: RollbackAdapter, publicationId: string): Promise<RollbackResult> {
  const publication = await adapter.getPublication(publicationId);
  if (!publication) return { ok: false, code: "publication_not_retained" };
  let manifest: PublicationManifestV1;
  let snapshot: PublicationSnapshotInput;
  try {
    manifest = JSON.parse(publication.manifestJson) as PublicationManifestV1;
    snapshot = JSON.parse(publication.snapshotJson) as PublicationSnapshotInput;
    const { manifestSha256 } = await hashSerializedManifest(manifest);
    if (manifest.publicationId !== publication.id || manifest.publicationVersion !== publication.version
      || manifestSha256 !== publication.manifestSha256) return { ok: false, code: "publication_corrupt" };
  } catch (error) {
    return { ok: false, code: "publication_corrupt", reason: errorMessage(error) };
  }

  let htmlObject: RecoveryObject | null;
  try {
    htmlObject = await adapter.getObject(manifest.html.key);
  } catch {
    return { ok: false, code: "storage_unavailable" };
  }
  if (!htmlObject || !(await matches(htmlObject, manifest.html))) return { ok: false, code: "publication_corrupt" };
  const listedMedia = new Set(manifest.media.map((item) => item.key));
  let html: string;
  try { html = new TextDecoder("utf-8", { fatal: true }).decode(htmlObject.bytes); }
  catch { return { ok: false, code: "publication_corrupt" }; }
  for (const match of html.matchAll(/\b(?:src|poster)\s*=\s*(["'])(.*?)\1/gi)) {
    if (match[2].startsWith("public/media/") && !listedMedia.has(match[2] as PublicationManifestV1["media"][number]["key"])) {
      return { ok: false, code: "publication_corrupt" };
    }
  }

  const missingMediaIds = new Set<string>();
  const availableMedia: PublicationManifestV1["media"][number][] = [];
  const availableMediaIds = new Set<string>();
  for (const media of manifest.media) {
    let object: RecoveryObject | null;
    try {
      object = await adapter.getObject(media.key);
    } catch {
      return { ok: false, code: "storage_unavailable" };
    }
    if (!object) {
      let approvedDeletion = false;
      try { approvedDeletion = await adapter.wasDeletedUnderReplacementPolicy(media); } catch { return { ok: false, code: "storage_unavailable" }; }
      if (!approvedDeletion) return { ok: false, code: "publication_corrupt" };
      for (const id of media.sourceMediaIds) missingMediaIds.add(id);
      continue;
    }
    if (!(await matches(object, media))) return { ok: false, code: "publication_corrupt" };
    availableMedia.push(media);
    for (const id of media.sourceMediaIds) availableMediaIds.add(id);
  }

  if (!missingMediaIds.size) {
    return { ok: true, html: htmlObject.bytes, manifest, missingMediaIds: [], staffInstructions: [] };
  }

  try {
    const republished = await adapter.republish({ publication, snapshot, manifest, availableMediaIds, availableMedia });
    await hashSerializedManifest(republished.manifest);
    const html = republished.html;
    if (await sha256Hex(html) !== republished.manifest.html.sha256 || html.byteLength !== republished.manifest.html.byteLength) {
      return { ok: false, code: "publication_corrupt" };
    }
    return {
      ok: true,
      html,
      manifest: republished.manifest,
      missingMediaIds: [...missingMediaIds].sort(),
      staffInstructions: ["The restored profile omits images whose bytes were removed under the replacement policy. Ask the business to re-upload those images before publishing again."],
    };
  } catch (error) {
    return { ok: false, code: "storage_unavailable", reason: errorMessage(error) };
  }
}

export async function hasCompletedReplacementDeletion(
  db: D1Database,
  publication: Pick<RetainedPublication, "id" | "businessId" | "pageId">,
  media: PublicationManifestV1["media"][number],
): Promise<boolean> {
  const sources = [...new Set(media.sourceMediaIds)];
  if (!sources.length) return false;
  const deletion = await db.prepare(`SELECT COUNT(DISTINCT media_asset_id) AS source_count
    FROM replacement_media_deletions
    WHERE business_id = ? AND page_id = ? AND replaced_publication_id = ?
      AND reason = 'approved_replacement' AND deleted_at IS NOT NULL
      AND media_asset_id IN (SELECT value FROM json_each(?))`)
    .bind(publication.businessId, publication.pageId, publication.id, JSON.stringify(sources))
    .first<{ source_count: number }>();
  return deletion?.source_count === sources.length;
}

export async function renderRollbackWithAvailableMedia(
  input: Parameters<RollbackAdapter["republish"]>[0],
  mediaBaseUrl?: string,
  webAnalyticsToken?: string,
): ReturnType<RollbackAdapter["republish"]> {
  const mediaReferences = input.availableMedia.flatMap((media) => media.sourceMediaIds.map((sourceMediaId) => ({
    sourceMediaId,
    slot: sourceMediaId,
    publicKey: media.key,
    width: media.width,
    height: media.height,
  })));
  const html = new TextEncoder().encode(renderPublicationHtml(input.snapshot, { mediaBaseUrl, mediaReferences, webAnalyticsToken }));
  return {
    html,
    manifest: {
      ...input.manifest,
      html: { ...input.manifest.html, byteLength: html.byteLength, sha256: await sha256Hex(html) },
      media: input.availableMedia,
    },
  };
}

async function matches(object: RecoveryObject, expected: { byteLength: number; contentType: string; sha256: string }): Promise<boolean> {
  return object.bytes.byteLength === expected.byteLength && object.contentType === expected.contentType
    && await sha256Hex(object.bytes) === expected.sha256;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
