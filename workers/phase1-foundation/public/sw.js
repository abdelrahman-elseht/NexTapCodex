/* global importScripts, self, caches, profileSwRouting, Headers, Response, URL, AbortController, fetch, Request, setTimeout, clearTimeout, console, clients */
// Owns offline caching for published public profiles only; all private and application routes pass through. Also the
// guest's pager (owner, Dec 20): the "your order is ready" push (domain/guest-pager.ts) as a notification that opens the
// guest's page, and a word to that page when it is open so its order card turns ready at once (sent-order.js).
importScripts("/profile-assets/profile-sw-routing.js");

const cacheName = "nextap-public-v1";
const cachePrefix = "nextap-public-";

self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith(cachePrefix) && name !== cacheName).map((name) => caches.delete(name)));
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

function withFetchTime(response) {
  const headers = new Headers(response.headers);
  headers.set("x-profile-fetched-at", String(Date.now()));
  return response.arrayBuffer().then((body) => new Response(body, { status: response.status, statusText: response.statusText, headers }));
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

async function cacheProfileResources(cache, html, pageUrl) {
  const paths = profileSwRouting.catalogWarmupPaths(html, pageUrl)
    .filter((url) => !new URL(url).pathname.endsWith("/current.json"));
  await Promise.all(paths.map((url) => cacheSharedResource(cache, url)));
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
const PHOTO_DELAY_MS = 8000;   // after the intro and first-view loading, so the saved photos never slow the first screen
const PHOTO_LIMIT = 200;       // a very large menu stops here; photos the visitor opens are still saved as they load

// The Wi-Fi QR is saved at once (one small file and its script). Menu and item-window photos the visitor has not opened
// follow later, two at a time, and not at all when the visitor asked the browser to save data.
async function cacheOfflineExtras(cache, html, pageUrl) {
  const { qr, photos } = profileSwRouting.offlineExtras(html, pageUrl);
  await Promise.all(qr.map((url) => cacheIfMissing(cache, url).catch(() => {})));
  if (photos.length === 0 || self.navigator.connection?.saveData) return;
  await new Promise((resolve) => setTimeout(resolve, PHOTO_DELAY_MS));
  const queue = photos.slice(0, PHOTO_LIMIT);
  const next = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) await cacheIfMissing(cache, url).catch(() => {});
  };
  await Promise.all([next(), next()]);
}

async function fallbackHtml(response) {
  const html = await response.text();
  const arabic = /<html[^>]*lang=["']ar["']/i.test(html);
  const label = arabic ? "أنت غير متصل — يتم عرض آخر نسخة محفوظة." : "You're offline — showing the last saved version.";
  const banner = `<div class="offline-banner" data-offline-banner data-offline-fallback="true" role="status">${label}</div>`;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  return new Response(html.replace(/<body[^>]*>/i, (body) => `${body}${banner}`), { status: response.status, headers });
}

async function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(new Request(request, { cache: "no-store", signal: controller.signal })); }
  finally { clearTimeout(timer); }
}

async function handleProfile(request, cache, online) {
  const cached = await storedProfile(cache, request);
  const path = new URL(request.url).pathname;
  const decision = profileSwRouting.decision({ method: request.method, pathname: path, online,
    fetchTime: Number(cached?.headers.get("x-profile-fetched-at")), now: Date.now() });
  if (decision.strategy === "offline-first") return cached ? fallbackHtml(cached) : fetch(request);
  let response;
  try { response = await fetchWithTimeout(request, 3000); }
  catch {
    return cached ? fallbackHtml(cached) : fetch(request);
  }
  if (profileSwRouting.shouldPurgeProfile(path, response.status)) {
    await purgeProfile(cache, path);
    return response;
  }
  if (response.ok) {
    try {
      const copy = await withFetchTime(response.clone());
      await cache.put(request, copy);
      await trimProfiles(cache);
    } catch (error) {
      console.warn("Could not save the latest profile for offline use.", error);
    }
  }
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
      ? handleProfile(request, cache, self.navigator.onLine)
      : handleResource(request, cache, type);
  })());
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "cache-current-profile" || !event.source?.url) return;
  const request = new Request(event.source.url);
  const pathname = new URL(request.url).pathname;
  if (profileSwRouting.classify("GET", pathname) !== "profile") return;
  event.waitUntil((async () => {
    // "no-cache" asks the host whether the page changed (a small 304 when it has not) instead of downloading it again.
    const response = await fetch(new Request(request, { cache: "no-cache" }));
    if (!response.ok) return;
    const cache = await caches.open(cacheName);
    const html = await response.clone().text();
    await cache.put(request, await withFetchTime(response));
    await cacheProfileResources(cache, html, request.url);
    // The waiter page needs only itself and the scripts it lists (saved above): no menu photos, no guest-page files.
    const waiter = pathname.endsWith("/waiter");
    // The demo preview has no asset map: its later-loaded code (lazy-loader.js groups) goes by plain names the page markup
    // never lists, so they are saved here, or the catalog and cart would not open offline.
    if (!waiter && !html.includes('id="nextap-asset-map"')) await Promise.all(DEMO_LAZY_FILES.map((path) => cacheSharedResource(cache, new URL(path, request.url).href).catch(() => {})));
    await trimProfiles(cache);
    if (!waiter) await cacheOfflineExtras(cache, html, request.url);
  })().catch((error) => console.warn("Could not prepare this profile for offline use.", error)));
});

// The guest's pager: { v: 1, kind: "ready", p: page path, o: order id, n: number of the day }. Both languages, as the
// worker does not know the page's; the order's number when it has one.
self.addEventListener("push", (event) => {
  let data = null;
  try { data = event.data ? event.data.json() : null; } catch { data = null; }
  if (!data || data.kind !== "ready" || typeof data.p !== "string" || !/^\/(?:b\/[A-Za-z0-9-]{1,120}\/?|local\/preview\/site)$/.test(data.p)) return;
  const number = Number.isInteger(data.n) ? ` #${data.n}` : "";
  event.waitUntil((async () => {
    for (const client of await clients.matchAll({ type: "window", includeUncontrolled: true })) client.postMessage({ type: "nextap-ready", o: data.o });
    await self.registration.showNotification(`طلبك جاهز${number} · Your order is ready${number}`, {
      body: "تفضل باستلامه · Please pick it up", tag: `nextap-ready-${data.o || ""}`, renotify: true, requireInteraction: true,
      vibrate: [300, 150, 300, 150, 600], data: { url: data.p } });
  })());
});

self.addEventListener("notificationclick", (event) => {
  const path = event.notification.data?.url;
  event.notification.close();
  if (typeof path !== "string" || !path.startsWith("/")) return;
  event.waitUntil((async () => {
    for (const client of await clients.matchAll({ type: "window", includeUncontrolled: true })) {
      if (new URL(client.url).pathname === path && "focus" in client) return client.focus();
    }
    return clients.openWindow(path);
  })());
});
