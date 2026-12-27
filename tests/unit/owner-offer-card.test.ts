// Covers what the offer card adds to the bundle form: the crossed-out price worked out from the items, the lines for
// things not on the menu, keeping what the card does not edit, and the café's clock words. Excludes the field checks
// (owner-offer-draft.test.ts) and the screens.
import { describe, expect, it } from "vitest";
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { draftFor, formFor, withItems } from "@/apps/owner/screens/live-editor/editors/offer-draft";
import type { OfferSchedule } from "@/apps/owner/screens/live-editor/editors/offers-api";
import { zoneWords } from "@/apps/shared/clock";
import { isOneProductOffer } from "@/workers/phase1-foundation/src/domain/offer-kind";

const item = (id: string, en: string, ar: string, priceMinor: number | null) => ({ id, title: { en, ar }, priceMinor }) as CatalogProduct;
const menu = [item("latte", "Latte", "لاتيه", 6000), item("bun", "Bun", "بان", 5000), item("water", "Water", "مياه", null)];
const saved = (draft: Partial<OfferSchedule["draft"]> = {}): OfferSchedule => ({
  id: "o1", revision: 2, generation: 3, endsAtUtc: "2999-01-01T00:00:00.000Z",
  draft: { productIds: ["latte", "bun"], discount: { type: "price", value: 9000 }, badge: "combo", title: "Morning", stickerText: { en: "COMBO", ar: "كومبو" }, ...draft },
});
const typed = (price: string, ids = ["latte", "bun"]) => ({ ...withItems(formFor(null, menu), ids, menu), price });

describe("a new offer", () => {
  it("takes its name and sticker from the items, and crosses out what they cost one by one", () => {
    expect(draftFor(typed("95"), menu, "en")).toEqual({
      productIds: ["latte", "bun"], discount: { type: "price", value: 9500 }, badge: "combo", title: "Latte + Bun", titleAr: "لاتيه + بان",
      stickerText: { en: "COMBO", ar: "كومبو" }, priceMinorBefore: 11_000,
    });
  });

  it("crosses out nothing when the price saves nothing or an item has no price", () => {
    expect(draftFor(typed("110"), menu, "en")).not.toHaveProperty("priceMinorBefore");
    expect(draftFor(typed("50", ["latte", "water"]), menu, "en")).not.toHaveProperty("priceMinorBefore");
  });

  it("saves a line of the owner's own after the items' names", () => {
    const draft = draftFor({ ...typed("95"), lines: [{ en: "Free biscuit" }] }, menu, "en");
    expect(draft.details?.includes).toEqual([{ en: "Latte", ar: "لاتيه" }, { en: "Bun", ar: "بان" }, { en: "Free biscuit" }]);
  });

  it("refuses more lines than the card lists", () => {
    const lines = Array.from({ length: 11 }, (_, at) => ({ en: `Line ${at}` }));
    expect(() => draftFor({ ...typed("95"), lines }, menu, "en")).toThrow("up to 12 lines");
  });
});

// The café test's bug: one item saved as a bundle lost its size and extras on the guest page.
describe("a new price on one item", () => {
  const one = (price: string, extra: Partial<ReturnType<typeof formFor>> = {}) => ({ ...typed(price, ["latte"]), ...extra });

  it("is that item's own price, so guests keep its choices", () => {
    const draft = draftFor(one("45"), menu, "en");
    expect(draft).toEqual({ productIds: ["latte"], discount: { type: "price", value: 4500 }, badge: "discount", title: "Latte", stickerText: expect.anything() });
    expect(isOneProductOffer(draft)).toBe(true);
  });

  it("is named in the page's language", () => {
    expect(draftFor(one("45"), menu, "ar", "ar")).toMatchObject({ title: "لاتيه" });
    expect(draftFor(one("45"), menu, "ar", "ar")).not.toHaveProperty("titleAr");
  });

  it("reopens with the item's price crossed out and saves the same again", () => {
    const first = draftFor(one("45"), menu, "en");
    const reopened = formFor(saved(first), menu);
    expect(reopened.autoBefore).toBe(true);
    expect(draftFor(reopened, menu, "en")).toEqual(first);
  });

  it("must be lower than the item's price, or guests would see nothing", () => {
    expect(() => draftFor(one("60"), menu, "en")).toThrow("lower than 60.00");
  });

  it("stays a card of its own with a line, a photo or a typed old price of the offer's own", () => {
    expect(isOneProductOffer(draftFor(one("45", { lines: [{ en: "Free biscuit" }] }), menu, "en"))).toBe(false);
    expect(isOneProductOffer(draftFor(one("45", { imageAssetId: "photo" }), menu, "en"))).toBe(false);
    expect(draftFor(one("45", { autoBefore: false, priceBefore: "90" }), menu, "en").priceMinorBefore).toBe(9000);
  });

  it("is not called a Combo when the item's name is too long for a title", () => {
    const long = [item("tray", "A very long breakfast tray name", "صينية", 9000)];
    expect(withItems(formFor(null, long), ["tray"], long).title).toBe("Offer");
  });
});

describe("a saved offer", () => {
  const details = {
    includes: [{ en: "Latte" }, { en: "Bun" }, { en: "Free biscuit" }],
    tags: [{ en: "Summer", ar: "صيف" }], facts: [{ label: { en: "Serves" }, value: { en: "2" } }], photos: [{ imageAssetId: "p1" }],
  };

  it("keeps its own lines, tags, facts and photos when only the price changes", () => {
    const draft = draftFor({ ...formFor(saved({ details }), menu), price: "80" }, menu, "en");
    expect(draft.details).toEqual(details);
  });

  it("gets no crossed-out price it did not have", () => {
    expect(draftFor(formFor(saved(), menu), menu, "en")).not.toHaveProperty("priceMinorBefore");
  });

  it("keeps a crossed-out price the owner chose, and follows the items when it was their cost", () => {
    expect(draftFor(formFor(saved({ priceMinorBefore: 12_000 }), menu), menu, "en").priceMinorBefore).toBe(12_000);
    const followed = withItems(formFor(saved({ priceMinorBefore: 11_000 }), menu), ["latte", "bun", "latte"], menu);
    expect(draftFor(followed, menu, "en").priceMinorBefore).toBe(17_000);
  });

  it("renames the included items when the items change, keeping the owner's line", () => {
    const changed = withItems(formFor(saved({ details }), menu), ["latte"], menu);
    expect(draftFor(changed, menu, "en").details?.includes).toEqual([{ en: "Latte", ar: "لاتيه" }, { en: "Free biscuit" }]);
    expect(changed.title).toBe("Morning");
  });
});

it("says whose clock a time is on", () => {
  expect(zoneWords("Africa/Cairo", "en")).toBe("Cairo time");
  expect(zoneWords("Africa/Cairo", "ar")).toBe("بتوقيت القاهرة");
  expect(zoneWords("America/New_York", "en")).toBe("New York time");
});
