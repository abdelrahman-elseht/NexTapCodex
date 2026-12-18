/* global URL */
// Pure public service-worker path, freshness, and takedown decisions shared with unit tests.
globalThis.profileSwRouting = Object.freeze({
  // srcset: a photo's AVIF <source> in <picture> (one address, no size), so photoFormat sees both names of a twinned photo.
  catalogWarmupPaths(html, pageUrl) {
    return [...html.matchAll(/(?:src|srcset|href)=["'](\/(?:profile-assets|media|catalogs)\/[^"']+)["']/g)]
      .map((match) => new URL(match[1], pageUrl).href);
  },
  // The published photos this phone shows, of the addresses the page lists (owner, 2026-12-18: AVIF with a WebP twin at the
  // same /media/ address with .webp). A twinned photo is listed under both names (<picture>'s AVIF source, its WebP img);
  // only the one this phone loads is saved. webp (the page said this phone cannot show AVIF: services.js "photos-webp"):
  // every /media/ AVIF becomes its twin's name, as SitePhoto does on the page (a photo with no twin then answers 404 and
  // is not saved; that phone cannot show its AVIF anyway). Otherwise a WebP is dropped when its AVIF is listed too.
  photoFormat(urls, webp) {
    const out = [];
    for (const url of urls) {
      const match = /^(.*\/media\/[^/?#]+)\.(avif|webp)$/.exec(url);
      const keep = !match ? url
        : webp ? `${match[1]}.webp`
          : match[2] === "webp" && urls.includes(`${match[1]}.avif`) ? null : url;
      if (keep && !out.includes(keep)) out.push(keep);
    }
    return out;
  },
  classify(method, pathname) {
    if (method !== "GET") return "pass";
    // The café's page, its language page, its waiter page (staff open it on the floor, where the connection drops; job 7 call 9)
    // and its free-item page (the guest's card token is in the address fragment, never part of the saved URL; its code check
    // is a POST, which stays network-only).
    if (/^\/b\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/(?:index\.html|catalog\.json|waiter|free|en|ar)?)?$/.test(pathname)) return "profile";
    // The hosted demo's customer page (APP_ENV=local only; production answers 404 here) is saved like a published page.
    if (pathname === "/local/preview/site") return "profile";
    // The cart script shared with the older page and the waiter page's script, named by content (publication-site-assets.ts).
    if (/^\/profile-assets\/(?:profile-cart-routing|waiter)\.[a-f0-9]{16}\.js$/.test(pathname)) return "immutable";
    if (/^\/profile-assets\/bundles\/[a-f0-9]{16}\.(?:css|js)$/.test(pathname)) return "immutable";
    // The shared fonts and each template's heading fonts (fonts/templates/), all named by their content hash.
    if (/^\/profile-assets\/fonts\/(?:templates\/)?[A-Za-z0-9-]+\.[a-f0-9]{16}\.woff2$/.test(pathname)) return "immutable";
    // Site files named by content, the QR drawing script and QR reader worker (site/assets/vendor/) among them.
    if (/^\/profile-assets\/site\/(?:[A-Za-z0-9._/-]+)\.[a-f0-9]{16}\.(?:css|js|woff2|png|jpe?g|webp|avif|svg)$/.test(pathname)) return "immutable";
    // The owner's Wi-Fi QR file is named by its content hash, so it never changes.
    if (/^\/publications\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/v\d+\/wifi-qr\/[a-f0-9]{64}\.svg$/.test(pathname)) return "immutable";
    // The QR drawing script by its plain name: a page published before it was hashed loads it so, network-first.
    if (pathname === "/profile-assets/site/assets/vendor/gold-qr-swarm.js") return "stable";
    if (/^\/catalogs\/[^/]+\/[a-f0-9]{64}\.json$/.test(pathname)) return "immutable";
    if (/^\/media\/[A-Za-z0-9_%.-]+\.(?:avif|webp)$/.test(pathname)) return "stable";
    if (/^\/catalogs\/[^/]+\/current\.json$/.test(pathname)) return "stable";
    // Plain-named site files: only the demo preview uses them (a published page links hashed copies through its asset map).
    // Network-first, so an online visit always gets the deployed file; the saved copy answers only offline (owner, Dec 13).
    if (/^\/profile-assets\/site\/[A-Za-z0-9._/-]+\.(?:css|js|woff2|png|jpe?g|webp|avif|svg)$/.test(pathname) && !pathname.includes("..")) return "stable";
    // Plain names a page published before these were hashed still loads (network-first).
    if (pathname === "/profile-assets/profile-cart-routing.js" || pathname === "/profile-assets/waiter.js") return "stable";
    return "pass";
  },
  // Files the page loads later from its embedded data (menu photos, item-window photos, the Wi-Fi QR and its drawing
  // script), so a saved page still shows them offline. Photos come back separately: they are fetched later and gently.
  offlineExtras(html, pageUrl) {
    const qr = [], photos = [];
    const add = (list, path) => {
      if (typeof path !== "string" || !path.startsWith("/") || this.classify("GET", path.split("?")[0]) === "pass") return;
      const url = new URL(path, pageUrl).href;
      if (!qr.includes(url) && !photos.includes(url)) list.push(url);
    };
    // the QR drawing script by the name windows.js asks for: its hashed one (listed in the page's asset map), else the plain one
    let map = {};
    try { map = JSON.parse(/<script type="application\/json" id="nextap-asset-map">([^<]*)<\/script>/.exec(html)?.[1] || "{}") || {}; } catch { map = {}; }
    const swarm = "/profile-assets/site/assets/vendor/gold-qr-swarm.js";
    if (/\bid=["']wifi-qr["']/.test(html)) add(qr, typeof map[swarm] === "string" ? map[swarm] : swarm);
    const block = /<script type="application\/json" id="nextap-site-data">([\s\S]*?)<\/script>/.exec(html);
    let data = null;
    try { data = block ? JSON.parse(block[1]) : null; } catch { data = null; }
    const media = data && typeof data.media === "object" && data.media ? data.media : {};
    const walk = (value, key) => {
      if (Array.isArray(value)) return value.forEach((item) => walk(item, key));
      if (value && typeof value === "object") return Object.entries(value).forEach(([name, item]) => walk(item, name));
      if (typeof value !== "string" || !value) return;
      // catalog-data.js turns an asset id into the page's media map entry or the published /media/<id>.avif route
      if (/AssetId$/.test(key)) return add(photos, media[value] ?? `/media/${encodeURIComponent(value)}.avif`);
      if (value.startsWith("/publications/")) return add(qr, value);
      if (value.startsWith("/media/") || value.startsWith("/profile-assets/")) add(photos, value);
    };
    walk(data, "");
    return { qr, photos };
  },
  fresh(fetchTime, now) {
    return Number.isFinite(fetchTime) && now - fetchTime < 7 * 24 * 60 * 60 * 1000;
  },
  // A page opened while online answers from its saved copy at once when one is fresh (owner, 2026-12-18: "instant repeat
  // visit"); the worker then asks the CDN for the page in the background and keeps the answer for the next visit, and the
  // open page takes newer prices and sold-out marks through menu-refresh.js. A page with no saved copy, and a page the
  // page's own script reads (menu-refresh.js, navigate false), waits for the network with no time limit: a slow line is
  // not an offline one. Offline, the saved copy answers with the offline note.
  decision({ method, pathname, online, fetchTime, now, navigate = true }) {
    const type = this.classify(method, pathname);
    if (type === "pass") return { type, strategy: "network" };
    if (type === "profile") {
      const cachedFresh = this.fresh(fetchTime, now);
      if (!online) return { type, strategy: "offline-first", cachedFresh };
      return { type, strategy: cachedFresh && navigate ? "saved-first" : "network-first", cachedFresh };
    }
    return type === "immutable"
      ? { type, strategy: "cache-first" }
      : { type, strategy: "network-first" };
  },
  shouldPurgeProfile(pathname, status) {
    return this.classify("GET", pathname) === "profile" && (status === 404 || status === 410);
  },
  purgePaths(paths, slug, catalogPageId) {
    return paths.filter((pathname) => pathname === `/b/${slug}` || pathname.startsWith(`/b/${slug}/`)
      || (catalogPageId && pathname.startsWith(`/catalogs/${catalogPageId}/`)));
  },
});
