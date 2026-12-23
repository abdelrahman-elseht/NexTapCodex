// Owns the options step's rules: the catalog sent to POST .../onboarding/menu/suggest (sections and item names, never prices), an
// add-on group the owner ticks or edits as a card, and applying the ticked groups to the items of their section as option groups.
// The AI names the choices; the owner sets every price (a price is optional: no price means included). Pure: no DOM, no network.
import { CATALOG_PRODUCT_LIMIT } from "@/workers/phase1-foundation/src/domain/catalog-limits";
import type { CatalogDraft, CatalogOption, CatalogProduct, Locale, OptionChoice } from "@/apps/owner/screens/catalog/catalog-model";
import { parseCatalogPriceMinor } from "@/apps/owner/screens/catalog/catalog-model";
import type { AddOnGroup, AddOnSuggestion, MenuSuggestInput, OwnAddOn } from "./api";

/** Items with no section are one group under this key. */
export const NO_SECTION = "none";
/** The suggest route takes a whole full catalog in one call (menu-suggest.ts MAX_ITEMS). */
const ITEMS_PER_REQUEST = CATALOG_PRODUCT_LIMIT;

const titleOf = (title: { ar?: string; en?: string }, locale: Locale) => (locale === "ar" ? title.ar || title.en : title.en || title.ar) ?? "";
export const optionLabelsOf = (product: CatalogProduct, locale: Locale): string[] =>
  product.options.flatMap((option) => option.values.map((value) => (typeof value === "string" ? value : "label" in value ? (typeof value.label === "string" ? value.label : value.label[locale] ?? "") : value[locale] ?? "")).filter(Boolean));
export const optionsBytesOf = (product: CatalogProduct): number => new TextEncoder().encode(JSON.stringify(product.options)).length;

/** The sections (the catalog's categories, then a group for items with none) and their items, as the suggest route takes them. */
export function sectionsOf(catalog: CatalogDraft, locale: Locale): Array<{ key: string; title: string; products: CatalogProduct[] }> {
  const known = new Set(catalog.categories.map((category) => category.id));
  const sections = catalog.categories.map((category) => ({ key: category.id, title: category.title[locale] || category.title.en || category.title.ar, products: catalog.products.filter((product) => product.categoryIds?.includes(category.id)) }));
  const loose = catalog.products.filter((product) => !(product.categoryIds ?? []).some((id) => known.has(id)));
  return [...sections, ...(loose.length ? [{ key: NO_SECTION, title: locale === "ar" ? "الأصناف" : "Items", products: loose }] : [])].filter((section) => section.products.length);
}

export function suggestInput(catalog: CatalogDraft, locale: Locale): MenuSuggestInput {
  let budget = ITEMS_PER_REQUEST;
  const categories = sectionsOf(catalog, locale).slice(0, 30).flatMap((section) => {
    const products = section.products.slice(0, Math.min(100, budget));
    budget -= products.length;
    return products.length ? [{ key: section.key, title: section.title, items: products.map((product) => ({ key: product.id, name: product.title[locale] || product.title.en || product.title.ar, hasDescription: Boolean(product.description?.[locale] || product.description?.en || product.description?.ar),
      optionsBytes: Math.max(2, optionsBytesOf(product)), optionLabels: optionLabelsOf(product, locale).slice(0, 60) })) }] : [];
  });
  return { categories, languages: [locale] };
}

/** One add-on group as a card: ticked or not, with the choice names and optional prices the owner may edit. */
export type AddOnCard = { uid: string; categoryKey: string; sectionTitle: string; title: string; names: string[]; prices: string[]; applyTo: string[]; tooBig: string[]; ticked: boolean; own: boolean; edited: boolean; /** The group the finish route sent back: the owner's words with their other language. */ finished?: AddOnGroup;
  /** Guests pick exactly one (a cup size); otherwise several. pickSet: the owner chose it, so a title change no longer guesses it. */ pickOne: boolean; pickSet?: boolean };

/** A title that names one thing a guest picks once (a size, the milk, the sugar): the card starts as "pick one" (browser test 2026-12-21: a cup size saved as "choose up to 2"). */
export const pickOneTitle = (title: string): boolean => /\b(size|sizes|milk|sugar|temperature|cup|bread|doneness)\b|حجم|الحجم|مقاس|لبن|اللبن|سكر|السكر|حرار|العيش|عيش/iu.test(title);
const arabicScript = (text: string) => /\p{Script=Arabic}/u.test(text);
/** A title kept only in one language (the writer was down) gets a plain word in the other one, never the same text in the wrong script (browser test 2026-12-21:
 *  the English page showed "حجم الكوب"). */
function bothLanguages(title: Partial<Record<Locale, string>>, pickOne: boolean): Partial<Record<Locale, string>> {
  const words = [title.en?.trim(), title.ar?.trim()].filter((text): text is string => Boolean(text));
  const en = words.find((text) => !arabicScript(text)), ar = [...words].reverse().find(arabicScript);
  const sized = pickOneTitle(`${en ?? ""} ${ar ?? ""}`) && /size|حجم|مقاس/iu.test(`${en ?? ""} ${ar ?? ""}`);
  const plain = sized ? { en: "Size", ar: "الحجم" } : pickOne ? { en: "Choice", ar: "اختيار" } : { en: "Extras", ar: "إضافات" };
  return { en: en ?? plain.en, ar: ar ?? plain.ar };
}

export function cardOf(suggestion: AddOnSuggestion, sectionTitle: string, locale: Locale): AddOnCard {
  const names = suggestion.group.values.map((value) => titleOf(value, locale));
  return { uid: suggestion.group.id, categoryKey: suggestion.categoryKey, sectionTitle, title: titleOf(suggestion.group.title, locale), names, prices: names.map(() => ""), applyTo: suggestion.applyTo, tooBig: suggestion.tooBig, ticked: false, own: false, edited: false,
    pickOne: pickOneTitle(`${suggestion.group.title.en ?? ""} ${suggestion.group.title.ar ?? ""}`) };
}
let ownCount = 0;
export const blankCard = (categoryKey: string, sectionTitle: string, locale: Locale, applyTo: string[]): AddOnCard =>
  ({ uid: `own-${categoryKey}-${++ownCount}`, categoryKey, sectionTitle, title: locale === "ar" ? "إضافات" : "Extras", names: ["", ""], prices: ["", ""], applyTo, tooBig: [], ticked: true, own: true, edited: true, pickOne: false });

/** The names the owner left in the card (blank ones are dropped, with their prices). */
export function namedChoices(card: AddOnCard): Array<{ name: string; price: string }> {
  return card.names.map((name, index) => ({ name: name.trim(), price: card.prices[index] ?? "" })).filter((choice) => choice.name);
}
/** A card is ready to apply when it has a title and at least one named choice and every typed price is a valid amount. */
export const cardReady = (card: AddOnCard): boolean => Boolean(card.title.trim()) && namedChoices(card).length > 0 && namedChoices(card).every((choice) => parseCatalogPriceMinor(choice.price) !== undefined);

/** The card as the finish route takes it (its own names and title are checked there). */
export const ownAddOn = (card: AddOnCard, itemsOf: (key: string) => Array<{ key: string; optionsBytes: number }>): OwnAddOn =>
  ({ categoryKey: card.categoryKey, title: card.title.trim(), names: namedChoices(card).map((choice) => choice.name).slice(0, 8), items: itemsOf(card.categoryKey) });

/** The card as an option group on one product: the choices in the page language (and the other when the AI or the finish route wrote it), priced when the owner typed a price. */
export function optionFor(card: AddOnCard, source: AddOnGroup | null, product: CatalogProduct, locale: Locale): CatalogOption {
  // The owner's own words as the finish route checked them, with their other language (menu-suggest.ts finishMenuPicks), so neither page view shows a copy;
  // a word the route didn't send back stays in the page language only.
  const own = (text: string): Partial<Record<Locale, string>> => [card.finished?.title, ...(card.finished?.values ?? [])].find((words) => words && (words.ar === text || words.en === text)) ?? { [locale]: text };
  const choices = namedChoices(card);
  const values: OptionChoice[] = choices.map((choice, index) => {
    const label = card.edited || !source?.values[index] ? own(choice.name) : source.values[index]!;
    const price = parseCatalogPriceMinor(choice.price);
    return price ? { label, priceMinorDelta: price } : label;
  });
  const title = bothLanguages(card.edited || !source ? own(card.title.trim()) : source.title, card.pickOne);
  const id = `${card.uid}-${product.id}`.slice(0, 100);
  // pick one: the guest must choose one (a size has no "none"); several: up to all of them.
  return card.pickOne && values.length > 1 ? { id, title, values, selection: "single", required: true } : { id, title, values, selection: "multi", max: Math.min(values.length, 20) };
}

/** Adds each ticked card's group to the items it applies to; an item already holding the group (same id) keeps it as it is. */
export function applyCards(catalog: CatalogDraft, cards: AddOnCard[], sources: ReadonlyMap<string, AddOnGroup>, locale: Locale): CatalogDraft {
  const ready = cards.filter((card) => card.ticked && cardReady(card));
  return { ...catalog, products: catalog.products.map((product) => {
    const added = ready.filter((card) => card.applyTo.includes(product.id)).map((card) => optionFor(card, sources.get(card.uid) ?? null, product, locale)).filter((option) => !product.options.some((existing) => existing.id === option.id));
    return added.length ? { ...product, options: [...product.options, ...added] } : product;
  }) };
}
