// Owns taking the repeats out of the rows of one menu read, after the sections have one name each (section-names.ts; pure, no model): two screenshots
// that overlap print the same item twice, and the reader sometimes returns a section heading as a row. A row is a repeat of an earlier one when its
// name (folded as section-names.ts folds a heading, so case, diacritics and punctuation do not matter), its section and its price (and sizes) are all the
// same; the same name in the same section at another price is another item (Griffin prints BREAKFAST in two blocks) and stays. An unpriced row
// that is only the name of a section is that heading, not an item. Excludes the chrome of a screenshot (menu-chrome.ts).
import type { DroppedRow } from "./menu-chrome";
import type { RawMenuRow } from "./models";
import { foldWords, sectionParts } from "./section-names";

const folded = (text: string | undefined) => (text ? foldWords(text).join(" ") : "");
const nameKey = (row: RawMenuRow) => `${folded(row.nameEn)}|${folded(row.nameAr)}`;
const priceKey = (row: RawMenuRow) => `${row.priceMinor ?? ""}|${(row.sizes ?? []).map((size) => `${folded(size.label)}:${size.priceMinor}`).join(",")}`;
const labelOf = (row: RawMenuRow) => row.nameEn ?? row.nameAr ?? "";

/** The rows without repeats and section headings; `sections` are the names normalizeSections returned. `dropped` names what went and why. */
export function dedupeRows<T extends { row: RawMenuRow }>(entries: readonly T[], sections: readonly string[]): { kept: T[]; dropped: DroppedRow[] } {
  const headings = new Set(sections.flatMap((section) => { const parts = sectionParts(section); return [folded(section), folded(parts.ar), folded(parts.en)].filter(Boolean); }));
  const seen = new Set<string>();
  const kept: T[] = [], dropped: DroppedRow[] = [];
  for (const entry of entries) {
    const { row } = entry;
    const unpriced = row.priceMinor === undefined && !row.sizes?.length;
    if (unpriced && [folded(row.nameEn), folded(row.nameAr)].some((name) => name && headings.has(name))) { dropped.push({ name: labelOf(row), reason: "heading" }); continue; }
    const key = `${nameKey(row)}|${folded(row.section)}|${priceKey(row)}`;
    if (seen.has(key)) { dropped.push({ name: labelOf(row), reason: "repeat" }); continue; }
    seen.add(key);
    kept.push(entry);
  }
  return { kept, dropped };
}
