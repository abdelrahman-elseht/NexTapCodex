import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

interface Routing {
  classify(method: string, pathname: string): string;
  fresh(fetchTime: number, now: number): boolean;
  decision(input: { method: string; pathname: string; online: boolean; fetchTime: number; now: number }): { strategy: string; cachedFresh?: boolean; timeoutMs?: number };
  shouldPurgeProfile(pathname: string, status: number): boolean;
  purgePaths(paths: string[], slug: string, catalogPageId: string): string[];
  catalogWarmupPaths(html: string, pageUrl: string): string[];
}

const context = createContext({ URL });
runInContext(readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/profile-sw-routing.js", import.meta.url), "utf8"), context);
const routing = (context as { profileSwRouting: Routing }).profileSwRouting;

describe("public service-worker routing", () => {
  it("allows only public pages, fingerprinted assets, media, and catalogs", () => {
    expect(routing.classify("GET", "/b/cafe/" )).toBe("profile");
    expect(routing.classify("GET", "/profile-assets/site/site.0123456789abcdef.css")).toBe("immutable");
    expect(routing.classify("GET", "/profile-assets/profile-cart-routing.0123456789abcdef.js")).toBe("immutable");
    expect(routing.classify("GET", "/profile-assets/bundles/0123456789abcdef.css")).toBe("immutable");
    expect(routing.classify("GET", "/profile-assets/bundles/0123456789abcdef.js")).toBe("immutable");
    expect(routing.classify("GET", "/profile-assets/fonts/tajawal-700.0123456789abcdef.woff2")).toBe("immutable");
    expect(routing.classify("GET", "/profile-assets/site/catalog-data.0123456789abcdef.js")).toBe("immutable");
    expect(routing.classify("GET", "/profile-assets/fonts/tajawal-700.js")).toBe("pass");
    expect(routing.classify("GET", "/profile-assets/bundles/not-a-hash.css")).toBe("pass");
    expect(routing.classify("GET", "/media/id.avif")).toBe("stable");
    expect(routing.classify("GET", "/catalogs/page/current.json")).toBe("stable");
    expect(routing.classify("GET", `/catalogs/page/${"c".repeat(64)}.json`)).toBe("immutable");
    for (const path of ["/owner", "/staff", "/admin", "/api/profile", "/profile-assets/site/catalog.js", "/profile-assets/profile-cart-routing.js"]) {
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
    expect(routing.decision({ method: "GET", pathname: "/b/cafe/", online: true, fetchTime: now - 1000, now }))
      .toMatchObject({ strategy: "network-first", timeoutMs: 3000 });
  });
});
