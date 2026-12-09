import { describe, expect, it } from "vitest";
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
});
