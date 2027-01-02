import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_ASSET_HEADERS, appHeaders, REPORT_PAGE_HEADERS } from "../../scripts/build-demo-hosted.mjs";
import { cacheControlForPath, cacheControlFromHeaders, generateHeadersFile } from "../../scripts/public-cache-policy.mjs";

const immutable = "public, max-age=31536000, immutable";
const short = "public, max-age=60, s-maxage=60";

describe("public export cache policy", () => {
  it("marks only content-addressed catalog and fingerprinted profile assets immutable", () => {
    expect(cacheControlForPath(`/catalogs/page-1/${"a".repeat(64)}.json`)).toBe(immutable);
    expect(cacheControlForPath("/profile-assets/profile-cart-routing.0123456789abcdef.js")).toBe(immutable);
    expect(cacheControlForPath("/profile-assets/site/site.0123456789abcdef.css")).toBe(immutable);
    expect(cacheControlForPath("/profile-assets/site/site.0123456789abcdeg.css")).toBe(short);
    expect(cacheControlForPath("/media/media_123.0123456789abcdef.avif")).toBe(short);
    expect(cacheControlForPath("/catalogs/page-1/current.json")).toBe(short);
    expect(cacheControlForPath("/b/coffee/catalog.json")).toBe(short);
    expect(cacheControlForPath("/b/coffee/")).toBe(short);
    expect(cacheControlForPath("/profile-assets/site/catalog.js")).toBe(short);
    expect(cacheControlForPath("/sw.js")).toBe("no-cache");
  });

  it("generates specific immutable and mutable headers and the server honors precedence", () => {
    const headers = generateHeadersFile(["site/site.0123456789abcdef.css", "profile-cart-routing.0123456789abcdef.js"]);
    expect(cacheControlFromHeaders(`/catalogs/p/${"b".repeat(64)}.json`, headers)).toBe(immutable);
    expect(cacheControlFromHeaders("/catalogs/p/current.json", headers)).toBe(short);
    expect(cacheControlFromHeaders("/media/id.avif", headers)).toBe(short);
    expect(cacheControlFromHeaders("/sw.js", headers)).toBe("no-cache");
  });

  it("gives the Worker's own files a long cache only where the name carries the content hash", () => {
    const publicRoot = "workers/phase1-foundation/public";
    const headers = readFileSync(join(publicRoot, "_headers"), "utf8");
    const files = readdirSync(publicRoot, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
      .map((entry) => `/${relative(publicRoot, join(entry.parentPath, entry.name)).split("\\").join("/")}`);
    for (const path of files) expect(cacheControlFromHeaders(path, headers), path).toBe(cacheControlForPath(path) === immutable ? immutable : undefined);
    const ruled = headers.split(/\r?\n/).filter((line) => line.startsWith("/"));
    expect(ruled.every((path) => !path.includes("*") && files.includes(path) && cacheControlForPath(path) === immutable)).toBe(true);
  });

  it("long-caches the demo apps' assets folder, which holds only content-named files", () => {
    expect(cacheControlFromHeaders("/assets/index-CoYQDLq0.js", APP_ASSET_HEADERS)).toBe(immutable);
    expect(cacheControlFromHeaders("/index.html", APP_ASSET_HEADERS)).toBeUndefined();
    expect(cacheControlFromHeaders("/pager-sw.js", APP_ASSET_HEADERS)).toBeUndefined();
  });

  it("lets only the owner app's report page be framed, and only by Telegram", () => {
    expect(appHeaders("staff")).toBe(APP_ASSET_HEADERS);
    expect(appHeaders("owner")).toBe(APP_ASSET_HEADERS + REPORT_PAGE_HEADERS);
    const [address, ...lines] = REPORT_PAGE_HEADERS.trimEnd().split("\n");
    // one address: below it the host answers the app's own page
    expect(address).toBe("/report/");
    // Cloudflare runs the rules in byte order, so the one it takes a header from must sort before it
    expect("/*" < address!).toBe(true);
    expect(lines).toEqual(["  ! X-Frame-Options", "  Content-Security-Policy: frame-ancestors 'self' https://web.telegram.org https://*.telegram.org"]);
  });
});
