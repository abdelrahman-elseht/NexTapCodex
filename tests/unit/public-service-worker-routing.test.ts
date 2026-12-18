import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

interface Routing {
  classify(method: string, pathname: string): string;
  fresh(fetchTime: number, now: number): boolean;
  decision(input: { method: string; pathname: string; online: boolean; fetchTime: number; now: number; navigate?: boolean }): { strategy: string; cachedFresh?: boolean; timeoutMs?: number };
  shouldPurgeProfile(pathname: string, status: number): boolean;
  purgePaths(paths: string[], slug: string, catalogPageId: string): string[];
  catalogWarmupPaths(html: string, pageUrl: string): string[];
  offlineExtras(html: string, pageUrl: string): { qr: string[]; photos: string[] };
}

const context = createContext({ URL });
runInContext(readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/profile-sw-routing.js", import.meta.url), "utf8"), context);
const routing = (context as { profileSwRouting: Routing }).profileSwRouting;

describe("public service-worker routing", () => {
  it("allows only public pages, fingerprinted assets, media, and catalogs", () => {
    expect(routing.classify("GET", "/b/cafe/" )).toBe("profile");
    // the same page in its second language (language switch) is saved for offline like the page itself
    expect(routing.classify("GET", "/b/cafe/ar")).toBe("profile");
    expect(routing.classify("GET", "/b/cafe/en")).toBe("profile");
    expect(routing.classify("GET", "/b/cafe/fr")).toBe("pass");
    // the page's version file (menu-refresh.js) is never answered by the worker: the browser asks the CDN, so a change shows within a minute
    expect(routing.classify("GET", "/b/cafe/v")).toBe("pass");
    expect(routing.classify("GET", "/b/cafe/ar/v")).toBe("pass");
    expect(routing.decision({ method: "GET", pathname: "/b/cafe/v", online: true, fetchTime: 0, now: 1 }).strategy).toBe("network");
    expect(routing.classify("GET", "/profile-assets/site/site.0123456789abcdef.css")).toBe("immutable");
    expect(routing.classify("GET", "/profile-assets/profile-cart-routing.0123456789abcdef.js")).toBe("immutable");
    expect(routing.classify("GET", "/profile-assets/bundles/0123456789abcdef.css")).toBe("immutable");
    expect(routing.classify("GET", "/profile-assets/bundles/0123456789abcdef.js")).toBe("immutable");
    expect(routing.classify("GET", "/profile-assets/fonts/tajawal-700.0123456789abcdef.woff2")).toBe("immutable");
    expect(routing.classify("GET", "/profile-assets/site/catalog-data.0123456789abcdef.js")).toBe("immutable");
    expect(routing.classify("GET", "/profile-assets/fonts/tajawal-700.js")).toBe("pass");
    expect(routing.classify("GET", "/profile-assets/bundles/not-a-hash.css")).toBe("pass");
    expect(routing.classify("GET", "/profile-assets/site/assets/croissant-card.0123456789abcdef.avif")).toBe("immutable");
    expect(routing.classify("GET", `/publications/biz/page/v3/wifi-qr/${"b".repeat(64)}.svg`)).toBe("immutable");
    expect(routing.classify("GET", "/publications/biz/page/v3/other.svg")).toBe("pass");
    expect(routing.classify("GET", "/profile-assets/site/assets/vendor/gold-qr-swarm.js")).toBe("stable");
    expect(routing.classify("GET", "/media/id.avif")).toBe("stable");
    expect(routing.classify("GET", "/catalogs/page/current.json")).toBe("stable");
    expect(routing.classify("GET", `/catalogs/page/${"c".repeat(64)}.json`)).toBe("immutable");
    expect(routing.classify("GET", "/local/preview/site")).toBe("profile");
    expect(routing.classify("GET", "/profile-assets/site/catalog.js")).toBe("stable");
    expect(routing.classify("GET", "/profile-assets/profile-cart-routing.js")).toBe("stable");
    // the waiter page and its script (job 7 call 9), and nothing else under a café's path
    expect(routing.classify("GET", "/b/cafe/waiter")).toBe("profile");
    expect(routing.classify("GET", "/profile-assets/waiter.js")).toBe("stable");
    expect(routing.classify("GET", "/b/cafe/waiter/x")).toBe("pass");
    expect(routing.classify("GET", "/b/cafe/waiters")).toBe("pass");
    // the shared scripts' hashed names a page published since cache audit M4 loads: kept cache-first, never refetched
    for (const path of ["/profile-assets/waiter.0123456789abcdef.js", "/profile-assets/site/assets/vendor/gold-qr-swarm.0123456789abcdef.js",
      "/profile-assets/site/assets/vendor/qr-reader-worker.0123456789abcdef.js"]) {
      expect(routing.classify("GET", path), path).toBe("immutable");
      expect(routing.decision({ method: "GET", pathname: path, online: true, fetchTime: Number.NaN, now: Date.now() }).strategy, path).toBe("cache-first");
    }
    expect(routing.classify("GET", "/profile-assets/site/assets/vendor/qr-reader-worker.js")).toBe("stable");
    expect(routing.classify("GET", "/profile-assets/waiter.0123456789abcdeX.js")).toBe("pass");
    // the free-item page (its card token is in the fragment, never in the path) and the templates' hashed heading fonts
    expect(routing.classify("GET", "/b/cafe/free")).toBe("profile");
    expect(routing.classify("GET", "/b/cafe/free/x")).toBe("pass");
    expect(routing.classify("GET", "/profile-assets/fonts/templates/neon-latin.bd7c4e848600c175.woff2")).toBe("immutable");
    expect(routing.classify("GET", "/profile-assets/fonts/templates/neon-latin.woff2")).toBe("pass");
    for (const path of ["/owner", "/staff", "/admin", "/api/profile", "/local/preview/other", "/profile-assets/site/../x.js"]) {
      expect(routing.classify("GET", path)).toBe("pass");
    }
    expect(routing.classify("POST", "/b/cafe/")).toBe("pass");
  });

  it("does not refetch the mutable catalog pointer during profile warm-up", () => {
    const paths = routing.catalogWarmupPaths(
      '<link href="/profile-assets/site/site.0123456789abcdef.css"><section data-catalog-reference="/catalogs/page/current.json"></section>',
      "https://example.test/b/cafe/",
    );
    expect(paths).toEqual(["https://example.test/profile-assets/site/site.0123456789abcdef.css"]);
  });

  it("lists the Wi-Fi QR and the menu photos named only in the page's embedded data", () => {
    const qrPath = `/publications/biz/page/v3/wifi-qr/${"b".repeat(64)}.svg`;
    const data = {
      wifi: { ssid: "Cafe", qrSvgPath: qrPath },
      media: { "choice-1": "/media/choice-1.webp" },
      catalog: { products: [
        { imageAssetId: "prod 1", imageWindowSrc: "/media/prod-1-window.avif", photos: ["/media/prod-1-extra.avif"] },
        { imageAssetId: null },
      ], choices: [{ imageAssetId: "choice-1" }] },
      links: ["/owner/secret", "https://elsewhere.test/a.avif", "/profile-assets/site/assets/demo.0123456789abcdef.avif"],
    };
    const html = `<div class="wifi-qr" id="wifi-qr"></div><script type="application/json" id="nextap-site-data">${JSON.stringify(data)}</script>`;
    const origin = "https://example.test";
    expect(routing.offlineExtras(html, `${origin}/b/cafe/`)).toEqual({
      qr: [`${origin}/profile-assets/site/assets/vendor/gold-qr-swarm.js`, `${origin}${qrPath}`],
      photos: [
        `${origin}/media/choice-1.webp`, `${origin}/media/prod%201.avif`, `${origin}/media/prod-1-window.avif`,
        `${origin}/media/prod-1-extra.avif`, `${origin}/profile-assets/site/assets/demo.0123456789abcdef.avif`,
      ],
    });
    expect(routing.offlineExtras("<p>no data</p>", `${origin}/b/cafe/`)).toEqual({ qr: [], photos: [] });
    // a page with the QR script in its asset map saves the hashed copy windows.js loads (cache audit M4)
    const hashedQr = "/profile-assets/site/assets/vendor/gold-qr-swarm.0123456789abcdef.js";
    const mapped = `${html}<script type="application/json" id="nextap-asset-map">${JSON.stringify({ "/profile-assets/site/assets/vendor/gold-qr-swarm.js": hashedQr })}</script>`;
    expect(routing.offlineExtras(mapped, `${origin}/b/cafe/`).qr).toEqual([`${origin}${hashedQr}`, `${origin}${qrPath}`]);
  });

  it("expires cached pages after seven days and purges on takedown", () => {
    const now = 1_000_000_000;
    expect(routing.fresh(now - 7 * 24 * 60 * 60 * 1000 + 1, now)).toBe(true);
    expect(routing.fresh(now - 7 * 24 * 60 * 60 * 1000, now)).toBe(false);
    expect(routing.shouldPurgeProfile("/b/cafe/", 404)).toBe(true);
    expect(routing.shouldPurgeProfile("/b/cafe/", 410)).toBe(true);
    expect(routing.shouldPurgeProfile("/b/cafe/", 503)).toBe(false);
    expect(routing.purgePaths([
      "/b/cafe/", "/b/cafe/catalog.json", "/catalogs/page-1/current.json",
      `/catalogs/page-1/${"a".repeat(64)}.json`, "/catalogs/page-2/current.json", "/media/hero.avif",
    ], "cafe", "page-1")).toEqual([
      "/b/cafe/", "/b/cafe/catalog.json", "/catalogs/page-1/current.json", `/catalogs/page-1/${"a".repeat(64)}.json`,
    ]);
  });

  it("serves a fresh cached page immediately when the browser is offline", () => {
    const now = 1_000_000_000;
    expect(routing.decision({ method: "GET", pathname: "/b/cafe/", online: false, fetchTime: now - 1000, now }))
      .toMatchObject({ strategy: "offline-first", cachedFresh: true });
    // online: a page open answers from a fresh saved copy at once (owner, 2026-12-18); with no fresh copy, or when the
    // page's own script reads it, the network answers, with no time limit (a slow line is not offline)
    expect(routing.decision({ method: "GET", pathname: "/b/cafe/", online: true, fetchTime: now - 1000, now }))
      .toMatchObject({ strategy: "saved-first", cachedFresh: true });
    expect(routing.decision({ method: "GET", pathname: "/b/cafe/", online: true, fetchTime: now - 1000, now, navigate: false }))
      .toMatchObject({ strategy: "network-first" });
    expect(routing.decision({ method: "GET", pathname: "/b/cafe/", online: true, fetchTime: Number.NaN, now }))
      .toMatchObject({ strategy: "network-first", cachedFresh: false });
    expect(routing.decision({ method: "GET", pathname: "/b/cafe/", online: true, fetchTime: Number.NaN, now }).timeoutMs).toBeUndefined();
  });
});
