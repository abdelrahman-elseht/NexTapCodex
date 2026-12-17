// Covers the guest menu chip photo choice in catalog-data.js (owner decision 2026-12-16): the category's own photo first,
// then a photo of any product in the category (also one not shown, such as a product without a price), then no photo, which
// catalog.js letters. Excludes the save and publication of the photo (tests/integration/phase2-schema/catalog-category-photo.test.ts).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import type { SiteData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";

interface Adapter { map(data: SiteData, now: number): { CHIPS: Array<{ label: string; image: string; category: string | null }> } }
const context = createContext({});
runInContext(readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/catalog-data.js", import.meta.url), "utf8"), context);
const adapter = (context as unknown as { SiteCatalogData: Adapter }).SiteCatalogData;

const product = (id: string, categoryIds: string[], imageAssetId: string | null, priceMinor: number | null = 100) =>
  ({ id, productCode: id, title: { en: id }, options: [], position: 0, imageAssetId, categoryIds, priceMinor });

function chips(categories: SiteData["catalog"]["categories"], products: SiteData["catalog"]["products"], media: Record<string, string> = {}) {
  const data = { publicPageSlug: null, currency: "EGP", catalog: { pageId: "p", categories, products }, liveOffers: null, media,
    presentation: {}, settings: { orderModes: [], charges: null, whatsapp: "", business: { name: "Cafe", area: "" } } } as unknown as SiteData;
  return adapter.map(data, Date.parse("2026-12-16T10:00:00Z")).CHIPS;
}

describe("a category chip's photo", () => {
  it("is the category's own photo before any product photo", () => {
    const result = chips([{ id: "hot", title: { en: "Hot" }, position: 0, imageAssetId: "cat-hot" }],
      [product("tea", ["hot"], "tea-photo")], { "cat-hot": "/media/cat-hot.webp" });
    expect(result.find((chip) => chip.category === "hot")?.image).toBe("/media/cat-hot.webp");
  });

  it("is a photo of any product in the category when the category has none, also one not shown", () => {
    // the only photo in "cold" is on an item without a price, which the menu does not list
    const result = chips([{ id: "cold", title: { en: "Cold" }, position: 0 }],
      [product("juice", ["cold"], null), product("smoothie", ["cold"], "smoothie-photo", null)]);
    expect(result.find((chip) => chip.category === "cold")?.image).toBe("/media/smoothie-photo.avif");
    expect(result[0]).toMatchObject({ category: null, image: "/media/smoothie-photo.avif" });
  });

  it("gives All a photo no category chip shows, when there is one", () => {
    const result = chips([{ id: "fresh", title: { en: "Fresh" }, position: 0 }, { id: "pantry", title: { en: "Pantry" }, position: 1 }],
      [product("bananas", ["fresh"], "bananas"), product("rice", ["pantry"], "rice"), product("apples", ["fresh"], "apples")]);
    expect(result.map((chip) => chip.image)).toEqual(["/media/apples.avif", "/media/bananas.avif", "/media/rice.avif"]);
  });

  it("is empty, for the lettered chip, when neither the category nor its products have one", () => {
    const result = chips([{ id: "sweets", title: { ar: "حلويات" }, position: 0 }], [product("cake", ["sweets"], null)]);
    expect(result.find((chip) => chip.category === "sweets")).toMatchObject({ label: "حلويات", image: "" });
  });
});
