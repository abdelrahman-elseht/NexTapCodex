// Guest photos are AVIF with a WebP twin at the same address with .webp (owner decision 2026-12-18): publication marks a
// twinned file (mediaWebp), the page markup offers it in <picture> (AVIF <source>, WebP img), photos published before twins
// keep their exact markup, preloads name the AVIF type, and the scripts' photos (SitePhoto in services.js, catalog-data.js)
// take the twin only on a phone that cannot show AVIF. Excludes storage and publication copies
// (tests/integration/phase1-photo-webp-twins.test.ts) and the real browser's choice (customer-view checks).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { renderSiteProfileBody } from "../../workers/phase1-foundation/src/profile-ui/site/site-body-profile";
import { siteFirstScreenPreloads, siteRevealPreloads } from "../../workers/phase1-foundation/src/profile-ui/site/site-reveal-preloads";
import { siteDataFixture } from "../../workers/phase1-foundation/src/profile-ui/site/site-data-fixture";
import { transformProfileMedia, withWebpTwins, type PublicationMediaRow } from "../../workers/phase1-foundation/src/domain/publication-media";
import type { BusinessProfileViewModel, ProfileImage } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";
import type { SiteData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";

const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const published = (id: string, webp: boolean, alt = ""): ProfileImage => ({ src: "", alt, mediaAssetId: id, mediaContentType: "image/avif", ...(webp ? { mediaWebp: 1 as const } : {}) });

/** The demo profile with every cover, logo, service and gallery photo a published file (with or without its twin). */
function publishedProfile(webp: boolean): BusinessProfileViewModel {
  return {
    ...northsideDemoProfile, mediaBasePath: "/media",
    cover: published("cover-id", webp), logo: { ...published("logo-id", webp, "Logo"), mediaLargeAssetId: "logo-view-id", mediaLargeContentType: "image/avif" },
    services: northsideDemoProfile.services.map((service, index) => ({ ...service, image: published(`service-${index}`, webp) })),
    gallery: northsideDemoProfile.gallery.map((card, index) => ({ ...published(`gallery-${index}`, webp), extras: [published(`extra-${index}`, webp)] })),
  };
}

describe("publication marks AVIF files that have a WebP twin", () => {
  const row = (id: string, contentType: PublicationMediaRow["content_type"], extra: Partial<PublicationMediaRow> = {}): PublicationMediaRow => ({
    id, business_id: "b", page_id: "p", object_key: `private/b/p/${id}.x`, byte_length: 10, sha256: "a".repeat(64), content_type: contentType,
    width: 1, height: 1, publicId: `media_${id}`, ...extra });

  it("adds each AVIF file's first twin, served under the AVIF's public id, and leaves files without one alone", async () => {
    const rows = [row("photo", "image/avif"), row("old", "image/avif"), row("webp-only", "image/webp")];
    const db = { prepare: () => ({ bind: (ids: string) => ({ all: async () => {
      expect(JSON.parse(ids)).toEqual(["photo", "old"]);
      return { results: [
        { ...row("twin-1", "image/webp"), sourceId: "photo" },
        { ...row("twin-2", "image/webp"), sourceId: "photo" },
      ] };
    } }) }) } as never;
    const all = await withWebpTwins(db, "b", rows);
    expect(all.map((asset) => [asset.id, asset.webpTwin ?? null, asset.twinOf ?? null])).toEqual([
      ["photo", true, null], ["old", null, null], ["webp-only", null, null], ["twin-1", null, "media_photo"],
    ]);
    expect(all[3]!.publicId).toBe(`media_twin-1_${"a".repeat(64)}`);
  });

  it("sets mediaWebp on a twinned photo and mediaLargeWebp on a twinned larger file, nothing on older ones", () => {
    const assets = new Map<string, PublicationMediaRow>([
      ["logo", row("logo", "image/avif", { webpTwin: true, companionAssetId: "view" })],
      ["view", row("view", "image/avif", { webpTwin: true })],
      ["cover", row("cover", "image/avif")],
    ]);
    const profile = transformProfileMedia({ ...northsideDemoProfile, logo: { src: "", alt: "", mediaAssetId: "logo" }, cover: { src: "", alt: "", mediaAssetId: "cover" } }, assets);
    expect(profile.logo).toMatchObject({ mediaAssetId: "media_logo", mediaWebp: 1, mediaLargeAssetId: "media_view", mediaLargeWebp: 1 });
    expect(profile.cover).not.toHaveProperty("mediaWebp");
  });
});

describe("the page markup of a twinned photo", () => {
  it("wraps each twinned page photo in <picture>: the AVIF as a typed source, the WebP as the img's src", () => {
    const html = renderSiteProfileBody(publishedProfile(true));
    for (const id of ["cover-id", "logo-id", "service-0", "gallery-0"]) {
      expect(html).toMatch(new RegExp(`<picture(?: class="logo-view-pic")?><source type="image/avif" srcset="/media/${id}\\.avif"><img [^>]*src="/media/${id}\\.webp"`));
    }
    // the hero logo and the logo window's small logo; the window's picture keeps a box (site.css .logo-view-pic)
    expect(html.match(/srcset="\/media\/logo-id\.avif"/g)).toHaveLength(2);
    expect(html).toContain('<picture class="logo-view-pic"><source type="image/avif" srcset="/media/logo-id.avif"><img class="logo-view-small" src="/media/logo-id.webp"');
    // no img loads a twinned photo's AVIF directly, so a phone downloads one of the two files, never both
    expect(html).not.toMatch(/<img [^>]*src="\/media\/(cover-id|logo-id|service-\d|gallery-\d)\.avif"/);
  });

  it("keeps gallery extras plain AVIF imgs in their inert template (services.js gives them the twin before they load)", () => {
    const html = renderSiteProfileBody(publishedProfile(true));
    expect(html).toMatch(/<template><img class="gallery-extra" src="\/media\/extra-0\.avif"/);
    expect(html).not.toContain("/media/extra-0.webp");
  });

  it("renders photos published before twins exactly as before: plain imgs, no picture and no .webp", () => {
    const html = renderSiteProfileBody(publishedProfile(false));
    expect(html).not.toContain("<picture");
    expect(html).not.toContain(".webp");
    expect(html).toContain('<div class="site-hero-cover"><img src="/media/cover-id.avif" alt="">');
    expect(html).toContain('<img class="logo-view-small" src="/media/logo-id.avif" alt="">');
  });

  it("types the preload of an AVIF photo, so a phone that cannot show AVIF skips it", () => {
    expect(siteFirstScreenPreloads(publishedProfile(true)).slice(0, 2)).toEqual([
      '<link rel="preload" href="/media/cover-id.avif" as="image" type="image/avif" fetchpriority="high">',
      '<link rel="preload" href="/media/logo-id.avif" as="image" type="image/avif" fetchpriority="high">',
    ]);
    const offer = [...(siteDataFixture.catalog.offers ?? []), ...(siteDataFixture.liveOffers?.offers ?? [])].find((bundle) => Date.parse(bundle.endsAtUtc) > Date.now());
    expect(offer).toBeDefined();
    const offerLink = (url: string) => siteRevealPreloads({ ...siteDataFixture, media: { offer: url }, liveOffers: null,
      catalog: { ...siteDataFixture.catalog, offers: [{ ...offer!, imageAssetId: "offer" }] } }).at(-1);
    expect(offerLink("/media/offer.avif")).toBe('<link rel="preload" href="/media/offer.avif" as="image" type="image/avif" fetchpriority="high">');
    expect(offerLink("/media/offer.webp")).toBe('<link rel="preload" href="/media/offer.webp" as="image" fetchpriority="high">');
  });
});

/** services.js's SitePhoto with stand-in elements: the probe's img and, when given, a page photo's img in <picture>; a
 *  gallery extra in its template and the larger logo (data-md-src) the script may hand the twin to. */
function sitePhoto(probe: { currentSrc: string }, pageImg?: { currentSrc: string; src: string }) {
  const source = readFileSync(new URL("services.js", site), "utf8");
  const extra = { src: "/media/extra.avif", getAttribute: () => extra.src, setAttribute: (_: string, value: string) => { extra.src = value; } };
  const logo = { dataset: { mdSrc: "/media/logo-view.avif" } };
  const posted: unknown[] = [];   // what the page tells the service worker (sw.js "photos-webp")
  const probeImg = { ...probe, src: "data:,b" };
  const waits: unknown[] = [];   // a later look while the browser has not chosen yet (setTimeout stand-in, never run)
  const context = createContext({
    queueMicrotask, setTimeout: (...args: unknown[]) => waits.push(args),
    navigator: { serviceWorker: { ready: Promise.resolve({ active: { postMessage: (message: unknown) => posted.push(message) } }) } },
    document: {
      createElement: () => ({ set innerHTML(_: string) {}, lastChild: probeImg }),
      querySelector: (selector: string) => (selector === "picture > img" ? pageImg ?? null : null),
      querySelectorAll: (selector: string) => (selector === ".gallery-card template" ? [{ content: { querySelectorAll: () => [extra] } }] : selector === "img[data-md-src]" ? [logo] : []),
    },
  });
  context.globalThis = context;
  runInContext(source.slice(source.indexOf("(() => {\n  const probe")), context);
  return Object.assign((context as unknown as { SitePhoto: (url: unknown) => unknown }).SitePhoto, { extra, logo, posted, probeImg, waits });
}

describe("SitePhoto: the scripts' photo address", () => {
  it("keeps the AVIF on a phone that shows AVIF, and while the choice is not known yet", async () => {
    for (const probe of [{ currentSrc: "data:,a" }, { currentSrc: "" }]) {
      const pick = sitePhoto(probe);
      expect(pick("/media/x.avif")).toBe("/media/x.avif");
      await new Promise((go) => setTimeout(go, 0));
      expect([pick.extra.src, pick.logo.dataset.mdSrc]).toEqual(["/media/extra.avif", "/media/logo-view.avif"]);
      expect(pick.posted).toEqual([]);   // the service worker keeps saving the AVIF files
      expect(pick.waits.length).toBe(probe.currentSrc ? 0 : 1);   // not known yet: it looks again a moment later
    }
  });

  it("waits for the browser's choice, made just after the script runs, before giving the twins (first visit, Dec 18)", async () => {
    const pick = sitePhoto({ currentSrc: "" });
    pick.probeImg.currentSrc = "data:,b";   // the browser picks the probe's file in a microtask after the script
    await new Promise((go) => setTimeout(go, 0));
    expect([pick.extra.src, pick.logo.dataset.mdSrc]).toEqual(["/media/extra.webp", "/media/logo-view.webp"]);
    expect(pick.posted).toEqual([{ type: "photos-webp" }]);
  });

  it("gives a published AVIF photo's WebP twin on a phone that cannot show AVIF, and leaves every other address", async () => {
    const pick = sitePhoto({ currentSrc: "data:,b" });
    expect(pick("/media/media_x_1.avif")).toBe("/media/media_x_1.webp");
    expect(pick("/media/x.webp")).toBe("/media/x.webp");
    expect(pick("/profile-assets/site/assets/latte-art-card.avif")).toBe("/profile-assets/site/assets/latte-art-card.avif");
    expect(pick("/owner/preview/media/x.avif")).toBe("/owner/preview/media/x.avif");
    expect(pick(undefined)).toBeUndefined();
    // and gives the twin to the gallery extras waiting in their templates and to the larger logo, before they load
    await new Promise((go) => setTimeout(go, 0));
    expect([pick.extra.src, pick.logo.dataset.mdSrc]).toEqual(["/media/extra.webp", "/media/logo-view.webp"]);
    // and tells the service worker to save the twins, not the AVIF files, for offline
    expect(pick.posted).toEqual([{ type: "photos-webp" }]);
  });

  it("follows the browser's choice for a page photo first", () => {
    const avifPage = { currentSrc: "https://x.test/media/c.avif", src: "https://x.test/media/c.webp" };
    expect(sitePhoto({ currentSrc: "data:,b" }, avifPage)("/media/x.avif")).toBe("/media/x.avif");
    const webpPage = { currentSrc: "https://x.test/media/c.webp", src: "https://x.test/media/c.webp" };
    expect(sitePhoto({ currentSrc: "data:,a" }, webpPage)("/media/x.avif")).toBe("/media/x.webp");
  });
});

describe("catalog photos take the twin through SitePhoto", () => {
  it("maps card, window and choice photos through SitePhoto, and leaves them as they are without it", () => {
    const run = (withPick: boolean) => {
      const context = createContext(withPick ? { SitePhoto: (url: string) => (/^\/media\/.*\.avif$/.test(url) ? url.replace(/avif$/, "webp") : url) } : {});
      runInContext(readFileSync(new URL("catalog-data.js", site), "utf8"), context);
      const map = (context as unknown as { SiteCatalogData: { map(data: SiteData, now: number): { PRODUCTS: Array<{ photo: string; windowPhoto?: string }> } } }).SiteCatalogData.map;
      const data: SiteData = { ...siteDataFixture, media: {}, catalog: { ...siteDataFixture.catalog, products: siteDataFixture.catalog.products.map((product, index) => ({
        ...product, imageAssetId: `card-${index}`, imageWindowSrc: `/media/window-${index}.avif` })) } };
      return map(data, Date.parse("2026-12-18T12:00:00Z")).PRODUCTS[0]!;
    };
    expect(run(true)).toMatchObject({ photo: "/media/card-0.webp", windowPhoto: "/media/window-0.webp" });
    expect(run(false)).toMatchObject({ photo: "/media/card-0.avif", windowPhoto: "/media/window-0.avif" });
  });
});
