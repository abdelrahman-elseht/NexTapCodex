// Owns the static public host's files in PUBLIC_OUTPUT, whose R2 keys are the public URL paths: `b/<slug>` (the live page of
// every slug a page has), `b/<slug>/en` or `b/<slug>/ar` (the same page in its second language when the owner turned the
// language switch on; public-static-language.ts), each page's `/v` version file (public-static-version.ts) and `b/<slug>/free` (its free-item page, profile-ui/site/free-item-page.ts), `b/<slug>/waiter` (its waiter scan page on tier 2 and up, profile-ui/site/waiter-page.ts), `media/<publicId>.<ext>` (a published photo), and the plain offline files the page loads by name
// (`sw.js` and its routing script, the QR drawing script) and `b/404.html`, the not-available page for the host's 404 response (profile-ui/site/not-found-page.ts). Also purges a page's own URLs from the edge cache by URL.
// Excludes rendering, publication activation (publication.ts), hashed site files (publication-site-assets.ts) and the
// private-to-public photo copy (publication-media/derivatives.ts).
//
// Map: STATIC_PAGE_CACHE_CONTROL, staticPageKey, staticFreePageKey, staticWaiterPageKey, mediaFileExtension, staticMediaKey, storedCopyMatches, putStatic, putStaticOnce, queueStaticPageStatement,
// queueBusinessStaticPagesStatement, refreshStaticPage, refreshBusinessStaticPages, refreshQueuedStaticPages, storeSharedStaticFiles, purgePublicUrls.
import type { D1Database, D1PreparedStatement, R2Bucket, R2Object } from "@cloudflare/workers-types";
import { sha256Hex } from "./digests";
import { ORDER_PLAN_ON_PATH, stopsLine } from "./order-stops";
import { languagePageKeys, languagePageOf, syncLanguagePages, type LanguagePage } from "./public-static-language";
import { staticVersionKey, syncVersionFile } from "./public-static-version";
import { forEachLimited } from "./publication-media/derivatives";
import { freeItemPage } from "./loyalty-guest";
import { publicProfileUrlForSlug } from "./public-page-url";
import { renderFreeItemPage } from "../profile-ui/site/free-item-page";
import { renderWaiterPage, waiterPageParts } from "../profile-ui/site/waiter-page";
import { NOT_FOUND_HTML, NOT_FOUND_PAGE_KEY } from "../profile-ui/site/not-found-page";
import type { FreeItemPage } from "./loyalty-guest";
import type { SiteAssetSource } from "./publication-site-assets";

/** The browser asks the CDN after a minute; the CDN keeps the file a day (owner decision 2026-12-16: R2 is read about once per
 *  page per day, $0 inside the free reads). That is safe only because every write of a file with this policy purges its URL
 *  (refreshStaticPage, storeSharedStaticFiles, repairCatalogReference), and a failed purge is retried by the cron. The service
 *  worker always asks the network first, so a phone that was online sees the new version. The static export's own policy
 *  (scripts/public-cache-policy.mjs, a Pages deployment) stays at a minute. */
export const STATIC_PAGE_CACHE_CONTROL = "public, max-age=60, s-maxage=86400";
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
  const current = await bucket.head(key);
  // A copy written with an older cache policy is written again, so a changed policy reaches files that did not change.
  if (storedCopyMatches(current, sha256, bytes.byteLength) && current?.httpMetadata?.cacheControl === cacheControl) return false;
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

/** True when a stored page file already carries the current cache policy; one written under an older policy is written again at its next sync. */
const hasPagePolicy = (object: { httpMetadata?: { cacheControl?: string } } | null): boolean =>
  object?.httpMetadata?.cacheControl === STATIC_PAGE_CACHE_CONTROL;

/** `stops`: the version file's second line ("" for none, and always "" for a live page that does not follow order times). */
interface PageState { slugs: string[]; live: { publicationId: string; htmlKey: string; sha256: string; bytes: number; languagePage: LanguagePage | null; stops: string } | null }

/** File checks and reads of one sync that run at once: one under the Worker's six connections, as the products publish route
 *  still holds one (the catalog reference it read for its etag). */
const CHECK_CONCURRENCY = 5;

async function readPageState(db: D1Database, pageId: string): Promise<PageState> {
  // both are read together; of two that fail the slugs' is still the one reported
  const slugsRead = (async () => db.prepare("SELECT slug FROM slug_registry WHERE page_id = ? ORDER BY slug").bind(pageId).all<{ slug: string }>())();
  // Same rule as the page route: an active business, an available page that is not deleted, and a live publication.
  const liveRead = (async () => db.prepare(`SELECT pub.id AS publicationId, pub.html_key AS htmlKey, pub.html_sha256 AS sha256, pub.html_bytes AS bytes,
    pub.manifest_json AS manifestJson, os.stops_json AS stopsJson,
    CASE WHEN os.stops_json IS NOT NULL THEN json_extract(pub.snapshot_json, '${ORDER_PLAN_ON_PATH}') END AS followsTimes
    FROM business_pages p JOIN businesses b ON b.id = p.business_id JOIN page_publications pub ON pub.id = p.published_publication_id
    LEFT JOIN page_order_stops os ON os.page_id = p.id
    WHERE p.id = ? AND b.status = 'active' AND p.availability_state = 'available' AND p.deleted_at IS NULL`)
    .bind(pageId).first<{ publicationId: string; htmlKey: string; sha256: string; bytes: number; manifestJson: string | null; stopsJson: string | null; followsTimes: number | null }>())();
  await Promise.allSettled([slugsRead, liveRead]);
  const slugs = await slugsRead;
  const live = await liveRead;
  return { slugs: (slugs.results ?? []).map((row) => row.slug), live: live ? { publicationId: live.publicationId, htmlKey: live.htmlKey,
    sha256: live.sha256, bytes: live.bytes, languagePage: languagePageOf(live.manifestJson),
    stops: live.followsTimes === 1 ? stopsLine(live.stopsJson, Date.now()) : "" } : null };
}

/** The stored file's facts, as looked at by syncStaticPage. */
type Head = (key: string) => Promise<R2Object | null>;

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
    // Every file of every slug is looked at, and each free page's facts read, before anything is written: no look depends on another,
    // and no file is looked at after it was written. Each answer is taken where the look used to be, so a failed one stops the sync
    // at the same write; writes keep their order, are conditional on the copy looked at, and D1 is read again at the end.
    const files = new Map<string, Promise<R2Object | null>>();
    const freePages = new Map<string, Promise<FreeItemPage | null>>();
    const look = (key: string) => () => { const found = env.PUBLIC_OUTPUT.head(key); files.set(key, found); return found; };
    const looks: Array<() => Promise<unknown>> = state.slugs.flatMap((slug) => [
      ...[staticPageKey(slug), ...languagePageKeys(slug)].flatMap((key) => [look(key), look(staticVersionKey(key))]),
      ...(state.live ? [() => { const facts = freeItemPage(env.DB, slug); freePages.set(slug, facts); return facts; }] : []),
      look(staticFreePageKey(slug)), look(staticWaiterPageKey(slug)),
    ]);
    await forEachLimited(looks, CHECK_CONCURRENCY, async (read) => { await read().catch(() => {}); });
    const head = (key: string) => files.get(key)!;
    let raced = false;
    for (const slug of state.slugs) {
      const key = staticPageKey(slug);
      const current = await head(key);
      if (!state.live) {
        if (current) await env.PUBLIC_OUTPUT.delete(key);
        continue;
      }
      if (current?.customMetadata?.publicationId === state.live.publicationId && hasPagePolicy(current)) continue;
      const written = await env.PUBLIC_OUTPUT.put(key, await liveHtml(state.live), {
        onlyIf: current ? { etagMatches: current.etag } : { etagDoesNotMatch: "*" }, sha256: state.live.sha256,
        httpMetadata: { contentType: HTML, cacheControl: STATIC_PAGE_CACHE_CONTROL },
        customMetadata: { publicationId: state.live.publicationId, sha256: state.live.sha256 },
      });
      if (!written) raced = true;
    }
    // Each slug's version file follows its page (written after it), and is purged with it: the guest's cheap "did the menu change" check.
    const versionPaths: string[] = [];
    for (const slug of state.slugs) {
      const synced = await syncVersionFile(env.PUBLIC_OUTPUT, staticPageKey(slug), state.live, async () => await liveHtml(state.live!), head);
      if (!synced.ok) raced = true;
      if (synced.path) versionPaths.push(synced.path);
    }
    // Only the second-language addresses that exist now, or existed until this sync, are purged.
    const languagePaths: string[] = [];
    for (const slug of state.slugs) {
      const synced = await syncLanguagePages(env.PUBLIC_OUTPUT, slug, state.live, { contentType: HTML, cacheControl: STATIC_PAGE_CACHE_CONTROL }, head);
      if (!synced.ok) raced = true;
      languagePaths.push(...synced.paths);
    }
    const live = state.live;
    for (const slug of state.slugs) {
      const page = live ? await freePages.get(slug)! : null;
      if (!await syncFreePage(env, slug, page, head)) raced = true;
      if (!await syncWaiterPage(env, slug, page, live && (async () => new TextDecoder().decode(await liveHtml(live))), head)) raced = true;
    }
    const after = await readPageState(env.DB, pageId);
    if (!raced && after.live?.publicationId === state.live?.publicationId && after.live?.stops === state.live?.stops && after.slugs.join() === state.slugs.join()) {
      return [...state.slugs.flatMap((slug) => [`/${staticPageKey(slug)}`, `/${staticFreePageKey(slug)}`, `/${staticWaiterPageKey(slug)}`]),
        ...versionPaths, ...languagePaths];
    }
  }
  throw new Error("static_page_sync_raced");
}

/**
 * Makes `b/<slug>/free` match the live page: rendered from the live publication's name, logo and colours (one D1 read), or
 * removed when the page is not public. It is compared by the rendered bytes' SHA-256, so a deploy that changes the page
 * is picked up at the next sync of each page. False when another write replaced the copy first.
 */
async function syncFreePage(env: StaticHostEnvironment, slug: string, page: FreeItemPage | null, head: Head): Promise<boolean> {
  const key = staticFreePageKey(slug);
  const current = await head(key);
  if (!page) {
    if (current) await env.PUBLIC_OUTPUT.delete(key);
    return true;
  }
  const profile = publicProfileUrlForSlug(env, slug);
  const { html, csp } = await renderFreeItemPage(page, { slug, pageUrl: profile ? `${profile}/free` : null });
  const bytes = new TextEncoder().encode(html) as Uint8Array<ArrayBuffer>;
  const sha256 = await sha256Hex(bytes);
  if (current?.customMetadata?.sha256 === sha256 && hasPagePolicy(current)) return true;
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
  liveHtml: (() => Promise<string>) | null, head: Head): Promise<boolean> {
  const key = staticWaiterPageKey(slug);
  const current = await head(key);
  const parts = page && liveHtml ? waiterPageParts(await liveHtml()) : null;
  if (!page || !parts?.waiter) {
    if (current) await env.PUBLIC_OUTPUT.delete(key);
    return true;
  }
  const { html, csp } = await renderWaiterPage(page, parts, { slug });
  const bytes = new TextEncoder().encode(html) as Uint8Array<ArrayBuffer>;
  const sha256 = await sha256Hex(bytes);
  if (current?.customMetadata?.sha256 === sha256 && hasPagePolicy(current)) return true;
  return Boolean(await env.PUBLIC_OUTPUT.put(key, bytes, {
    onlyIf: current ? { etagMatches: current.etag } : { etagDoesNotMatch: "*" }, sha256,
    // The policy is kept beside the copy so the Worker route (routes/waiter-page.ts) can also send it as a header.
    httpMetadata: { contentType: HTML, cacheControl: STATIC_PAGE_CACHE_CONTROL }, customMetadata: { sha256, csp },
  }));
}

/** Syncs one page's static copies and purges its URLs, then clears its queue row unless a newer change queued it again.
 *  Never throws: a failure leaves the row for the cron. `purgeUnchanged` false keeps the CDN's copies when no file was written and
 *  no earlier purge is owed (a refresh of a page that is up to date already). */
export async function refreshStaticPage(env: StaticHostEnvironment, pageId: string,
  knownHtml?: { sha256: string; bytes: Uint8Array<ArrayBuffer> }, purgeUnchanged = true): Promise<boolean> {
  try {
    const queued = await env.DB.prepare("SELECT queued_at FROM static_page_sync WHERE page_id = ?").bind(pageId).first<{ queued_at: string }>();
    const files = countingWrites(env.PUBLIC_OUTPUT);
    const paths = await syncStaticPage({ ...env, PUBLIC_OUTPUT: files.bucket }, pageId, knownHtml);
    if (purgeUnchanged || queued || files.writes() > 0) await purgePublicUrls(env, paths);
    if (queued) await env.DB.prepare("DELETE FROM static_page_sync WHERE page_id = ? AND queued_at = ?").bind(pageId, queued.queued_at).run();
    return true;
  } catch (error) {
    console.error(JSON.stringify({ code: "static_page_sync_failed", reason: error instanceof Error ? error.message : "unknown" }));
    return false;
  }
}

/** The bucket, with its writes and deletes counted. */
function countingWrites(bucket: R2Bucket): { bucket: R2Bucket; writes: () => number } {
  let writes = 0;
  return { writes: () => writes, bucket: new Proxy(bucket, { get(target, key) {
    const value = Reflect.get(target, key, target) as unknown;
    if (typeof value !== "function") return value;
    if (key === "put" || key === "delete") return (...args: unknown[]) => { writes += 1; return (value as (...a: unknown[]) => unknown).apply(target, args); };
    return (value as (...a: unknown[]) => unknown).bind(target);
  } }) };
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
 *  Scan button starts on browsers without BarcodeDetector, and the waiter scan page's own script (`b/<slug>/waiter`) with
 *  its Help file (fetched only when the waiter taps Help).
 *  They change only with a deploy. */
export const SHARED_STATIC_FILES = [
  { path: "/sw.js", contentType: "text/javascript; charset=utf-8", cacheControl: "no-cache" },
  { path: "/profile-assets/profile-sw-routing.js", contentType: "text/javascript; charset=utf-8", cacheControl: "no-cache" },
  { path: "/profile-assets/site/assets/vendor/gold-qr-swarm.js", contentType: "text/javascript; charset=utf-8", cacheControl: STATIC_PAGE_CACHE_CONTROL },
  { path: "/profile-assets/site/assets/vendor/qr-reader-worker.js", contentType: "text/javascript; charset=utf-8", cacheControl: STATIC_PAGE_CACHE_CONTROL },
  { path: "/profile-assets/waiter.js", contentType: "text/javascript; charset=utf-8", cacheControl: STATIC_PAGE_CACHE_CONTROL },
  { path: "/profile-assets/waiter-help.js", contentType: "text/javascript; charset=utf-8", cacheControl: STATIC_PAGE_CACHE_CONTROL },
] as const;

// Files this Worker instance already checked against R2, by path and content hash.
const checkedShared = new Set<string>();
// Paths written to R2 whose purge failed. They are purged again at the next call: R2 already holds the new copy then, so
// without this the changed-file check would find nothing to purge.
const unpurgedShared = new Set<string>();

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
  // The not-available page for the host's custom 404 response (infra/cloudflare/README.md); generated, so it is not read from ASSETS.
  const notFound = new TextEncoder().encode(NOT_FOUND_HTML) as Uint8Array<ArrayBuffer>;
  const notFoundHash = await sha256Hex(notFound);
  if (!checkedShared.has(`${NOT_FOUND_PAGE_KEY}:${notFoundHash}`)) {
    if (await putStaticOnce(env.PUBLIC_OUTPUT, NOT_FOUND_PAGE_KEY, notFound, notFoundHash, HTML, STATIC_PAGE_CACHE_CONTROL)) changed.push(`/${NOT_FOUND_PAGE_KEY}`);
    checkedShared.add(`${NOT_FOUND_PAGE_KEY}:${notFoundHash}`);
  }
  for (const path of changed) unpurgedShared.add(path);
  if (unpurgedShared.size > 0) {
    const paths = [...unpurgedShared];
    await purgePublicUrls(env, paths);
    for (const path of paths) unpurgedShared.delete(path);
  }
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
