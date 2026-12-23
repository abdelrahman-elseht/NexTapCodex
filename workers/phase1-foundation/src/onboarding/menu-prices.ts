// Owns flagging prices the vision model may have misread, from the rows it returned (pure, no model): a price far from the rest of its section
// (more than 4 times or less than a quarter of the section's median, a decimal point slipped or a digit added or lost) or one with decimals no
// menu prints (184.44 where the section prints .99). The value is kept exactly as read and the row is marked unsure, never dropped or corrected: the
// owner sees the yellow cell. Needs at least 3 priced rows in a section to have a median. Excludes the review's own price question (menu.ts).
import type { RawMenuRow } from "./models";
import { foldWords } from "./section-names";

export type PriceFlag = "outlier" | "odd_decimals";
export const PRICE_BAND = { high: 4, low: 0.25, minRows: 3 } as const;
/** Cents a menu prints: every multiple of 5 (.00 .50 .95) and the charm endings .99 and .49. */
const ordinaryCents = (cents: number) => cents % 5 === 0 || cents === 99 || cents === 49;

const median = (values: number[]) => { const sorted = [...values].sort((a, b) => a - b), mid = sorted.length >> 1; return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2; };
/** The prices a row prints: its own and each size's. */
const printed = (row: RawMenuRow) => [...(row.priceMinor === undefined ? [] : [row.priceMinor]), ...(row.sizes ?? []).map((size) => size.priceMinor)];

/** One flag (or undefined) per row, in the order given. A row's own price is the lowest it prints, so a size grid is judged by its smallest size. */
export function priceFlags(entries: ReadonlyArray<{ row: RawMenuRow }>): Array<PriceFlag | undefined> {
  const bySection = new Map<string, number[]>();
  for (const { row } of entries) {
    const price = row.priceMinor;
    if (price === undefined || price <= 0) continue;
    const key = foldWords(row.section ?? "").join(" ");
    bySection.set(key, [...(bySection.get(key) ?? []), price]);
  }
  const medians = new Map([...bySection].filter(([, prices]) => prices.length >= PRICE_BAND.minRows).map(([key, prices]) => [key, median(prices)]));
  return entries.map(({ row }) => {
    const mid = medians.get(foldWords(row.section ?? "").join(" "));
    const price = row.priceMinor;
    if (mid && price !== undefined && price > 0 && (price > mid * PRICE_BAND.high || price < mid * PRICE_BAND.low)) return "outlier";
    return printed(row).some((value) => !ordinaryCents(value % 100)) ? "odd_decimals" : undefined;
  });
}
