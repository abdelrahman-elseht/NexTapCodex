// Owns turning the rows of an "Extras" or "Add-ons" section of a menu read into add-on option groups instead of products (pure, no model): a menu
// prints "EXTRA MOZZARELLA 24.99", "CHEESE SAUCE 29.99" under such a heading, and those are choices to tick on a dish, not dishes. Each group is a
// multi-select group with the printed price of each choice (checked by `addOnGroup` of menu-suggest.ts, the same validators and 8192-byte cap as the
// suggested add-ons), marked suggested because the owner accepts it, and attached to the sections whose items mention what the extras are made of
// (pastrami, cheese, toast), none when no item does. A real side (fries, wedges, hash browns, a salad) is a dish and stays a product, unless its
// name begins with "extra". A row the catalog's validators refuse stays a product, never lost. Excludes the model's own suggestions (menu-suggest.ts).
import type { CatalogLocalizedText, CatalogOptionGroup, CatalogOptionValue } from "../domain/catalog";
import { ADD_ON_MAX_NAMES, addOnGroup } from "./menu-suggest";
import { plainText, type PageLanguage } from "./menu-options";
import type { RawMenuRow } from "./models";
import { foldWords, sectionParts } from "./section-names";

/** An add-on group read off the menu: the owner app applies `group` into each product of `sections` (a fresh id per product) once the owner accepts it. */
export interface ReadAddOn {
  group: CatalogOptionGroup;
  /** Sections (as the rows name them) whose items mention what the extras are; empty when none does, the owner picks. */
  sections: string[];
  suggested: true;
  /** True when a choice printed no price: the owner sets it. */
  needsPrice: boolean;
}

const EXTRAS_EN = new Set(["extras", "extra", "add ons", "addons", "add on", "additions", "toppings"]);
const EXTRAS_AR = new Set(["اضافات", "الاضافات", "اضافه", "الاضافه", "اضافي"]);
const folded = (text: string | undefined) => (text ? foldWords(text).join(" ") : "");
export function isExtrasSection(section: string | undefined): boolean {
  if (!section) return false;
  const parts = sectionParts(section);
  return EXTRAS_EN.has(folded(section)) || EXTRAS_EN.has(folded(parts.en)) || EXTRAS_AR.has(folded(parts.ar));
}

const SIDE_EN = /\b(?:fries|wedges|hash ?browns?|potato(?:es)?|salad|rice|soup|coleslaw|onion rings|nuggets|bread)\b/i;
const SIDE_AR = ["بطاطس", "بطاطا", "سلطة", "سلطه", "رز", "شوربة", "كول سلو", "ويدجز", "هاش براون"];
const EXTRA_NAME = /^(?:extra|add|additional)\b|^(?:زيادة|إضافة|اضافة|اضافي|إضافي)/i;
/** A side dish printed among the extras: named like one and not "extra ...". */
const isSide = (row: RawMenuRow) => [row.nameEn, row.nameAr].some((name) => name && !EXTRA_NAME.test(name.trim()) && (SIDE_EN.test(name) || SIDE_AR.some((word) => name.includes(word))));

const STOP = new Set(["extra", "extras", "with", "and", "add", "added", "side", "more", "double", "زياده", "اضافه", "اضافي"]);
const stem = (word: string) => (word.length > 4 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word);
const stems = (...texts: Array<string | undefined>) => texts.flatMap((text) => (text ? foldWords(text) : [])).filter((word) => word.length >= 4 && !STOP.has(word)).map(stem);

function choice(row: RawMenuRow, language: PageLanguage): CatalogOptionValue | null {
  const en = plainText(row.nameEn, 60), ar = plainText(row.nameAr, 60);
  if (!en && !ar) return null;
  const label: CatalogLocalizedText = { ...(ar ? { ar } : {}), ...(en ? { en } : {}) };
  if (!label[language]) label[language] = (language === "ar" ? label.en : label.ar)!;
  return row.priceMinor ? { label, priceMinorDelta: row.priceMinor } : label;
}

/**
 * The rows without the extras, and the add-on groups they became (one group per eight extras of a section, the validators' size). `entries` are every row of
 * the read, already with one name per section.
 */
export function splitExtras<T extends { row: RawMenuRow }>(entries: readonly T[], language: PageLanguage): { kept: T[]; addOns: ReadAddOn[] } {
  const addOns: ReadAddOn[] = [];
  const moved = new Set<T>();
  const dishes = entries.filter((entry) => !isExtrasSection(entry.row.section));
  for (const section of [...new Set(entries.filter((entry) => isExtrasSection(entry.row.section)).map((entry) => entry.row.section!))]) {
    const extras = entries.filter((entry) => entry.row.section === section && !isSide(entry.row) && choice(entry.row, language));
    const parts = sectionParts(section);
    const title: CatalogLocalizedText = { ...(parts.ar ? { ar: parts.ar } : {}), ...(parts.en ? { en: parts.en } : {}) };
    if (!title[language]) title[language] = (language === "ar" ? title.en : title.ar) ?? section;
    for (let start = 0; start < extras.length; start += ADD_ON_MAX_NAMES) {
      const chunk = extras.slice(start, start + ADD_ON_MAX_NAMES);
      const values = chunk.map((entry) => choice(entry.row, language)!);
      const group = addOnGroup(`read-addon-${addOns.length + 1}`, title, values, language);
      if (!group) continue;
      const wanted = new Set(chunk.flatMap((entry) => stems(entry.row.nameEn, entry.row.nameAr)));
      const sections = [...new Set(dishes.filter((dish) => stems(dish.row.nameEn, dish.row.nameAr, dish.row.descriptionEn, dish.row.descriptionAr).some((word) => wanted.has(word))).map((dish) => dish.row.section).filter((name): name is string => Boolean(name)))];
      addOns.push({ group, sections, suggested: true, needsPrice: chunk.some((entry) => !entry.row.priceMinor) });
      chunk.forEach((entry) => moved.add(entry));
    }
  }
  return { kept: entries.filter((entry) => !moved.has(entry)), addOns };
}
