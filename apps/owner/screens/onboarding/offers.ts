// Owns the offers step's rules: the offers already running or scheduled (the existing offers model: schedules of kind "offer", saved
// and published with live-editor/editors/offers-api.ts) and a few suggestions the app derives from the saved catalog by fixed rules,
// no AI: a combo of two items from different sections at about a tenth off, a tenth off the biggest section, and a short limited-time
// discount on one item. Suggestions are always shown as suggestions, start unticked, and nothing is saved until the owner ticks and
// continues; unticking an offer that already runs ends it. Pure: no DOM, no network.
import type { CatalogDraft, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import type { OfferBadge, OfferDraft, OfferSchedule, OfferWindow } from "@/apps/owner/screens/live-editor/editors/offers-api";

export type OfferIdea = { id: "combo" | "section" | "limited"; draft: OfferDraft; window?: Partial<OfferWindow>; days: number; /** Names shown on the card: the items or section it covers. */ covers: string[]; save: number };

const DAY = 86_400_000;
const price = (product: CatalogProduct) => product.priceMinor ?? 0;
const named = (product: CatalogProduct, language: "ar" | "en") => product.title[language] || product.title.en || product.title.ar;
const priced = (catalog: CatalogDraft) => catalog.products.filter((product) => product.visible && price(product) > 0);
/** Offers cover whole minor units of a unit of currency, never fractions of a piastre. */
const roundedDown = (minor: number) => Math.max(100, Math.floor(minor / 100) * 100);
const text = (value: string, max: number) => value.slice(0, max);

export function offerIdeas(catalog: CatalogDraft): OfferIdea[] {
  const products = priced(catalog);
  if (!products.length) return [];
  const ideas: OfferIdea[] = [];
  const first = products[0]!;
  const partner = products.find((product) => product.id !== first.id && (product.categoryIds?.[0] ?? "") !== (first.categoryIds?.[0] ?? "")) ?? products.find((product) => product.id !== first.id);
  if (partner) {
    const sum = price(first) + price(partner);
    const offer = roundedDown(Math.round(sum * 0.9));
    if (offer < sum && offer > 0) ideas.push({ id: "combo", days: 7, covers: [named(first, "ar"), named(partner, "ar")], save: sum - offer,
      draft: { productIds: [first.id, partner.id], discount: { type: "price", value: offer }, badge: "combo", priceMinorBefore: sum,
        title: text(`${named(first, "en")} + ${named(partner, "en")}`, 80), titleAr: text(`${named(first, "ar")} + ${named(partner, "ar")}`, 80),
        description: text("Order the two together for less.", 160), descriptionAr: text("اطلب الاتنين مع بعض بسعر أقل.", 160) } });
  }
  const sections = catalog.categories.map((category) => ({ category, items: products.filter((product) => product.categoryIds?.includes(category.id)) })).sort((a, b) => b.items.length - a.items.length);
  const biggest = sections[0];
  if (biggest && biggest.items.length >= 2) {
    const items = biggest.items.slice(0, 50);
    ideas.push({ id: "section", days: 7, covers: [biggest.category.title.ar || biggest.category.title.en], save: 0,
      draft: { productIds: items.map((product) => product.id), discount: { type: "percent", value: 10 }, badge: "discount",
        title: text(`10% off ${biggest.category.title.en || biggest.category.title.ar}`, 80), titleAr: text(`خصم 10٪ على ${biggest.category.title.ar || biggest.category.title.en}`, 80) } });
  }
  const single = [...products].sort((a, b) => price(b) - price(a))[0];
  if (single) ideas.push({ id: "limited", days: 3, covers: [named(single, "ar")], save: 0,
    draft: { productIds: [single.id], discount: { type: "percent", value: 15 }, badge: "limited" as OfferBadge,
      title: text(`3 days: 15% off ${named(single, "en")}`, 80), titleAr: text(`3 أيام: خصم 15٪ على ${named(single, "ar")}`, 80) } });
  return ideas;
}

/** The window an idea runs for, from `now`: its own number of days. */
export const windowOf = (idea: OfferIdea, now: Date): OfferWindow => ({ startsAtUtc: now.toISOString(), endsAtUtc: new Date(now.getTime() + idea.days * DAY).toISOString() });

/** What an offer already on the page covers, for its card: its title in the language, else the discount. */
export const offerTitle = (offer: OfferSchedule, language: "ar" | "en") => (language === "ar" ? offer.draft.titleAr || offer.draft.title : offer.draft.title || offer.draft.titleAr) ?? "";
export const discountLine = (draft: OfferDraft, language: "ar" | "en"): string => {
  const { type, value } = draft.discount;
  if (type === "percent") return language === "ar" ? `خصم ${value}٪` : `${value}% off`;
  const amount = (value / 100).toLocaleString(language === "ar" ? "ar-EG" : "en-US", { maximumFractionDigits: 2 });
  return type === "price" ? (language === "ar" ? `بسعر ${amount}` : `For ${amount}`) : (language === "ar" ? `خصم ${amount}` : `${amount} off`);
};
