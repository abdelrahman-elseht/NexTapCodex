// Covers the wizard's "ready in" times: a row per section (red until confirmed), reading an item's stored fact back, writing the fact on every item of
// a section with the item's own time winning, keeping the item's other facts, and the block rendered in both languages.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CatalogDraft, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { copyFor } from "@/apps/owner/screens/onboarding/copy";
import { applyPrepRows, prepRowsOf } from "@/apps/owner/screens/onboarding/prep-times";
import { PrepTimes } from "@/apps/owner/screens/onboarding/steps/prep-times";
import { prepFact, prepMinutesOf, withPrepMinutes } from "@/workers/phase1-foundation/src/domain/prep-time";
import { validateDetails } from "@/workers/phase1-foundation/src/domain/catalog-validation";

const product = (id: string, over: Partial<CatalogProduct> = {}): CatalogProduct => ({ id, productCode: id, title: { en: id.toUpperCase(), ar: `${id}-ar` }, options: [], priceMinor: 100, visible: true, priceVisible: true, categoryIds: ["c1"], ...over } as CatalogProduct);
const sections = (products: CatalogProduct[]) => [{ key: "c1", title: "Waffle", products }];
const suggestion = { key: "c1", minutes: 25, source: "model" as const, unsure: true as const };

describe("ready-in times", () => {
  it("starts a section from the suggestion, unsure, and leaves out a section with none", () => {
    const rows = prepRowsOf([...sections([product("a")]), { key: "c2", title: "Other", products: [product("z")] }], [suggestion], "en");
    expect(rows).toEqual([{ key: "c1", title: "Waffle", minutes: 25, confirmed: false, source: "model", items: [{ id: "a", name: "A" }], overrides: {} }]);
  });

  it("reads stored facts back: the most common time is the section's and confirmed, the others are the items' own", () => {
    const stored = (minutes: number) => ({ details: { facts: [prepFact(minutes)] } });
    const [row] = prepRowsOf(sections([product("a", stored(20)), product("b", stored(20)), product("c", stored(45)), product("d")]), [suggestion], "en");
    expect(row).toMatchObject({ minutes: 20, confirmed: true, source: "saved", overrides: { c: 45 } });
  });

  it("writes the fact on every item of the section in both languages, the item's own time wins, other facts stay", () => {
    const catalog = { categories: [], products: [product("a"), product("b", { details: { facts: [{ label: { en: "Serves", ar: "يكفي" }, value: { en: "2", ar: "2" } }] } }), product("c"), product("outside", { categoryIds: ["c9"] })] } as unknown as CatalogDraft;
    const [row] = prepRowsOf(sections(catalog.products.slice(0, 3)), [suggestion], "en");
    const next = applyPrepRows(catalog, [{ ...row!, overrides: { c: 45 } }]);
    expect(next.products.map((entry) => prepMinutesOf(entry.details))).toEqual([25, 25, 45, null]);
    expect(next.products[0]!.details!.facts![0]).toEqual({ label: { en: "Ready in", ar: "جاهز خلال" }, value: { en: "25 min", ar: "25 دقيقة" } });
    expect(next.products[1]!.details!.facts!.map((fact) => fact.label.en)).toEqual(["Ready in", "Serves"]);
    expect(next.products[3]).toBe(catalog.products[3]);
    for (const entry of next.products.slice(0, 3)) for (const language of ["en", "ar"] as const) expect(() => validateDetails(entry.details, language)).not.toThrow();
  });

  it("replaces an item's earlier time instead of adding a second fact", () => {
    const once = withPrepMinutes(undefined, 20);
    expect(withPrepMinutes(once, 30)!.facts).toHaveLength(1);
    expect(prepMinutesOf(withPrepMinutes(once, 30))).toBe(30);
    expect(withPrepMinutes(once, null)).toBeUndefined();
  });

  it.each(["ar", "en"] as const)("shows a red suggestion with a confirm button until confirmed, in %s", (locale) => {
    const t = copyFor(locale);
    const rows = prepRowsOf(sections([product("a")]), [suggestion], locale);
    const html = renderToStaticMarkup(<PrepTimes t={t} rows={rows} onMinutes={() => undefined} onConfirm={() => undefined} onItem={() => undefined} />);
    expect(html).toContain(t.options.prep.title);
    expect(html).toContain(t.options.prep.suggested);
    expect(html).toContain(t.options.prep.minutes(45));
    expect(html).toContain('data-confirmed="false"');
    const confirmed = renderToStaticMarkup(<PrepTimes t={t} rows={rows.map((row) => ({ ...row, confirmed: true }))} onMinutes={() => undefined} onConfirm={() => undefined} onItem={() => undefined} />);
    expect(confirmed).not.toContain(t.options.prep.suggested);
  });
});
