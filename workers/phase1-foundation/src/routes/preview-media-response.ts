// Owns the response of a draft preview's private photo (the owner's `/preview/media/:assetFile` and the local staff preview's):
// the caller has already checked access and found the asset row. A photo's id names its content (it never changes for an id),
// so the browser may keep it privately for a year, and a repeat request carrying its ETag gets a 304 before R2 is read.
// The bytes stream from R2 without a re-hash: the upload checked the hash, and R2 keeps its own checksums; the size from R2
// must still match the row. Excludes access checks and the asset lookup (the routes).
import type { R2Bucket } from "@cloudflare/workers-types";

export type PreviewAsset = { object_key: string; content_type: string; byte_length: number; sha256: string };

/** Private, one year, immutable: the owner's browser asks again only when the cache is gone. */
export const PREVIEW_MEDIA_CACHE = "private, max-age=31536000, immutable";

const etagOf = (sha256: string): string => `"${sha256}"`;

/** True when an If-None-Match header names this ETag (a list, weak validators and `*` included). */
export function matchesEtag(ifNoneMatch: string | null | undefined, etag: string): boolean {
  if (!ifNoneMatch) return false;
  return ifNoneMatch.split(",").map((value) => value.trim().replace(/^W\//, "")).some((value) => value === etag || value === "*");
}

/** The photo's response: 304 for a matching ETag (no R2 read), otherwise the streamed bytes; null when the object is missing or its size differs from the row. */
export async function previewMediaResponse(bucket: R2Bucket, asset: PreviewAsset, ifNoneMatch: string | null | undefined): Promise<Response | null> {
  const etag = etagOf(asset.sha256);
  const headers = { "cache-control": PREVIEW_MEDIA_CACHE, etag, "x-content-type-options": "nosniff" };
  if (matchesEtag(ifNoneMatch, etag)) return new Response(null, { status: 304, headers });
  const object = await bucket.get(asset.object_key);
  if (!object || object.size !== asset.byte_length) return null;
  return new Response(object.body as unknown as ReadableStream, { headers: { ...headers, "content-type": asset.content_type, "content-length": String(asset.byte_length) } });
}
