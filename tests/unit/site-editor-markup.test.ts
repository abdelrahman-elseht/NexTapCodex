// Covers the owner preview markup of the prototype page: editor markers, "+ Add" cards, samples for empty sections, and that the public page has none.
import { describe, expect, it } from "vitest";
import { renderSitePage, siteDataForProfile } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { renderSiteBands } from "../../workers/phase1-foundation/src/profile-ui/site/site-profile-bands";
import { withEditorSamples } from "../../workers/phase1-foundation/src/profile-ui/site/site-editor-samples";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { publicMarks } from "../../workers/phase1-foundation/src/profile-ui/site/site-editor-marks";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";
import { readFileSync } from "node:fs";
import { SITE_COPY_AR } from "../../workers/phase1-foundation/src/profile-ui/site/site-copy";
import { runInNewContext } from "node:vm";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { update: _update, wifi: _wifi, ...withoutOptional } = northsideDemoProfile;
const emptyBusiness: BusinessProfileViewModel = {
  ...withoutOptional,
  services: [],
  testimonials: [],
  gallery: [],
  socialLinks: [],
  branches: [],
  faqs: [],
  payments: [],
  openingHours: [],
  about: { body: "" },
  contact: { phone: "", whatsapp: "" },
  hiddenSections: [],
};

describe("owner preview markup", () => {
  it("marks each profile section and item with the ids the owner app expects", () => {
    const html = renderSitePage(northsideDemoProfile, { editor: true });
    for (const id of ["profile-hero", "add-contact", "contact-actions", "services", "top-picks", "reviews", "about", "gallery", "social-links", "opening-hours", "branches", "faq", "payment-options", "profile-footer", "wifi", "order-modes", "order-charges"]) {
      expect(html, id).toContain(`data-edit-section="${id}"`);
    }
    expect(html).toContain('data-edit-item="0"');
    expect(html).toContain('data-edit-item="1"');
    expect(html).toContain('data-editor-action="add"');
  });

  it("keeps the public page free of editor markers and scripts", () => {
    const html = renderSitePage(northsideDemoProfile);
    expect(html).not.toContain("data-edit-");
    expect(html).not.toContain("nextap-editor");
    expect(html).not.toContain("editor-marks.js");
    expect(html).not.toContain("editor-bridge");
  });

  it("renders one file per owner photo, and the logo window's larger file only when the logo has one", () => {
    const owned = {
      ...northsideDemoProfile,
      mediaBasePath: "/media",
      logo: { src: "", alt: "", mediaAssetId: "logo-1", mediaLargeAssetId: "logo-view-1", mediaContentType: "image/avif" as const, mediaLargeContentType: "image/avif" as const },
      cover: { src: "", alt: "", mediaAssetId: "cover-1", mediaContentType: "image/avif" as const },
      gallery: [{ src: "", alt: "Owned", mediaAssetId: "gallery-1", mediaContentType: "image/avif" as const }],
    };
    const html = renderSitePage(owned);
    expect(html).not.toContain("srcset=");
    expect(html).toContain('src="/media/cover-1.avif"');
    expect(html).toContain('<img class="logo-view-large" data-md-src="/media/logo-view-1.avif"');
    // An older logo without a larger file shows its own file in the window.
    const older = renderSitePage({ ...owned, logo: { src: "", alt: "", mediaAssetId: "old-logo", mediaContentType: "image/avif" } });
    expect(older).toContain('<img class="logo-view-large" data-md-src="/media/old-logo.avif"');
    // The editor preview keeps the logo a plain photo, with no window.
    const editor = renderSitePage(owned, { editor: true });
    expect(editor).not.toContain('id="logo-view"');
    expect(editor).not.toContain("site-hero-logo-btn");
  });

  it("shows sample content for empty sections, flagged as samples", () => {
    const { model, sections } = withEditorSamples(emptyBusiness);
    expect(sections).toContain("services");
    expect(sections).toContain("wifi");
    expect(model.services.length).toBeGreaterThan(0);
    const html = renderSiteBands(model, { on: true, samples: sections, hidden: new Set() });
    expect(html).toContain('data-edit-section="services" data-edit-movable="true" data-edit-sample="true"');
  });

  it("does not sample sections that have content", () => {
    const { sections } = withEditorSamples(northsideDemoProfile);
    expect(sections.has("services")).toBe(false);
  });

  it("does not mark partly completed hero or vCard contact sections as examples", () => {
    const profile = {
      ...northsideDemoProfile,
      logo: { src: "", mediaAssetId: "owner-logo", alt: "Owner logo" },
      cover: { src: "", alt: "" },
      location: "",
      openStatus: "",
      rating: "",
      contact: { phone: "", whatsapp: "", vcard: "/owner-contact.vcf" },
    };
    const { sections, model } = withEditorSamples(profile);
    expect(sections.has("profile-hero")).toBe(false);
    expect(sections.has("add-contact")).toBe(false);
    expect(model.contact.vcard).toBe("/owner-contact.vcf");
  });

  it("keeps hidden sections in the editor, dimmed, and out of the public page", () => {
    const model = { ...northsideDemoProfile, hiddenSections: ["gallery"] };
    expect(renderSiteBands(model, publicMarks)).not.toContain('data-edit-section="gallery"');
    expect(renderSiteBands(model, { on: true, samples: new Set(), hidden: new Set() })).toContain('data-edit-hidden="true"');
  });

  it("draws the page to move and hide parts as guests see it, naming what is left empty", () => {
    const profile = { ...emptyBusiness, about: { body: "Hello" }, services: northsideDemoProfile.services, hiddenSections: ["about"], catalogEnabled: true };
    const html = renderSitePage(profile, { editor: true, asGuests: true, catalog: null });
    expect(html).not.toContain("nextap-editor-add-card");
    expect(html).not.toContain("data-edit-sample=");
    expect(html).not.toContain("data-edit-sample-catalog");
    expect(html).toContain('data-edit-section="services" data-edit-movable="true"');
    expect(html).not.toContain('data-edit-section="faq"');
    // A hidden part stays on the owner's page, marked, so it can be shown again.
    expect(html).toContain('data-edit-section="about" data-edit-movable="true" data-edit-hidden="true"');
    expect(html).toContain('data-edit-real="true"');
    for (const name of ["faq", "catalog-products"]) expect(html).toMatch(new RegExp(`data-edit-samples="[^"]*\\b${name}\\b`));
  });

  it("adds an add card at the end of each list and the catalog flags for sample catalogs", () => {
    const html = renderSitePage(northsideDemoProfile, { editor: true });
    expect(html).toContain('class="nextap-editor-add-card');
    const sampleCatalog = renderSitePage({ ...northsideDemoProfile, catalogEnabled: true }, { editor: true, catalog: null });
    expect(sampleCatalog).toContain('data-edit-sample-catalog="true"');
  });

  it("keeps empty categories and uncategorised products editable only in the owner preview", () => {
    const data = {
      language: "en", currency: "EGP", catalog: {
        categories: [{ id: "empty", title: { en: "Empty" }, position: 0 }, { id: "used", title: { en: "Used" }, position: 1 }],
        products: [{ id: "loose", productCode: "L", title: { en: "Loose product" }, options: [], position: 0, imageAssetId: null, categoryIds: [], priceMinor: 1000 },
          { id: "member", productCode: "M", title: { en: "Member product" }, options: [], position: 1, imageAssetId: null, categoryIds: ["used"], priceMinor: 1000 }],
      }, liveOffers: null, media: {}, presentation: {}, settings: { orderModes: [], charges: null, whatsapp: "", business: { name: "", area: "" } },
    };
    const source = readFileSync("workers/phase1-foundation/public/profile-assets/site/catalog-data.js", "utf8");
    for (const editor of [false, true]) {
      const sandbox = { document: { documentElement: { dataset: { nextapEditor: String(editor) } }, getElementById: () => null } };
      runInNewContext(source, sandbox);
      const catalogData = (sandbox as typeof sandbox & { SiteCatalogData: { map: (input: unknown, now: number) => { SECTIONS: Array<{ id: string; title: string }>; PRODUCTS: Array<{ id: string }> } } }).SiteCatalogData;
      const mapped = catalogData.map(data, Date.now());
      expect(mapped.SECTIONS.map((section: { id: string }) => section.id)).toEqual(editor ? ["empty", "used", "__uncategorised__"] : ["used"]);
      // the owner learns from the heading that these items are not on the customer page
      if (editor) expect(mapped.SECTIONS.at(-1)?.title).toBe("Uncategorised (hidden from customers)");
      expect(SITE_COPY_AR["Uncategorised (hidden from customers)"]).toBe("غير مصنفة (مخفية عن العملاء)");
      expect(mapped.PRODUCTS.some((product: { id: string }) => product.id === "loose")).toBe(editor);
    }
    expect(renderSitePage(northsideDemoProfile, { editor: true })).toContain('data-nextap-editor="true"');
    expect(renderSitePage(northsideDemoProfile)).not.toContain('data-nextap-editor="true"');
  });

  it("embeds draft catalog photo URLs for the owner preview", () => {
    const catalog = { pageId: "p", revision: 1, categories: [], products: [] };
    const media = { "asset-1": "/owner/preview/media/asset-1.webp" };
    expect(siteDataForProfile({ ...northsideDemoProfile, catalogMedia: media }, catalog).media).toEqual(media);
    expect(siteDataForProfile(northsideDemoProfile, catalog).media).toEqual({});
  });

  it("embeds the public slug only when the publisher supplies a branch slug", () => {
    expect(siteDataForProfile(northsideDemoProfile).publicPageSlug).toBeNull();
    const html = renderSitePage(northsideDemoProfile, { publicPageSlug: "branch-one" });
    expect(html).toContain('"publicPageSlug":"branch-one"');
    expect(renderSitePage(northsideDemoProfile, { editor: true })).toContain('"publicPageSlug":null');
  });
});
