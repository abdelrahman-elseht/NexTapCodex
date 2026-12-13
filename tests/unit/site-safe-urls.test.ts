// Address guards on the customer page: photo addresses (safeImageSrc), link addresses escaped once in the top tiles and
// social band, and the cart's CSS url('') encoding (cssUrl in public/profile-assets/site/cart.js).
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { safeImageSrc, siteImageSrc } from "../../workers/phase1-foundation/src/profile-ui/site/site-profile-helpers";
import { renderSiteTop } from "../../workers/phase1-foundation/src/profile-ui/site/site-profile-top";
import { renderSiteBands } from "../../workers/phase1-foundation/src/profile-ui/site/site-profile-bands";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";

const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";

describe("safeImageSrc", () => {
  it("keeps this site's paths, https addresses and inline images", () => {
    for (const src of ["/x", "/profile-assets/site/assets/logo.svg", "https://cdn.example/a.png?w=1&h=2",
      "data:image/png;base64,AAAA", "data:image/jpeg;base64,AAAA", "data:image/webp;base64,AAAA", "data:image/svg+xml;utf8,<svg/>"]) {
      expect(safeImageSrc(src), src).toBe(src);
    }
    expect(safeImageSrc("  /x  ")).toBe("/x");
  });

  it("replaces anything else with a blank image", () => {
    for (const src of ["//evil.example/a.png", "/\\evil.example/a.png", "javascript:alert(1)", "JavaScript:alert(1)",
      "data:text/html;base64,PHNjcmlwdD4=", "http://example.com/a.png", "https://evil.example\\a.png", "https://a b.example/x", "", "x.png"]) {
      expect(safeImageSrc(src), src).toBe(BLANK);
    }
  });

  it("guards a saved photo address with no media asset, and leaves media assets to the media path", () => {
    expect(siteImageSrc("/media", { src: "javascript:alert(1)", alt: "" })).toBe(BLANK);
    expect(siteImageSrc("/media", { src: "", alt: "", mediaAssetId: "a b", mediaContentType: "image/webp" })).toBe("/media/a%20b.webp");
  });
});

describe("site link addresses are escaped once", () => {
  const model: BusinessProfileViewModel = {
    ...northsideDemoProfile,
    actions: { ...northsideDemoProfile.actions, directions: "https://maps.example/?q=a&b=c" },
    socialLinks: [{ label: "Instagram", href: "https://social.example/?u=a&v=b", handle: "@a" }],
  };

  it("renders an & in a quick tile link as &amp; and not &amp;amp;", () => {
    const html = renderSiteTop(model);
    expect(html).toContain('href="https://maps.example/?q=a&amp;b=c"');
    expect(html).not.toContain("&amp;amp;");
  });

  it("renders an & in a social link as &amp; and not &amp;amp;", () => {
    const html = renderSiteBands(model);
    expect(html).toContain('href="https://social.example/?u=a&amp;v=b"');
    expect(html).not.toContain("&amp;amp;");
  });
});

describe("cart.js cssUrl", () => {
  const source = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/cart.js", import.meta.url), "utf8");
  const line = /const cssUrl = (v => [^\n]*);\n/.exec(source)?.[1];
  const cssUrl = runInNewContext(`(${line})`, { String }) as (value: unknown) => string;

  it("is in cart.js and used for the photo's background url", () => {
    expect(line).toBeTruthy();
    expect(source).toContain("url('${esc(cssUrl(it.photo))}')");
  });

  it("percent-encodes quotes, brackets, backslashes and whitespace and keeps the rest", () => {
    expect(cssUrl("/photo.png")).toBe("/photo.png");
    expect(cssUrl("https://a.example/p.png?x=1&y=2")).toBe("https://a.example/p.png?x=1&y=2");
    expect(cssUrl(`a'b"c(d)e\\f g\th\ni`)).toBe("a%27b%22c%28d%29e%5cf%20g%09h%0ai");
    expect(cssUrl("x');background:url('//evil")).toBe("x%27%29;background:url%28%27//evil");
    expect(cssUrl(undefined)).toBe("");
    expect(cssUrl(null)).toBe("");
  });
});
