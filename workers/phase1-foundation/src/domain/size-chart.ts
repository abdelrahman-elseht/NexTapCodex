// Owns a product's size chart (catalog product details `sizeChart`, owner Dec 17 2026): its shape, its limits and its
// validation, and the ready-made charts the owner starts from (tops, trousers, shoes, kids) so making one is a few
// numbers to change rather than a table to build. A chart is a header row of measurements (in both languages, like the
// other details) and one row per size with one value per measurement; sizes and values are short and language-neutral.
// Excludes where it is stored and checked as a whole (catalog-validation.ts validateDetails), the item window that shows
// it (public/profile-assets/site/catalog.js) and the owner's builder (apps/owner .../size-chart-editor.tsx).
import { DomainError } from "./errors";

type Words = { en: string; ar: string };
export interface SizeChart {
  /** cm or in, written once beside the title. */
  unit: "cm" | "in";
  /** Measurement names, in both languages: Chest, Waist, Length. */
  columns: Words[];
  /** One row per size: its name (S, 32, 42) and one value per column (96, 96-100). */
  rows: Array<{ size: string; values: string[] }>;
}

export const SIZE_CHART_LIMITS = { columns: 5, rows: 12, columnName: 16, size: 8, value: 9 } as const;

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
// short plain text: no < > " ` or backslash, no control characters
const unsafeChar = (char: string): boolean => {
  const code = char.charCodeAt(0);
  return code <= 0x1f || code === 0x7f || '<>"`\\'.includes(char);
};
const plain = (text: unknown, max: number): boolean =>
  typeof text === "string" && text.trim().length > 0 && text.length <= max && ![...text].some(unsafeChar);

/** A chart within its limits, with every cell filled; 400 `invalid_catalog_details` otherwise. */
export function validateSizeChart(value: unknown): void {
  const fail = (): never => { throw new DomainError("invalid_catalog_details", 400); };
  if (!isRecord(value) || Object.keys(value).some((key) => !["unit", "columns", "rows"].includes(key))) fail();
  const chart = value as Record<string, unknown>;
  if (chart.unit !== "cm" && chart.unit !== "in") fail();
  const { columns, rows } = chart;
  if (!Array.isArray(columns) || columns.length < 1 || columns.length > SIZE_CHART_LIMITS.columns) fail();
  for (const column of columns as unknown[]) {
    if (!isRecord(column) || Object.keys(column).some((key) => key !== "en" && key !== "ar")) fail();
    const words = column as Record<string, unknown>;
    if (!plain(words.en, SIZE_CHART_LIMITS.columnName) || !plain(words.ar, SIZE_CHART_LIMITS.columnName)) fail();
  }
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > SIZE_CHART_LIMITS.rows) fail();
  for (const row of rows as unknown[]) {
    if (!isRecord(row) || Object.keys(row).some((key) => key !== "size" && key !== "values")) fail();
    const { size, values } = row as Record<string, unknown>;
    if (!plain(size, SIZE_CHART_LIMITS.size)) fail();
    if (!Array.isArray(values) || values.length !== (columns as unknown[]).length || values.some((cell) => !plain(cell, SIZE_CHART_LIMITS.value))) fail();
  }
}

const w = (en: string, ar: string): Words => ({ en, ar });
const chart = (columns: Words[], rows: Array<[string, ...string[]]>): SizeChart =>
  ({ unit: "cm", columns, rows: rows.map(([size, ...values]) => ({ size, values })) });

/** Ready-made charts (common Egyptian shop sizes, in cm) the owner picks and then edits. */
export const SIZE_CHART_TEMPLATES: ReadonlyArray<{ id: string; name: Words; chart: SizeChart }> = [
  { id: "tops", name: w("Tops", "التيشيرتات والقمصان"), chart: chart([w("Chest", "الصدر"), w("Length", "الطول"), w("Shoulder", "الكتف")], [
    ["S", "92", "68", "43"], ["M", "98", "70", "45"], ["L", "104", "72", "47"], ["XL", "110", "74", "49"], ["XXL", "116", "76", "51"]]) },
  { id: "trousers", name: w("Trousers", "البناطيل"), chart: chart([w("Waist", "الوسط"), w("Hips", "الأرداف"), w("Length", "الطول")], [
    ["30", "76", "96", "102"], ["32", "81", "101", "104"], ["34", "86", "106", "106"], ["36", "91", "111", "108"]]) },
  { id: "shoes", name: w("Shoes", "الأحذية"), chart: chart([w("Foot length", "طول القدم")], [
    ["39", "24.5"], ["40", "25"], ["41", "26"], ["42", "26.5"], ["43", "27.5"], ["44", "28"]]) },
  { id: "kids", name: w("Kids", "الأطفال"), chart: chart([w("Height", "الطول"), w("Chest", "الصدر")], [
    ["4-6", "104-116", "56-60"], ["7-9", "122-134", "62-68"], ["10-12", "140-152", "70-76"]]) },
];
