import { describe, expect, it } from "vitest";
import type { PublishedCatalog } from "../../workers/phase1-foundation/src/domain/catalog";
import { offerOptionGroups } from "../../workers/phase1-foundation/src/domain/offer-options";
import { priceOrder, type PricingSource } from "../../workers/phase1-foundation/src/domain/order-pricing";
import { applyOfferEffectsToCatalog } from "../../workers/phase1-foundation/src/domain/schedule-effects";
import { optionGroups } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";

const size = { id: "size", title: { en: "Size", ar: "الحجم" }, required: true, values: [
  { label: { en: "Small", ar: "صغير" } }, { label: { en: "Large", ar: "كبير" }, priceMinorDelta: 1500 }] };
const extras = { id: "extras", title: { en: "Extras", ar: "إضافات" }, selection: "multi", max: 2, values: [
  { label: { en: "Cream", ar: "كريمة" }, priceMinorDelta: 500 }] };
const item = (id: string, en: string, ar: string, options: unknown[] = []) =>
  ({ id, productCode: id, title: { en, ar }, priceMinor: 6000, options, categoryIds: ["c"], position: 1, imageAssetId: null });
const latte = item("latte", "Latte", "لاتيه", [size, extras]);
const mocha = item("mocha", "Mocha", "موكا", [size, extras]);
const cake = item("cake", "Cheesecake", "تشيز كيك");
const catalog = { pageId: "p", revision: 1, categories: [{ id: "c", title: { en: "Coffee" }, position: 1 }], products: [latte, mocha, cake] } as unknown as PublishedCatalog;
const groups = (offer: { productIds: string[]; options?: unknown[] }) => optionGroups(offerOptionGroups(offer, catalog.products));
const titles = (offer: { productIds: string[]; options?: unknown[] }) => groups(offer).map((group) => group.title.en);

describe("an offer's own window asks for its items' choices", () => {
  it("says whose each group is when several items come together", () => {
    expect(titles({ productIds: ["latte", "mocha", "cake"] })).toEqual(["Latte – Size", "Latte – Extras", "Mocha – Size", "Mocha – Extras"]);
    expect(groups({ productIds: ["latte", "mocha"] })[2]!.title.ar).toBe("موكا – الحجم");
    expect(new Set(groups({ productIds: ["latte", "mocha"] }).map((group) => group.id)).size).toBe(4);
  });

  it("keeps one item's own group names, with the offer's groups after them", () => {
    const gift = { id: "gift", title: { en: "Free with it" }, values: ["Biscuit"] };
    expect(titles({ productIds: ["latte"], options: [gift] })).toEqual(["Size", "Extras", "Free with it"]);
    // a group the offer defines under the same name stands instead of the item's
    expect(titles({ productIds: ["latte"], options: [{ id: "own", title: { en: "size" }, values: ["Cup"] }] })).toEqual(["Extras", "size"]);
  });

  it("leaves an offer of items without choices as it was", () => {
    expect(offerOptionGroups({ productIds: ["cake"] }, catalog.products)).toBeUndefined();
  });

  it("keeps the offer orderable when its items need more choices than an order line carries", () => {
    const many = Array.from({ length: 9 }, (_, index) => item(`d${index}`, `Drink ${index}`, `مشروب ${index}`, [size]));
    expect(offerOptionGroups({ productIds: many.map((product) => product.id) }, many as unknown as PublishedCatalog["products"])).toBeUndefined();
  });

  it("cuts a long item name so the order line still holds the choice, and never gives two groups one name", () => {
    const long = "Iced Spanish latte with salted caramel and extra cold foam";
    const two = [item("a", `${long} A`, `${long} A`, [size]), item("b", `${long} B`, `${long} B`, [size])] as unknown as PublishedCatalog["products"];
    const made = optionGroups(offerOptionGroups({ productIds: ["a", "b"] }, two)).map((group) => group.title.en!);
    expect(new Set(made).size).toBe(2);
    for (const title of made) expect(Array.from(`${title}: Large`).length).toBeLessThanOrEqual(60);
  });

  it("is priced by the server as the offer's price plus the choices", () => {
    const published = applyOfferEffectsToCatalog(catalog, [{ kind: "offer", generation: 1, timezone: "Africa/Cairo", endsAtUtc: "2099-01-01T00:00:00Z",
      payload: { productIds: ["latte", "mocha"], discount: { type: "price", value: 9000 }, badge: "combo", title: "Two coffees" } }]);
    const source = { products: published.products, categories: published.categories, offers: published.offers, liveOffers: null,
      charges: null, deals: [], best: false, currency: "EGP" } as unknown as PricingSource;
    const priced = priceOrder(source, [{ id: "__bundle_offer_0", name: "Two coffees", quantity: 1, options: ["Latte – Size: Large", "Mocha – Size: Small", "Mocha – Extras: Cream"] }],
      { mode: "dine_in", now: new Date("2026-12-25T10:00:00Z"), timeZone: "Africa/Cairo", language: "en" });
    expect(priced?.lines[0]).toMatchObject({ lineMinor: 9000 + 1500 + 500 });
    expect(priced?.lines[0]?.problem).toBeUndefined();
  });
});
