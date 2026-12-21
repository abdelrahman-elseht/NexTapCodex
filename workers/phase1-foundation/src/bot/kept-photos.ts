// Owns the menu photos kept for a short while (plan item 1, 2026-12-21): the menu route keeps each photo it was sent in KV (LOOKUP_CACHE) for six hours, under
// the business and the SHA-256 of its bytes, so a later reading of the same menu (the owner added a page, came back to the step) sends only the new photos and
// names the earlier ones by hash. The bytes read back are the very bytes sent before, so every model call on them is the same request and comes from the
// answer cache (openrouter-cache.ts) at no cost. A photo no longer kept (expired, or a failed write) is asked for again (`photos_needed`). Keys hold no text of
// the photo; one business never reads another's. Excludes the reading itself (onboarding/menu.ts) and the route (routes/owner-onboarding.ts).
import type { KVNamespace } from "@cloudflare/workers-types";

export const KEPT_PHOTO_TTL_S = 6 * 60 * 60;
export const SHA256_HEX = /^[0-9a-f]{64}$/;

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const keyOf = (businessId: string, sha: string) => `menu-photo:v1:${businessId}:${sha}`;

/** Keeps the photos' bytes; a KV failure only means the photo is asked for again next time. */
export async function keepPhotos(kv: KVNamespace, businessId: string, photos: ReadonlyArray<{ sha: string; bytes: ArrayBuffer }>): Promise<void> {
  await Promise.all(photos.map(async ({ sha, bytes }) => {
    try { await kv.put(keyOf(businessId, sha), bytes, { expirationTtl: KEPT_PHOTO_TTL_S }); } catch { /* asked for again next time */ }
  }));
}

/** The kept bytes of a photo, checked against its hash; null when not kept (or KV failed). */
export async function keptPhoto(kv: KVNamespace, businessId: string, sha: string): Promise<ArrayBuffer | null> {
  if (!SHA256_HEX.test(sha)) return null;
  try {
    const bytes = await kv.get(keyOf(businessId, sha), "arrayBuffer");
    return bytes && (await sha256Hex(bytes)) === sha ? bytes : null;
  } catch { return null; }
}
