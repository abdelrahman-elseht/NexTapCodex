// Covers how live offers become product and catalog offers: per-product discounts keep their copy, a new price on one product becomes that product's price, and a price offer over several products becomes one catalog offer with its old total.
// Excludes schedule storage and activation (phase1-schedules.test.ts) and the public rendering (browser tests).
import { describe, expect, it } from "vitest";
import { applyOfferEffectsToCatalog, liveOffersOf, type ScheduleSnapshotEffect } from "@/workers/phase1-foundation/src/domain/schedule-effects";
import type { PublishedCatalog } from "@/workers/phase1-foundation/src/domain/catalog";
import { offerProductIds, validateOfferDisplay } from "@/workers/phase1-foundation/src/domain/schedule-offers";
import { priceOrder } from "@/workers/phase1-foundation/src/domain/order-pricing";

const catalog = {
  pageId: "page", revision: 1, categories: [],
  products: [
    { id: "latte", productCode: "l", title: { en: "Latte" }, description: {}, options: [], position: 1, statusLabels: [], imageAssetId: null, categoryIds: [], priceMinor: 540 },
    { id: "croissant", productCode: "c", title: { en: "Croissant" }, description: {}, options: [], position: 2, statusLabels: [], imageAssetId: null, categoryIds: [], priceMinor: 360 },
  ],
} as unknown as PublishedCatalog;

const effect = (payload: unknown): ScheduleSnapshotEffect => ({ kind: "offer", generation: 1, payload, timezone: "UTC", endsAtUtc: "2099-01-01T00:00:00.000Z" });

describe("schedule offer bundles", () => {
  it("turns a fixed price over several products into one catalog offer with the owner's original price and sticker text", () => {
    const result = applyOfferEffectsToCatalog(catalog, [effect({ productIds: ["latte", "croissant"], discount: { type: "price", value: 800 }, badge: "limited", title: "A little extra", description: "Save 1.00 EGP", priceMinorBefore: 1000, stickerText: { en: "SAVE", ar: "وفر" } })]);
    expect(result.offers).toEqual([{ productIds: ["latte", "croissant"], title: "A little extra", description: "Save 1.00 EGP", priceMinor: 800, priceMinorBefore: 1000, badge: "limited", stickerText: { en: "SAVE", ar: "وفر" }, endsAtUtc: "2099-01-01T00:00:00.000Z" }]);
    expect(result.products.every((product) => product.offer === undefined)).toBe(true);
  });

  it("shows no original price when the owner entered none, even though the items cost more", () => {
    const result = applyOfferEffectsToCatalog(catalog, [effect({ productIds: ["latte", "croissant"], discount: { type: "price", value: 800 }, badge: "limited" })]);
    expect(result.offers?.[0]).not.toHaveProperty("priceMinorBefore");
  });

  it("fills the default sticker text in both languages when the owner kept it", () => {
    const result = applyOfferEffectsToCatalog(catalog, [effect({ productIds: ["latte", "croissant"], discount: { type: "price", value: 800 }, badge: "family" })]);
    expect(result.offers?.[0]?.stickerText).toEqual({ en: "FAMILY DEAL", ar: "عرض عائلي" });
  });

  it("refuses an original price that is not above the bundle price", () => {
    expect(() => applyOfferEffectsToCatalog(catalog, [effect({ productIds: ["latte", "croissant"], discount: { type: "price", value: 800 }, badge: null, priceMinorBefore: 800 })])).toThrow("invalid_offer");
  });

  it("validates the owner's original price and sticker text when an offer is saved", () => {
    const base = { productIds: ["latte"], discount: { type: "price", value: 500 }, badge: "limited" };
    expect(offerProductIds({ ...base, priceMinorBefore: 600, stickerText: { en: "LIMITED", ar: "محدود" } })).toEqual(["latte"]);
    expect(() => offerProductIds({ ...base, priceMinorBefore: 500 })).toThrow("invalid_offer");
    expect(() => offerProductIds({ ...base, discount: { type: "percent", value: 10 }, priceMinorBefore: 600 })).toThrow("invalid_offer");
    expect(() => offerProductIds({ ...base, stickerText: { en: "LIMITED", ar: "" } })).toThrow("invalid_offer");
    expect(() => offerProductIds({ ...base, stickerText: { en: "X".repeat(17), ar: "محدود" } })).toThrow("invalid_offer");
  });

  it("keeps per-product discounts on each product, with title and description when given", () => {
    const result = applyOfferEffectsToCatalog(catalog, [effect({ productIds: ["latte"], discount: { type: "percent", value: 10 }, badge: null, title: "Latte week" })]);
    expect(result.products[0]?.offer).toEqual({ discount: { type: "percent", value: 10 }, badge: null, endsAtUtc: "2099-01-01T00:00:00.000Z", title: "Latte week", stickerText: { en: "OFF", ar: "خصم" }, priceMinorBefore: 540, priceMinorAfter: 486 });
    expect(result.offers).toBeUndefined();
  });

  it("drops a bundle whose product is no longer in the catalog", () => {
    const result = applyOfferEffectsToCatalog(catalog, [effect({ productIds: ["latte", "missing"], discount: { type: "price", value: 800 }, badge: null })]);
    expect(result.offers).toEqual([]);
  });

  it("embeds the live offers the public page merges into its catalog", () => {
    const applied = applyOfferEffectsToCatalog(catalog, [effect({ productIds: ["latte", "croissant"], discount: { type: "price", value: 800 }, badge: null })]);
    expect(liveOffersOf(applied).offers).toHaveLength(1);
    expect(liveOffersOf(applied).products).toEqual({});
  });

  it("carries a bundle's tags, facts and option groups into its published offer", () => {
    const details = { tags: [{ en: "Combo", ar: "كومبو" }], facts: [{ label: { en: "Ready in", ar: "جاهز خلال" }, value: { en: "10 min", ar: "10 دقيقة" } }] };
    const options = [{ id: "drink", title: { en: "Choose your drink" }, values: [{ label: { en: "Latte" }, priceMinorDelta: 0 }], required: true }];
    const result = applyOfferEffectsToCatalog(catalog, [effect({ productIds: ["latte", "croissant"], discount: { type: "price", value: 800 }, badge: "combo", details, options })]);
    expect(result.offers?.[0]).toMatchObject({ details, options });
  });

  it("publishes no tags or option groups for a bundle that has none", () => {
    const result = applyOfferEffectsToCatalog(catalog, [effect({ productIds: ["latte", "croissant"], discount: { type: "price", value: 800 }, badge: null })]);
    expect(result.offers?.[0]).not.toHaveProperty("options");
    expect(result.offers?.[0]).not.toHaveProperty("details");
  });

  it("checks a bundle's option groups and tags in the page language when it is saved", () => {
    const base = { productIds: ["latte"], discount: { type: "price", value: 500 }, badge: "combo" };
    expect(() => validateOfferDisplay({ ...base, options: "drink" }, "en")).toThrow("invalid_offer");
    expect(() => validateOfferDisplay({ ...base, details: { tags: [{ en: "Combo" }] } }, "ar")).toThrow("invalid_offer");
    expect(() => validateOfferDisplay({ ...base, details: { tags: [{ en: "Combo", ar: "كومبو" }] } }, "ar")).not.toThrow();
  });

  it("makes a new price on one product that product's price, with a deal card that opens the product", () => {
    const result = applyOfferEffectsToCatalog(catalog, [effect({ productIds: ["latte"], discount: { type: "price", value: 400 }, badge: "hot" })]);
    // the old price crossed out on the card is what draws its sticker
    expect(result.offers).toEqual([{ item: "latte", productIds: ["latte"], priceMinor: 400, priceMinorBefore: 540, badge: "hot", stickerText: expect.anything(), endsAtUtc: "2099-01-01T00:00:00.000Z" }]);
    expect(result.products[0]?.offer).toMatchObject({ discount: { type: "fixed", value: 140 }, priceMinorBefore: 540, priceMinorAfter: 400, badge: "hot" });
    expect(result.products[1]?.offer).toBeUndefined();
  });

  it("has the server charge the new price plus the choices, once per unit, until the offer ends", () => {
    const latte = { ...catalog.products[0]!, categoryIds: ["drinks"], options: [{ id: "size", title: { en: "Size" }, values: [{ label: { en: "Large" }, priceMinorDelta: 100 }] }] };
    const applied = applyOfferEffectsToCatalog({ ...catalog, products: [latte] }, [effect({ productIds: ["latte"], discount: { type: "price", value: 400 }, badge: null })]);
    const source = { products: applied.products, categories: [{ id: "drinks" }], offers: [], liveOffers: liveOffersOf(applied), charges: null, deals: [], best: false, currency: "EGP" };
    const total = (now: string) => priceOrder(source, [{ id: "latte", name: "Latte", quantity: 3, options: ["Size: Large"] }], { mode: "pickup", now: new Date(now), timeZone: "UTC", language: "en" })?.totalMinor;
    expect(total("2026-12-01T00:00:00.000Z")).toBe(1500);
    expect(total("2099-01-02T00:00:00.000Z")).toBe(1920);
  });

  it("never charges more than the price when the price has come down to the new price or below", () => {
    const result = applyOfferEffectsToCatalog(catalog, [effect({ productIds: ["latte"], discount: { type: "price", value: 600 }, badge: null })]);
    expect(result.offers).toBeUndefined();
    expect(result.products[0]?.offer).toBeDefined();
    expect(result.products[0]?.offer).not.toHaveProperty("priceMinorAfter");
  });

  it("keeps the owner's sticker words on a product's own new price", () => {
    const result = applyOfferEffectsToCatalog(catalog, [effect({ productIds: ["latte"], discount: { type: "price", value: 400 }, badge: "hot", stickerText: { en: "SAVE", ar: "وفر" } })]);
    expect(result.offers).toMatchObject([{ item: "latte", stickerText: { en: "SAVE", ar: "وفر" } }]);
    expect(result.products[0]?.offer).toMatchObject({ priceMinorAfter: 400, stickerText: { en: "SAVE", ar: "وفر" } });
  });

  it.each([
    ["the old price shown on it", { priceMinorBefore: 700 }],
    ["its own photo", { imageAssetId: "photo" }],
    ["choices of its own", { options: [{ title: "Pick", values: ["A"] }] }],
  ])("keeps a one-product bundle with %s as a deal of its own", (_name, extra) => {
    const result = applyOfferEffectsToCatalog(catalog, [effect({ productIds: ["latte"], discount: { type: "price", value: 400 }, badge: null, title: "Deal", ...extra })]);
    expect(result.offers).toHaveLength(1);
    expect(result.products[0]?.offer).toBeUndefined();
  });
});
