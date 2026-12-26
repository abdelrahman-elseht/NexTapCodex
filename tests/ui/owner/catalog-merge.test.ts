// Covers the merge of this screen's unsaved product edits into a catalog changed elsewhere (catalog/merge-draft.ts).
import { describe, expect, it } from "vitest";
import { changedProducts, mergeDraft } from "@/apps/owner/screens/catalog/merge-draft";
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";

const product = (id: string, patch: Partial<CatalogProduct> = {}): CatalogProduct =>
  ({ id, productCode: id, title: { en: id, ar: "" }, options: [], priceMinor: 500, visible: true, priceVisible: true, categoryIds: [], ...patch });
const draft = (...products: CatalogProduct[]) => ({ categories: [], products });

describe("changedProducts", () => {
  it("counts what a save would store, not filled-in defaults or live sold out", () => {
    const base = product("tea");
    expect(changedProducts([base], [{ ...base, description: { en: "" }, soldOutUntilUtc: "2999-01-01T00:00:00Z" }])).toEqual([]);
    expect(changedProducts([base], [{ ...base, priceMinor: 600 }]).map((entry) => entry.id)).toEqual(["tea"]);
  });
});

describe("mergeDraft", () => {
  const base = draft(product("tea"), product("cake"));

  it("keeps their change to one field and mine to another of the same product, with no warning", () => {
    const { draft: merged, both } = mergeDraft(base, draft(product("tea", { priceMinor: 600 }), product("cake")), draft(product("tea", { visible: false }), product("cake")));
    expect(merged.products[0]).toMatchObject({ priceMinor: 600, visible: false });
    expect(both).toEqual([]);
  });

  it("takes a price together with whether it shows", () => {
    const { draft: merged, both } = mergeDraft(base, draft(product("tea", { priceMinor: 600 })), draft(product("tea", { priceMinor: null, priceVisible: false })));
    expect(merged.products[0]).toMatchObject({ priceMinor: 600, priceVisible: true });
    expect(both.map((entry) => entry.id)).toEqual(["tea"]);
  });

  it("takes a removed photo, and leaves their photo when this screen did not touch it", () => {
    const withPhoto = draft(product("tea", { imageAssetId: "one", imageContentType: "image/avif" }));
    expect(mergeDraft(withPhoto, draft(product("tea", { imageAssetId: null, imageContentType: null })), withPhoto).draft.products[0]!.imageAssetId).toBeNull();
    const renamed = draft(product("tea", { imageAssetId: "one", imageContentType: "image/avif", title: { en: "Green tea", ar: "" } }));
    const theirs = draft(product("tea", { imageAssetId: "two", imageContentType: "image/webp" }));
    expect(mergeDraft(withPhoto, renamed, theirs).draft.products[0]).toMatchObject({ imageAssetId: "two", imageContentType: "image/webp", title: { en: "Green tea" } });
  });

  it("keeps their added product and says which edited one they deleted", () => {
    const { draft: merged, gone } = mergeDraft(base, draft(product("tea"), product("cake", { priceMinor: 700 })), draft(product("tea"), product("scone")));
    expect(merged.products.map((entry) => entry.id)).toEqual(["tea", "scone"]);
    expect(gone.map((entry) => entry.id)).toEqual(["cake"]);
  });
});
