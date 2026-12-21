// Owns comparing two reads of the same menu page (pure, no model): the vision model reads each page twice (menu.ts; the second read is the page's small d1 copy when the browser made a
// larger one, else the same image), and a row's prices (its own, each size's, each choice's added amount) count as sure when a row of the second read with the same name (in the same
// section when the section matches, else anywhere) prints the same prices. Only a row whose prices differ from every such row is marked unsure: in the live Griffin eval every wrong price
// sat among the rows the reads disagreed on, while d1's per-row question flagged about 20% wrong prices among 31 marks. A row the second read never found, or no second read at all, is not
// marked (nothing was compared). Excludes the outlier and odd-decimals rules (menu-prices.ts) and the review (menu.ts).
import type { RawMenuRow } from "./models";
import { foldWords } from "./section-names";

const fold = (text: string | undefined) => foldWords(text ?? "").join(" ");
/** Every price a row prints, sorted: its own, each size's and each choice's added amount. */
const signature = (row: RawMenuRow): string => JSON.stringify([
  ...(row.priceMinor === undefined ? [] : [row.priceMinor]),
  ...(row.sizes ?? []).map((size) => size.priceMinor),
  ...(row.options ?? []).flatMap((group) => group.choices.map((choice) => choice.plusMinor ?? 0)),
].sort((a, b) => a - b));
const namesOf = (row: RawMenuRow) => [fold(row.nameEn), fold(row.nameAr)].filter(Boolean);

/** One entry per row of `first`: true when the second read has the row (by name) and none of its matching rows prints the same prices; false otherwise. */
export function priceDisagreements(first: readonly RawMenuRow[], second: readonly RawMenuRow[] | null): boolean[] {
  if (!second) return first.map(() => false);
  const byName = new Map<string, RawMenuRow[]>();
  for (const row of second) for (const name of namesOf(row)) byName.set(name, [...(byName.get(name) ?? []), row]);
  return first.map((row) => {
    const found = new Set<RawMenuRow>();
    for (const name of namesOf(row)) for (const other of byName.get(name) ?? []) found.add(other);
    if (!found.size) return false;
    const section = fold(row.section);
    const sameSection = [...found].filter((other) => section && fold(other.section) === section);
    const candidates = sameSection.length ? sameSection : [...found];
    const wanted = signature(row);
    return !candidates.some((other) => signature(other) === wanted);
  });
}
