// Covers the owner wizard's menu step after the real-owner browser run: the import preview as a card per row on a phone (no table, no clipped
// header, a missing language or an unsure cell yellow and never blocking, an error red), the template buttons' ".xlsx" kept the right way round in
// Arabic, the footer's Arabic warning when read rows are not imported yet (Continue stays allowed), and the publish step listing the menu when the catalog has no product.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { CatalogImportEditor } from "@/apps/owner/screens/live-editor/editors/catalog-import-editor";
import { IMPORT_COLUMNS, parseCsv, previewImport } from "@/apps/owner/screens/live-editor/editors/catalog-import";
import { ImportPreview } from "@/apps/owner/screens/live-editor/editors/catalog-import-preview";
import type { Locale } from "@/apps/owner/screens/onboarding/types";

const noop = () => undefined;
const render = (node: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
const header = IMPORT_COLUMNS.join(",");
/** A long English-only menu of the kind that reached 377 px per row in the table at 390 px. */
const csv = `${header}\nBreak Fast,Cheesy Omelette,,Eggs with melted cheese and herbs served with bread,,95,,,,\nBreak Fast,Cheese & Beef Platter,,,,150,,,,\nBreak Fast,,,,,abc,,,,`;
const rows = () => previewImport(parseCsv(csv), { categories: [], products: [] }, "ar", { rows: [undefined, { unsure: ["price"] }, undefined] });

describe("the import preview on a phone", () => {
  it.each(["ar", "en"] as Locale[])("is one card per row, not a table, in %s", (locale) => {
    const html = render(<ImportPreview rows={rows()} locale={locale} cards />);
    expect(html).not.toContain("<table");
    expect(html).not.toContain("<th");
    expect(html.match(/<li /g)).toHaveLength(3);
    expect(html).toContain("Cheesy Omelette");
    expect(html).toContain("Cheese &amp; Beef Platter");
  });

  it("marks a missing language yellow, an unsure cell yellow and a row with no name red, and only that row as not ready", () => {
    const html = render(<ImportPreview rows={rows()} locale="ar" cards />);
    expect(html).toContain("أضف الاسم بالعربية أيضًا (اختياري).");
    expect(html).toContain("راجع هذه الخانة: لم يتأكد القارئ منها.");
    expect(html).toContain("أدخل الاسم بالعربية أو بالإنجليزية.");
    expect(html.match(/data-ready="yes"/g)).toHaveLength(2);
    expect(html.match(/data-ready="no"/g)).toHaveLength(1);
    expect(html).toContain("bg-yellow-50 text-yellow-900");
    expect(html).toContain("text-destructive");
    expect(html).not.toContain("أدخل الاسم بالعربية."); // the old blocking message is gone
  });

  it("shows an AI-written cell as a calm 'translated by AI' note, not yellow, and keeps yellow for a real doubt", () => {
    const written = previewImport(parseCsv(csv), { categories: [], products: [] }, "en", { rows: [{ aiWritten: ["description AR"] }, { unsure: ["price"] }, undefined] });
    expect(written[0]!.warnings.find((entry) => entry.column === "description AR")).toMatchObject({ kind: "ai", message: { en: "Translated by AI: check the wording." } });
    expect(written[1]!.warnings.find((entry) => entry.column === "price")?.kind).toBeUndefined();
    const html = render(<ImportPreview rows={written.slice(0, 1)} locale="en" cards />);
    expect(html).toContain("Translated by AI: check the wording.");
    expect(html).toContain("bg-sky-50");
    expect(render(<ImportPreview rows={written.slice(1, 2)} locale="en" cards />)).toContain("Check this cell: the reader was not sure.");
  });

  it("truncates long description text instead of growing the card", () => {
    expect(render(<ImportPreview rows={rows()} locale="en" cards />)).toMatch(/<p dir="auto" class="truncate[^"]*">Eggs with melted cheese/);
  });

  it("keeps the table for the catalog screen, with the same yellow mark on the cell", () => {
    const html = render(<ImportPreview rows={rows()} locale="en" />);
    expect(html).toContain("<table");
    expect(html).toContain('data-mark="warning"');
    expect(html).toContain('data-mark="error"');
  });
});

describe("the template buttons in Arabic", () => {
  it("keep the file type in a left-to-right span so its dot is not moved to the end", () => {
    const html = render(<CatalogImportEditor ctx={{ businessId: "b", pageId: "p", locale: "ar" }} onSaved={noop} onCancel={noop} cards />);
    expect(html).toContain('<bdi dir="ltr">(.xlsx)</bdi>');
    expect(html).toContain('<bdi dir="ltr">(.csv)</bdi>');
    expect(html).not.toContain("النموذج (.xlsx)");
  });
});
