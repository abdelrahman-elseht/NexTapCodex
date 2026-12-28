// Covers cards and boxes written in one of the page's two languages (full test, 2026-12-27): a service card the other
// language's guests cannot see says so where the page's own words are written, a review that cannot be saved names the
// empty box, a category's two name boxes are both labelled, and a menu card's line that does not fit ends in "…".
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CategorySheet } from "@/apps/owner/screens/catalog/category-sheet";
import { HiddenCardNote } from "@/apps/owner/screens/live-editor/lists/card-language";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { editValidation } from "@/apps/owner/screens/live-editor/validation";

// The window itself is drawn in place: a portal renders nothing without a browser.
vi.mock("@/apps/owner/screens/catalog/sheet-parts", async (original) => ({
  ...await original<typeof import("@/apps/owner/screens/catalog/sheet-parts")>(),
  BottomSheet: ({ children }: { children: ReactNode }) => <>{children}</>,
  SheetFrame: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const service = (language: "en" | "ar", i18n?: Record<string, Record<string, string>>) =>
  normalizeProfileModel({ language, languageSwitch: true, services: [{ title: language === "en" ? "Cold brew tasting" : "تذوق القهوة", ...(i18n ? { i18n } : {}) }] }, language === "en" ? "ltr" : "rtl");

describe("a service card named in one language", () => {
  const note = (model: ReturnType<typeof service>, locale: "en" | "ar" = "en") => renderToStaticMarkup(<HiddenCardNote locale={locale} model={model} index={0} />);

  it("says customers reading the other language do not see it, and where to write the name", () => {
    expect(note(service("en"))).toContain("Customers reading in Arabic don&#x27;t see this card. Write its name under العربية to show it.");
    expect(note(service("en"), "ar")).toContain("العملاء الذين يقرؤون بالعربية لا يرون هذه البطاقة");
    expect(note(service("ar"))).toContain("Customers reading in English don&#x27;t see this card. Write its name under English to show it.");
  });

  it("says nothing once both names are written", () => {
    expect(note(service("en", { ar: { title: "تذوق القهوة" } }))).toBe("");
  });
});

describe("a review that cannot be saved yet", () => {
  const problem = (quote: string, author: string, locale: "en" | "ar" = "en") =>
    editValidation("reviews", normalizeProfileModel({ testimonials: [{ quote, author }] }, "ltr"), 0, locale);

  it("names the empty box", () => {
    expect(problem("", "Nour Samir")).toBe("Add what the customer said.");
    expect(problem("", "نور سمير", "ar")).toBe("أضف ما قاله العميل.");
    expect(problem("The best flat white.", " ")).toBe("Add the customer name.");
    expect(problem("", "")).toBe("Add what the customer said and the customer name.");
    expect(problem("The best flat white.", "Nour Samir")).toBeNull();
  });
});

describe("a category's name boxes", () => {
  const drinks = { id: "drinks", title: { en: "Drinks", ar: "مشروبات" } };
  const sheet = (locale: "en" | "ar") => renderToStaticMarkup(<CategorySheet businessId="b1" pageId="p1" locale={locale} pageLanguage={undefined} categories={[drinks]} products={[]}
    category={drinks} saving={false} onSave={vi.fn()} onClose={vi.fn()} onDirty={vi.fn()} />);

  it("are both labelled with their language", () => {
    expect(sheet("en")).toMatch(/<label[^>]*>Name in English<input[^>]*value="Drinks"/);
    expect(sheet("en")).toMatch(/<label[^>]*>Name in Arabic<input[^>]*value="مشروبات"/);
    expect(sheet("ar")).toMatch(/<label[^>]*>الاسم بالإنجليزية<input[^>]*value="Drinks"/);
    expect(sheet("ar")).toMatch(/<label[^>]*>الاسم بالعربية<input[^>]*value="مشروبات"/);
  });
});

describe("the line under a menu item's name on the guest page", () => {
  it("ends in an ellipsis when it does not fit the card", () => {
    const css = readFileSync("workers/phase1-foundation/public/profile-assets/site/site.css", "utf8");
    const rule = /\n {2}\.product-desc \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toContain("white-space: nowrap;");
    expect(rule).toContain("overflow: hidden;");
    expect(rule).toContain("text-overflow: ellipsis;");
  });
});
