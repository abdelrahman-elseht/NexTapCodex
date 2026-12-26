// A product's extra and choice photos, as its page lists and removes them (apps/owner/screens/catalog/more-photos.tsx).
import { describe, expect, it } from "vitest";
import { keepPhotoTypes } from "../../apps/owner/screens/catalog/save-changes";
import { morePhotos, withMorePhoto } from "../../apps/owner/screens/catalog/more-photos";
import { toCatalogPayload, type CatalogProduct } from "../../apps/owner/screens/catalog/catalog-model";

const product = { id: "fries", productCode: "FRIES", title: { en: "Fries" }, imageAssetId: "own", priceMinor: 100, visible: true, priceVisible: true,
  details: { photos: [{ imageAssetId: "extra-1" }, { imageAssetId: "extra-2" }] },
  options: [{ id: "top", title: { en: "Topping" }, values: ["Plain", { label: { en: "Cheese" }, imageAssetId: "cheese" }, { label: "Sauce", priceMinorDelta: 50, imageAssetId: "sauce" }] }],
} as unknown as CatalogProduct;

describe("a product's other photos", () => {
  it("lists the extra photos, then the choices' photos", () => {
    expect(morePhotos(product, [product], "en").map((photo) => [photo.id, photo.label])).toEqual([
      ["extra-1", "Extra photo 1"], ["extra-2", "Extra photo 2"], ["cheese", "Photo of “Cheese”"], ["sauce", "Photo of “Sauce”"]]);
  });

  it("removes one and leaves the rest", () => {
    const [first, second, cheese, sauce] = morePhotos(product, [product], "en");
    expect(withMorePhoto(product, first!, null).details?.photos).toEqual([{ imageAssetId: "extra-2" }]);
    expect(withMorePhoto(withMorePhoto(product, second!, null), first!, null).details).toEqual({});
    expect(withMorePhoto(product, cheese!, null).options[0]!.values[1]).toEqual({ en: "Cheese" });
    expect(withMorePhoto(product, sauce!, null).options[0]!.values[2]).toEqual({ label: "Sauce", priceMinorDelta: 50 });
    expect(toCatalogPayload({ categories: [], products: [withMorePhoto(product, first!, null)] }).products[0]!.imageAssetId).toBe("own");
  });

  it("changes one, but never adds a photo twice", () => {
    const [first] = morePhotos(product, [product], "en");
    expect(withMorePhoto(product, first!, { src: "", alt: "", mediaAssetId: "new" }).details?.photos).toEqual([{ imageAssetId: "new" }, { imageAssetId: "extra-2" }]);
    expect(withMorePhoto(product, first!, { src: "", alt: "", mediaAssetId: "extra-2" })).toBe(product);
  });

  it("keeps the photos' types across a save, whose answer has none", () => {
    const shown = { revision: 1, categories: [], products: [product], photoTypes: { "extra-1": "image/webp" as const } };
    const answer = { revision: 2, categories: [], products: [product] };
    expect(keepPhotoTypes<Parameters<typeof keepPhotoTypes>[0]>(answer, shown).photoTypes).toEqual({ "extra-1": "image/webp" });
  });
});
