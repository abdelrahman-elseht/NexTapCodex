// Owns the order of the offline clean-up of the rows the vision model returned (pure, no model, nothing saved), before the review asks d1 about each row:
// 1. app chrome and unnamed rows out, the NEW badge off a name (menu-chrome.ts); 2. one name per section, a row with no heading taking the section above it,
// also from the screenshot before (section-names.ts); 3. size columns made one product with a size group (menu-sizes.ts); 4. repeats from overlapping
// screenshots and headings read as rows out (menu-dedupe.ts); 5. an Extras section made an add-on group instead of products (menu-extras.ts); 6. prices that
// look misread flagged, never changed (menu-prices.ts). Each rule lives in its own module; this only runs them in that order. Excludes the model calls (menu.ts).
import { dropChrome, type DroppedRow } from "./menu-chrome";
import { dedupeRows } from "./menu-dedupe";
import { isExtrasSection, splitExtras, type ReadAddOn } from "./menu-extras";
import type { PageLanguage } from "./menu-options";
import { priceFlags, type PriceFlag } from "./menu-prices";
import { groupSizes } from "./menu-sizes";
import type { RawMenuRow } from "./models";
import { foldWords, normalizeSections } from "./section-names";

export interface CleanedRead<T> {
  /** The rows that stay products, each with the flag its price got (marked unsure by the caller; the value is as read). */
  rows: Array<T & { priceFlag?: PriceFlag }>;
  sections: string[];
  addOns: ReadAddOn[];
  dropped: DroppedRow[];
}

/** `known` are the owner's own section names (their text wins). Rows are in upload order, each with its photo (none for a PDF's text). */
export function cleanRead<T extends { row: RawMenuRow; image?: object | undefined }>(raw: readonly T[], known: readonly string[], language: PageLanguage): CleanedRead<T> {
  const chrome = dropChrome(raw);
  const named = normalizeSections(chrome.kept, known);
  const unique = dedupeRows(groupSizes(named.raw), named.sections);
  const { kept, addOns } = splitExtras(unique.kept, language);
  const flags = priceFlags(kept);
  const used = new Set(kept.map((entry) => entry.row.section));
  const owned = new Set(known.map((name) => foldWords(name).join(" ")));
  // An extras section whose rows all became add-ons is no section to put a row in (unless it is the owner's own).
  const sections = named.sections.filter((section) => !isExtrasSection(section) || used.has(section) || owned.has(foldWords(section).join(" ")));
  return { rows: kept.map((entry, index) => (flags[index] ? { ...entry, priceFlag: flags[index]! } : entry)), sections, addOns, dropped: [...chrome.dropped, ...unique.dropped] };
}
