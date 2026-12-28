// The "Items from your menu" window shows the new group's title above its button, where a long menu cannot push it out of
// sight (screens/catalog/option-flow.tsx). Drawn inline (`bundle`), so no portal is needed; layout needs a browser.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CatalogProduct, Locale } from "@/apps/owner/screens/catalog/catalog-model";
import { OptionFlow } from "@/apps/owner/screens/catalog/option-flow";
import { newGroup, rowFromItem } from "@/apps/owner/screens/catalog/option-model";

const croissant: CatalogProduct = { id: "cro", productCode: "cro", title: { en: "Butter croissant", ar: "كرواسون بالزبدة" }, priceMinor: 5500, visible: true, priceVisible: true, options: [] };

function picker(locale: Locale, title?: { en: string; ar: string }, ticked = true) {
  const draft = { ...newGroup("items"), ...title, rows: ticked ? [rowFromItem(croissant)] : [] };
  return renderToStaticMarkup(<OptionFlow businessId="b" pageId="p" locale={locale} pageLanguage="en" currency="EGP" itemId="esp" itemName="Espresso"
    products={[croissant]} options={[]} bundle={{}} held={{ draft, step: "items" }} onChange={() => {}} onClose={() => {}} />);
}
const footer = (html: string) => html.slice(html.indexOf("data-help-keep"));

describe("the title of a group made from menu items", () => {
  it.each([["en", "Title guests see"], ["ar", "العنوان الذي يراه العملاء"]] as const)("is above the button in both languages (%s owner)", (locale, label) => {
    const words = footer(picker(locale));
    for (const shown of [label, "Add something with it", "أضف معه شيئًا"]) expect(words).toContain(shown);
    expect(words).toContain('data-help="catalog.option.name.show"');
  });

  it("is a box to fill when the page's language has none", () => {
    const words = footer(picker("en", { en: "", ar: "أضف معه شيئًا" }));
    expect(words).toContain('data-help="catalog.option.name.en"');
    expect(words).toContain('aria-label="Title guests see in English"');
  });

  it("is not asked before anything is ticked", () => {
    expect(picker("en", undefined, false)).not.toContain("Title guests see");
  });
});
