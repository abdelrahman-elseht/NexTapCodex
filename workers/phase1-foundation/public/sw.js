/* global importScripts, self, caches, profileSwRouting, Headers, Response, URL, fetch, Request, setTimeout, console */
// Owns offline caching for published public profiles only; all private and application routes pass through.
importScripts("/profile-assets/profile-sw-routing.js");

// The content hash of this file and its routing script (scripts/stamp-sw-version.mjs; a unit test keeps it current). A
// deploy that changes either changes these bytes, so a phone's installed worker sees a new sw.js at its next update check
// and runs the new routing. The saved copies keep their cache: a new worker drops only what its routing no longer keeps.
self.nextapSwVersion = "da0bae8995f17492";
const cacheName = "nextap-public-v1";
const cachePrefix = "nextap-public-";

self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith(cachePrefix) && name !== cacheName).map((name) => caches.delete(name)));
  const cache = await caches.open(cacheName);
  await Promise.all((await cache.keys())
    .filter((request) => profileSwRouting.classify("GET", new URL(request.url).pathname) === "pass")
    .map((request) => cache.delete(request)));
  await self.clients.claim();
})()));

async function storedProfile(cache, request) {
  const response = await cache.match(request);
  if (!response) return null;
  const fetchedAt = Number(response.headers.get("x-profile-fetched-at"));
  if (!profileSwRouting.fresh(fetchedAt, Date.now())) {
    await cache.delete(request);
    return null;
  }
  return response;
}

function withFetchTime(html, response) {
  const headers = new Headers(response.headers);
  headers.set("x-profile-fetched-at", String(Date.now()));
  headers.delete("content-length");
  headers.delete("content-encoding");
  return new Response(html, { status: response.status, statusText: response.statusText, headers });
}

async function trimProfiles(cache) {
  const profiles = new Map();
  for (const request of await cache.keys()) {
    const url = new URL(request.url);
    if (profileSwRouting.classify("GET", url.pathname) !== "profile") continue;
    const response = await cache.match(request);
    const slug = url.pathname.split("/")[2];
    const time = Number(response?.headers.get("x-profile-fetched-at")) || 0;
    profiles.set(slug, Math.max(profiles.get(slug) || 0, time));
  }
  const retained = new Set([...profiles.entries()].sort((left, right) => right[1] - left[1]).slice(0, 3).map(([slug]) => slug));
  await Promise.all((await cache.keys()).filter((request) => {
    const pathname = new URL(request.url).pathname;
    return profileSwRouting.classify("GET", pathname) === "profile" && !retained.has(pathname.split("/")[2]);
  }).map((request) => cache.delete(request)));
}

async function purgeProfile(cache, pathname) {
  const slug = pathname.split("/")[2];
  const cachedRequests = await cache.keys();
  let catalogPageId = "";
  for (const request of cachedRequests) {
    if (!new URL(request.url).pathname.startsWith(`/b/${slug}`)) continue;
    const cachedPage = await cache.match(request);
    const catalogReference = (await cachedPage?.text())?.match(/data-catalog-reference=["']\/catalogs\/([^/]+)\/current\.json["']/);
    if (catalogReference) { catalogPageId = catalogReference[1]; break; }
  }
  const pagePaths = new Set(profileSwRouting.purgePaths(cachedRequests.map((request) => new URL(request.url).pathname), slug, catalogPageId));
  await Promise.all(cachedRequests.filter((request) => pagePaths.has(new URL(request.url).pathname)).map((request) => cache.delete(request)));
}

// A hashed file or a published photo never changes under its name, so the browser's own cache may answer: the page has
// usually just loaded it, and a second download on a slow line is wasted. Anything else (the catalog pointer, the QR
// script) is read fresh.
function httpCacheMode(type, pathname) {
  return type === "immutable" || pathname.startsWith("/media/") ? "default" : "no-store";
}

async function cacheSharedResource(cache, url) {
  const pathname = new URL(url).pathname;
  const type = profileSwRouting.classify("GET", pathname);
  if (type === "pass") return;
  const request = new Request(url);
  // A file named by its content, already saved, is the same file: not fetched again on each visit.
  if ((type === "immutable" || pathname.startsWith("/media/")) && await cache.match(request)) return;
  const response = await fetch(new Request(request, { cache: httpCacheMode(type, pathname) }));
  if (!response.ok) return;
  await cache.put(request, response.clone());
  if (pathname.endsWith("/current.json")) {
    const reference = await response.json();
    if (typeof reference.artifactKey === "string" && /^catalogs\/[^/]+\/[a-f0-9]{64}\.json$/.test(reference.artifactKey)) {
      await cacheSharedResource(cache, new URL(`/${reference.artifactKey}`, url).href);
    }
  }
}

// A photo the page has already loaded is saved from the browser's own cache, with no download ("only-if-cached"); the
// others (gallery extras, the larger logo, photos further down) are returned, to be saved with the menu photos once the
// page's own photos are in (cacheOfflineExtras), so they never share a slow line with the photos the visitor needs first.
const isPhoto = (url) => /^\/media\/|\.(avif|webp)$/.test(new URL(url).pathname);
async function cacheFromBrowser(cache, url) {
  const request = new Request(url);
  if (await cache.match(request)) return true;
  const response = await fetch(new Request(request, { cache: "only-if-cached", mode: "same-origin" })).catch(() => null);
  if (!response?.ok) return false;
  await cache.put(request, response);
  return true;
}

async function cacheProfileResources(cache, html, pageUrl, webp) {
  const paths = profileSwRouting.photoFormat(profileSwRouting.catalogWarmupPaths(html, pageUrl), webp)
    .filter((url) => !new URL(url).pathname.endsWith("/current.json"));
  const later = [];
  await Promise.all(paths.map(async (url) => {
    if (!isPhoto(url)) return cacheSharedResource(cache, url);
    if (!await cacheFromBrowser(cache, url)) later.push(url);
  }));
  return later;
}

// A file already saved is not fetched again; a new one may come from the browser's own cache, so no data is spent twice.
async function cacheIfMissing(cache, url) {
  const request = new Request(url);
  if (await cache.match(request)) return;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response);
}

// lazy-loader.js GROUPS plus the files cart.js asks for (phone.js, sent-order.js, group-cart.js), by their plain names
const DEMO_LAZY_FILES = ["site-overlay.css", "catalog-data.js", "select-pill.js", "morph-dialog.js", "catalog.js", "windows.js",
  "cart-order.js", "pager-request.js", "cart.js", "phone.js", "sent-order.js", "group-cart.js", "fonts/fonts.css"].map((name) => `/profile-assets/site/${name}`)
  .concat("/profile-assets/profile-cart-routing.js");
const PHOTO_DELAY_MS = 8000;   // a page without a menu: after the first-view loading, so the saved photos never slow the first screen
const PAGE_PHOTOS_WAIT_MS = 60000;   // a page with a menu: at most this long for its "page-photos-done" (catalog.js)
const PHOTO_LIMIT = 200;       // a very large menu stops here; photos the visitor opens are still saved as they load

// catalog.js says when the page's own photos are in (its load queue and the item windows' photos). On a 3G line that is
// well after 8 s (Dec 18 review: the worker's saving began at 19 s, beside the catalog's photos, and ran to 29 s; the
// intro ended at 25 s). A page that said it before the worker asked is remembered.
const pagePhotosDone = new Map();
function waitForPagePhotos(clientId) {
  if (pagePhotosDone.get(clientId) === true) return Promise.resolve(pagePhotosDone.delete(clientId));
  return new Promise((resolve) => {
    pagePhotosDone.set(clientId, resolve);
    setTimeout(resolve, PAGE_PHOTOS_WAIT_MS);
  }).then(() => pagePhotosDone.delete(clientId));
}

// The Wi-Fi QR is saved at once (one small file and its script). The photos the page has not loaded yet (warm-up leftovers,
// then menu and item-window photos) follow once the page's own photos are in, two at a time, and not at all when the visitor
// asked the browser to save data.
async function cacheOfflineExtras(cache, html, pageUrl, webp, clientId, leftovers) {
  const extras = profileSwRouting.offlineExtras(html, pageUrl), qr = extras.qr, menu = profileSwRouting.photoFormat(extras.photos, webp);
  const photos = [...new Set([...leftovers, ...menu])];
  await Promise.all(qr.map((url) => cacheIfMissing(cache, url).catch(() => {})));
  if (photos.length === 0 || self.navigator.connection?.saveData) return;
  await (menu.length ? waitForPagePhotos(clientId) : new Promise((resolve) => setTimeout(resolve, PHOTO_DELAY_MS)));
  const queue = photos.slice(0, PHOTO_LIMIT);
  const next = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) await cacheIfMissing(cache, url).catch(() => {});
  };
  await Promise.all([next(), next()]);
}

// The saved page as the browser gets it, with one change: offline, a note above the page; online, a mark on <html> that
// tells catalog-data.js the page came from the saved copy, so it loads menu-refresh.js and the open page takes newer prices.
async function savedPage(response, offline) {
  const html = await response.text();
  const arabic = /<html[^>]*lang=["']ar["']/i.test(html);
  const label = arabic ? "أنت غير متصل — يتم عرض آخر نسخة محفوظة." : "You're offline — showing the last saved version.";
  const banner = `<div class="offline-banner" data-offline-banner data-offline-fallback="true" role="status">${label}</div>`;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  return new Response(offline ? html.replace(/<body[^>]*>/i, (body) => `${body}${banner}`) : html.replace(/<html\b/i, "<html data-saved-copy"),
    { status: response.status, headers });
}

const DAY_MS = 24 * 60 * 60 * 1000;
// Page URL -> the page's latest text, while the worker is fetching or saving it, so the page's own warm-up message
// (sw-register.js) reuses that download instead of fetching the page a second time.
// Keyed without the address fragment (the free-item page's card token lives there and is never kept).
const pagesInFlight = new Map();
const pageKey = (url) => url.split("#")[0];

// Saves a page answer for the next visit and returns its text (null when there is nothing to keep). A taken-down page (404,
// 410) removes the café's saved files. The same text saved less than a day ago is not written again.
async function keepPage(cache, request, response) {
  const path = new URL(request.url).pathname;
  if (profileSwRouting.shouldPurgeProfile(path, response.status)) {
    await purgeProfile(cache, path);
    return null;
  }
  if (!response.ok) return null;
  const html = await response.text();
  const saved = await cache.match(request);
  const savedAt = Number(saved?.headers.get("x-profile-fetched-at")) || 0;
  if (saved && Date.now() - savedAt < DAY_MS && await saved.text() === html) return html;
  await cache.put(request, withFetchTime(html, response));
  await trimProfiles(cache);
  return html;
}

function track(url, work) {
  const tracked = work.catch((error) => {
    console.warn("Could not save the latest profile for offline use.", error);
    return null;
  }).finally(() => { if (pagesInFlight.get(pageKey(url)) === tracked) pagesInFlight.delete(pageKey(url)); });
  pagesInFlight.set(pageKey(url), tracked);
  return tracked;
}

// "no-cache" asks the CDN whether the page changed: a small 304 when it has not (the browser then hands over its own copy),
// the whole page only when it has.
const fetchPage = (request) => fetch(new Request(request, { cache: "no-cache" }));

async function handleProfile(event, cache) {
  const request = event.request;
  const cached = await storedProfile(cache, request);
  const decision = profileSwRouting.decision({ method: request.method, pathname: new URL(request.url).pathname,
    online: self.navigator.onLine, fetchTime: Number(cached?.headers.get("x-profile-fetched-at")), now: Date.now(),
    // a reload (pull to refresh) asks for the latest page, so it waits for the network like a first visit
    navigate: request.mode === "navigate" && !["reload", "no-cache", "no-store"].includes(request.cache) });
  if (decision.strategy === "offline-first") return cached ? savedPage(cached, true) : fetch(request);
  if (decision.strategy === "saved-first" && cached) {
    event.waitUntil(track(request.url, fetchPage(request).then((response) => keepPage(cache, request, response))));
    return savedPage(cached, false);
  }
  let response;
  try { response = await fetchPage(request); }
  catch (error) {
    if (cached) return savedPage(cached, true);
    throw error;
  }
  event.waitUntil(track(request.url, keepPage(cache, request, response.clone())));
  return response;
}

async function handleResource(request, cache, type) {
  const cached = await cache.match(request);
  if (type === "immutable" && cached) return cached;
  let response;
  try {
    response = await fetch(new Request(request, { cache: httpCacheMode(type, new URL(request.url).pathname) }));
  } catch {
    return cached || Response.error();
  }
  if (response.ok) {
    try { await cache.put(request, response.clone()); }
    catch (error) { console.warn("Could not save a public resource for offline use.", error); }
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  const type = profileSwRouting.classify(request.method, path);
  if (type === "pass") return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return type === "profile"
      ? handleProfile(event, cache)
      : handleResource(request, cache, type);
  })());
});

// Pages (client ids) whose phone cannot show AVIF: services.js says so ("photos-webp") before sw-register.js asks for the
// warm-up, so this worker saves the WebP twins that page loads, not AVIF files the phone would download and never show.
const webpClients = new Set();

self.addEventListener("message", (event) => {
  if (event.data?.type === "photos-webp" && event.source?.id) webpClients.add(event.source.id);
  if (event.data?.type === "page-photos-done" && event.source?.id) {
    const waiting = pagePhotosDone.get(event.source.id);
    if (typeof waiting === "function") waiting(); else pagePhotosDone.set(event.source.id, true);
  }
  if (event.data?.type !== "cache-current-profile" || !event.source?.url) return;
  const webp = webpClients.delete(event.source.id);
  const request = new Request(event.source.url);
  const pathname = new URL(request.url).pathname;
  if (profileSwRouting.classify("GET", pathname) !== "profile") return;
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    // The page the visitor has open: the copy the worker is saving now, else the saved copy, else (a first visit, before
    // the worker controlled the page) the browser's own copy of the page it just loaded ("default": no second download).
    let html = await pagesInFlight.get(pageKey(request.url));
    if (!html) html = await (await storedProfile(cache, request))?.text();
    if (!html) html = await keepPage(cache, request, await fetch(new Request(request, { cache: "default" })));
    if (!html) return;
    const leftovers = await cacheProfileResources(cache, html, request.url, webp);
    // The waiter page needs only itself and the scripts it lists (saved above): no menu photos, no guest-page files.
    const waiter = pathname.endsWith("/waiter");
    // The demo preview has no asset map: its later-loaded code (lazy-loader.js groups) goes by plain names the page markup
    // never lists, so they are saved here, or the catalog and cart would not open offline.
    if (!waiter && !html.includes('id="nextap-asset-map"')) await Promise.all(DEMO_LAZY_FILES.map((path) => cacheSharedResource(cache, new URL(path, request.url).href).catch(() => {})));
    if (!waiter) await cacheOfflineExtras(cache, html, request.url, webp, event.source.id, leftovers);
  })().catch((error) => console.warn("Could not prepare this profile for offline use.", error)));
});
