// Owns public derivative media for publication: copies verified private sources into PUBLIC_OUTPUT and records their public media_assets rows.
// Shared by page publication (domain/publication.ts) and catalog artifact publication (domain/catalog-publication.ts).
// Excludes publication_media rows, which reference a page publication id and are written by page publication only.
import type { D1Database, D1PreparedStatement, R2Bucket } from "@cloudflare/workers-types";
import { sha256Hex } from "../digests";
import { DomainError } from "../errors";
import { verifyR2Object } from "../operations";
import type { PublicationMediaRow } from "./index";
import { mediaFileExtension, putStatic, staticMediaKey, storedCopyMatches } from "../public-static-host";

export function derivativeObjectKey(asset: Pick<PublicationMediaRow, "business_id" | "page_id" | "sha256" | "content_type"> & { object_key?: string }): string {
  const extension = mediaFileExtension(asset.content_type);
  const pairedFile = asset.object_key?.split("/").at(-1);
  const name = pairedFile?.endsWith(`-${asset.sha256}.${extension}`) ? pairedFile : `${asset.sha256}.${extension}`;
  return `media/${encodeURIComponent(asset.business_id)}/${encodeURIComponent(asset.page_id)}/${name}`;
}

/** Photos copied at the same time. A Worker keeps at most 6 connections open (R2 calls included); past that, while every
 *  open one waits on a body, Cloudflare cancels the oldest, and the publish failed with a 500 once a page held about 70 new
 *  photos (demo, 2026-12-15). Four leaves room for the D1 calls made meanwhile. */
export const DERIVATIVE_COPY_CONCURRENCY = 4;

/** Runs `work` on each item, at most `limit` at a time, in order of the list; the first error stops new work and is thrown. */
export async function forEachLimited<T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  let failed = false;
  const lane = async () => {
    while (!failed && next < items.length) {
      const item = items[next++] as T;
      try { await work(item); } catch (error) { failed = true; throw error; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
}

/** A photo as the live publication recorded it (publication_media: public id, SHA-256, size), for `alreadyLive`. */
export function liveMediaKey(publicId: string, sha256: string, byteLength: number): string {
  return `${publicId}|${sha256}|${byteLength}`;
}

/** `alreadyLive`: photos the live publication already holds (liveMediaKey), on a republish of the live content only
 *  (domain/publication.ts). Their two head() reads are skipped: that publication copied and checked them (owner, Dec 19,
 *  publish cost fix 1). The owner's own Publish passes none, so it still checks, and repairs, every photo. */
export async function writePublicDerivatives(
  env: { PRIVATE_MEDIA: R2Bucket; PUBLIC_OUTPUT: R2Bucket },
  media: PublicationMediaRow[],
  alreadyLive?: ReadonlySet<string>,
): Promise<void> {
  const toCheck = alreadyLive?.size ? media.filter((asset) => !alreadyLive.has(liveMediaKey(asset.publicId, asset.sha256, asset.byte_length))) : media;
  await forEachLimited(toCheck, DERIVATIVE_COPY_CONCURRENCY, async (asset) => {
    // Both public files are named by the photo's SHA-256, so a file R2 already holds with that SHA-256 and size is this photo.
    // Two head() calls then replace reading the private original, hashing it, writing it and reading it back. A new photo
    // has no derivative yet, so it costs one head(), as before. The static host serves the page's /media/<publicId>.<ext>
    // address straight from the second key (public-static-host.ts).
    const derivativeKey = derivativeObjectKey(asset);
    const staticKey = staticMediaKey(asset.publicId, asset.content_type);
    const hasDerivative = storedCopyMatches(await env.PUBLIC_OUTPUT.head(derivativeKey), asset.sha256, asset.byte_length);
    const hasStaticCopy = hasDerivative && storedCopyMatches(await env.PUBLIC_OUTPUT.head(staticKey), asset.sha256, asset.byte_length);
    if (hasStaticCopy) return;
    const object = await env.PRIVATE_MEDIA.get(asset.object_key);
    if (!object) throw new DomainError("publication_media_source_missing", 409);
    const sourceBytes = new Uint8Array(await object.arrayBuffer());
    const sourceHash = await sha256Hex(sourceBytes);
    if (sourceHash !== asset.sha256 || sourceBytes.byteLength !== asset.byte_length) {
      throw new DomainError("publication_media_source_invalid", 409);
    }
    if (!hasDerivative) await writeAndVerify(env.PUBLIC_OUTPUT, derivativeKey, sourceBytes, asset.sha256, asset.content_type);
    if (!hasStaticCopy) await putStatic(env.PUBLIC_OUTPUT, staticKey, sourceBytes, asset.sha256, asset.content_type);
  });
}

export function publicDerivativeStatements(db: D1Database, media: PublicationMediaRow[], createdAt: string): D1PreparedStatement[] {
  return media.map((asset) => db.prepare(`INSERT OR IGNORE INTO media_assets
      (id, business_id, page_id, privacy, media_role, object_key, content_type, byte_length, sha256, source_asset_id, created_at, width, height)
      SELECT ?, ?, ?, 'public', 'derivative', ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS
        (SELECT 1 FROM media_assets WHERE id = ?)`)
    .bind(asset.publicId, asset.business_id, asset.page_id, derivativeObjectKey(asset), asset.content_type, asset.byte_length,
      asset.sha256, asset.id, createdAt, asset.width, asset.height, asset.publicId));
}

export async function writeAndVerify(
  bucket: R2Bucket, key: string, bytes: Uint8Array<ArrayBuffer>, sha256: string, contentType: string,
): Promise<void> {
  await bucket.put(key, bytes, {
    onlyIf: { etagDoesNotMatch: "*" },
    httpMetadata: { contentType, cacheControl: "public, max-age=31536000, immutable" },
    customMetadata: { sha256, byteLength: String(bytes.byteLength) },
  });
  const result = await verifyR2Object(bucket, key, { sha256, byteLength: bytes.byteLength });
  if (!result.matches) throw new DomainError("publication_artifact_integrity_failed", 502);
}
