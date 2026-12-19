// Owns the onboarding assistant's output: rows in the owner app's CSV importer columns (apps/owner/screens/live-editor/
// editors/catalog-import.ts IMPORT_COLUMNS, checked equal by tests), with the cells the review was unsure of marked so the
// importer's preview can show them yellow, and a menu PDF's text read into rows by fixed patterns (no model).
import type { RawMenuRow } from "./models";

export const IMPORT_COLUMNS = ["section", "name EN", "name AR", "description EN", "description AR", "price", "original price", "tags", "option groups", "sold out"] as const;
export type ImportColumn = typeof IMPORT_COLUMNS[number];

export interface ReviewedRow { values: Record<ImportColumn, string>; unsure: ImportColumn[]; source: "pdf_text" | "photo" }

const digits = (text: string) => text.replace(/[٠-٩]/g, (char) => String(char.charCodeAt(0) - 0x0660)).replace(/٫/g, ".");
const pounds = (minor: number) => (Number.isInteger(minor / 100) ? String(minor / 100) : (minor / 100).toFixed(2));

/** The importer's option groups cell for sizes, "Size:Small=0|Large=10" (the importer reads "=10" as 10 more). */
function sizesCell(row: RawMenuRow): string {
  if (!row.sizes?.length || row.priceMinor === undefined) return "";
  const base = row.priceMinor;
  return `Size:${row.sizes.map((size) => `${size.label.replace(/[|=:;,]/g, " ").trim()}=${pounds(Math.max(0, size.priceMinor - base))}`).join("|")}`;
}

export function toImportRow(row: RawMenuRow, source: ReviewedRow["source"], unsure: ImportColumn[] = []): ReviewedRow {
  return { source, unsure, values: { section: row.section ?? "", "name EN": row.nameEn ?? "", "name AR": row.nameAr ?? "",
    "description EN": row.descriptionEn ?? "", "description AR": row.descriptionAr ?? "", price: row.priceMinor === undefined ? "" : pounds(row.priceMinor),
    "original price": "", tags: "", "option groups": sizesCell(row), "sold out": "" } };
}

function csvCell(value: string): string {
  // Excel would run a cell that starts with = + - @ as a formula; a leading quote keeps it text.
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toImportCsv(rows: readonly ReviewedRow[]): string {
  return [IMPORT_COLUMNS.join(","), ...rows.map((row) => IMPORT_COLUMNS.map((column) => csvCell(row.values[column])).join(","))].join("\n") + "\n";
}

/** A menu PDF's text, line by line: a line ending in a price is an item; a short line with no price and no digits is a
 *  section heading; "name ..... 45" and "45 ج" both read. Anything else is skipped (the photo path covers scans). */
export function pdfTextToRows(text: string): RawMenuRow[] {
  const rows: RawMenuRow[] = [];
  let section: string | undefined;
  for (const raw of digits(text).split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (!line || line.length > 160 || /^(?:صفحه|صفحة|page|p\.)\s*\d/iu.test(line)) continue;
    const priced = /^(.*?[\p{L}].*?)[\s.·…_-]*(\d{1,5}(?:\.\d{1,2})?)\s*(?:ج\.?م|جنيه|ج|egp|le|L\.E\.?)?$/iu.exec(line);
    if (priced) {
      const name = priced[1]!.replace(/[.·…_-]+$/u, "").trim();
      const minor = Math.round(Number(priced[2]) * 100);
      if (!name || minor <= 0) continue;
      const arabic = /[\u0600-\u06FF]/.test(name);
      rows.push({ ...(section ? { section } : {}), ...(arabic ? { nameAr: name } : { nameEn: name }), priceMinor: minor });
      if (rows.length >= 300) break;
    } else if (!/\d/.test(line) && line.length <= 40) section = line;
  }
  return rows;
}
