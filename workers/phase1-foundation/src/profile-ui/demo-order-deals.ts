// The demo café's 15 sample checkout offers (profile-view `orderDeals`), one of each shape the offer builder makes, on the
// demo catalog's items (site-data-fixture.ts ids; demo prices are minor units, so 2000 is 20.00 EGP). Used by the customer
// demo (demo-fixtures.ts) and seeded into the public demo's page (tests/fixtures/public-demo/owner-link.sql, kept equal by
// tests/unit/demo-order-deals.test.ts). Excludes the rules (domain/order-deals.ts) and the item and combo offers (schedules).
import type { OrderDeal } from "../domain/order-deals";

const HOT = ["cappuccino", "honey-oat-latte", "flat-white", "pour-over"];
const COLD = ["iced-caramel-latte", "pistachio-cloud", "cold-brew", "iced-matcha"];
const BAKERY = ["butter-croissant", "market-focaccia", "cardamom-bun"];

/** Names the guest sees, by page language; an offer without one shows the made-up label ("Buy 2 get 1 free"). */
const NAMES: Record<string, { en: string; ar: string }> = {
  "fd-weekend": { en: "Weekend free delivery", ar: "توصيل مجاني في الويك إند" },
  "coffee-bun": { en: "Free bun with any coffee", ar: "بن الهال مجانًا مع أي قهوة" },
  "beans-half": { en: "Second bag half price", ar: "الكيس الثاني بنصف السعر" },
  "bakery-am": { en: "Morning bakery 20% off", ar: "خصم 20% على المخبوزات صباحًا" },
  "happy-hour": { en: "Happy hour", ar: "ساعة الخصم" },
  "spend-30": { en: "10% off over 30 EGP", ar: "خصم 10% فوق 30 جنيه" },
  "spend-50": { en: "5 EGP off over 50 EGP", ar: "خصم 5 جنيه فوق 50 جنيه" },
  "pickup-10": { en: "Pickup 10% off", ar: "خصم 10% على الاستلام" },
  "gift-bun": { en: "Free bun over 40 EGP", ar: "بن الهال هدية فوق 40 جنيه" },
  "breakfast": { en: "Weekday breakfast 15% off", ar: "خصم 15% على الفطار أيام الأسبوع" },
  "family-fri": { en: "Friday family: 10 EGP off", ar: "عرض الجمعة العائلي: خصم 10 جنيه" },
};

const DEALS: OrderDeal[] = [
  { id: "fd-over", kind: "free_delivery", on: true, minSubtotalMinor: 2000 },
  { id: "fd-weekend", kind: "free_delivery", on: true, days: [5, 6] },
  { id: "b2g1-hot", kind: "buy_get", on: true, productIds: HOT, buy: 2, get: 1 },
  { id: "bogo-croissant", kind: "buy_get", on: true, productIds: ["butter-croissant"], buy: 1, get: 1, days: [1] },
  { id: "b3g2-cold", kind: "buy_get", on: true, productIds: COLD, buy: 3, get: 2, minSubtotalMinor: 2500 },
  { id: "coffee-bun", kind: "buy_get", on: true, productIds: HOT.slice(0, 3), freeIds: ["cardamom-bun"], buy: 1, get: 1 },
  { id: "beans-half", kind: "buy_get", on: true, productIds: ["ethiopia-beans", "house-blend"], buy: 1, get: 1, pct: 50 },
  { id: "bakery-am", kind: "buy_get", on: true, productIds: BAKERY, buy: 0, get: 0, pct: 20, hours: [420, 600] },
  { id: "happy-hour", kind: "order_off", on: true, pct: 20, hours: [900, 1020] },
  { id: "spend-30", kind: "order_off", on: true, pct: 10, minSubtotalMinor: 3000 },
  { id: "spend-50", kind: "order_off", on: true, amountMinor: 500, minSubtotalMinor: 5000 },
  { id: "pickup-10", kind: "order_off", on: true, pct: 10, modes: ["pickup"] },
  { id: "gift-bun", kind: "buy_get", on: true, productIds: ["cardamom-bun"], buy: 0, get: 1, minSubtotalMinor: 4000 },
  { id: "breakfast", kind: "buy_get", on: true, productIds: ["avocado-toast", "halloumi-eggs"], buy: 0, get: 0, pct: 15, modes: ["dine_in"], days: [0, 1, 2, 3, 4], hours: [480, 720] },
  { id: "family-fri", kind: "order_off", on: true, amountMinor: 1000, minSubtotalMinor: 8000, days: [5], from: "2026-12-01", to: "2027-12-31" },
];

/** The 15 sample offers with names in the page language. */
export function demoOrderDeals(language: "en" | "ar"): OrderDeal[] {
  return DEALS.map((deal) => (NAMES[deal.id] ? { ...deal, name: NAMES[deal.id]![language] } : deal));
}
