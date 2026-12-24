// Covers the owner's "Ready in ... minutes" field: the reading and writing of the stored fact (domain/prep-time.ts), what both item
// editors save from it, and that the Products screen shows the time once, in its field. Excludes the guest page and the countdown.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ProductCard } from "@/apps/owner/screens/catalog/product-card";
import { duplicateProduct, saveCatalogDraftRequest, type CatalogDetails, type CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { PrepTimeField, prepProblem, withTypedPrep } from "@/apps/owner/screens/live-editor/editors/prep-time-field";
import { validateDetails } from "@/workers/phase1-foundation/src/domain/catalog-validation";
import { hasPrepRoom, prepFact, prepMinutesOf, prepWordsOf, withPrepMinutes } from "@/workers/phase1-foundation/src/domain/prep-time";

const readyIn = (en?: string, ar?: string): CatalogDetails => ({ facts: [{ label: { en: "Ready in", ar: "جاهز خلال" }, value: { ...(en ? { en } : {}), ...(ar ? { ar } : {}) } }] });
const own = (count: number) => Array.from({ length: count }, (_, at) => ({ label: { en: `Fact ${at}`, ar: `معلومة ${at}` }, value: { en: "yes", ar: "نعم" } }));
const item = (details?: CatalogDetails): CatalogProduct => ({ id: "p1", productCode: "tea", title: { en: "Tea", ar: "شاي" }, options: [], priceMinor: 500, visible: true, priceVisible: true, ...(details ? { details } : {}) });
const card = (details: CatalogDetails | undefined, locale: "en" | "ar" = "en") => renderToStaticMarkup(<ProductCard businessId="b1" pageId="p1" product={item(details)} index={0} count={1} categories={[]} fields={[]} optionGroups={[]} locale={locale} errors={{}} saving={false} onChange={vi.fn()} onSave={vi.fn()} onDuplicate={vi.fn()} onDelete={vi.fn()} onMove={vi.fn()} />);
/** The details a save sends for an item, after both editors' last step (withTypedPrep). */
async function saved(details: CatalogDetails, typed: string | null) {
  const put = vi.fn<(path: string, body: unknown) => Promise<unknown>>(async () => ({}));
  await saveCatalogDraftRequest(put, 3, { categories: [], products: [item(withTypedPrep(details, typed))] });
  return (put.mock.calls[0]![1] as { expectedRevision: number; products: CatalogProduct[] }).products[0]!.details;
}

describe("reading a stored time", () => {
  it.each([["10 min", undefined, 10], [undefined, "١٠ دقائق", 10], [undefined, "۱۵ دقيقة", 15], ["10 - 15 min", undefined, 10], ["ten minutes", undefined, null]])("reads %s / %s as %s", (en, ar, minutes) => {
    expect(prepMinutesOf(readyIn(en, ar))).toBe(minutes);
  });

  it("shows the owner the stored words only when they say more than the number in the field", () => {
    expect(prepWordsOf(readyIn("10 min", "10 دقيقة"), "ar")).toBeNull();
    expect(prepWordsOf(readyIn(undefined, "١٠ دقائق"), "en")).toBeNull();
    expect(prepWordsOf(readyIn("10 - 15 min"), "en")).toBe("10 - 15 min");
    expect(prepWordsOf(readyIn("ten minutes"), "ar")).toBe("ten minutes");
    expect(prepWordsOf(readyIn("10 min", "15 دقيقة"), "en")).toBe("10 min");
    expect(prepWordsOf({}, "en")).toBeNull();
  });
});

describe("saving the field", () => {
  it("writes the fact in both languages, valid for a page in either one", async () => {
    const details = await saved({}, "10");
    expect(details).toEqual({ facts: [prepFact(10)] });
    expect(() => validateDetails(details, "en")).not.toThrow();
    expect(() => validateDetails(details, "ar")).not.toThrow();
  });

  it.each(["10 - 15 min", "ten minutes", "١٠ دقائق"])("leaves %s as written when the owner did not touch the field", async (words) => {
    expect(await saved(readyIn(undefined, words), null)).toEqual(readyIn(undefined, words));
  });

  it("removes the time when the field is emptied, and keeps the other facts in order", async () => {
    const details = { facts: [own(2)[0]!, prepFact(10), own(2)[1]!], tags: [{ en: "New", ar: "جديد" }] };
    expect(await saved(details, "")).toEqual({ facts: own(2), tags: details.tags });
    expect(await saved(details, "20")).toEqual({ facts: [prepFact(20), ...own(2)], tags: details.tags });
  });

  it("never pushes out one of an item's own 6 facts", async () => {
    const full = { facts: own(6) };
    expect(hasPrepRoom(full)).toBe(false);
    expect(withPrepMinutes(full, 10)).toEqual(full);
    expect(await saved(full, "10")).toEqual(full);
    const withTime = { facts: [prepFact(10), ...own(5)] };
    expect(hasPrepRoom(withTime)).toBe(true);
    expect(await saved(withTime, "25")).toEqual({ facts: [prepFact(25), ...own(5)] });
  });

  it("keeps the time on a duplicate", () => {
    expect(prepMinutesOf(duplicateProduct(item(readyIn("10 min")), new Set(["tea"])).details)).toBe(10);
  });
});

describe("typing", () => {
  /** The box after `text`, one key at a time: the field's own change handler on what it shows. */
  function typeKeys(text: string): string {
    let typed: string | null = null;
    for (const key of text) {
      const stack: unknown[] = [PrepTimeField({ id: "t", locale: "en", details: {}, typed, onType: (next) => { typed = next; } })];
      while (stack.length) {
        const node = stack.pop() as { props?: Record<string, unknown> } | unknown[] | null;
        if (Array.isArray(node)) { stack.push(...node); continue; }
        if (!node?.props) continue;
        if (node.props.id === "t") (node.props.onChange as (event: unknown) => void)({ target: { value: `${typed ?? ""}${key}` } });
        stack.push(node.props.children);
      }
    }
    return typed ?? "";
  }

  it.each([["2.5", "2.5"], ["٢٫٥", "2.5"], ["1000", "1000"]])("keeps every key of %j, and does not save it", (keys, box) => {
    expect(typeKeys(keys)).toBe(box);
    expect(prepProblem(typeKeys(keys), "en")).toContain("from 1 to 999");
  });

  it.each(["10", "١٠", "۱۰", "999", "007", ""])("takes %j", (input) => {
    expect(prepProblem(typeKeys(input), "en")).toBeNull();
  });

  it.each(["0", "2,5", "1 0", "ten", "-3"])("refuses %j instead of saving another number", (input) => {
    expect(prepProblem(input, "en")).toContain("from 1 to 999");
  });

  it("has nothing to say about an untouched or empty box", () => {
    expect([prepProblem(null, "en"), prepProblem("", "en")]).toEqual([null, null]);
  });
});

describe("the Products screen", () => {
  it.each([["en", "Ready in (optional)"], ["ar", "جاهز خلال (اختياري)"]] as const)("shows the time once, in its labelled field (%s)", (locale, label) => {
    const html = card({ facts: [prepFact(10), own(1)[0]!] }, locale);
    expect(html).toContain(`<label for="p1-ready-in" class="text-sm font-medium">${label}</label>`);
    expect(html).toMatch(/id="p1-ready-in"[^>]*value="10"|value="10"[^>]*id="p1-ready-in"/);
    // the free list holds the other fact only
    expect(html.match(locale === "en" ? />Fact label</g : />عنوان المعلومة</g)).toHaveLength(1);
    expect(html).not.toContain('value="Ready in"');
    expect(html).not.toContain('value="جاهز خلال"');
  });

  it("says why the field is closed on an item with 6 facts of its own", () => {
    const html = card({ facts: own(6) });
    expect(html).toContain("already has 6 facts");
    expect(html).toMatch(/<input[^>]*id="p1-ready-in"[^>]*disabled=""|<input[^>]*disabled=""[^>]*id="p1-ready-in"/);
  });
});
