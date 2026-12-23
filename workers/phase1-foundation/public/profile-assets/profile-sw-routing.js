/* global URL */
// Pure public service-worker path, freshness, and takedown decisions shared with unit tests.
globalThis.profileSwRouting = Object.freeze({
  catalogWarmupPaths(html, pageUrl) {
    return [...html.matchAll(/(?:src|href)=["'](\/(?:profile-assets|media|catalogs)\/[^"']+)["']/g)]
      .map((match) => new URL(match[1], pageUrl).href);
  },
  classify(method, pathname) {
    if (method !== "GET") return "pass";
    // The café's page, its language page, and its waiter page (staff open it on the floor, where the connection drops; job 7 call 9).
    if (/^\/b\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/(?:index\.html|catalog\.json|waiter|en|ar)?)?$/.test(pathname)) return "profile";
    // The hosted demo's customer page (APP_ENV=local only; production answers 404 here) is saved like a published page.
    if (pathname === "/local/preview/site") return "profile";
    if (/^\/profile-assets\/profile-cart-routing\.[a-f0-9]{16}\.js$/.test(pathname)) return "immutable";
    if (/^\/profile-assets\/bundles\/[a-f0-9]{16}\.(?:css|js)$/.test(pathname)) return "immutable";
    if (/^\/profile-assets\/fonts\/[A-Za-z0-9-]+\.[a-f0-9]{16}\.woff2$/.test(pathname)) return "immutable";
    if (/^\/profile-assets\/site\/(?:[A-Za-z0-9._/-]+)\.[a-f0-9]{16}\.(?:css|js|woff2|png|jpe?g|webp|avif|svg)$/.test(pathname)) return "immutable";
    // The owner's Wi-Fi QR file is named by its content hash, so it never changes.
    if (/^\/publications\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/v\d+\/wifi-qr\/[a-f0-9]{64}\.svg$/.test(pathname)) return "immutable";
    // windows.js loads the QR drawing script by its plain name, so it is kept network-first.
    if (pathname === "/profile-assets/site/assets/vendor/gold-qr-swarm.js") return "stable";
    if (/^\/catalogs\/[^/]+\/[a-f0-9]{64}\.json$/.test(pathname)) return "immutable";
    if (/^\/media\/[A-Za-z0-9_%.-]+\.(?:avif|webp)$/.test(pathname)) return "stable";
    if (/^\/catalogs\/[^/]+\/current\.json$/.test(pathname)) return "stable";
    // Plain-named site files: only the demo preview uses them (a published page links hashed copies through its asset map).
    // Network-first, so an online visit always gets the deployed file; the saved copy answers only offline (owner, Dec 13).
    if (/^\/profile-assets\/site\/[A-Za-z0-9._/-]+\.(?:css|js|woff2|png|jpe?g|webp|avif|svg)$/.test(pathname) && !pathname.includes("..")) return "stable";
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
    if (/\bid=["']wifi-qr["']/.test(html)) add(qr, "/profile-assets/site/assets/vendor/gold-qr-swarm.js");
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
  decision({ method, pathname, online, fetchTime, now }) {
    const type = this.classify(method, pathname);
    if (type === "pass") return { type, strategy: "network" };
    if (type === "profile") return online
      ? { type, strategy: "network-first", timeoutMs: 3000, cachedFresh: this.fresh(fetchTime, now) }
      : { type, strategy: "offline-first", cachedFresh: this.fresh(fetchTime, now) };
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
