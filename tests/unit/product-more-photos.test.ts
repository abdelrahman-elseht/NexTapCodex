// Covers an item's more photos (details.photos, domain/catalog.ts ProductMorePhoto; owner request 2026-12-21): accepted on a product (no cap of two, a safety ceiling of ten, no repeats, ids only),
// counted among the product's photos (so they are checked as the business's and published), given public ids and types at publish (the item-window file when there is
// one; an unpublished one is left off), and shown in the guest item window's photo list after the item's own photo, never as a detail.
import { describe, expect, it } from "vitest";
import { productImageIds, type CatalogProductInput, type PublishedCatalog } from "../../workers/phase1-foundation/src/domain/catalog";
import { validateCatalogInputForLanguage, validateDetails } from "../../workers/phase1-foundation/src/domain/catalog-validation";
import { transformCatalogMedia, type PublicationMediaRow } from "../../workers/phase1-foundation/src/domain/publication-media";
import { siteCatalogData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";

const asset = (id: string, extra: Partial<PublicationMediaRow> = {}) => ({ id, business_id: "b", page_id: "p", object_key: id, content_type: "image/avif", byte_length: 1, sha256: "s", width: 1, height: 1, companionAssetId: null, publicId: `pub_${id}`, ...extra }) as unknown as PublicationMediaRow;
const latte = (photos: unknown) => ({ id: "latte", productCode: "latte", title: { en: "Latte" }, options: [], priceMinor: 6000, visible: true, priceVisible: true, imageAssetId: "own", details: { tags: [{ en: "Hot" }], photos } }) as unknown as CatalogProductInput;

describe("an item's more photos", () => {
  it("are accepted as ids only, up to the safety ceiling of ten, with no repeats, and counted among the product's photos", () => {
    expect(() => validateCatalogInputForLanguage({ products: [latte([{ imageAssetId: "m1" }, { imageAssetId: "m2" }])] }, "en")).not.toThrow();
    expect(productImageIds(latte([{ imageAssetId: "m1" }, { imageAssetId: "m2" }]))).toEqual(["own", "m1", "m2"]);
    for (const bad of [Array.from({ length: 11 }, (_, index) => ({ imageAssetId: `m${index}` })), [{ imageAssetId: "m1" }, { imageAssetId: "m1" }], [{ imageAssetId: "" }], [{ imageAssetId: "m1", src: "x" }], ["m1"], [{ imageAssetId: "m1", imageContentType: "image/png" }]])
      expect(() => validateDetails({ photos: bad }, "en"), JSON.stringify(bad)).toThrow(expect.objectContaining({ code: "invalid_catalog_details" }));
  });

  it("get public ids at publish, the item-window file when there is one, and an unpublished one is left off", () => {
    const catalog = { pageId: "p", revision: 1, categories: [], products: [{ ...latte([{ imageAssetId: "m1" }, { imageAssetId: "gone" }]), position: 0, statusLabels: {}, categoryIds: [] }] } as unknown as Parameters<typeof transformCatalogMedia>[0];
    const assets = new Map([["own", asset("own")], ["m1", asset("m1", { companionAssetId: "m1w" } as Partial<PublicationMediaRow>)], ["m1w", asset("m1w", { content_type: "image/webp" } as Partial<PublicationMediaRow>)]]);
    const published = transformCatalogMedia(catalog, assets).products[0]!;
    expect(published.details).toEqual({ tags: [{ en: "Hot" }], photos: [{ imageAssetId: "pub_m1w", imageContentType: "image/webp" }] });
  });

  it("show in the guest item window after the item's own photo, and never as a detail", () => {
    const catalog = { pageId: "p", revision: 1, categories: [], products: [{ ...latte([{ imageAssetId: "pub_m1w", imageContentType: "image/webp" }]), imageAssetId: "pub_own", imageContentType: "image/avif", imageWindowAssetId: "pub_ownw", imageWindowContentType: "image/avif", position: 0, statusLabels: {}, categoryIds: [] }] } as unknown as PublishedCatalog;
    const product = siteCatalogData(catalog, undefined, "/media").catalog.products[0]!;
    expect(product.photos).toEqual(["/media/pub_ownw.avif", "/media/pub_m1w.webp"]);
    expect(product.details).toEqual({ tags: [{ en: "Hot" }] });
    const only = siteCatalogData({ ...catalog, products: [{ ...catalog.products[0]!, details: { photos: [{ imageAssetId: "pub_m1w" }] } }] } as unknown as PublishedCatalog, undefined, "/media").catalog.products[0]!;
    expect(only.details).toBeUndefined();
    expect(only.photos).toHaveLength(2);
  });
});
