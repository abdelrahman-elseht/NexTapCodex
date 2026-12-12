// Covers the customer page's head preloads (site-reveal-preloads.ts): the catalog file list matches the lazy loader's, the first
// offer photo pick, and which pages carry the links (public with a catalog yes; owner editor and catalog-off pages no).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { CATALOG_GROUP_FILES, firstOfferPhoto } from "../../workers/phase1-foundation/src/profile-ui/site/site-reveal-preloads";
import { siteDataFixture } from "../../workers/phase1-foundation/src/profile-ui/site/site-data-fixture";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import type { SiteData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";

const data = siteDataFixture as unknown as SiteData;
const NOW = Date.parse("2026-12-08T18:35:00Z");
const bundle = (overrides: Record<string, unknown>) => ({ ...data.liveOffers!.offers[0], ...overrides });
const withOffers = (offers: unknown[]): SiteData => ({ ...data, liveOffers: { products: {}, offers } } as unknown as SiteData);
const lazyLoader = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/lazy-loader.js", import.meta.url), "utf8");

describe("reveal preloads", () => {
  it("lists the catalog group's files in the lazy loader's order", () => {
    const group = /catalog:\s*\{\s*css:\s*true,\s*scripts:\s*\[([^\]]*)\]/.exec(lazyLoader)?.[1] ?? "";
    const scripts = [...group.matchAll(/'([^']+)'/g)].map((match) => `${match[1]}.js`);
    expect([...CATALOG_GROUP_FILES]).toEqual(["site-overlay.css", ...scripts]);
  });

  it("picks the first live bundle's photo, skips ended bundles, and returns null with none", () => {
    expect(firstOfferPhoto(data, NOW)).toBe(data.media["iced-caramel-offer"] ?? "/media/iced-caramel-offer.avif");
    const ended = bundle({ endsAtUtc: "2026-01-01T00:00:00Z" });
    const live = bundle({ imageAssetId: "croissant-offer" });
    expect(firstOfferPhoto(withOffers([ended, live]), NOW)).toBe(data.media["croissant-offer"] ?? "/media/croissant-offer.avif");
    expect(firstOfferPhoto(withOffers([ended]), NOW)).toBeNull();
    expect(firstOfferPhoto(withOffers([]), NOW)).toBeNull();
  });

  it("puts the first-screen photos, catalog files and offer photo in the head of a public page, and nowhere else", () => {
    const head = (html: string) => html.slice(0, html.indexOf("</head>"));
    const page = head(renderSitePage(northsideDemoProfile, { siteData: data }));
    for (const href of ["/profile-assets/site/fonts/fonts.css", "/profile-assets/site/site.css", "/profile-assets/site/assets/morning-bun-cover.avif", "/profile-assets/site/assets/logo-photo.avif",
      "/profile-assets/site/assets/icon-whatsapp.svg", "/profile-assets/site/assets/icon-google.svg", "/profile-assets/site/assets/espresso-bar-service.avif", "/profile-assets/site/assets/catering-service.avif",
      "/profile-assets/site/catalog.js", "/profile-assets/site/site-overlay.css"]) {
      expect(page, href).toContain(`<link rel="preload" href="${href}"`);
    }
    expect(page).toMatch(/<link rel="preload" href="[^"]*iced-caramel-offer\.avif" as="image"/);
    expect(head(renderSitePage(northsideDemoProfile, { editor: true }))).not.toContain("site-overlay.css");
    expect(head(renderSitePage(northsideDemoProfile, { editor: true }))).not.toMatch(/rel="preload"[^>]*(?:logo-photo|catalog\.js|-offer\.avif)/);
    const off = head(renderSitePage({ ...northsideDemoProfile, catalogEnabled: false }, { siteData: data }));
    expect(off).not.toMatch(/rel="preload"[^>]*(?:site-overlay\.css|catalog\.js|-offer\.avif)/);
    expect(off).toContain("morning-bun-cover.avif");
  });
});

describe("reveal preloads on a published page", () => {
  it("renames the script, style and font links to the hashed files and leaves photo links alone", async () => {
    const { fingerprintSitePage } = await import("../../workers/phase1-foundation/src/domain/publication-site-assets");
    const html = renderSitePage(northsideDemoProfile, { siteData: data });
    const published = await fingerprintSitePage(html, async (path) => new TextEncoder().encode(`file ${path}`));
    const head = published.html.slice(0, published.html.indexOf("</head>"));
    expect(head).toMatch(/<link rel="preload" href="\/profile-assets\/site\/catalog\.[a-f0-9]{16}\.js" as="script"/);
    expect(head).toMatch(/<link rel="preload" href="\/profile-assets\/site\/site-overlay\.[a-f0-9]{16}\.css" as="style"/);
    expect(head).toMatch(/<link rel="preload" href="\/profile-assets\/site\/assets\/icon-whatsapp\.[a-f0-9]{16}\.svg" as="image"/);
    expect(head).toContain('<link rel="preload" href="/profile-assets/site/assets/morning-bun-cover.avif" as="image"');
    expect(head).not.toMatch(/href="\/profile-assets\/site\/catalog\.js"/);
  });
});
