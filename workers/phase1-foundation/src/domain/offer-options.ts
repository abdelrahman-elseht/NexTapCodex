// Owns the choices an offer's window asks for when the offer is its own entry (a meal deal, or one item with its own photo
// or line): each item's choices (size, extras), then the offer's own. The guest page and the order's server price both
// read the offer's groups as saved on the published page, so composing them at publish keeps the two equal. Pure.
import type { PublicCatalogProduct } from "./catalog";
import { optionGroups, type LocalizedText, type SiteOptionGroup } from "../profile-ui/site/site-data";

/** An order line carries 8 choices (routes/pager.ts, cart.js): an offer that needs more could never be ordered. */
const LINE_CHOICES = 8;
/** The order line keeps 60 characters of "Group: Choice" (pager-request.js). */
const LINE_TEXT = 60;
const LANGUAGES = ["en", "ar"] as const;
type Language = (typeof LANGUAGES)[number];

const textIn = (value: unknown, language: Language): string => {
  if (typeof value === "string") return value.trim();
  const record = (value ?? {}) as LocalizedText;
  return (record[language] || record[language === "en" ? "ar" : "en"] || "").trim();
};
const length = (value: string) => Array.from(value).length;

/** The longest choice the group shows in a language; a choice that is another item of the menu shows that item's name. */
function longestChoice(group: SiteOptionGroup, language: Language, products: readonly PublicCatalogProduct[]): number {
  return Math.max(0, ...group.values.map((value) => {
    if (typeof value === "string" || !("label" in value)) return length(textIn(value, language));
    const linked = products.find((product) => product.id === value.productId);
    return length(textIn(linked ? linked.title : value.label, language));
  }));
}

/** "Latte – Size", with the item's name cut short where the order line could not also hold the choice. */
function named(product: PublicCatalogProduct, group: SiteOptionGroup, products: readonly PublicCatalogProduct[], taken: Set<string>): LocalizedText {
  const written = LANGUAGES.filter((language) => product.title[language]?.trim() || group.title[language]?.trim());
  for (let copy = 1; ; copy += 1) {
    const title = Object.fromEntries(written.map((language) => {
      const rest = `${copy > 1 ? ` ${copy}` : ""} – ${textIn(group.title, language)}`;
      const room = Math.max(6, LINE_TEXT - length(`${rest}: `) - longestChoice(group, language, products));
      const name = textIn(product.title, language);
      return [language, `${length(name) <= room ? name : `${Array.from(name).slice(0, room - 1).join("").trimEnd()}…`}${rest}`];
    })) as LocalizedText;
    // a cart line finds its choice by the group's title, so no two groups may share one
    const keys = written.map((language) => `${language}:${title[language]}`);
    if (keys.some((key) => taken.has(key))) continue;
    keys.forEach((key) => taken.add(key));
    return title;
  }
}

const sameTitle = (a: SiteOptionGroup, b: SiteOptionGroup) =>
  LANGUAGES.some((language) => textIn(a.title, language).toLowerCase() === textIn(b.title, language).toLowerCase());

/**
 * The offer's option groups with its items' groups in front. With several items each group says whose it is. With one
 * item, a group the offer defines under the same name replaces the item's. When the required groups would be more than an
 * order line can carry, the offer keeps only its own, so it can still be ordered.
 */
export function offerOptionGroups(offer: { productIds: readonly string[]; options?: unknown[] | undefined }, products: readonly PublicCatalogProduct[]): unknown[] | undefined {
  const own = optionGroups(offer.options);
  const members = offer.productIds.flatMap((id) => products.find((product) => product.id === id) ?? []);
  const taken = new Set<string>();
  const items = members.flatMap((product, index) => optionGroups(product.options)
    .filter((group) => members.length > 1 || !own.some((mine) => sameTitle(mine, group)))
    // selection is written out so the page treats the group as a full one and lists the choice on the cart line
    .map((group) => ({ ...group, id: `item${index}-${group.id}`, selection: group.selection ?? "single" as const,
      title: members.length > 1 ? named(product, group, products, taken) : group.title })));
  if (!items.length) return offer.options;
  const groups = [...items, ...own];
  return groups.filter((group) => group.required).length > LINE_CHOICES ? offer.options : groups;
}
