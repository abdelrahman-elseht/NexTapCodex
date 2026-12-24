// Owns each live guest page's version file on the static public host: `b/<slug>/v` beside `b/<slug>`, and `b/<slug>/en/v` or
// `b/<slug>/ar/v` beside a second-language page. It holds one short token (the menu version the page's HTML carries,
// profile-ui/site/site-version.ts). A guest with the page open reads it through the CDN, with no Worker and no database, and
// loads the page again only when it differs (public/profile-assets/site/menu-refresh.js).
// A second line holds the running "Stop orders" as JSON (order-stops.ts), written only when there are any and only for a live
// page that follows order times: an older page's script compares the whole file with its version, so it keeps one line.
// Excludes the pages themselves and purging (public-static-host.ts, public-static-language.ts), and the local stand-in route
// (routes/domain.ts) and the hosted R2 stand-in (public-static-serve.ts).
//
// Map: VERSION_CACHE_CONTROL, staticVersionKey, syncVersionFile.
import type { R2Bucket, R2Object } from "@cloudflare/workers-types";
import { pageVersionOf } from "../profile-ui/site/site-version";

/** The browser asks the CDN every time (free); the CDN keeps the file a day and every publish or sold-out change purges it, so R2 is read about once per page per day ($0 inside the free reads). */
export const VERSION_CACHE_CONTROL = "public, max-age=0, s-maxage=86400";

export const staticVersionKey = (pageKey: string) => `${pageKey}/v`;

/**
 * Makes `<pageKey>/v` match the live page: the token its HTML carries, or no file when the page is not public or its HTML
 * has no token. Written after the page itself, so a guest who sees a new version always finds the new page behind it.
 * ok is false when another write replaced the file first; path is the address to purge (null when there never was one).
 * head gives the stored file's facts, when the caller has already looked (public-static-host.ts).
 */
export async function syncVersionFile(bucket: R2Bucket, pageKey: string, live: { publicationId: string; stops: string } | null,
  readHtml: () => Promise<Uint8Array>, head: (key: string) => Promise<R2Object | null> = (key) => bucket.head(key)): Promise<{ ok: boolean; path: string | null }> {
  const key = staticVersionKey(pageKey);
  const current = await head(key);
  if (live && current?.customMetadata?.publicationId === live.publicationId && (current.customMetadata.stops ?? "") === live.stops) return { ok: true, path: `/${key}` };
  const token = live ? pageVersionOf(new TextDecoder().decode(await readHtml())) : null;
  if (!live || !token) {
    if (current) await bucket.delete(key);
    return { ok: true, path: current ? `/${key}` : null };
  }
  const written = await bucket.put(key, new TextEncoder().encode(live.stops ? `${token}\n${live.stops}` : token), {
    onlyIf: current ? { etagMatches: current.etag } : { etagDoesNotMatch: "*" },
    httpMetadata: { contentType: "text/plain; charset=utf-8", cacheControl: VERSION_CACHE_CONTROL },
    customMetadata: { publicationId: live.publicationId, ...(live.stops ? { stops: live.stops } : {}) },
  });
  return { ok: Boolean(written), path: `/${key}` };
}
