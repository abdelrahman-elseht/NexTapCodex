import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { noGuestPrice, type CatalogProduct } from "../../apps/owner/screens/catalog/catalog-model";
import { siteDataFixture } from "../../workers/phase1-foundation/src/profile-ui/site/site-data-fixture";
import { siteCatalogData, type SiteData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";

interface Chip { label: string; image: string; size: number; category: string | null }
interface Mapped {
  CURRENCY: string;
  PRODUCTS: Array<{ id: string; section: string; name: string; price: number; desc: string; longDesc: string; photo: string; options: Array<{ id: string; label: string; choices: Array<{ id: string; label: string; price: number; soldOut: boolean }>; selection: string; max?: number; required: boolean }>; details?: { tags: string[]; facts: Array<{ label: string; value: string }>; includes: string[] } }>;
  SECTIONS: Array<{ id: string; title: string }>;
  OFFERS: Array<{ variant: string; title: string; price: string; detail: string; image: string; cta: string; cartProductId?: string; priceMinor?: number; was?: number; badge?: string }>;
  CHIPS: Chip[];
}
interface Adapter { map(data: SiteData, now: number): Mapped }

const context = createContext({});
runInContext(readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/catalog-data.js", import.meta.url), "utf8"), context);
const adapter = (context as unknown as { SiteCatalogData: Adapter }).SiteCatalogData;

// before the fixture offers end (2027-12-31)
const NOW = Date.parse("2026-12-08T18:35:00Z");

// The prototype's catalog.js constants, written out: the demo fixture must map to exactly these.
const PROTOTYPE_CHIPS: Chip[] = [
  { label: "All", image: "/profile-assets/site/assets/latte-art-card.avif", size: 44, category: null },
  { label: "Cold drinks", image: "/profile-assets/site/assets/pistachio-cloud-card.avif", size: 44, category: "cold" },
  { label: "Pastries", image: "/profile-assets/site/assets/croissant-card.avif", size: 44, category: "bakery" },
  { label: "Breakfast", image: "/profile-assets/site/assets/focaccia-card.avif", size: 44, category: "breakfast" },
  { label: "Beans", image: "/profile-assets/site/assets/iced-caramel-card.avif", size: 44, category: "beans" },
  { label: "Combos", image: "/profile-assets/site/assets/croissant-card.avif", size: 44, category: "combos" },
];
const PROTOTYPE_SECTIONS = [
  { id: "coffee", title: "Recommended in Coffee", lead: "Recommended in", name: "Coffee" },
  { id: "cold", title: "Recommended in Cold drinks", lead: "Recommended in", name: "Cold drinks" },
  { id: "bakery", title: "Recommended in Bakery", lead: "Recommended in", name: "Bakery" },
  { id: "breakfast", title: "Recommended in Breakfast", lead: "Recommended in", name: "Breakfast" },
  { id: "beans", title: "Recommended in Beans", lead: "Recommended in", name: "Beans" },
  { id: "combos", title: "Combos" },
];
const PROTOTYPE_PRODUCTS: Array<[string, string, string, number, string, string]> = [
  ["cappuccino", "coffee", "House cappuccino", 4.75, "Double espresso · silky milk", "/profile-assets/site/assets/latte-art-card.avif"],
  ["honey-oat-latte", "coffee", "Honey oat latte", 5.8, "Oat milk · wildflower honey", "/profile-assets/site/assets/pistachio-cloud-card.avif"],
  ["flat-white", "coffee", "Northside Flat White", 5.5, "Double espresso, silky oat milk", "/profile-assets/site/assets/flat-white-card.avif"],
  ["pour-over", "coffee", "Single-Origin Pour-over", 6, "Rotating beans, brewed to order", "/profile-assets/site/assets/pour-over-card.avif"],
  ["iced-caramel-latte", "cold", "Iced caramel latte", 5.4, "Espresso · milk · caramel", "/profile-assets/site/assets/iced-caramel-card.avif"],
  ["pistachio-cloud", "cold", "Pistachio cloud", 5.9, "Pistachio · rose · cold milk", "/profile-assets/site/assets/pistachio-cloud-card.avif"],
  ["cold-brew", "cold", "Cold brew", 4.5, "Placeholder item", "/profile-assets/site/assets/pistachio-cloud-card.avif"],
  ["iced-matcha", "cold", "Iced matcha", 5.2, "Placeholder item", "/profile-assets/site/assets/iced-caramel-card.avif"],
  ["butter-croissant", "bakery", "Butter croissant", 3.6, "Baked in small batches", "/profile-assets/site/assets/croissant-card.avif"],
  ["market-focaccia", "bakery", "Market focaccia", 8.5, "Vegetables · mozzarella", "/profile-assets/site/assets/focaccia-card.avif"],
  ["cardamom-bun", "bakery", "Cardamom Morning Bun", 4.25, "Laminated in-house, every morning", "/profile-assets/site/assets/morning-bun-card.avif"],
  ["avocado-toast", "breakfast", "Avocado toast", 9, "Sourdough · avocado · chili", "/profile-assets/site/assets/focaccia-card.avif"],
  ["halloumi-eggs", "breakfast", "Eggs and halloumi", 12, "Two eggs · grilled halloumi", "/profile-assets/site/assets/morning-bun-card.avif"],
  ["ethiopia-beans", "beans", "Ethiopia Yirgacheffe", 18, "Whole bean · floral · citrus", "/profile-assets/site/assets/espresso-bar-card.avif"],
  ["house-blend", "beans", "House blend 500 g", 22, "Whole bean · chocolate · nut", "/profile-assets/site/assets/espresso-bar-card.avif"],
  ["combo-breakfast-duo", "combos", "Breakfast duo", 11, "Avocado toast · cappuccino", "/profile-assets/site/assets/iced-caramel-card.avif"],
  ["combo-family-box", "combos", "Family box", 17.5, "Four items to share", "/profile-assets/site/assets/morning-bun-card.avif"],
  ["combo-beans-brew", "combos", "Beans and brew", 19.2, "Pour-over · Ethiopia beans", "/profile-assets/site/assets/pour-over-card.avif"],
];
const PROTOTYPE_OFFERS = [
  { variant: "glass", title: "A little extra", price: "20.00 EGP", detail: "Add a pastry to any latte, save 2.00 EGP", image: "/profile-assets/site/assets/iced-caramel-offer.avif", cta: "GET OFFER" },
  { variant: "glass", title: "A better morning", price: "8.00 EGP", detail: "Coffee and pastry", image: "/profile-assets/site/assets/croissant-offer.avif", cta: "GET OFFER" },
  // the bundle image is the first product photo; final-next shows offer-1 and offer-2 here (flagged in the missing-fields list)
  { variant: "glass", title: "Breakfast duo", price: "11.00 EGP", detail: "Avocado toast and a cappuccino", image: "/profile-assets/site/assets/iced-caramel-offer.avif", cta: "GET OFFER" },
  { variant: "glass", title: "Sweet pair", price: "8.00 EGP", detail: "Iced caramel latte and a cardamom bun", image: "/profile-assets/site/assets/croissant-offer.avif", cta: "GET OFFER" },
  { variant: "glass", title: "Family box", price: "17.50 EGP", detail: "Four items to share", image: "/profile-assets/site/assets/morning-bun-offer.avif", cta: "GET OFFER" },
  { variant: "glass", title: "Beans and brew", price: "19.20 EGP", detail: "Pour-over and Ethiopia beans", image: "/profile-assets/site/assets/pour-over-offer.avif", cta: "GET OFFER" },
];

describe("site catalog adapter", () => {
  it("leaves an item with no price off the menu, as the owner's screens say (noGuestPrice)", () => {
    const item = (id: string, priceMinor: number | null, priceVisible: boolean, options: unknown[] = []) => ({ id, title: { en: id }, categoryIds: ["c"], position: 0, visible: true, priceVisible, options, ...(priceMinor === null ? {} : { priceMinor }) });
    const sizes = [{ id: "size", title: { en: "Size" }, values: [{ label: { en: "Large" }, priceMinorDelta: 2000 }] }];
    const products = [item("priced", 4500, true), item("free", 0, true), item("unpriced", null, false), item("sized", null, false, sizes), item("price-hidden", 4500, false)];
    const data = { ...siteDataFixture, liveOffers: undefined, catalog: { categories: [{ id: "c", title: { en: "Coffee" }, position: 0 }], products, offers: [] } } as unknown as SiteData;
    const shown = adapter.map(data, NOW).PRODUCTS.map((product) => product.id);
    expect(shown).toEqual(["priced", "free"]);
    expect(products.filter((product) => !noGuestPrice({ priceMinor: null, ...product } as unknown as CatalogProduct)).map((product) => product.id)).toEqual(shown);
  });

  it("maps the demo fixture to the prototype constants", () => {
    const mapped = adapter.map(siteDataFixture, NOW);
    expect(mapped.CURRENCY).toBe("EGP");
    expect(mapped.SECTIONS).toEqual(PROTOTYPE_SECTIONS);
    expect(mapped.CHIPS).toEqual(PROTOTYPE_CHIPS);
    expect(mapped.OFFERS.map((offer) => ({ variant: offer.variant, title: offer.title, price: offer.price, detail: offer.detail, image: offer.image, cta: offer.cta }))).toEqual(PROTOTYPE_OFFERS);
    expect(mapped.PRODUCTS.map((p) => [p.id, p.section, p.name, p.price, p.desc, p.photo])).toEqual(PROTOTYPE_PRODUCTS);
  });

  it("maps prototype option prices, limits, sold out state, and details", () => {
    const mapped = adapter.map(siteDataFixture, NOW);
    const coffee = mapped.PRODUCTS[0]!;
    expect(coffee.options[0]).toMatchObject({ id: "size", selection: "single", required: true });
    expect(coffee.options[0]?.choices[1]).toMatchObject({ label: "Medium", price: 10, soldOut: false });
    expect(coffee.options[3]).toMatchObject({ id: "extras", selection: "multi", max: 3, required: false });
    expect(coffee.options[3]?.choices.find((choice) => choice.label === "Hazelnut syrup")).toMatchObject({ price: 8, soldOut: true });
    expect(coffee.details).toEqual({ tags: ["Contains caffeine"], facts: [{ label: "Ready in", value: "5 min" }, { label: "Serving", value: "1 person" }], includes: [] });
    expect(mapped.PRODUCTS[0]?.longDesc).toBe("Double espresso with silky steamed milk and a soft layer of foam.");
  });

  it("keeps item facts, defaults, prices and limits from a published catalog", () => {
    const data = siteCatalogData({
      pageId: "menu", revision: 1,
      categories: [{ id: "food", title: { en: "Food" }, position: 0 }],
      products: [{
        id: "soup", productCode: "SOUP", title: { en: "Soup" }, priceMinor: 1200,
        imageAssetId: null, categoryIds: ["food"], statusLabels: {}, position: 0,
        details: { tags: [{ en: "Vegan" }], facts: [{ label: { en: "Serving" }, value: { en: "300 ml" } }] },
        options: [
          { id: "size", title: { en: "Size" }, required: true, defaultValue: "Large", values: ["Regular", { label: "Large", priceMinorDelta: 250 }] },
          { id: "extras", title: { en: "Extras" }, selection: "multi", max: 2, values: ["Lemon", { label: "Bread", soldOut: true }] },
        ],
      }],
    }, undefined);
    const [soup] = adapter.map({ ...siteDataFixture, ...data }, NOW).PRODUCTS;
    expect(soup?.details).toMatchObject({ tags: ["Vegan"], facts: [{ label: "Serving", value: "300 ml" }] });
    expect(soup?.options).toMatchObject([
      { required: true, choices: [{ id: "Regular", price: 0 }, { id: "Large", price: 2.5 }] },
      { selection: "multi", max: 2, choices: [{ id: "Lemon", soldOut: false }, { id: "Bread", soldOut: true }] },
    ]);
  });

  it("gives each option group and choice the other language's label, so the cart can read a line saved on the other page", () => {
    const options = [{ id: "milk", title: { en: "Milk", ar: "الحليب" }, values: [{ label: { en: "Oat milk", ar: "حليب الشوفان" } }, "Whole"] }];
    const data = siteCatalogData({
      pageId: "menu", revision: 1,
      categories: [{ id: "drinks", title: { en: "Drinks" }, position: 0 }],
      products: [{ id: "latte", productCode: "LATTE", title: { en: "Latte", ar: "لاتيه" }, priceMinor: 900, imageAssetId: null, categoryIds: ["drinks"], statusLabels: {}, position: 0, options }],
    }, undefined);
    const en = adapter.map({ ...siteDataFixture, ...data }, NOW).PRODUCTS[0];
    const ar = adapter.map({ ...siteDataFixture, ...data, language: "ar" } as SiteData, NOW).PRODUCTS[0];
    expect(en?.options[0]).toMatchObject({ label: "Milk", alt: "الحليب", choices: [{ label: "Oat milk", alt: "حليب الشوفان" }, { label: "Whole", alt: "Whole" }] });
    expect(ar?.options[0]).toMatchObject({ label: "الحليب", alt: "Milk", choices: [{ label: "حليب الشوفان", alt: "Oat milk" }, { label: "Whole", alt: "Whole" }] });
  });

  it("falls back to English when an Arabic catalog label is empty", () => {
    const data = structuredClone(siteDataFixture) as unknown as SiteData;
    data.language = "ar";
    data.catalog.products[0]!.title = { en: "Soup", ar: "" };
    const product = adapter.map(data, NOW).PRODUCTS[0];
    expect(product?.name).toBe("Soup");
  });

  it("gives no group a preselected choice, whatever default the owner stored (owner, Dec 16)", () => {
    const data = structuredClone(siteDataFixture) as unknown as SiteData;
    (data.catalog.products[0] as unknown as { options: unknown[] }).options = [
      { id: "size", title: { en: "Size" }, values: [{ label: { en: "Small" } }, { label: { en: "Large" } }], required: true },
      { id: "milk", title: { en: "Milk" }, values: [{ label: { en: "Whole" } }, { label: { en: "Oat" } }], required: true, defaultValue: "Oat" },
      { id: "sugar", title: { en: "Sugar" }, values: ["None", "One"], defaultValue: "One" },
      { id: "extras", title: { en: "Extras" }, values: ["Shot", "Syrup"], selection: "multi", max: 2, defaultValue: "Shot" },
    ];
    for (const group of adapter.map(data, NOW).PRODUCTS[0]!.options) {
      expect(group).not.toHaveProperty("defaultId");
      expect(group).not.toHaveProperty("defaultIds");
    }
  });

  it("maps priced single and multi choices and keeps legacy string values free", () => {
    const data = structuredClone(siteDataFixture) as unknown as SiteData;
    (data.catalog.products[0] as unknown as { options: unknown[] }).options = [
        { id: "size", title: { en: "Size" }, values: [{ label: { en: "Regular" }, priceMinorDelta: 0 }, { label: { en: "Large" }, priceMinorDelta: 250 }, { label: "Sold out", priceMinorDelta: 100, soldOut: true }], defaultValue: "Sold out", required: true },
        { id: "extras", title: { en: "Extras" }, values: [{ label: "Shot", priceMinorDelta: 125 }, "Cinnamon"], selection: "multi", max: 2 },
      ];
    const product = adapter.map(data, NOW).PRODUCTS[0]!;
    expect(product.options[0]).toMatchObject({ required: true });
    expect(product.options[0]?.choices.map(({ label, price, soldOut }) => ({ label, price, soldOut }))).toEqual([
      { label: "Regular", price: 0, soldOut: false }, { label: "Large", price: 2.5, soldOut: false }, { label: "Sold out", price: 1, soldOut: true },
    ]);
    expect(product.options[1]).toMatchObject({ selection: "multi", max: 2 });
    expect(product.options[1]?.choices).toEqual([{ id: "Shot", label: "Shot", alt: "Shot", price: 1.25, soldOut: false }, { id: "Cinnamon", label: "Cinnamon", alt: "Cinnamon", price: 0, soldOut: false }]);
  });

  it("shows a choice linked to another item with that item's name, photo and price, and as sold out once it is gone", () => {
    const data = structuredClone(siteDataFixture) as unknown as SiteData;
    const products = data.catalog.products as unknown as Array<{ id: string; title: Record<string, string>; options: unknown[] }>;
    products.find((p) => p.id === "cold-brew")!.title = { en: "Nitro cold brew" };
    products[0]!.options = [
      { id: "extras", title: { en: "Add-ons" }, values: [{ label: { en: "Cold brew" }, productId: "cold-brew" }, { label: { en: "Croissant" }, productId: "butter-croissant", priceMinorDelta: 0 }, { label: { en: "Gone" }, productId: "no-such-item" }], selection: "multi", max: 2 },
      { id: "side", title: { en: "Side" }, values: [{ label: { en: "Cold brew" }, productId: "cold-brew" }, { label: { en: "Water" } }], defaultValue: "Cold brew" },
    ];
    const [extras, side] = adapter.map(data, NOW).PRODUCTS[0]!.options as Array<{ choices: Array<{ id: string; label: string; price: number; soldOut: boolean; photo?: string }> }>;
    expect(extras!.choices).toEqual([
      { id: "Nitro cold brew", label: "Nitro cold brew", alt: "Nitro cold brew", price: 4.5, soldOut: false, photo: expect.stringContaining("/") },
      { id: "Butter croissant", label: "Butter croissant", alt: expect.any(String), price: 0, soldOut: false, photo: expect.stringContaining("/") },
      { id: "Gone", label: "Gone", alt: "Gone", price: 0, soldOut: true },
    ]);
    expect(side!.choices[0]).toMatchObject({ id: "Nitro cold brew", soldOut: false });
  });

  it("drops offers that have ended and keeps live ones", () => {
    const ended = adapter.map(siteDataFixture, Date.parse("2028-01-01T00:00:00Z"));
    expect(ended.OFFERS).toEqual([]);
  });

  it("maps a product offer onto its product card: after price, struck-through before price, and sticker", () => {
    const data: SiteData = structuredClone(siteDataFixture);
    data.liveOffers = {
      products: { cappuccino: { stickerText: { en: "HOT DEAL", ar: "عرض ساخن" }, priceMinorAfter: 399, priceMinorBefore: 475, discount: { type: "fixed", value: 76 }, badge: "hot", endsAtUtc: "2027-01-01T00:00:00Z" } },
      offers: [],
    };
    const mapped = adapter.map(data, NOW);
    expect(mapped.PRODUCTS.find((p) => p.id === "cappuccino")).toMatchObject({ price: 3.99, was: 4.75, badge: "hot", stickerLabel: "HOT DEAL" });
  });

  it("keeps product offers off the offers row, which lists bundle offers only (final-next)", () => {
    const data: SiteData = structuredClone(siteDataFixture);
    data.liveOffers = {
      products: { cappuccino: { priceMinorAfter: 399, priceMinorBefore: 475, discount: { type: "fixed", value: 76 }, badge: "hot", endsAtUtc: "2027-01-01T00:00:00Z" } },
      offers: [],
    };
    expect(adapter.map(data, NOW).OFFERS).toEqual([]);
  });

  it("keeps bundle identity and fixed price on the offer card for cart ordering", () => {
    const data = structuredClone(siteDataFixture);
    const mapped = adapter.map(data, NOW);
    expect(mapped.OFFERS[0]).toMatchObject({ title: "A little extra", cartProductId: "__bundle_offer_0", priceMinor: 2000 });
  });

  it("maps bundle original price, badge, and independent image for the home offer cards", () => {
    const data: SiteData = structuredClone(siteDataFixture);
    // the published catalog's offers are read only when no live schedule offers are embedded (the fixture embeds some)
    data.liveOffers = null;
    data.catalog.offers = [{ productIds: ["cappuccino"], title: "Breakfast", description: "Save today", priceMinor: 400, priceMinorBefore: 500, badge: "family", imageAssetId: "sticker-image", stickerText: { en: "FAMILY DEAL", ar: "عرض عائلي" }, endsAtUtc: "2027-01-01T00:00:00Z" }];
    const mapped = adapter.map(data, NOW).OFFERS[0];
    expect(mapped).toMatchObject({ was: 5, badge: "family", image: "/media/sticker-image.avif", stickerLabel: "FAMILY DEAL" });
  });

  it("shows no original price or sticker label for a bundle the owner gave no original price", () => {
    const data: SiteData = structuredClone(siteDataFixture);
    data.liveOffers = null;
    data.catalog.offers = [{ productIds: ["cappuccino"], title: "Breakfast", priceMinor: 400, badge: null, endsAtUtc: "2027-01-01T00:00:00Z" }];
    const mapped = adapter.map(data, NOW).OFFERS[0];
    expect(mapped).not.toHaveProperty("was");
    expect(mapped?.price).toBe("4.00 EGP");
  });

  it("maps a different catalog: 3 categories, 7 products, no photo, no options, 3 option groups, no offers", () => {
    const data: SiteData = {
      publicPageSlug: null,
      currency: "EGP",
      catalog: {
        pageId: "alt",
        categories: [
          { id: "hot", title: { en: "Hot" }, position: 1 },
          { id: "food", title: { en: "Food" }, position: 0 },
          { id: "empty", title: { en: "Empty" }, position: 2 },
        ],
        products: [
          { id: "p1", productCode: "p1", title: { en: "Soup" }, description: { en: "Warm" }, options: [], position: 0, imageAssetId: "img-1", imageWindowSrc: "/media/img-1-window.avif", categoryIds: ["food"], priceMinor: 1200 },
          { id: "p2", productCode: "p2", title: { en: "Tea" }, description: { en: "Black" }, options: [], position: 1, imageAssetId: "img-legacy", categoryIds: ["hot"], priceMinor: 300 },
          { id: "p3", productCode: "p3", title: { en: "Latte" }, description: { en: "Milk" }, position: 2, imageAssetId: null, categoryIds: ["hot"], priceMinor: 500,
            options: [
              { id: "size", title: { en: "Size" }, values: ["S", "M", "L"] },
              { id: "milk", title: { en: "Milk" }, values: [{ en: "Oat" }, { en: "Dairy" }] },
              { id: "shots", title: { en: "Shots" }, values: ["1", "2"], defaultValue: "2" },
            ] },
          { id: "p4", productCode: "p4", title: { en: "Hidden" }, description: { en: "x" }, options: [], position: 3, imageAssetId: null, categoryIds: ["food"], priceMinor: 900, visible: false },
          { id: "p5", productCode: "p5", title: { en: "No price" }, description: { en: "x" }, options: [], position: 4, imageAssetId: null, categoryIds: ["food"], priceMinor: null },
          { id: "p6", productCode: "p6", title: { en: "Toast" }, description: { en: "Butter" }, options: [], position: 5, imageAssetId: "img-6", categoryIds: ["food"], priceMinor: 450 },
          { id: "p7", productCode: "p7", title: { en: "Cake" }, description: { en: "Lemon" }, options: [], position: 6, imageAssetId: "img-7", categoryIds: ["food", "hot"], priceMinor: 700 },
        ],
      },
      liveOffers: null,
      media: {},
      presentation: {},
      settings: { orderModes: [], charges: null, whatsapp: "", business: { name: "Test", area: "" } },
    };
    const mapped = adapter.map(data, NOW);
    expect(mapped.SECTIONS.map((s) => s.id)).toEqual(["food", "hot"]);
    expect(mapped.PRODUCTS.map((p) => `${p.section}:${p.id}`)).toEqual(["food:p1", "food:p6", "food:p7", "hot:p2", "hot:p3", "hot:p7"]);
    expect(mapped.PRODUCTS.find((p) => p.id === "p2")).toMatchObject({ photo: "/media/img-legacy.avif" });
    expect(mapped.PRODUCTS.find((p) => p.id === "p2")).toHaveProperty("windowPhoto", undefined);
    expect(mapped.PRODUCTS.find((p) => p.id === "p1")).toMatchObject({ photo: "/media/img-1.avif", windowPhoto: "/media/img-1-window.avif" });
    expect(mapped.PRODUCTS.find((p) => p.id === "p2")?.options).toEqual([]);
    expect(mapped.PRODUCTS.find((p) => p.id === "p3")?.options.map((g) => g.label)).toEqual(["Size", "Milk", "Shots"]);
    expect(mapped.OFFERS).toEqual([]);
    // no presentation chips: All plus one chip per category, in position order
    expect(mapped.CHIPS.map((c) => [c.label, c.category])).toEqual([["All", null], ["Food", "food"], ["Hot", "hot"], ["Empty", "empty"]]);
    // All skips img-1, which the Food chip already shows, and takes the next photo no chip uses
    expect(mapped.CHIPS[1]?.image).toBe("/media/img-1.avif");
    expect(mapped.CHIPS[0]?.image).toBe("/media/img-6.avif");
    expect(mapped.CHIPS[3]?.image).toBe("");
  });

  it("gives a bundle its tags, facts and option groups for its item window (final-next's Family box)", () => {
    const mapped = adapter.map(structuredClone(siteDataFixture), NOW);
    const family = mapped.OFFERS.find((offer) => offer.title === "Family box") as unknown as {
      details: { tags: string[]; facts: Array<{ label: string; value: string }> };
      options: Array<{ label: string; required: boolean; choices: Array<{ label: string }> }>;
      enhanced: boolean;
    };
    expect(family.details).toMatchObject({ tags: ["Combo"], facts: [{ label: "Ready in", value: "10 min" }] });
    expect(family.options.map((group) => [group.label, group.required])).toEqual([["Choose your drink", true], ["Choose your pastry", true], ["Make it large", false]]);
    expect(family.options[0]?.choices.map((choice) => choice.label)).toEqual(["Latte", "Cappuccino", "Iced latte", "Spanish latte"]);
    expect(family.enhanced).toBe(true);
  });

  it("keeps a bundle without option groups a plain item window", () => {
    const data: SiteData = structuredClone(siteDataFixture);
    data.liveOffers = null;
    data.catalog.offers = [{ productIds: ["cappuccino"], title: "Breakfast", priceMinor: 400, badge: null, endsAtUtc: "2027-01-01T00:00:00Z" }];
    const mapped = adapter.map(data, NOW).OFFERS[0] as unknown as { options: unknown[]; enhanced: boolean };
    expect(mapped.options).toEqual([]);
    expect(mapped.enhanced).toBe(false);
  });

  it("marks an item sold out only until its 04:00 reset, and a bundle that contains it", () => {
    const data: SiteData = structuredClone(siteDataFixture);
    data.liveOffers = null;
    const cappuccino = data.catalog.products.find((product) => product.id === "cappuccino")!;
    cappuccino.soldOutUntilUtc = "2026-12-09T02:00:00.000Z";
    data.catalog.offers = [{ productIds: ["cappuccino"], title: "Breakfast", priceMinor: 400, badge: null, endsAtUtc: "2027-01-01T00:00:00Z" }];
    const before = adapter.map(data, NOW) as unknown as { PRODUCTS: Array<{ id: string; soldOut?: boolean }>; OFFERS: Array<{ soldOut?: boolean }> };
    expect(before.PRODUCTS.find((product) => product.id === "cappuccino")?.soldOut).toBe(true);
    expect(before.PRODUCTS.find((product) => product.id === "flat-white")?.soldOut).toBeUndefined();
    expect(before.OFFERS[0]?.soldOut).toBe(true);
    const after = adapter.map(data, Date.parse("2026-12-09T02:00:00.000Z")) as unknown as { PRODUCTS: Array<{ id: string; soldOut?: boolean }> };
    expect(after.PRODUCTS.find((product) => product.id === "cappuccino")?.soldOut).toBeUndefined();
  });
});
