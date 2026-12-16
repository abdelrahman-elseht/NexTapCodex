// Owns reading the static public host's files back out of PUBLIC_OUTPUT for an environment that has no static host in
// front of R2 (local development, and staging on workers.dev until it has its own hostname). Production's static host
// serves the same keys straight from R2. Excludes writing them (public-static-host.ts, publication-site-assets.ts).
//
// Map: publicStaticKey, serveStaticObject.
import type { R2Bucket, R2ObjectBody } from "@cloudflare/workers-types";
import { hashedSiteAsset } from "./publication-site-assets";

const hex64 = "[a-f0-9]{64}";
/** The URL paths a published page loads from the static host. Anything else in the bucket is never served from here. */
const publicPaths = [
  /^\/b\/[^/]+(?:\/(?:free|en|ar))?$/,
  // a page's version file (public-static-version.ts), read by the open page's menu-refresh.js
  /^\/b\/[^/]+(?:\/(?:en|ar))?\/v$/,
  /^\/media\/[A-Za-z0-9_%./-]+\.(?:avif|webp|jpg)$/,
  /^\/catalogs\/[A-Za-z0-9_.-]+\/(?:current|[a-f0-9]{64})\.json$/,
  new RegExp(`^/publications/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/v\\d+/wifi-qr/${hex64}\\.svg$`),
  hashedSiteAsset,
];

/** The R2 key behind a public URL path, or null when the path is not one the static host serves. */
export function publicStaticKey(pathname: string): string | null {
  if (!publicPaths.some((pattern) => pattern.test(pathname))) return null;
  let key: string;
  try { key = decodeURIComponent(pathname.slice(1)); } catch { return null; }
  return key.split("/").some((part) => part === "" || part === "." || part === "..") ? null : key;
}

/** The stored copy at a key with the headers the static host sends (its own content type and cache policy, an ETag, 304). */
export async function serveStaticObject(bucket: R2Bucket, key: string, ifNoneMatch: string | undefined,
  method: "GET" | "HEAD" = "GET"): Promise<Response | null> {
  const object = method === "HEAD" ? await bucket.head(key) : await bucket.get(key);
  if (!object) return null;
  const headers = new Headers({ etag: object.httpEtag, "x-content-type-options": "nosniff" });
  if (object.httpMetadata?.contentType) headers.set("content-type", object.httpMetadata.contentType);
  if (object.httpMetadata?.cacheControl) headers.set("cache-control", object.httpMetadata.cacheControl);
  if (ifNoneMatch && ifNoneMatch === object.httpEtag) return new Response(null, { status: 304, headers });
  if (!("arrayBuffer" in object)) return new Response(null, { headers });
  return new Response(await (object as R2ObjectBody).arrayBuffer(), { headers });
}
