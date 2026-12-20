// Owns turning the size columns of a menu (S/D, single/double, S/M/L) into one product with one size group, from the rows the vision model returned
// (pure, no model). The model is asked for `sizes` on the row, which menu-options.ts turns into the catalog's "Size" option group (the item's own
// price is the smallest size, each choice adds the difference); this fixes what it gets wrong: a column read as a row of its own ("FRENCH COFFEE (S)" and
// "FRENCH COFFEE (D)" become one product), a header read as a size ("S/D"), and one price printed under an S/D header read as two sizes with the same price
// (a single price with no size label stays a plain price). The labels S and D become Single and Double, S, M and L Small, Medium and Large, when all
// the labels belong to one of those sets. Excludes the option group itself (menu-options.ts) and the sections (section-names.ts).
import type { RawMenuRow } from "./models";
import { foldWords } from "./section-names";

const SIZE_WORD = /^(?:s|m|l|d|xl|xxl|sm|md|lg|small|medium|large|single|double|regular)$/i;
const WORD = "(?:s|m|l|d|xl|small|medium|large|single|double)";
/** A name that ends in a size: "FRENCH COFFEE (S)", "Latte - Large", "Latte M". */
const SIZED_NAME = new RegExp(`^(.*?\\S)[\\s\\-–—:/]*\\(?\\b(${WORD})\\b\\)?\\s*$`, "i");
const LABELS: Record<string, string> = { s: "Small", m: "Medium", l: "Large", xl: "Extra large", d: "Double", single: "Single", double: "Double", small: "Small", medium: "Medium", large: "Large" };

/** "S/D", "M / L", "Single/Double": the header over the size columns, not the name of a size. */
const isHeader = (label: string) => { const parts = label.split(/[/|,&+\-–]+/).map((part) => part.trim()); return parts.length > 1 && parts.every((part) => SIZE_WORD.test(part)); };

/** The labels in full when all of them belong to the S/D set (single and double) or the S/M/L set (small, medium, large); as printed otherwise. */
function expandLabels(labels: readonly string[]): string[] {
  const keys = labels.map((label) => label.toLowerCase());
  if (!keys.every((key) => key in LABELS)) return [...labels];
  const singleDouble = keys.some((key) => key === "d" || key === "double" || key === "single");
  return keys.map((key) => (key === "s" && singleDouble ? "Single" : LABELS[key]!));
}

/** One row's sizes cleaned: header labels and repeated labels out; fewer than two sizes, or the same price on all of them, is a plain price. */
function tidySizes(row: RawMenuRow): RawMenuRow {
  if (!row.sizes) return row;
  const { sizes: printed, ...rest } = row;
  const seen = new Set<string>();
  const sizes = printed.map((size) => ({ label: size.label.replace(/\s+/g, " ").trim(), priceMinor: size.priceMinor }))
    .filter((size) => size.label && !isHeader(size.label) && !seen.has(size.label.toLowerCase()) && Boolean(seen.add(size.label.toLowerCase())));
  const lowest = Math.min(...printed.map((size) => size.priceMinor));
  if (sizes.length < 2 || new Set(sizes.map((size) => size.priceMinor)).size < 2) return { ...rest, priceMinor: rest.priceMinor ?? lowest };
  const labels = expandLabels(sizes.map((size) => size.label));
  return { ...rest, sizes: sizes.map((size, index) => ({ label: labels[index]!, priceMinor: size.priceMinor })), priceMinor: Math.min(...sizes.map((size) => size.priceMinor)) };
}

/** Columns read as separate rows of one section ("X (S)", "X (D)") joined into the first of them, with sizes; a group needs two different size words. */
function joinColumns<T extends { row: RawMenuRow }>(entries: readonly T[]): T[] {
  const keyOf = (row: RawMenuRow) => `${foldWords(row.section ?? "").join(" ")}|${foldWords(row.nameEn ?? "").join(" ")}|${foldWords(row.nameAr ?? "").join(" ")}`;
  const columns = entries.map((entry) => {
    const { row } = entry;
    const match = row.nameEn && !row.sizes?.length && row.priceMinor !== undefined ? SIZED_NAME.exec(row.nameEn) : null;
    return match ? { base: match[1]!.trim(), label: match[2]!, key: keyOf({ ...row, nameEn: match[1]!.trim() }) } : null;
  });
  const groups = new Map<string, number[]>();
  columns.forEach((column, index) => { if (column) groups.set(column.key, [...(groups.get(column.key) ?? []), index]); });
  const joined = new Set<number>(), first = new Map<number, T>();
  for (const indexes of groups.values()) {
    if (new Set(indexes.map((index) => columns[index]!.label.toLowerCase())).size < 2) continue;
    const head = indexes[0]!;
    first.set(head, { ...entries[head]!, row: { ...entries[head]!.row, nameEn: columns[head]!.base,
      sizes: indexes.map((index) => ({ label: columns[index]!.label.length === 1 ? columns[index]!.label.toUpperCase() : columns[index]!.label, priceMinor: entries[index]!.row.priceMinor! })) } });
    indexes.forEach((index) => joined.add(index));
  }
  return entries.flatMap((entry, index) => (first.has(index) ? [first.get(index)!] : joined.has(index) ? [] : [entry]));
}

export function groupSizes<T extends { row: RawMenuRow }>(entries: readonly T[]): T[] {
  return joinColumns(entries).map((entry) => (entry.row.sizes ? { ...entry, row: tidySizes(entry.row) } : entry));
}
