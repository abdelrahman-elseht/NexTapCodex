// Owns the check of a photo's blurred preview (a tiny data URI the owner's browser makes at upload, see browser-media/blur-preview.ts).
// Excludes image decoding or encoding: the server never makes or resizes a preview, it only checks the string and stores it
// (media_assets.preview, migration 0031). Page rendering of the preview: profile-ui/site/site-profile-bands.ts.
export const MEDIA_PREVIEW_MAX_CHARS = 1200;
/** The size the owner's browser aims for; the server accepts up to MEDIA_PREVIEW_MAX_CHARS. */
export const MEDIA_PREVIEW_TARGET_CHARS = 900;

const PREFIX = /^data:image\/(webp|avif);base64,([A-Za-z0-9+/]+={0,2})$/;

/** The preview when it is a short WebP or AVIF data URI whose bytes start with the matching file signature; otherwise null.
 * A null never fails an upload: the photo is stored without a preview. */
export function validMediaPreview(value: unknown): string | null {
  if (typeof value !== "string" || value.length > MEDIA_PREVIEW_MAX_CHARS) return null;
  const match = PREFIX.exec(value);
  if (!match) return null;
  const [, kind, payload = ""] = match;
  if (payload.length % 4 !== 0) return null;
  let head: string;
  try { head = atob(payload.slice(0, 24)); } catch { return null; }
  if (kind === "webp") return head.startsWith("RIFF") && head.slice(8, 12) === "WEBP" ? value : null;
  return head.slice(4, 8) === "ftyp" ? value : null;
}
