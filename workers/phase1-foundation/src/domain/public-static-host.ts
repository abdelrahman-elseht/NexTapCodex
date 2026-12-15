// Owns the static public host's files in PUBLIC_OUTPUT, whose R2 keys are the public URL paths: `b/<slug>` (the live page of
// every slug a page has), `b/<slug>/en` or `b/<slug>/ar` (the same page in its second language when the owner turned the
// language switch on) and `b/<slug>/free` (its free-item page, profile-ui/site/free-item-page.ts), `b/<slug>/waiter` (its waiter scan page on tier 2 and up, profile-ui/site/waiter-page.ts), `media/<publicId>.<ext>` (a published photo), and the plain offline files the page loads by name
// (`sw.js` and its routing script, the QR drawing script). Also purges a page's own URLs from the edge cache by URL.
// Excludes rendering, publication activation (publication.ts), hashed site files (publication-site-assets.ts) and the
// private-to-public photo copy (publication-media/derivatives.ts).
//
// Map: STATIC_PAGE_CACHE_CONTROL, staticPageKey, staticFreePageKey, staticWaiterPageKey, staticLanguagePageKey, mediaFileExtension, staticMediaKey, storedCopyMatches, putStatic, putStaticOnce, queueStaticPageStatement,
// queueBusinessStaticPagesStatement, refreshStaticPage, refreshBusinessStaticPages, refreshQueuedStaticPages, storeSharedStaticFiles, purgePublicUrls.
import type { D1Database, D1PreparedStatement, R2Bucket } from "@cloudflare/workers-types";
import { sha256Hex } from "./digests";
import { freeItemPage } from "./loyalty-guest";
import { publicProfileUrlForSlug } from "./public-page-url";
import { renderFreeItemPage } from "../profile-ui/site/free-item-page";
import { renderWaiterPage, waiterPageParts } from "../profile-ui/site/waiter-page";
import type { FreeItemPage } from "./loyalty-guest";
import type { SiteAssetSource } from "./publication-site-assets";

/** Same as the static export's page policy (scripts/public-cache-policy.mjs). Publish purges the edge copy, and the
 *  service worker always asks the network first, so a phone that was online sees the new version. */
export const STATIC_PAGE_CACHE_CONTROL = "public, max-age=60, s-maxage=60";
const IMMUTABLE = "public, max-age=31536000, immutable";
const HTML = "text/html; charset=utf-8";

export interface StaticHostEnvironment {
  DB: D1Database;
  PUBLIC_OUTPUT: R2Bucket;
  /** https origin of the static host, such as https://nextap.example. Needed for purging. */
  PUBLIC_PROFILE_ORIGIN?: string;
  /** Cloudflare zone of that origin, and an API token that may only purge its cache. Both unset: nothing is purged. */
  CACHE_PURGE_ZONE_ID?: string;
  CACHE_PURGE_API_TOKEN?: string;
  /** fetch() for the purge call. The cron passes a metered one (subrequest-budget.ts); requests use the global fetch. */
  fetchExternal?: typeof fetch;
}

export const staticPageKey = (slug: string) => `b/${slug}`;
export const staticFreePageKey = (slug: string) => `b/${slug}/free`;
export const staticWaiterPageKey = (slug: string) => `b/${slug}/waiter`;
/** The same page in its second language (the owner's language switch, domain/profile-translations.ts). */
export const staticLanguagePageKey = (slug: string, language: "en" | "ar") => `b/${slug}/${language}`;
const PAGE_LANGUAGES = ["en", "ar"] as const;
/** The file extension of a stored photo: AVIF or WebP, or JPEG for a cover's or logo's link-preview share copy. */
export const mediaFileExtension = (contentType: string): "avif" | "webp" | "jpg" =>
  contentType === "image/webp" ? "webp" : contentType === "image/jpeg" ? "jpg" : "avif";
export const staticMediaKey = (publicId: string, contentType: string) => `media/${publicId}.${mediaFileExtension(contentType)}`;

/** True when a head() result is a stored copy of exactly these bytes (the SHA-256 recorded at write time and the size). */
export function storedCopyMatches(object: { size: number; customMetadata?: Record<string, string> } | null,
  sha256: string, byteLength: number): boolean {
  return Boolean(object && object.customMetadata?.sha256 === sha256 && object.size === byteLength);
}

/** Writes a content-addressed file. R2 itself checks the SHA-256 before it stores the bytes. */
export async function putStatic(bucket: R2Bucket, key: string, bytes: Uint8Array<ArrayBuffer>, sha256: string,
  contentType: string, cacheControl = IMMUTABLE): Promise<void> {
  await bucket.put(key, bytes, { sha256, httpMetadata: { contentType, cacheControl },
    customMetadata: { sha256, byteLength: String(bytes.byteLength) } });
}

/** Writes a content-addressed file unless R2 already holds it. */
export async function putStaticOnce(bucket: R2Bucket, key: string, bytes: Uint8Array<ArrayBuffer>, sha256: string,
  contentType: string, cacheControl = IMMUTABLE): Promise<boolean> {
  if (storedCopyMatches(await bucket.head(key), sha256, bytes.byteLength)) return false;
  await putStatic(bucket, key, bytes, sha256, contentType, cacheControl);
  return true;
}

// A row here means "this page's b/<slug> files may be out of date". It is written in the same D1 batch as the change that
// makes them so (publish, rollback, availability, archive, slug change), so a crash after the batch is repaired by the cron.
export function queueStaticPageStatement(db: D1Database, pageId: string, now: string): D1PreparedStatement {
  return db.prepare(`INSERT INTO static_page_sync (page_id, queued_at) VALUES (?, ?)
    ON CONFLICT(page_id) DO UPDATE SET queued_at = excluded.queued_at`).bind(pageId, now);
}

export function queueBusinessStaticPagesStatement(db: D1Database, businessId: string, now: string): D1PreparedStatement {
  return db.prepare(`INSERT INTO static_page_sync (page_id, queued_at) SELECT id, ? FROM business_pages WHERE business_id = ? AND true
    ON CONFLICT(page_id) DO UPDATE SET queued_at = excluded.queued_at`).bind(now, businessId);
}

interface LanguagePage { language: "en" | "ar"; key: string; sha256: string; byteLength: number }
interface PageState { slugs: string[]; live: { publicationId: string; htmlKey: string; sha256: string; bytes: number; languagePage: LanguagePage | null } | null }

/** The second-language page a publication's manifest names, or null (switch off, or a publication from before it). */
function languagePageOf(manifestJson: string | null): LanguagePage | null {
  try {
    const page = (JSON.parse(manifestJson ?? "null") as { languagePage?: LanguagePage | null } | null)?.languagePage;
    return page && (page.language === "en" || page.language === "ar") && typeof page.key === "string" && typeof page.sha256 === "string"
      && Number.isSafeInteger(page.byteLength) ? page : null;
  } catch { return null; }
}

async function readPageState(db: D1Database, pageId: string): Promise<PageState> {
  const slugs = await db.prepare("SELECT slug FROM slug_registry WHERE page_id = ? ORDER BY slug").bind(pageId).all<{ slug: string }>();
  // Same rule as the page route: an active business, an available page that is not deleted, and a live publication.
  const live = await db.prepare(`SELECT pub.id AS publicationId, pub.html_key AS htmlKey, pub.html_sha256 AS sha256, pub.html_bytes AS bytes,
    pub.manifest_json AS manifestJson
    FROM business_pages p JOIN businesses b ON b.id = p.business_id JOIN page_publications pub ON pub.id = p.published_publication_id
    WHERE p.id = ? AND b.status = 'active' AND p.availability_state = 'available' AND p.deleted_at IS NULL`)
    .bind(pageId).first<{ publicationId: string; htmlKey: string; sha256: string; bytes: number; manifestJson: string | null }>();
  return { slugs: (slugs.results ?? []).map((row) => row.slug), live: live ? { publicationId: live.publicationId, htmlKey: live.htmlKey,
    sha256: live.sha256, bytes: live.bytes, languagePage: languagePageOf(live.manifestJson) } : null };
}

/**
 * Makes `b/<slug>` and `b/<slug>/free` match D1 for every slug of the page: the live HTML when the page is public, nothing
 * when it is not.
 * Each write is conditional on the copy it replaces, and D1 is read again afterwards, so two runs that overlap cannot leave
 * an older version in place. Returns the page's public paths, which are then purged.
 */
async function syncStaticPage(env: StaticHostEnvironment, pageId: string, knownHtml?: { sha256: string; bytes: Uint8Array<ArrayBuffer> }): Promise<string[]> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const state = await readPageState(env.DB, pageId);
    let html: Uint8Array<ArrayBuffer> | null = knownHtml && state.live?.sha256 === knownHtml.sha256 ? knownHtml.bytes : null;
    const liveHtml = async (live: NonNullable<PageState["live"]>) => {
      if (!html) {
        const object = await env.PUBLIC_OUTPUT.get(live.htmlKey);
        const bytes = object ? new Uint8Array(await object.arrayBuffer()) : null;
        if (!bytes || bytes.byteLength !== live.bytes || await sha256Hex(bytes) !== live.sha256) {
          throw new Error("static_page_source_invalid");
        }
        html = bytes;
      }
      return html;
    };
    let raced = false;
    for (const slug of state.slugs) {
      const key = staticPageKey(slug);
      const current = await env.PUBLIC_OUTPUT.head(key);
      if (!state.live) {
        if (current) await env.PUBLIC_OUTPUT.delete(key);
        continue;
      }
      if (current?.customMetadata?.publicationId === state.live.publicationId) continue;
      const written = await env.PUBLIC_OUTPUT.put(key, await liveHtml(state.live), {
        onlyIf: current ? { etagMatches: current.etag } : { etagDoesNotMatch: "*" }, sha256: state.live.sha256,
        httpMetadata: { contentType: HTML, cacheControl: STATIC_PAGE_CACHE_CONTROL },
        customMetadata: { publicationId: state.live.publicationId, sha256: state.live.sha256 },
      });
      if (!written) raced = true;
    }
    // Only the second-language addresses that exist now, or existed until this sync, are purged.
    const languagePaths: string[] = [];
    for (const slug of state.slugs) {
      const synced = await syncLanguagePages(env, slug, state.live);
      if (!synced.ok) raced = true;
      languagePaths.push(...synced.paths);
    }
    const live = state.live;
    for (const slug of state.slugs) {
      const page = live ? await freeItemPage(env.DB, slug) : null;
      if (!await syncFreePage(env, slug, page)) raced = true;
      if (!await syncWaiterPage(env, slug, page, live && (async () => new TextDecoder().decode(await liveHtml(live))))) raced = true;
    }
    const after = await readPageState(env.DB, pageId);
    if (!raced && after.live?.publicationId === state.live?.publicationId && after.slugs.join() === state.slugs.join()) {
      return [...state.slugs.flatMap((slug) => [`/${staticPageKey(slug)}`, `/${staticFreePageKey(slug)}`, `/${staticWaiterPageKey(slug)}`]),
        ...languagePaths];
    }
  }
  throw new Error("static_page_sync_raced");
}

/**
 * Makes `b/<slug>/en` and `b/<slug>/ar` match the live publication: its second-language page when the manifest names one
 * (verified against its SHA-256 before it is copied), nothing otherwise. ok is false when another write replaced a copy
 * first; paths are the addresses to purge (the ones that exist now or did until this sync).
 */
async function syncLanguagePages(env: StaticHostEnvironment, slug: string, live: PageState["live"]): Promise<{ ok: boolean; paths: string[] }> {
  let ok = true;
  const paths: string[] = [];
  for (const language of PAGE_LANGUAGES) {
    const key = staticLanguagePageKey(slug, language);
    const current = await env.PUBLIC_OUTPUT.head(key);
    const want = live?.languagePage?.language === language ? live.languagePage : null;
    if (current || want) paths.push(`/${key}`);
    if (!want || !live) {
      if (current) await env.PUBLIC_OUTPUT.delete(key);
      continue;
    }
    if (current?.customMetadata?.publicationId === live.publicationId) continue;
    const object = await env.PUBLIC_OUTPUT.get(want.key);
    const bytes = object ? new Uint8Array(await object.arrayBuffer()) : null;
    if (!bytes || bytes.byteLength !== want.byteLength || await sha256Hex(bytes) !== want.sha256) throw new Error("static_page_source_invalid");
    const written = await env.PUBLIC_OUTPUT.put(key, bytes, {
      onlyIf: current ? { etagMatches: current.etag } : { etagDoesNotMatch: "*" }, sha256: want.sha256,
      httpMetadata: { contentType: HTML, cacheControl: STATIC_PAGE_CACHE_CONTROL },
      customMetadata: { publicationId: live.publicationId, sha256: want.sha256 },
    });
    if (!written) ok = false;
  }
  return { ok, paths };
}

/**
 * Makes `b/<slug>/free` match the live page: rendered from the live publication's name, logo and colours (one D1 read), or
 * removed when the page is not public. It is compared by the rendered bytes' SHA-256, so a deploy that changes the page
 * is picked up at the next sync of each page. False when another write replaced the copy first.
 */
async function syncFreePage(env: StaticHostEnvironment, slug: string, page: FreeItemPage | null): Promise<boolean> {
  const key = staticFreePageKey(slug);
  const current = await env.PUBLIC_OUTPUT.head(key);
  if (!page) {
    if (current) await env.PUBLIC_OUTPUT.delete(key);
    return true;
  }
  const profile = publicProfileUrlForSlug(env, slug);
  const { html, csp } = await renderFreeItemPage(page, { slug, pageUrl: profile ? `${profile}/free` : null });
  const bytes = new TextEncoder().encode(html) as Uint8Array<ArrayBuffer>;
  const sha256 = await sha256Hex(bytes);
  if (current?.customMetadata?.sha256 === sha256) return true;
  return Boolean(await env.PUBLIC_OUTPUT.put(key, bytes, {
    onlyIf: current ? { etagMatches: current.etag } : { etagDoesNotMatch: "*" }, sha256,
    // The policy is kept beside the copy so the Worker route (routes/loyalty-free.ts) can also send it as a header.
    httpMetadata: { contentType: HTML, cacheControl: STATIC_PAGE_CACHE_CONTROL }, customMetadata: { sha256, csp },
  }));
}

/**
 * Makes `b/<slug>/waiter` match the live page: written when the live page's data says tier 2 and up (`waiter: 1`) and it
 * has a menu, from the live HTML's site data and cart script names and the same facts as the free page; removed otherwise.
 * Compared by the rendered bytes' SHA-256 like the free page. False when another write replaced the copy first.
 */
async function syncWaiterPage(env: StaticHostEnvironment, slug: string, page: FreeItemPage | null,
  liveHtml: (() => Promise<string>) | null): Promise<boolean> {
  const key = staticWaiterPageKey(slug);
  const current = await env.PUBLIC_OUTPUT.head(key);
  const parts = page && liveHtml ? waiterPageParts(await liveHtml()) : null;
  if (!page || !parts?.waiter) {
    if (current) await env.PUBLIC_OUTPUT.delete(key);
    return true;
  }
  const { html, csp } = await renderWaiterPage(page, parts, { slug });
  const bytes = new TextEncoder().encode(html) as Uint8Array<ArrayBuffer>;
  const sha256 = await sha256Hex(bytes);
  if (current?.customMetadata?.sha256 === sha256) return true;
  return Boolean(await env.PUBLIC_OUTPUT.put(key, bytes, {
    onlyIf: current ? { etagMatches: current.etag } : { etagDoesNotMatch: "*" }, sha256,
    // The policy is kept beside the copy so the Worker route (routes/waiter-page.ts) can also send it as a header.
    httpMetadata: { contentType: HTML, cacheControl: STATIC_PAGE_CACHE_CONTROL }, customMetadata: { sha256, csp },
  }));
}

/** Syncs one page's static copies and purges its URLs, then clears its queue row unless a newer change queued it again.
 *  Never throws: a failure leaves the row for the cron. */
export async function refreshStaticPage(env: StaticHostEnvironment, pageId: string,
  knownHtml?: { sha256: string; bytes: Uint8Array<ArrayBuffer> }): Promise<boolean> {
  try {
    const queued = await env.DB.prepare("SELECT queued_at FROM static_page_sync WHERE page_id = ?").bind(pageId).first<{ queued_at: string }>();
    const paths = await syncStaticPage(env, pageId, knownHtml);
    await purgePublicUrls(env, paths);
    if (queued) await env.DB.prepare("DELETE FROM static_page_sync WHERE page_id = ? AND queued_at = ?").bind(pageId, queued.queued_at).run();
    return true;
  } catch (error) {
    console.error(JSON.stringify({ code: "static_page_sync_failed", reason: error instanceof Error ? error.message : "unknown" }));
    return false;
  }
}

/** After a business-wide change (archive or restore): refreshes every page of that business. */
export async function refreshBusinessStaticPages(env: StaticHostEnvironment, businessId: string): Promise<void> {
  const pages = await env.DB.prepare("SELECT id FROM business_pages WHERE business_id = ?").bind(businessId).all<{ id: string }>();
  for (const page of pages.results ?? []) await refreshStaticPage(env, page.id);
}

/** Cron: repairs pages whose static copies a crash or an error left out of date. */
export async function refreshQueuedStaticPages(env: StaticHostEnvironment, limit = 20, queuedBefore = new Date().toISOString(),
  canStart: () => boolean = () => true): Promise<number> {
  const rows = await env.DB.prepare("SELECT page_id AS pageId FROM static_page_sync WHERE queued_at <= ? ORDER BY queued_at LIMIT ?")
    .bind(queuedBefore, limit).all<{ pageId: string }>();
  let done = 0;
  // A row the run stops before stays queued (oldest first), so the next run starts with it.
  for (const row of rows.results ?? []) {
    if (!canStart()) break;
    if (await refreshStaticPage(env, row.pageId)) done += 1;
  }
  return done;
}

/** Plain-named files a published page needs from the same host: the service worker (it must sit at the root to cover
 *  /b/), its routing script, the QR drawing script windows.js loads by name, the QR reader worker the group cart's
 *  Scan button starts on browsers without BarcodeDetector, and the waiter scan page's own script (`b/<slug>/waiter`).
 *  They change only with a deploy. */
export const SHARED_STATIC_FILES = [
  { path: "/sw.js", contentType: "text/javascript; charset=utf-8", cacheControl: "no-cache" },
  { path: "/profile-assets/profile-sw-routing.js", contentType: "text/javascript; charset=utf-8", cacheControl: "no-cache" },
  { path: "/profile-assets/site/assets/vendor/gold-qr-swarm.js", contentType: "text/javascript; charset=utf-8", cacheControl: "public, max-age=60, s-maxage=60" },
  { path: "/profile-assets/site/assets/vendor/qr-reader-worker.js", contentType: "text/javascript; charset=utf-8", cacheControl: "public, max-age=60, s-maxage=60" },
  { path: "/profile-assets/waiter.js", contentType: "text/javascript; charset=utf-8", cacheControl: "public, max-age=60, s-maxage=60" },
] as const;

// Files this Worker instance already checked against R2, by path and content hash.
const checkedShared = new Set<string>();

/** Copies each shared file to R2 when R2 lacks it or holds an older one, and purges the URLs that changed. */
export async function storeSharedStaticFiles(env: StaticHostEnvironment, source: SiteAssetSource): Promise<string[]> {
  const changed: string[] = [];
  await Promise.all(SHARED_STATIC_FILES.map(async (file) => {
    const original = await source(file.path);
    if (!original) return;
    const bytes = Uint8Array.from(original);
    const sha256 = await sha256Hex(bytes);
    if (checkedShared.has(`${file.path}:${sha256}`)) return;
    if (await putStaticOnce(env.PUBLIC_OUTPUT, file.path.slice(1), bytes, sha256, file.contentType, file.cacheControl)) changed.push(file.path);
    checkedShared.add(`${file.path}:${sha256}`);
  }));
  if (changed.length > 0) await purgePublicUrls(env, changed);
  return changed;
}

/**
 * Purges these paths of the static host from Cloudflare's cache, by URL (never everything). Does nothing when the zone or
 * token is not configured, which is the case locally. Throws when Cloudflare refuses, so the caller keeps its retry.
 */
export async function purgePublicUrls(env: StaticHostEnvironment, paths: string[], send: typeof fetch = env.fetchExternal ?? fetch): Promise<number> {
  const origin = env.PUBLIC_PROFILE_ORIGIN?.trim().replace(/\/$/, "");
  const zone = env.CACHE_PURGE_ZONE_ID?.trim();
  const token = env.CACHE_PURGE_API_TOKEN?.trim();
  if (paths.length === 0 || !origin || !zone || !token || !/^https:\/\/[a-z0-9.-]+$/i.test(origin) || !/^[a-f0-9]{32}$/.test(zone)) return 0;
  const urls = paths.map((path) => `${origin}${path}`);
  for (let start = 0; start < urls.length; start += 30) {
    const response = await send(`https://api.cloudflare.com/client/v4/zones/${zone}/purge_cache`, {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ files: urls.slice(start, start + 30) }),
    });
    if (!response.ok) throw new Error(`cache_purge_failed_${response.status}`);
  }
  return urls.length;
}
