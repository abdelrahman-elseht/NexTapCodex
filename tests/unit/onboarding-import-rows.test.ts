// Covers the AI menu reader's output for the owner app's importer: the same columns, sizes the importer reads as extra
// prices, cells that cannot become spreadsheet formulas, and a menu PDF's text read by patterns (src/onboarding).
import { describe, expect, it } from "vitest";
import { IMPORT_COLUMNS, pdfTextToRows, toImportCsv, toImportRow } from "../../workers/phase1-foundation/src/onboarding/import-rows";
import { IMPORT_COLUMNS as APP_COLUMNS, parseCsv, previewImport } from "../../apps/owner/screens/live-editor/editors/catalog-import";
import { cleanSocialLinks } from "../../workers/phase1-foundation/src/onboarding/brand";

describe("onboarding import rows", () => {
  it("uses the importer's own columns and round-trips through its preview, sizes included", () => {
    expect([...IMPORT_COLUMNS]).toEqual([...APP_COLUMNS]);
    const csv = toImportCsv([toImportRow({ section: "مشروبات ساخنة", nameAr: "لاتيه", nameEn: "Latte", priceMinor: 7500,
      sizes: [{ label: "صغير", priceMinor: 7500 }, { label: "كبير", priceMinor: 8500 }] }, "photo")]);
    const [row] = previewImport(parseCsv(csv), { categories: [], products: [] } as never);
    expect(row?.errors).toEqual([]);
    expect(row?.product?.priceMinor).toBe(7500);
    expect(row?.product?.options[0]).toMatchObject({ values: [{ label: "صغير", priceMinorDelta: 0 }, { label: "كبير", priceMinorDelta: 1000 }] });
  });

  it("keeps a cell from starting a formula and quotes commas", () => {
    const csv = toImportCsv([toImportRow({ nameEn: "=HYPERLINK(1)", nameAr: "شاي, نعناع", priceMinor: 2000 }, "pdf_text")]);
    expect(csv.split("\n")[1]).toBe(`,'=HYPERLINK(1),"شاي, نعناع",,,20,,,,`);
  });

  it("reads a PDF's text into sections and priced items, Arabic digits and dotted leaders included, page numbers skipped", () => {
    expect(pdfTextToRows("مشروبات ساخنة\nلاتيه ........ ٧٥ ج\nCappuccino 70\n\nحلويات\nكنافة 55.5 جنيه\nصفحة 2 من 3")).toEqual([
      { section: "مشروبات ساخنة", nameAr: "لاتيه", priceMinor: 7500 },
      { section: "مشروبات ساخنة", nameEn: "Cappuccino", priceMinor: 7000 },
      { section: "حلويات", nameAr: "كنافة", priceMinor: 5550 },
    ]);
  });

  it("keeps only https social profile links, without fetching them", () => {
    expect(cleanSocialLinks(["https://www.instagram.com/northside.cafe/?hl=ar", "http://facebook.com/x", "https://evil.example/instagram.com", "javascript:alert(1)"]))
      .toEqual(["https://www.instagram.com/northside.cafe"]);
  });
});
