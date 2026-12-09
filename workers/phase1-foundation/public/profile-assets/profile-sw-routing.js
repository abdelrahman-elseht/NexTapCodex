/* global URL */
// Pure public service-worker path, freshness, and takedown decisions shared with unit tests.
globalThis.profileSwRouting = Object.freeze({
  catalogWarmupPaths(html, pageUrl) {
    return [...html.matchAll(/(?:src|href)=["'](\/(?:profile-assets|media|catalogs)\/[^"']+)["']/g)]
      .map((match) => new URL(match[1], pageUrl).href);
  },
  classify(method, pathname) {
    if (method !== "GET") return "pass";
    if (/^\/b\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/(?:index\.html|catalog\.json)?)?$/.test(pathname)) return "profile";
    if (/^\/profile-assets\/profile-cart-routing\.[a-f0-9]{16}\.js$/.test(pathname)) return "immutable";
    if (/^\/profile-assets\/bundles\/[a-f0-9]{16}\.(?:css|js)$/.test(pathname)) return "immutable";
    if (/^\/profile-assets\/fonts\/[A-Za-z0-9-]+\.[a-f0-9]{16}\.woff2$/.test(pathname)) return "immutable";
    if (/^\/profile-assets\/site\/(?:[A-Za-z0-9._/-]+)\.[a-f0-9]{16}\.(?:css|js|woff2|png|jpe?g|webp|svg)$/.test(pathname)) return "immutable";
    if (/^\/catalogs\/[^/]+\/[a-f0-9]{64}\.json$/.test(pathname)) return "immutable";
    if (/^\/media\/[A-Za-z0-9_%.-]+\.(?:avif|webp)$/.test(pathname)) return "stable";
    if (/^\/catalogs\/[^/]+\/current\.json$/.test(pathname)) return "stable";
    return "pass";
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
