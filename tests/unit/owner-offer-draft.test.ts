// Covers the bundle offer form conversion: the owner-entered original price, sticker kind text in both languages, and the card photo. Also the refusal of a bundle that shares a product with another running offer.
// Excludes saving (offers-api.ts), server validation (schedule-offer-bundles.test.ts) and the editor screen (tests/ui).
import { describe, expect, it } from "vitest";
import { bundleDraftFrom, offerConflict } from "@/apps/owner/screens/live-editor/editors/offers-editor";
import { defaultOfferStickerText } from "@/workers/phase1-foundation/src/domain/offer-stickers";

const base = { productIds: ["latte", "croissant"], title: "Morning", description: "", price: "8" };

describe("bundle offer original price", () => {
  it("stores the owner-entered original price in minor units", () => {
    const draft = bundleDraftFrom({ ...base, priceBefore: "9.5" }, "en");
    expect(draft.discount).toEqual({ type: "price", value: 800 });
    expect(draft.priceMinorBefore).toBe(950);
  });

  it("stores no original price when the field is empty, so the card shows no strike or badge", () => {
    expect(bundleDraftFrom({ ...base, priceBefore: "" }, "en")).not.toHaveProperty("priceMinorBefore");
    expect(bundleDraftFrom(base, "en")).not.toHaveProperty("priceMinorBefore");
  });

  it("refuses an original price that is not above the bundle price", () => {
    expect(() => bundleDraftFrom({ ...base, priceBefore: "8" }, "en")).toThrow("The original price must be higher than the bundle price.");
    expect(() => bundleDraftFrom({ ...base, priceBefore: "7.5" }, "en")).toThrow("The original price must be higher than the bundle price.");
  });

  it("refuses an original price above the currency limit", () => {
    expect(() => bundleDraftFrom({ ...base, priceBefore: "1000001" }, "en")).toThrow("The original price must be higher than the bundle price.");
  });
});

describe("bundle offer sticker text", () => {
  it("stores the owner's text in both languages for a text sticker kind", () => {
    const draft = bundleDraftFrom({ ...base, badge: "family", stickerText: { en: "FAMILY SAVE", ar: "توفير عائلي" } }, "en");
    expect(draft.badge).toBe("family");
    expect(draft.stickerText).toEqual({ en: "FAMILY SAVE", ar: "توفير عائلي" });
  });

  it("refuses a text sticker with an empty language or text longer than the limit", () => {
    expect(() => bundleDraftFrom({ ...base, badge: "limited", stickerText: { en: "LIMITED", ar: " " } }, "en")).toThrow("Enter the sticker text in English and Arabic");
    expect(() => bundleDraftFrom({ ...base, badge: "limited", stickerText: { en: "X".repeat(17), ar: "محدود" } }, "en")).toThrow("up to 16 characters");
  });

  it("keeps the kind's default text when the owner did not change it", () => {
    const draft = bundleDraftFrom({ ...base, badge: "combo", stickerText: defaultOfferStickerText("combo") }, "ar");
    expect(draft.stickerText).toEqual({ en: "COMBO", ar: "كومبو" });
  });

  it("stores no text for a custom sticker image and keeps its image only for that kind", () => {
    const image = bundleDraftFrom({ ...base, badge: "sticker", stickerAssetId: "sticker-1" }, "en");
    expect(image).not.toHaveProperty("stickerText");
    expect(image.stickerAssetId).toBe("sticker-1");
    const text = bundleDraftFrom({ ...base, badge: "discount", stickerAssetId: "sticker-1", stickerText: { en: "OFF", ar: "خصم" } }, "en");
    expect(text).not.toHaveProperty("stickerAssetId");
  });
});

describe("bundle offer card photo", () => {
  it("stores the chosen offer photo and leaves it out when none is chosen", () => {
    expect(bundleDraftFrom({ ...base, imageAssetId: "offer-photo-1" }, "en").imageAssetId).toBe("offer-photo-1");
    expect(bundleDraftFrom(base, "en")).not.toHaveProperty("imageAssetId");
  });
});

describe("bundle offer sharing a product with another offer", () => {
  const name = (id: string) => ({ latte: "Latte", croissant: "Croissant", bun: "Bun" })[id] ?? id;
  const now = { startsAtUtc: "2026-12-15T10:00:00Z", endsAtUtc: "2026-12-22T10:00:00Z" };
  const other = { id: "o1", startsAtUtc: "2026-12-14T10:00:00Z", endsAtUtc: "2026-12-21T10:00:00Z",
    draft: bundleDraftFrom({ productIds: ["croissant", "bun"], title: "Coffee and pastry", description: "", price: "9" }, "en") };

  it("refuses the save and names the other offer, instead of silently changing that offer's items", () => {
    expect(offerConflict(["latte", "croissant"], now, [other], null, name, "en"))
      .toBe('Croissant is already in the offer "Coffee and pastry". Remove it there or end that offer first, so its text and price still match.');
  });

  it("allows the save when nothing is shared, when the shared offer is the one being edited, or when the times do not overlap", () => {
    expect(offerConflict(["latte"], now, [other], null, name, "en")).toBeNull();
    expect(offerConflict(["croissant"], now, [other], "o1", name, "en")).toBeNull();
    expect(offerConflict(["croissant"], { startsAtUtc: "2026-12-21T10:00:00Z", endsAtUtc: "2026-12-28T10:00:00Z" }, [other], null, name, "en")).toBeNull();
  });
});
