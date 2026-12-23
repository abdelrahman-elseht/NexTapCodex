// Covers putting matched photos on menu items (onboarding/more-photos.ts, owner request 2026-12-21): an item with no photo takes it as its own; one that has a photo
// keeps it and takes the new one as a more photo (no cap of two; a safety ceiling of ten); an automatic match past that is handed back for the owner; the owner's own add replaces the last more photo;
// a photo already on the item is not added twice; taking a photo off moves the next one up.
import { describe, expect, it } from "vitest";
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { attachWithMore, detachPhoto, MORE_PHOTOS } from "@/apps/owner/screens/onboarding/more-photos";

const product = (id: string, own: string | null = null, more: string[] = []) => ({ id, imageAssetId: own, ...(more.length ? { details: { photos: more.map((imageAssetId) => ({ imageAssetId })) } } : {}) }) as unknown as CatalogProduct;
const view = (list: CatalogProduct[]) => list.map((entry) => [entry.id, entry.imageAssetId, (entry.details?.photos ?? []).map((photo) => photo.imageAssetId)]);

describe("more photos on an item", () => {
  it("gives the first photo as the item's own and every next one as a more photo, with no cap of two (owner request 2026-12-21)", () => {
    const { products, overflow } = attachWithMore([product("a"), product("b", "b0")], [
      { productId: "a", assetId: "a1" }, { productId: "a", assetId: "a2" }, { productId: "a", assetId: "a3" }, { productId: "a", assetId: "a4" }, { productId: "b", assetId: "b1" }]);
    expect(view(products)).toEqual([["a", "a1", ["a2", "a3", "a4"]], ["b", "b0", ["b1"]]]);
    expect(overflow).toEqual([]);
  });

  it("hands back only what passes the safety ceiling of ten more photos", () => {
    expect(MORE_PHOTOS).toBe(10);
    const full = product("a", "a0", Array.from({ length: 10 }, (_, index) => `m${index}`));
    expect(attachWithMore([full], [{ productId: "a", assetId: "x" }]).overflow).toEqual([{ productId: "a", assetId: "x" }]);
  });

  it("keeps the item's other details, never adds a photo it already has, and hands back a photo for a missing item", () => {
    const withTags = { ...product("a", "a0"), details: { tags: [{ en: "Hot" }] } } as unknown as CatalogProduct;
    const { products, overflow } = attachWithMore([withTags], [{ productId: "a", assetId: "a0" }, { productId: "a", assetId: "a1" }, { productId: "gone", assetId: "x" }]);
    expect(products[0]!.details).toEqual({ tags: [{ en: "Hot" }], photos: [{ imageAssetId: "a1" }] });
    expect(overflow).toEqual([{ productId: "gone", assetId: "x" }]);
  });

  it("an owner's own add on a full item replaces its last more photo", () => {
    const more = Array.from({ length: 10 }, (_, index) => `m${index}`);
    const { products, overflow } = attachWithMore([product("a", "a0", more)], [{ productId: "a", assetId: "x" }], true);
    expect(view(products)).toEqual([["a", "a0", [...more.slice(0, 9), "x"]]]);
    expect(overflow).toEqual([]);
  });

  it("taking a photo off: a more photo just leaves; the own photo is replaced by the first more photo", () => {
    expect(view(detachPhoto([product("a", "a0", ["a1", "a2"])], "a", "a1"))).toEqual([["a", "a0", ["a2"]]]);
    expect(view(detachPhoto([product("a", "a0", ["a1"])], "a", "a0"))).toEqual([["a", "a1", []]]);
    expect(view(detachPhoto([product("a", "a0")], "a", "a0"))).toEqual([["a", null, []]]);
  });

  it("puts a photo on the flavour choice the Worker was sure of, only when that choice has none (a merged family, owner decision 2026-12-21)", () => {
    const flavoured = { ...product("w"), options: [{ id: "flavour", title: { en: "Flavour" }, selection: "single", values: [{ en: "Nutella" }, { label: { en: "Lotus" }, imageAssetId: "old" }] }] } as unknown as CatalogProduct;
    const { products } = attachWithMore([flavoured], [{ productId: "w", assetId: "n1", choice: 0 }, { productId: "w", assetId: "l1", choice: 1 }, { productId: "w", assetId: "x1" }]);
    expect(view(products)).toEqual([["w", "n1", ["l1", "x1"]]]);
    expect(products[0]!.options[0]!.values).toEqual([{ label: { en: "Nutella" }, imageAssetId: "n1" }, { label: { en: "Lotus" }, imageAssetId: "old" }]);
  });

  it("puts the photo over a flavour's own photo only when the owner chose it in the check; the old photo stays on the item (owner decision 2026-12-22)", () => {
    const flavoured = { ...product("w", "old", []), options: [{ id: "flavour", title: { en: "Flavour" }, selection: "single", values: [{ label: { en: "Lotus" }, imageAssetId: "old" }, { en: "Nutella" }] }] } as unknown as CatalogProduct;
    const kept = attachWithMore([flavoured], [{ productId: "w", assetId: "new", choice: 0 }], true).products[0]!;
    expect(kept.options[0]!.values[0]).toEqual({ label: { en: "Lotus" }, imageAssetId: "old" });
    const chosen = attachWithMore([flavoured], [{ productId: "w", assetId: "new", choice: 0, replace: true }], true).products[0]!;
    expect(chosen.options[0]!.values[0]).toEqual({ label: { en: "Lotus" }, imageAssetId: "new" });
    expect(view([chosen])).toEqual([["w", "old", ["new"]]]);
  });
});
