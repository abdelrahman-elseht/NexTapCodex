// Demo site data equal to the final-next prototype's DATA block (src/app.js: PRODUCTS, SECTIONS, OFFERS, CHIPS, option groups).
// Used by the local preview (/local/preview/site) so the page diffs to ~0 against final-next. Excludes real catalogs (slice 3).
// Final-next fields with no matching SiteData field (offer and item badges, item was-prices, offer images) are listed in
// E:/nextap-tmp/rebase/step0b-missing-fields.md, not invented here.
import type { SiteData } from "./site-data";
import { demoPhotoPreviews } from "./demo-photo-previews";
import { previewFrame } from "./photo-preview-svg";

// Iced has its own photo: picking it turns the item window to the iced caramel photo.
const coffeeOptions = [
  { id: "size", title: { en: "Size" }, values: [{ label: { en: "Small" }, priceMinorDelta: 0 }, { label: { en: "Medium" }, priceMinorDelta: 1000 }, { label: { en: "Large" }, priceMinorDelta: 1800 }], defaultValue: "Small", required: true },
  { id: "milk", title: { en: "Milk" }, values: [{ label: { en: "Full cream" }, priceMinorDelta: 0 }, { label: { en: "Skimmed" }, priceMinorDelta: 0 }, { label: { en: "Oat" }, priceMinorDelta: 1500 }, { label: { en: "Almond" }, priceMinorDelta: 1500 }, { label: { en: "Lactose-free" }, priceMinorDelta: 1000 }], defaultValue: "Full cream", required: true },
  { id: "temperature", title: { en: "Temperature" }, values: [{ label: { en: "Hot" }, priceMinorDelta: 0 }, { label: { en: "Iced" }, priceMinorDelta: 500, imageAssetId: "iced-caramel-window" }], defaultValue: "Hot" },
  { id: "extras", title: { en: "Extras" }, values: [{ label: { en: "Extra shot" }, priceMinorDelta: 1200 }, { label: { en: "Vanilla syrup" }, priceMinorDelta: 800 }, { label: { en: "Caramel syrup" }, priceMinorDelta: 800 }, { label: { en: "Hazelnut syrup" }, priceMinorDelta: 800, soldOut: true }, { label: { en: "Whipped cream" }, priceMinorDelta: 600 }], selection: "multi" as const, max: 3 },
];
const foodOptions = [
  { id: "warm", title: { en: "Warm it up" }, values: ["No", "Yes"], defaultValue: "No" },
  { id: "addons", title: { en: "Add-ons" }, values: [{ label: "Butter", priceMinorDelta: 500 }, { label: "Jam", priceMinorDelta: 500 }, { label: "Cheese", priceMinorDelta: 1200 }, { label: { en: "Cold brew" }, productId: "cold-brew" }], selection: "multi" as const, max: 2 },
];
const option = (label: string, priceMinorDelta: number) => ({ label: { en: label }, priceMinorDelta });
// final-next's bundle window: a Combo tag and a Ready in fact above the combo option groups
const comboBundleDetails = { tags: [{ en: "Combo", ar: "كومبو" }], facts: [{ label: { en: "Ready in", ar: "جاهز خلال" }, value: { en: "10 min", ar: "10 دقيقة" } }] };
// combo items: one drink, one pastry, and an optional upgrade; no milk or temperature. The butter croissant is the menu's own
// item (productId), included in the combo price; the food add-ons offer the menu's cold brew at its own price.
const comboOptions = [
  { id: "drink", title: { en: "Choose your drink" }, values: [option("Latte", 0), option("Cappuccino", 0), option("Iced latte", 500), option("Spanish latte", 1000)], defaultValue: "Latte", required: true },
  { id: "pastry", title: { en: "Choose your pastry" }, values: [{ ...option("Butter croissant", 0), productId: "butter-croissant" }, option("Pain au chocolat", 600), option("Almond croissant", 1200)], defaultValue: "Butter croissant", required: true },
  { id: "large", title: { en: "Make it large" }, values: [option("No", 0), option("Yes", 1500)], defaultValue: "No" },
];

const product = (id: string, categoryId: string, position: number, name: string, priceMinor: number, summary: string, description: string, imageAssetId: string) => {
  const drink = categoryId === "coffee" || categoryId === "cold";
  const tags = drink ? ["Contains caffeine"] : categoryId === "bakery" || categoryId === "breakfast" ? ["Made fresh daily"] : ["Small batch"];
  return {
    id, productCode: id, title: { en: name }, description: { en: description }, summary,
    options: drink ? coffeeOptions : foodOptions,
    details: { tags, facts: [{ label: "Ready in", value: drink ? "5 min" : "10 min" }, { label: "Serving", value: "1 person" }] },
    position, imageAssetId, imageWindowSrc: `/profile-assets/site/assets/${imageAssetId}-window.avif`, categoryIds: [categoryId], priceMinor,
  };
};
const combo = (id: string, position: number, name: string, priceMinor: number, summary: string, description: string, includes: string[], imageAssetId: string) => {
  const base = product(id, "combos", position, name, priceMinor, summary, description, imageAssetId);
  return { ...base, options: comboOptions, details: { ...base.details, includes } };
};

const fixtureBase = {
  publicPageSlug: null,
  currency: "EGP",
  catalog: {
    pageId: "demo",
    categories: [
      { id: "coffee", title: { en: "Coffee" }, position: 0 },
      { id: "cold", title: { en: "Cold drinks" }, position: 1 },
      { id: "bakery", title: { en: "Bakery" }, position: 2 },
      { id: "breakfast", title: { en: "Breakfast" }, position: 3 },
      { id: "beans", title: { en: "Beans" }, position: 4 },
      { id: "combos", title: { en: "Combos" }, position: 5 },
    ],
    products: [
      // The demo's one item with more than one photo, so the item window's carousel and dots can be seen; every other item has one photo.
      { ...product("cappuccino", "coffee", 0, "House cappuccino", 475, "Double espresso · silky milk", "Double espresso with silky steamed milk and a soft layer of foam.", "latte-art"),
        photos: ["/profile-assets/site/assets/latte-art-window.avif", "/profile-assets/site/assets/espresso-bar-window.avif", "/profile-assets/site/assets/flat-white-window.avif"] },
      product("honey-oat-latte", "coffee", 1, "Honey oat latte", 580, "Oat milk · wildflower honey", "Double espresso, oat milk, and wildflower honey. Smooth, softly sweet, and served hot or iced.", "pistachio-cloud"),
      product("flat-white", "coffee", 2, "Northside Flat White", 550, "Double espresso, silky oat milk", "Double espresso with silky oat milk.", "flat-white"),
      product("pour-over", "coffee", 3, "Single-Origin Pour-over", 600, "Rotating beans, brewed to order", "Rotating single-origin beans, brewed to order.", "pour-over"),
      product("iced-caramel-latte", "cold", 4, "Iced caramel latte", 675, "Espresso · milk · caramel", "Espresso over milk and caramel, poured over ice.", "iced-caramel"),
      product("pistachio-cloud", "cold", 5, "Pistachio cloud", 590, "Pistachio · rose · cold milk", "Pistachio and rose over cold milk, finished with a light cloud of foam.", "pistachio-cloud"),
      // PLACEHOLDER items from final-next, not in the Figma file yet
      product("cold-brew", "cold", 6, "Cold brew", 450, "Placeholder item", "Placeholder description. Replace with the real item.", "pistachio-cloud"),
      product("iced-matcha", "cold", 7, "Iced matcha", 520, "Placeholder item", "Placeholder description. Replace with the real item.", "iced-caramel"),
      product("butter-croissant", "bakery", 8, "Butter croissant", 450, "Baked in small batches", "Laminated in-house and baked in small batches every morning.", "croissant"),
      product("market-focaccia", "bakery", 9, "Market focaccia", 850, "Vegetables · mozzarella", "Warm focaccia with seasonal vegetables and fresh mozzarella.", "focaccia"),
      product("cardamom-bun", "bakery", 10, "Cardamom Morning Bun", 425, "Laminated in-house, every morning", "Laminated in-house, every morning.", "morning-bun"),
      product("avocado-toast", "breakfast", 11, "Avocado toast", 1000, "Sourdough · avocado · chili", "Toasted sourdough, smashed avocado, lime, and a little chili flake.", "focaccia"),
      product("halloumi-eggs", "breakfast", 12, "Eggs and halloumi", 1600, "Two eggs · grilled halloumi", "Two soft eggs with grilled halloumi and warm bread. Made for sharing.", "morning-bun"),
      product("ethiopia-beans", "beans", 13, "Ethiopia Yirgacheffe", 2250, "Whole bean · floral · citrus", "250 g of whole beans. Floral and citrus, roasted in small batches.", "espresso-bar"),
      product("house-blend", "beans", 14, "House blend 500 g", 3000, "Whole bean · chocolate · nut", "500 g of our house blend. Chocolate and nut, good as espresso or as filter.", "espresso-bar"),
      combo("combo-breakfast-duo", 15, "Breakfast duo", 1375, "Avocado toast · cappuccino", "Avocado toast and a cappuccino, together for less.", ["Avocado toast", "House cappuccino"], "iced-caramel"),
      combo("combo-family-box", 16, "Family box", 2185, "Four items to share", "Four items to share.", ["Market focaccia", "Butter croissant", "Cardamom Morning Bun", "Northside Flat White"], "morning-bun"),
      combo("combo-beans-brew", 17, "Beans and brew", 2400, "Pour-over · Ethiopia beans", "A pour-over brew and 250 g of Ethiopia Yirgacheffe.", ["Single-Origin Pour-over", "Ethiopia Yirgacheffe"], "pour-over"),
    ],
  },
  liveOffers: {
    products: {
      "iced-caramel-latte": { discount: { type: "percent", value: 20 }, priceMinorBefore: 675, priceMinorAfter: 540, badge: null, stickerText: { en: "OFF", ar: "خصم" }, endsAtUtc: "2027-12-31T00:00:00Z" },
      "butter-croissant": { discount: { type: "percent", value: 20 }, priceMinorBefore: 450, priceMinorAfter: 360, badge: null, stickerText: { en: "OFF", ar: "خصم" }, endsAtUtc: "2027-12-31T00:00:00Z" },
      "avocado-toast": { discount: { type: "percent", value: 10 }, priceMinorBefore: 1000, priceMinorAfter: 900, badge: null, stickerText: { en: "OFF", ar: "خصم" }, endsAtUtc: "2027-12-31T00:00:00Z" },
      "halloumi-eggs": { discount: { type: "percent", value: 25 }, priceMinorBefore: 1600, priceMinorAfter: 1200, badge: "family", stickerText: { en: "FAMILY DEAL", ar: "عرض عائلي" }, endsAtUtc: "2027-12-31T00:00:00Z" },
      "ethiopia-beans": { discount: { type: "percent", value: 20 }, priceMinorBefore: 2250, priceMinorAfter: 1800, badge: "limited", stickerText: { en: "LIMITED", ar: "محدود" }, endsAtUtc: "2027-12-31T00:00:00Z" },
      "house-blend": { discount: { type: "percent", value: 27 }, priceMinorBefore: 3000, priceMinorAfter: 2200, badge: "new", stickerText: { en: "NEW", ar: "جديد" }, endsAtUtc: "2027-12-31T00:00:00Z" },
      "combo-breakfast-duo": { discount: { type: "percent", value: 20 }, priceMinorBefore: 1375, priceMinorAfter: 1100, badge: "combo", stickerText: { en: "COMBO", ar: "كومبو" }, endsAtUtc: "2027-12-31T00:00:00Z" },
      "combo-family-box": { discount: { type: "percent", value: 20 }, priceMinorBefore: 2185, priceMinorAfter: 1750, badge: "family", stickerText: { en: "FAMILY DEAL", ar: "عرض عائلي" }, endsAtUtc: "2027-12-31T00:00:00Z" },
      "combo-beans-brew": { discount: { type: "percent", value: 20 }, priceMinorBefore: 2400, priceMinorAfter: 1920, badge: "combo", stickerText: { en: "COMBO", ar: "كومبو" }, endsAtUtc: "2027-12-31T00:00:00Z" },
    },
    offers: [
      // productIds give the bundle's photo (unless imageAssetId is set) and its prices; final-next lists no items for "A little extra" (details.includes is empty, so no Includes line).
      { productIds: ["iced-caramel-latte", "butter-croissant"], title: "A little extra", description: "Add a pastry to any latte, save 2.00 EGP", priceMinor: 2000, badge: null, stickerText: { en: "OFF", ar: "خصم" }, imageAssetId: "iced-caramel-offer", details: { ...comboBundleDetails, includes: [] }, options: comboOptions, endsAtUtc: "2027-12-31T00:00:00Z" },
      { productIds: ["butter-croissant", "flat-white"], title: "A better morning", description: "Coffee and pastry", priceMinor: 800, priceMinorBefore: 910, badge: null, stickerText: { en: "OFF", ar: "خصم" }, imageAssetId: "croissant-offer", details: comboBundleDetails, options: comboOptions, endsAtUtc: "2027-12-31T00:00:00Z" },
      { productIds: ["avocado-toast", "cappuccino"], title: "Breakfast duo", description: "Avocado toast and a cappuccino", priceMinor: 1100, priceMinorBefore: 1375, badge: "combo", stickerText: { en: "COMBO", ar: "كومبو" }, imageAssetId: "iced-caramel-offer", details: comboBundleDetails, options: comboOptions, endsAtUtc: "2027-12-31T00:00:00Z" },
      { productIds: ["iced-caramel-latte", "cardamom-bun"], title: "Sweet pair", description: "Iced caramel latte and a cardamom bun", priceMinor: 800, priceMinorBefore: 965, badge: null, stickerText: { en: "OFF", ar: "خصم" }, imageAssetId: "croissant-offer", details: comboBundleDetails, options: comboOptions, endsAtUtc: "2027-12-31T00:00:00Z" },
      { productIds: ["market-focaccia", "butter-croissant", "cardamom-bun", "flat-white"], imageAssetId: "morning-bun-offer", title: "Family box", description: "Four items to share", priceMinor: 1750, priceMinorBefore: 2185, badge: "family", stickerText: { en: "FAMILY DEAL", ar: "عرض عائلي" }, details: comboBundleDetails, options: comboOptions, endsAtUtc: "2027-12-31T00:00:00Z" },
      { productIds: ["pour-over", "ethiopia-beans"], imageAssetId: "pour-over-offer", title: "Beans and brew", description: "Pour-over and Ethiopia beans", priceMinor: 1920, priceMinorBefore: 2400, badge: "limited", stickerText: { en: "LIMITED", ar: "محدود" }, details: comboBundleDetails, options: comboOptions, endsAtUtc: "2027-12-31T00:00:00Z" },
    ],
  },
  media: {
    "latte-art": "/profile-assets/site/assets/latte-art-card.avif",
    "pistachio-cloud": "/profile-assets/site/assets/pistachio-cloud-card.avif",
    "flat-white": "/profile-assets/site/assets/flat-white-card.avif",
    "pour-over": "/profile-assets/site/assets/pour-over-card.avif",
    "iced-caramel": "/profile-assets/site/assets/iced-caramel-card.avif",
    // the Iced choice's photo: published pages point a choice photo at its item-window file
    "iced-caramel-window": "/profile-assets/site/assets/iced-caramel-window.avif",
    croissant: "/profile-assets/site/assets/croissant-card.avif",
    focaccia: "/profile-assets/site/assets/focaccia-card.avif",
    "morning-bun": "/profile-assets/site/assets/morning-bun-card.avif",
    "espresso-bar": "/profile-assets/site/assets/espresso-bar-card.avif",
    "iced-caramel-offer": "/profile-assets/site/assets/iced-caramel-offer.avif",
    "croissant-offer": "/profile-assets/site/assets/croissant-offer.avif",
    "morning-bun-offer": "/profile-assets/site/assets/morning-bun-offer.avif",
    "pour-over-offer": "/profile-assets/site/assets/pour-over-offer.avif",
  },
  presentation: {
    sectionHeadings: { combos: { en: "Combos" } },
    chips: [
      { label: "All", imageAssetId: "latte-art", category: null },
      { label: "Cold drinks", imageAssetId: "pistachio-cloud", category: "cold" },
      { label: "Pastries", imageAssetId: "croissant", category: "bakery" },
      { label: "Breakfast", imageAssetId: "focaccia", category: "breakfast" },
      { label: "Beans", imageAssetId: "iced-caramel", category: "beans" },
      { label: "Combos", imageAssetId: "croissant", category: "combos" },
    ],
  },
  settings: {
    orderModes: [
      { id: "dine_in", label: { en: "On-site", ar: "داخل المكان" } },
      { id: "delivery", label: { en: "Delivery", ar: "توصيل" } },
      { id: "pickup", label: { en: "Pickup", ar: "استلام" } },
    ],
    // final-next: tax 14% of the subtotal; on-site service and delivery fee are a flat 1.14 EGP each (pickup has no fee).
    charges: { onsite: { taxPercent: 14, servicePercent: 12 }, delivery: { taxPercent: 14, deliveryFeeMinor: 114 }, pickup: { taxPercent: 14 } },
    whatsapp: "https://wa.me/201004060919",
    business: { name: "Northside Coffee", area: "Queen Street West, Cairo" },
  },
} as unknown as SiteData;

// Blurred previews of the card and offer photos by media id (SiteData.previews); the same demo photo files as media above.
const demoCatalogPreviews = Object.fromEntries(Object.entries(fixtureBase.media).flatMap(([id, src]) => {
  const preview = demoPhotoPreviews[src.replace(/^.*\//, "").replace(/\.avif$/, "")];
  return preview ? [[id, preview]] : [];
}));

export const siteDataFixture: SiteData = { ...fixtureBase, previews: demoCatalogPreviews, previewFrame: previewFrame() };
