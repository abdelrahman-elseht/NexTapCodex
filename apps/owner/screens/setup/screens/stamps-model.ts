// Owns the rules of the setup's "stamps" screen: the free item offered from the café's own menu, what this browser keeps of
// the card until it is turned on, and the words under the number box. The card itself is the Loyalty screen's program
// (PUT /loyalty/settings); its bounds, words and pages are loyalty-parts'. Excludes drawing (stamps.tsx).
import type { CatalogDraft, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import type { Program } from "../../counter/counter-api";
import { categoryGift, itemGift } from "../../loyalty-parts/gift-model";
import type { GiftInput } from "@/workers/phase1-foundation/src/domain/loyalty-gift";
import { itemWords, picked, seen, UNPICKED, type FreeWords, type Menu } from "../../loyalty-parts/free-item";
import { programLine } from "../../loyalty-parts/rules";
import { sectionOf, type Lang } from "./menu-model";
import { sectionsOf } from "./offers-model";

export type FreeChoice = { id: "drink" | "bakery"; label: { en: string; ar: string }; words: FreeWords & { gift?: GiftInput } };

/** "A coffee" and "A croissant" from the menu's own sections; nothing for a kind the menu does not have. */
export function freeChoices(catalog: CatalogDraft): FreeChoice[] {
  const sections = sectionsOf(catalog);
  const shown = seen(catalog.products, catalog.categories);
  const choices: FreeChoice[] = [];
  if (sections.drink) {
    choices.push(sections.kinds[sections.drink] === "coffee"
      ? { id: "drink", label: { en: "A coffee", ar: "قهوة" }, words: { rewardEn: "A free coffee", rewardAr: "قهوة مجانية", gift: categoryGift(sections.drink) } }
      : { id: "drink", label: { en: "A drink", ar: "مشروب" }, words: { rewardEn: "A free drink", rewardAr: "مشروب مجاني", gift: categoryGift(sections.drink) } });
  }
  const baked = shown.filter((product) => sectionOf(product) === sections.bakery);
  const named = (product: CatalogProduct) => `${product.title.en ?? ""} ${product.title.ar ?? ""}`;
  const croissants = baked.filter((product) => /croissant|كرواسون/i.test(named(product)));
  if (croissants.length) {
    choices.push({ id: "bakery", label: { en: "A croissant", ar: "كرواسون" }, words: { rewardEn: "A free croissant", rewardAr: "كرواسون مجاني", gift: { kind: "deal", deal: { kind: "buy_get", productIds: croissants.slice(0, 50).map((product) => product.id), buy: 0, get: 1 } } } });
  } else if (baked[0]) {
    const title = baked[0].title;
    choices.push({ id: "bakery", label: { en: title.en || title.ar || "", ar: title.ar || title.en || "" }, words: { ...itemWords(title), gift: itemGift(baked[0].id) } });
  }
  return choices;
}

/** The card as this screen shows it: the saved one, the menu's first free item while none was ever chosen, then the
 *  owner's changes that are not written yet. */
export function cardOf(saved: Program, choices: readonly FreeChoice[], patch: Partial<Program>): Program {
  const start = !saved.enabled && saved.rewardEn === UNPICKED ? choices[0]?.words : undefined;
  return { ...saved, ...start, ...patch };
}

/** What the chip says for a free item that is neither of the two: the item or section picked from the menu, or the
 *  owner's own words; null while nothing was picked. */
export function pickedName(program: Program, menu: Menu, lang: Lang): string | null {
  const found = picked(program.rewardEn, menu);
  if (found && "product" in found) return found.product.title[lang] || found.product.title.en || found.product.title.ar || null;
  if (found) {
    const section = found.category.title[lang] || found.category.title.en || found.category.title.ar || "";
    return lang === "ar" ? `أي صنف من ${section}` : `Any from ${section}`;
  }
  if (program.rewardEn === UNPICKED) return null;
  return (lang === "ar" ? program.rewardAr : program.rewardEn) || null;
}

/** The line a guest reads under the number box, "" when the owner chose none. */
export function lineUnder(program: Program, lang: Lang): string {
  if (program.lineMode === "off") return "";
  if (program.lineMode === "custom") return lang === "ar" ? program.lineAr : program.lineEn;
  return programLine(program)[lang];
}

const patchKey = (businessId: string, pageId: string) => `nextap.owner.setup.stamps.${businessId}.${pageId}`;
export function readPatch(businessId: string, pageId: string): Partial<Program> {
  try { return (JSON.parse(localStorage.getItem(patchKey(businessId, pageId)) ?? "null") as Partial<Program> | null) ?? {}; }
  catch { return {}; }
}
export function writePatch(businessId: string, pageId: string, patch: Partial<Program>): void {
  try {
    if (Object.keys(patch).length) localStorage.setItem(patchKey(businessId, pageId), JSON.stringify(patch));
    else localStorage.removeItem(patchKey(businessId, pageId));
  } catch { /* storage full: what is turned on is saved on the server */ }
}
