import { describe, expect, it } from "vitest";
import { previewImport, rowsFromCells, templateRows } from "@/apps/owner/screens/live-editor/editors/catalog-import";
import { MAX_XLSX_BYTES, readXlsxRows } from "@/apps/owner/screens/live-editor/editors/xlsx-reader";
import { buildXlsx, columnLetters } from "@/apps/owner/screens/live-editor/editors/xlsx-writer";
import { buildZip, crc32, SpreadsheetReadError } from "@/apps/owner/screens/live-editor/editors/xlsx-zip";

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const enc = (text: string) => new TextEncoder().encode(text);

/** A workbook shaped like Excel's output: deflated parts, shared strings, and a first sheet that is not sheet1.xml. */
function excelLikeWorkbook(parts: Record<string, string>) {
  return buildZip(Object.entries(parts).map(([name, text]) => ({ name, data: enc(text), compress: true })));
}

const workbookXml = `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Menu" sheetId="7" r:id="rId2"/><sheet name="Notes" sheetId="8" r:id="rId1"/></sheets></workbook>`;
const relsXml = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="x" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="rId3" Type="x" Target="styles.xml"/></Relationships>`;

describe("xlsx writer and reader round trip", () => {
  it("keeps Arabic, numbers, escaped characters, and empty cells in their columns", async () => {
    const rows = [
      ["section", "name EN", "name AR", "price", "sold out"],
      ["Main", "Tea & <mint> \"fresh\"", "شاي بالنعناع", "12.5", ""],
      ["", "", "كريم بروليه", "150", "true"],
    ];
    const read = await readXlsxRows(await buildXlsx(rows));
    expect(read[0]).toEqual(rows[0]);
    // Trailing empty cells are not written, so they read back as missing; rowsFromCells treats missing as "".
    expect(read[1]).toEqual(rows[1]!.slice(0, 4));
    expect(read[2]?.[0]).toBe("");
    expect(read[2]?.[1]).toBe("");
    expect(read[2]?.[2]).toBe("كريم بروليه");
    expect(read[2]?.[4]).toBe("true");
  });

  it("writes the template so it previews with no errors", async () => {
    const cells = await readXlsxRows(await buildXlsx(templateRows()));
    const [row] = previewImport(rowsFromCells(cells), { categories: [], products: [] });
    expect(row?.errors).toEqual([]);
    expect(row?.product?.title).toEqual({ en: "Chicken shawarma", ar: "شاورما دجاج" });
  });

  it("names columns beyond Z correctly", () => {
    expect([0, 25, 26, 27, 701].map(columnLetters)).toEqual(["A", "Z", "AA", "AB", "ZZ"]);
  });
});

describe("xlsx reader on Excel-shaped workbooks", () => {
  it("reads deflated parts, shared strings with rich text, numbers, booleans, and cached formula values", async () => {
    const shared = `${XML}<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><r><rPr><b/></rPr><t>Tea</t></r><r><t xml:space="preserve"> mint &amp; co</t></r></si><si><t>شاي</t></si><si><r><t>x</t></r><rPh sb="0" eb="1"><t>ignored</t></rPh></si></sst>`;
    const sheet = `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="b"><v>1</v></c><c r="E1" t="n"><v>150</v></c></row>
      <row r="2"><c r="A2" t="inlineStr"><is><t>Drinks &lt;cold&gt;</t></is></c><c r="B2"><f>E1*2</f><v>300</v></c><c r="C2" t="str"><f>A2</f><v>cached</v></c><c r="D2" t="e"><v>#N/A</v></c><c r="F2" t="s"><v>2</v></c></row>
    </sheetData></worksheet>`;
    const bytes = await excelLikeWorkbook({
      "xl/workbook.xml": workbookXml,
      "xl/_rels/workbook.xml.rels": relsXml,
      "xl/sharedStrings.xml": shared,
      "xl/worksheets/sheet1.xml": `${XML}<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Wrong sheet</t></is></c></row></sheetData></worksheet>`,
      "xl/worksheets/sheet2.xml": sheet,
    });
    const rows = await readXlsxRows(bytes);
    expect(rows).toEqual([
      ["Tea mint & co", "شاي", "", "true", "150"],
      ["Drinks <cold>", "300", "cached", "", "", "x"],
    ]);
  });

  it("reads the first sheet from the workbook, not the first sheet file", async () => {
    const bytes = await excelLikeWorkbook({
      "xl/workbook.xml": workbookXml,
      "xl/_rels/workbook.xml.rels": relsXml,
      "xl/worksheets/sheet1.xml": `${XML}<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Notes</t></is></c></row></sheetData></worksheet>`,
      "xl/worksheets/sheet2.xml": `${XML}<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Menu</t></is></c></row></sheetData></worksheet>`,
    });
    expect(await readXlsxRows(bytes)).toEqual([["Menu"]]);
  });

  it("reads stored and deflated entries with the same result", async () => {
    const parts = {
      "xl/workbook.xml": workbookXml,
      "xl/_rels/workbook.xml.rels": relsXml,
      "xl/worksheets/sheet2.xml": `${XML}<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Tea</t></is></c></row></sheetData></worksheet>`,
    };
    const stored = await buildZip(Object.entries(parts).map(([name, text]) => ({ name, data: enc(text) })));
    expect(await readXlsxRows(stored)).toEqual([["Tea"]]);
    expect(await readXlsxRows(await excelLikeWorkbook(parts))).toEqual([["Tea"]]);
  });
});

describe("xlsx reader rejects unreadable files with plain words", () => {
  it("refuses old .xls and password-protected OLE containers", async () => {
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
    await expect(readXlsxRows(ole)).rejects.toMatchObject({ code: "legacy" });
    await expect(readXlsxRows(ole)).rejects.toBeInstanceOf(SpreadsheetReadError);
  });

  it("refuses files over 5 MB before reading them", async () => {
    await expect(readXlsxRows(new Uint8Array(MAX_XLSX_BYTES + 1))).rejects.toMatchObject({ code: "too_large" });
  });

  it("refuses encrypted entries", async () => {
    const bytes = await buildXlsx([["Tea"]]);
    const view = new DataView(bytes.buffer);
    const central = bytes.findIndex((_, index) => view.getUint32(index, true) === 0x02014b50);
    view.setUint16(central + 8, 1, true);
    await expect(readXlsxRows(bytes)).rejects.toMatchObject({ code: "encrypted" });
  });

  it("refuses bytes that are not a zip archive", async () => {
    await expect(readXlsxRows(enc("not a spreadsheet at all"))).rejects.toMatchObject({ code: "invalid" });
  });

  it("checksums with CRC-32 as ZIP requires", () => {
    expect(crc32(enc("123456789"))).toBe(0xcbf43926);
  });
});
