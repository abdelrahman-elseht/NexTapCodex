// The Products screen's early word about the plan's photo limit (screens/catalog/photo-room.ts): what counts, and when a
// photo too many is refused as it is added. The rule must agree with the Worker's (domain/entitlements.ts).
import { describe, expect, it } from "vitest";
import type { CatalogCategory, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { menuPhotos, offerPhotos, photoOverLimit, sectionPhotos } from "@/apps/owner/screens/catalog/photo-room";
import { noRoomText } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { offerImageIds } from "@/workers/phase1-foundation/src/domain/schedule-offers";

const product = (patch: Partial<CatalogProduct>): CatalogProduct =>
  ({ id: "tea", productCode: "tea", title: { en: "Tea", ar: "" }, options: [], priceMinor: 500, visible: true, priceVisible: true, categoryIds: [], ...patch });

describe("what counts toward the page's photo limit", () => {
  it("lists every use in the menu: category, product, its more photos and its choices", () => {
    const categories: CatalogCategory[] = [{ id: "hot", title: { en: "Hot", ar: "" }, imageAssetId: "cat" }];
    const products = [product({ imageAssetId: "main", details: { photos: [{ imageAssetId: "more" }] },
      options: [{ id: "size", title: { en: "Size", ar: "" }, values: ["Small", { label: "Large", imageAssetId: "choice" }, { label: "Again", imageAssetId: "main" }] }] })];
    expect(menuPhotos(categories, products)).toEqual(["cat", "main", "more", "choice", "main"]);
  });

  it("takes the page draft's photos, leaving out the logo, cover and footer logo", () => {
    expect(sectionPhotos([
      { kind: "profile-view", content: { logo: { mediaAssetId: "logo" }, cover: { mediaAssetId: "cover" }, footerLogo: { mediaAssetId: "foot" },
        gallery: [{ mediaAssetId: "one" }, { image: { mediaAssetId: "two" } }], services: [{ image: { mediaAssetId: "" } }] } },
      { kind: "other", content: { logo: { mediaAssetId: "kept" } } },
    ])).toEqual(["one", "two", "kept"]);
  });

  it("takes an offer's photos as the Worker does", () => {
    const draft = { productIds: ["tea"], imageAssetId: "own", details: { photos: [{ imageAssetId: "more" }] }, options: [{ values: [{ label: "A", imageAssetId: "choice" }] }] };
    expect(offerPhotos(draft)).toEqual(offerImageIds(draft));
  });
});

describe("whether a photo still fits", () => {
  const full = { limit: 3, shown: ["a", "b", "c"], stored: ["a", "b", "c"] };

  it("refuses a new one on a full page, and takes it while there is room", () => {
    expect(photoOverLimit(full, null, null)).toBe(true);
    expect(photoOverLimit({ limit: 3, shown: ["a", "b"], stored: ["a", "b"] }, null, null)).toBe(false);
  });

  it("lets a photo be swapped, unless the old one is still used somewhere else", () => {
    expect(photoOverLimit(full, "a", null)).toBe(false);
    expect(photoOverLimit({ ...full, shown: ["a", "a", "b", "c"] }, "a", null)).toBe(true);
  });

  it("lets a photo the page already counts be used again", () => {
    expect(photoOverLimit(full, null, "b")).toBe(false);
    expect(photoOverLimit(full, null, "library")).toBe(true);
  });

  it("counts what is on screen and not saved yet", () => {
    const screen = { limit: 3, shown: ["a", "b", "new"], stored: ["a", "b"] };
    expect(photoOverLimit(screen, null, null)).toBe(true);
    expect(photoOverLimit(screen, "new", null)).toBe(false);
  });

  it("lets a page already over its limit swap a photo but not gain one", () => {
    const over = { limit: 2, shown: ["a", "b", "c"], stored: ["a", "b", "c"] };
    expect(photoOverLimit(over, "a", null)).toBe(false);
    expect(photoOverLimit(over, null, null)).toBe(true);
  });

  it("says why in the owner's words", () => {
    expect(noRoomText(120, "en")).toBe("Your plan allows 120 photos on a page and they are all used, so this photo wasn't added. Remove a photo first, or ask NexTap about a bigger plan.");
    expect(noRoomText(120, "ar")).toContain("بـ 120 صورة في الصفحة");
  });
});
