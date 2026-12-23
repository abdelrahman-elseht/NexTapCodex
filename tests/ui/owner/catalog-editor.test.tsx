// Covers the catalog editor's progressive disclosure and its revision-aware API boundaries.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { ProductCard } from "@/apps/owner/screens/catalog/product-card";
import { addSuggestedFieldRequest, saveCatalogDraftRequest, type CatalogDraft, type CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";

const product: CatalogProduct = { id: "p1", productCode: "tea", title: { en: "Tea", ar: "شاي" }, options: [], priceMinor: null, visible: true, priceVisible: false };
const draft: CatalogDraft = { categories: [], products: [product] };

describe("owner catalog editor", () => {
  it("shows owners no raw JSON of the catalog", () => {
    const screen = readFileSync("apps/owner/screens/catalog/index.tsx", "utf8");
    expect(screen).not.toMatch(/JSON\.stringify\(\{ categories/);
    expect(screen).not.toContain("raw JSON");
  });

  it("saves an edited bilingual title through PUT with the current revision", async () => {
    const put = vi.fn(async () => ({ revision: 9 }));
    const edited = { ...draft, products: [{ ...product, title: { en: "Green tea", ar: "شاي أخضر" }, description: { en: "Fresh leaves", ar: "أوراق طازجة" } }] };
    await saveCatalogDraftRequest(put, 8, edited);
    expect(put).toHaveBeenCalledWith("/catalog", expect.objectContaining({ expectedRevision: 8, products: [expect.objectContaining({ title: { en: "Green tea", ar: "شاي أخضر" }, description: { en: "Fresh leaves", ar: "أوراق طازجة" } })] }));
  });

  it("marks product deletion as a dialog action", () => {
    const html = renderToStaticMarkup(<ProductCard businessId="b1" pageId="p1" product={product} index={0} count={1} categories={[]} fields={[]} optionGroups={[]} locale="en" errors={{}} saving={false} onChange={vi.fn()} onSave={vi.fn()} onDuplicate={vi.fn()} onDelete={vi.fn()} onMove={vi.fn()} />);
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain(">Delete</button>");
  });

  it("adds a suggested field through its definition endpoint", async () => {
    const put = vi.fn(async () => undefined);
    const field = await addSuggestedFieldRequest(put, { fieldKey: "size", label: { en: "Size", ar: "المقاس" }, valueType: "text" });
    expect(put).toHaveBeenCalledWith(`/catalog/custom-fields/${field.id}`, expect.objectContaining({ fieldKey: "size", valueType: "text", required: false }));
    expect(field.optionGroupId).toBeNull();
    const calls = put.mock.calls as unknown as Array<[string, Record<string, unknown>]>;
    expect(calls[0]![1]).not.toHaveProperty("id");
  });
});
