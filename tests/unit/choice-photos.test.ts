import { describe, expect, it } from "vitest";
import { productImageIds } from "../../workers/phase1-foundation/src/domain/catalog";
import { validateCatalogInputForLanguage } from "../../workers/phase1-foundation/src/domain/catalog-validation";
import { transformCatalogMedia, type PublicationMediaRow } from "../../workers/phase1-foundation/src/domain/publication-media";
import { siteCatalogData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";
import type { CatalogProductInput, PublishedCatalog } from "../../workers/phase1-foundation/src/domain/catalog";
import { optionDraftsFrom, optionsFrom } from "../../apps/owner/screens/live-editor/editors/option-groups-editor";
import { mediaAssetId } from "../../workers/phase1-foundation/src/routes/owner-route-helpers";

const fries = [{ id: "kind", title: { en: "Kind" }, values: [{ label: { en: "Plain" } }, { label: { en: "Cheesy" }, priceMinorDelta: 500, imageAssetId: "cheesy" }] }];
const asset = (id: string, extra: Partial<PublicationMediaRow> = {}) => ({ id, business_id: "b", page_id: "p", object_key: id, content_type: "image/avif", byte_length: 1, sha256: "s", width: 1, height: 1, companionAssetId: null, publicId: `pub_${id}`, ...extra }) as unknown as PublicationMediaRow;

describe("a choice's own photo", () => {
  it("is accepted on a choice and counted among the product's photos", () => {
    const product = { id: "fries", productCode: "fries", title: { en: "Fries" }, options: fries, priceMinor: 3000, visible: true, priceVisible: true, imageAssetId: "plain" } as CatalogProductInput;
    expect(() => validateCatalogInputForLanguage({ products: [product] }, "en")).not.toThrow();
    expect(productImageIds(product)).toEqual(["plain", "cheesy"]);
    const bad = { ...product, options: [{ ...fries[0]!, values: [{ label: { en: "Cheesy" }, imageAssetId: "" }] }] } as CatalogProductInput;
    expect(() => validateCatalogInputForLanguage({ products: [bad] }, "en")).toThrow(expect.objectContaining({ code: "invalid_catalog_options" }));
  });

  it("takes a stored photo id at its real length", () => {
    // An uploaded photo's id carries the business, page and content hashes: about 290 characters with uuid ids.
    const id = `media_original_biz-${"a".repeat(36)}_page-${"b".repeat(36)}_${"c".repeat(64)}-${"d".repeat(64)}`.padEnd(292, "e");
    const product = { id: "fries", productCode: "fries", title: { en: "Fries" }, priceMinor: 3000, visible: true, priceVisible: true, imageAssetId: id,
      options: [{ ...fries[0]!, values: [{ label: { en: "Cheesy" }, imageAssetId: id }] }] } as CatalogProductInput;
    expect(() => validateCatalogInputForLanguage({ products: [product] }, "en")).not.toThrow();
    expect(mediaAssetId.safeParse(id).success).toBe(true);
    expect(mediaAssetId.safeParse("x".repeat(513)).success).toBe(false);
  });

  it("is published under its item-window file's public id, and dropped when it is not published", () => {
    const catalog = { pageId: "p", revision: 1, categories: [], products: [{ id: "fries", productCode: "fries", title: { en: "Fries" }, options: fries, position: 0, statusLabels: {}, imageAssetId: null, categoryIds: [] }] } as unknown as PublishedCatalog;
    const published = transformCatalogMedia(catalog, new Map([["cheesy", asset("cheesy", { companionAssetId: "cheesy-window" } as Partial<PublicationMediaRow>)], ["cheesy-window", asset("cheesy-window", { content_type: "image/webp" })]]));
    expect((published.products[0]!.options[0] as { values: unknown[] }).values[1]).toEqual({ label: { en: "Cheesy" }, priceMinorDelta: 500, imageAssetId: "pub_cheesy-window", imageContentType: "image/webp" });
    const missing = transformCatalogMedia(catalog, new Map());
    expect((missing.products[0]!.options[0] as { values: unknown[] }).values[1]).toEqual({ label: { en: "Cheesy" }, priceMinorDelta: 500 });
    // the page gets the photo's address with its file type
    expect(siteCatalogData(published, undefined).media).toEqual({ "pub_cheesy-window": "/media/pub_cheesy-window.webp" });
  });

  it("is kept by the owner's option form", () => {
    expect(optionsFrom(optionDraftsFrom(fries, "en"), "en")?.[0]?.values[1]).toEqual({ label: { en: "Cheesy" }, priceMinorDelta: 500, imageAssetId: "cheesy" });
  });
});
