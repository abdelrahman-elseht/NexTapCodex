// Owns reading the first sheet of an .xlsx workbook into plain string rows for the catalog import.
// Uses regular expressions over the XML (no DOMParser) so the same code runs in the browser and in node tests.
// Excludes ZIP handling (xlsx-zip.ts), CSV parsing, and catalog rules (catalog-import.ts). Formulas use their cached values.
import { readZip, SpreadsheetReadError } from "./xlsx-zip";

export { SpreadsheetReadError } from "./xlsx-zip";
export const MAX_XLSX_BYTES = 5 * 1024 * 1024;

const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];
const ENTITIES: Record<string, string> = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
const decoder = new TextDecoder();

function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|quot|apos|amp);/g, (_, entity: string) => {
    if (entity[0] !== "#") return ENTITIES[entity]!;
    return String.fromCodePoint(entity[1] === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10));
  });
}

function attribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return match ? decodeXml(match[1]!) : undefined;
}

/** Joins every visible text run (<t>) in a rich-text container, skipping phonetic runs (<rPh>). */
function richText(inner: string): string {
  const visible = inner.replace(/<(?:\w+:)?rPh\b[^>]*>[\s\S]*?<\/(?:\w+:)?rPh>/g, "");
  return [...visible.matchAll(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((match) => decodeXml(match[1]!)).join("");
}

function sharedStrings(xml: string): string[] {
  return [...xml.matchAll(/<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((match) => richText(match[1]!));
}

/** "AA7" -> column index 26. */
function columnIndex(reference: string): number {
  const letters = /^[A-Z]+/i.exec(reference)?.[0].toUpperCase() ?? "";
  return [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

function cellValue(attributes: string, inner: string, shared: readonly string[]): string {
  const type = attribute(attributes, "t");
  if (type === "inlineStr") return richText(inner);
  const raw = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(inner)?.[1];
  if (raw === undefined) return "";
  if (type === "s") return shared[Number(raw)] ?? "";
  if (type === "b") return raw === "1" ? "true" : "false";
  if (type === "e") return "";
  return decodeXml(raw);
}

/** Turns a worksheet part into rows of strings. Cells keep their column position; empty cells become "". */
export function sheetRows(xml: string, shared: readonly string[]): string[][] {
  const grid: string[][] = [];
  for (const match of xml.matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
    const reference = attribute(match[1]!, "r");
    if (!reference) continue;
    const row = Number(/\d+/.exec(reference)?.[0]) - 1;
    const column = columnIndex(reference);
    if (row < 0 || column < 0) continue;
    grid[row] ??= [];
    grid[row]![column] = cellValue(match[1]!, match[2] ?? "", shared);
  }
  return Array.from(grid, (row) => Array.from({ length: row?.length ?? 0 }, (_, index) => row?.[index] ?? ""));
}

function text(entries: Map<string, Uint8Array>, path: string): string | null {
  const data = entries.get(path);
  return data ? decoder.decode(data) : null;
}

function invalidWorkbook(): SpreadsheetReadError {
  return new SpreadsheetReadError("invalid", "This file is not a readable .xlsx workbook.", "هذا الملف ليس ملف .xlsx قابلًا للقراءة.");
}

/** Reads the first sheet of an .xlsx workbook as rows of strings. Throws SpreadsheetReadError with a plain-words message. */
export async function readXlsxRows(bytes: Uint8Array): Promise<string[][]> {
  if (bytes.byteLength > MAX_XLSX_BYTES) {
    throw new SpreadsheetReadError("too_large", "This file is over 5 MB. Split the menu into smaller files.", "هذا الملف أكبر من 5 ميغابايت. قسّم القائمة إلى ملفات أصغر.");
  }
  if (OLE_MAGIC.every((byte, index) => bytes[index] === byte)) {
    throw new SpreadsheetReadError("legacy", "This is an old .xls file or a password-protected workbook. Save it as .xlsx or .csv without a password.", "هذا ملف .xls قديم أو ملف محمي بكلمة مرور. احفظه بصيغة .xlsx أو .csv بدون كلمة مرور.");
  }
  const entries = await readZip(bytes);
  const workbook = text(entries, "xl/workbook.xml");
  const sheetTag = workbook?.match(/<(?:[\w.-]+:)?sheet\s[^>]*>/)?.[0];
  const relationshipId = sheetTag ? attribute(sheetTag, "r:id") : undefined;
  const rels = text(entries, "xl/_rels/workbook.xml.rels");
  const relationship = relationshipId && rels
    ? [...rels.matchAll(/<(?:[\w.-]+:)?Relationship\b[^>]*>/g)].map((match) => match[0]).find((tag) => attribute(tag, "Id") === relationshipId)
    : undefined;
  const target = relationship ? attribute(relationship, "Target") : undefined;
  if (!target) throw invalidWorkbook();
  const sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  const sheet = text(entries, sheetPath);
  if (sheet === null) throw invalidWorkbook();
  const strings = text(entries, "xl/sharedStrings.xml");
  return sheetRows(sheet, strings ? sharedStrings(strings) : []);
}
