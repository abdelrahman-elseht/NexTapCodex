// Blurred photo previews on the customer page: the renderer paints one under a gallery card, a gallery window extra and a
// services card and the cover only when the photo has a valid preview (never under the logo or location photos; the cover
// since 2026-12-19, owner: on a slow line it can arrive after the intro's panels open), and the catalog
// data carries one preview per media id for the scripts (SiteData.previews).
import { describe, expect, it } from "vitest";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { renderSiteProfileBody } from "../../workers/phase1-foundation/src/profile-ui/site/site-body-profile";
import { demoPhotoPreviews } from "../../workers/phase1-foundation/src/profile-ui/site/demo-photo-previews";
import { siteCatalogData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";
import { siteDataFixture } from "../../workers/phase1-foundation/src/profile-ui/site/site-data-fixture";
import { previewBackground, previewFrame } from "../../workers/phase1-foundation/src/profile-ui/site/photo-preview-svg";
import { transformCatalogMedia, transformProfileMedia, type PublicationMediaRow } from "../../workers/phase1-foundation/src/domain/publication-media";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";

const withoutPreviews = (): BusinessProfileViewModel => ({
  ...northsideDemoProfile,
  services: northsideDemoProfile.services.map((service) => ({ ...service, image: { src: service.image.src, alt: service.image.alt } })),
  gallery: northsideDemoProfile.gallery.map((card) => ({ src: card.src, alt: card.alt, extras: (card.extras ?? []).map((extra) => ({ src: extra.src, alt: extra.alt })) })),
});
const imgTags = (html: string, className: string) => [...html.matchAll(/<img\b[^>]*>/g)].map((match) => match[0]).filter((tag) => new RegExp(`class="${className}[ "]`).test(tag));

describe("blurred photo previews in the page markup", () => {
  it("paints the preview under every gallery card, gallery extra and services card of the demo", () => {
    const html = renderSiteProfileBody(northsideDemoProfile);
    const cards = imgTags(html, "product-photo");
    const extras = imgTags(html, "gallery-extra");
    const services = imgTags(html, "flip-img");
    expect([cards.length, extras.length, services.length]).toEqual([3, 14, 3]);
    for (const tag of [...cards, ...extras, ...services]) {
      expect(tag).toMatch(/class="[a-z-]+ pv"/);
      expect(tag).toMatch(/style="background-image:url\('data:image\/svg\+xml;charset=utf-8,%3Csvg[^"<>]*'\)"/);
      expect(tag).toContain("feGaussianBlur");
    }
    expect(cards[0]).toContain(demoPhotoPreviews["the-bar-gallery"]!.replace(/%/g, "%25"));
  });

  it("paints the cover's preview when it has one, and none under the logo or the locations, whatever they carry", () => {
    const preview = demoPhotoPreviews["the-bar-gallery"]!;
    const html = renderSiteProfileBody({ ...northsideDemoProfile, cover: { ...northsideDemoProfile.cover, preview }, logo: { ...northsideDemoProfile.logo, preview },
      branches: northsideDemoProfile.branches.map((branch) => ({ ...branch, image: { src: branch.image?.src ?? "", alt: "", preview } })) });
    const withStyle = [...html.matchAll(/<img\b[^>]*background-image[^>]*>/g)].map((match) => match[0]);
    expect(withStyle).toHaveLength(3 + 14 + 3 + 1);
    expect(withStyle.every((tag) => /class="(product-photo |gallery-extra |flip-img )?pv"/.test(tag))).toBe(true);
    expect(html).toMatch(/<div class="site-hero-cover">(<picture>.*?)?<img class="pv" src="[^"]*morning-bun-cover\.avif" style="background-image:url\('data:image\/svg\+xml/);
  });

  it("emits nothing for photos without a preview or with an invalid one", () => {
    expect(renderSiteProfileBody(withoutPreviews())).not.toMatch(/background-image|class="[^"]*\bpv\b/);
    const forged = withoutPreviews();
    forged.gallery[0] = { ...forged.gallery[0]!, preview: 'data:image/webp;base64,AAAA")} body{display:none' };
    forged.services[0] = { ...forged.services[0]!, image: { ...forged.services[0]!.image, preview: "https://example.test/x.webp" } };
    expect(renderSiteProfileBody(forged)).not.toMatch(/background-image|class="[^"]*\bpv\b/);
  });
});

describe("blurred previews in the catalog data", () => {
  it("carries one preview per media id, only for products that have one", () => {
    const preview = demoPhotoPreviews["latte-art-card"]!;
    const product = (id: string, imageAssetId: string | null, imagePreview?: string) => ({ id, productCode: id, title: { en: id }, priceMinor: 100, imageAssetId, categoryIds: ["c"],
      statusLabels: {}, position: 0, options: [], ...(imagePreview ? { imagePreview } : {}) });
    const data = siteCatalogData({ pageId: "p", revision: 1, categories: [{ id: "c", title: { en: "C" }, position: 0 }],
      products: [product("a", "m1", preview), product("b", "m1", preview), product("c", "m2"), product("d", null, preview)] }, undefined);
    expect(data.previews).toEqual({ m1: preview });
    expect(data.previewFrame).toEqual(previewFrame());
    expect(data.catalog.products.every((item) => !("imagePreview" in item))).toBe(true);
    const none = siteCatalogData({ pageId: "p", revision: 1, categories: [], products: [product("c", "m2")] }, undefined);
    expect(none.previews).toBeUndefined();
    expect(none.previewFrame).toBeUndefined();
  });

  it("leaves out a stored preview that is not a valid data URI (catalog.js writes it into a CSS url() unescaped)", () => {
    const product = { id: "a", productCode: "a", title: { en: "a" }, priceMinor: 100, imageAssetId: "m1", categoryIds: ["c"], statusLabels: {}, position: 0, options: [],
      imagePreview: "data:image/webp;base64,AAAA')}x{background:url(evil" };
    expect(siteCatalogData({ pageId: "p", revision: 1, categories: [], products: [product] }, undefined).previews).toBeUndefined();
  });

  it("splits the gallery's look around a preview, so catalog.js paints the same CSS value", () => {
    for (const preview of Object.values(demoPhotoPreviews)) expect(previewFrame().join(preview)).toBe(previewBackground(preview));
  });

  it("gives the demo fixture previews for its card and offer photos", () => {
    expect(Object.keys(siteDataFixture.previews ?? {}).sort()).toEqual(Object.keys(siteDataFixture.media).filter((id) => demoPhotoPreviews[siteDataFixture.media[id]!.replace(/^.*\//, "").replace(/\.avif$/, "")]).sort());
    expect(siteDataFixture.previews?.["latte-art"]).toBe(demoPhotoPreviews["latte-art-card"]);
    expect(siteDataFixture.previewFrame).toEqual(previewFrame());
  });
});

describe("blurred previews through publication", () => {
  const row = (id: string, preview: string | null) => ({ id, business_id: "b", page_id: "p", object_key: id, content_type: "image/avif", byte_length: 1, sha256: "s", width: 1, height: 1,
    companionAssetId: null, publicId: `pub_${id}`, preview }) as unknown as PublicationMediaRow;

  it("puts the stored preview on the published photo and on the published product, and none when the photo has none", () => {
    const preview = demoPhotoPreviews["the-bar-gallery"]!;
    const assets = new Map([["g1", row("g1", preview)], ["g2", row("g2", null)]]);
    const profile = transformProfileMedia({ ...northsideDemoProfile, gallery: [{ src: "", alt: "a", mediaAssetId: "g1" }, { src: "", alt: "b", mediaAssetId: "g2" }], services: [], cover: { src: "", alt: "" }, logo: { src: "", alt: "" } }, assets);
    expect(profile.gallery[0]).toMatchObject({ mediaAssetId: "pub_g1", preview });
    expect(profile.gallery[1]).not.toHaveProperty("preview");
    const catalog = transformCatalogMedia({ pageId: "p", revision: 1, categories: [], products: [
      { id: "x", productCode: "x", title: { en: "x" }, options: [], position: 0, statusLabels: {}, imageAssetId: "g1", categoryIds: [] },
      { id: "y", productCode: "y", title: { en: "y" }, options: [], position: 1, statusLabels: {}, imageAssetId: "g2", categoryIds: [] }] } as never, assets);
    expect(catalog.products[0]).toMatchObject({ imageAssetId: "pub_g1", imagePreview: preview });
    expect(catalog.products[1]).not.toHaveProperty("imagePreview");
  });
});
