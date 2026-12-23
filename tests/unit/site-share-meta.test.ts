// Covers the public page's link preview tags (site-share-meta.ts, placed by render-site-page.ts): the demo Northside page with
// an https page URL gets og:url and an absolute https og:image, owner values are escaped, a page with no https address gets the
// text tags only, and the owner editor gets none. Bundled demo photos are shared as their JPEG twins and an uploaded cover or logo
// as its JPEG share copy (media_asset_share_images) when it has one (WhatsApp shows no AVIF/WebP).
import { describe, expect, it } from "vitest";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { shareDescription, siteShareMetaTags } from "../../workers/phase1-foundation/src/profile-ui/site/site-share-meta";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";

const head = (html: string) => html.slice(0, html.indexOf("</head>"));
const meta = (html: string, key: string) => new RegExp(`<meta (?:name|property)="${key.replace(/[:.]/g, "\\$&")}" content="([^"]*)">`).exec(head(html))?.[1];

describe("link preview tags", () => {
  it("gives the demo Northside page its name, About line, canonical URL and an absolute https cover image", () => {
    const html = renderSitePage(northsideDemoProfile, { pageUrl: "https://demo.nextap.example/b/northside" });
    expect(meta(html, "og:type")).toBe("website");
    expect(meta(html, "og:title")).toBe("Northside Coffee");
    expect(meta(html, "og:site_name")).toBe("Northside Coffee");
    expect(meta(html, "og:description")).toBe("Northside is a neighbourhood cafe and bakery on Queen Street West. We serve coffee from local roasters and bake pastries in-house.");
    expect(meta(html, "description")).toBe(meta(html, "og:description"));
    expect(meta(html, "og:url")).toBe("https://demo.nextap.example/b/northside");
    expect(meta(html, "og:image")).toBe("https://demo.nextap.example/profile-assets/site/assets/morning-bun-cover-share.jpg");
    expect(meta(html, "og:image:type")).toBe("image/jpeg");
    expect(meta(html, "og:image:width")).toBe("1200");
    expect(meta(html, "og:image:height")).toBe("630");
    expect(meta(html, "og:image:alt")).toBe("Northside Coffee");
    expect(meta(html, "twitter:card")).toBe("summary_large_image");
    expect(head(html)).toContain('<link rel="canonical" href="https://demo.nextap.example/b/northside">');
    expect(head(html)).not.toMatch(/content="data:/);
  });

  it("escapes owner values and falls back to the logo and a plain line", () => {
    const model: BusinessProfileViewModel = {
      ...northsideDemoProfile,
      businessName: `Tom & "Jerry's" <Cafe>`,
      about: { body: "" },
      cover: { src: "", alt: "" },
      logo: { src: "/media/logo.webp", mediaAssetId: "pub-logo", mediaContentType: "image/webp", mediaLargeAssetId: "pub-logo-view", mediaLargeContentType: "image/webp", alt: "<logo>" },
      mediaBasePath: "/media",
    };
    const html = renderSitePage(model, { pageUrl: "https://nextap.example/b/tom" });
    expect(head(html)).toContain('<meta property="og:title" content="Tom &amp; &quot;Jerry&#39;s&quot; &lt;Cafe&gt;">');
    expect(meta(html, "og:description")).toBe("Menu, offers and orders at Tom &amp; &quot;Jerry&#39;s&quot; &lt;Cafe&gt;");
    expect(meta(html, "og:image")).toBe("https://nextap.example/media/pub-logo-view.webp");
    expect(meta(html, "og:image:width")).toBe("480");
    expect(meta(html, "og:image:alt")).toBe("&lt;logo&gt;");
    expect(meta(html, "twitter:card")).toBe("summary");
    expect(head(html)).not.toMatch(/<Cafe>|"Jerry/);
  });

  it("shares the demo logo's JPEG twin when the page has no cover, ahead of an uploaded AVIF cover", () => {
    const noCover = renderSitePage({ ...northsideDemoProfile, cover: { src: "", alt: "" } }, { pageUrl: "https://demo.nextap.example/b/northside" });
    expect(meta(noCover, "og:image")).toBe("https://demo.nextap.example/profile-assets/site/assets/logo-photo-share.jpg");
    expect(meta(noCover, "og:image:type")).toBe("image/jpeg");
    expect(meta(noCover, "og:image:width")).toBe("600");
    expect(meta(noCover, "og:image:height")).toBe("600");
    expect(meta(noCover, "twitter:card")).toBe("summary");
    const uploadedCover = renderSitePage({ ...northsideDemoProfile, cover: { src: "/media/c.avif", mediaAssetId: "pub-cover", mediaContentType: "image/avif", alt: "" }, mediaBasePath: "/media" }, { pageUrl: "https://demo.nextap.example/b/northside" });
    expect(meta(uploadedCover, "og:image")).toBe("https://demo.nextap.example/profile-assets/site/assets/logo-photo-share.jpg");
  });

  it("shares an uploaded cover's JPEG share copy at 1200x630, ahead of the demo logo's twin", () => {
    const model: BusinessProfileViewModel = {
      ...northsideDemoProfile,
      cover: { src: "/media/c.avif", mediaAssetId: "pub-cover", mediaContentType: "image/avif", mediaShareAssetId: "pub-cover-share", alt: "" },
      mediaBasePath: "/media",
    };
    const html = renderSitePage(model, { pageUrl: "https://nextap.example/b/x" });
    expect(meta(html, "og:image")).toBe("https://nextap.example/media/pub-cover-share.jpg");
    expect(meta(html, "og:image:type")).toBe("image/jpeg");
    expect(meta(html, "og:image:width")).toBe("1200");
    expect(meta(html, "og:image:height")).toBe("630");
    expect(meta(html, "twitter:card")).toBe("summary_large_image");
    expect(meta(html, "twitter:image")).toBe("https://nextap.example/media/pub-cover-share.jpg");
  });

  it("shares an uploaded logo's JPEG share copy at 600x600 when the cover has none, ahead of the cover's AVIF file", () => {
    const model: BusinessProfileViewModel = {
      ...northsideDemoProfile,
      cover: { src: "/media/c.avif", mediaAssetId: "pub-cover", mediaContentType: "image/avif", alt: "" },
      logo: { src: "/media/l.avif", mediaAssetId: "pub-logo", mediaContentType: "image/avif", mediaLargeAssetId: "pub-logo-view", mediaLargeContentType: "image/avif", mediaShareAssetId: "pub-logo-share", alt: "Logo" },
      mediaBasePath: "/media",
    };
    const html = renderSitePage(model, { pageUrl: "https://nextap.example/b/x" });
    expect(meta(html, "og:image")).toBe("https://nextap.example/media/pub-logo-share.jpg");
    expect(meta(html, "og:image:type")).toBe("image/jpeg");
    expect(meta(html, "og:image:width")).toBe("600");
    expect(meta(html, "og:image:height")).toBe("600");
    expect(meta(html, "og:image:alt")).toBe("Logo");
    expect(meta(html, "twitter:card")).toBe("summary");
  });

  it("ignores a share id on an image that is not an uploaded file", () => {
    const html = renderSitePage({ ...northsideDemoProfile, cover: { ...northsideDemoProfile.cover, mediaShareAssetId: "stray" } }, { pageUrl: "https://demo.nextap.example/b/northside" });
    expect(meta(html, "og:image")).toBe("https://demo.nextap.example/profile-assets/site/assets/morning-bun-cover-share.jpg");
  });

  it("falls back to the uploaded AVIF cover with its slot size when no JPEG exists", () => {
    const model: BusinessProfileViewModel = {
      ...northsideDemoProfile,
      cover: { src: "/media/c.avif", mediaAssetId: "pub-cover", mediaContentType: "image/avif", alt: "" },
      logo: { src: "", alt: "" },
      mediaBasePath: "/media",
    };
    const html = renderSitePage(model, { pageUrl: "https://nextap.example/b/x" });
    expect(meta(html, "og:image")).toBe("https://nextap.example/media/pub-cover.avif");
    expect(meta(html, "og:image:type")).toBe("image/avif");
    expect(meta(html, "og:image:width")).toBe("780");
    expect(meta(html, "twitter:card")).toBe("summary_large_image");
  });

  it("writes only the text tags without an https page address, and none in the owner editor", () => {
    for (const pageUrl of [undefined, null, "http://nextap.example/b/x", "/b/x", "javascript:alert(1)"]) {
      const tags = siteShareMetaTags(northsideDemoProfile, pageUrl).join("\n");
      expect(tags).toContain('property="og:title"');
      expect(tags).not.toMatch(/og:url|og:image|twitter:image|canonical/);
    }
    expect(head(renderSitePage(northsideDemoProfile, { editor: true, pageUrl: "https://nextap.example/b/x" }))).not.toContain("og:");
  });

  it("cuts a long About text at a word, near 160 characters", () => {
    const description = shareDescription({ ...northsideDemoProfile, about: { body: "word ".repeat(80) } });
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description.endsWith("word…")).toBe(true);
  });
});
