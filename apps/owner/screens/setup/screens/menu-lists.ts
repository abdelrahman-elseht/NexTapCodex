// Owns the menu step's fixed lists, used with no reader and no model call: the ideas for more sections with the words that say an item belongs
// there. Excludes drawing them (sections-add.tsx, sections.tsx) and the reader's own names list (menu-dictionary.ts).
import type { CatalogCategory, CatalogDraft, CatalogProduct, Localized } from "@/apps/owner/screens/catalog/catalog-model";
import { wordsOf } from "@/workers/phase1-foundation/src/onboarding/menu-words";
import { findSection, itemsIn, movedTo, newSection, sectionOf } from "./menu-model";
import { READY_SECTIONS, type ReadySection } from "./menu-ready-sections";

export { READY_SECTIONS, type ReadySection };

type Idea = { id: string; title: Localized; /** Words of an item's name that place it here. */ items: string[]; /** Words of a section's name that already cover it. */ covered: string[] };

const IDEAS: readonly Idea[] = [
  { id: "sweets", title: { en: "Sweets", ar: "حلويات" }, items: ["cake", "cheesecake", "brownie", "cookie", "tiramisu", "pudding", "waffle", "كيك", "كيكه", "تشيز", "براوني", "براونيز", "كوكيز", "تيراميسو", "وافل", "بسبوسه", "كنافه", "مهلبيه"], covered: ["sweet", "dessert", "cake", "حلويات", "حلو", "كيك"] },
  { id: "juices", title: { en: "Fresh juices", ar: "عصائر طازجة" }, items: ["juice", "عصير"], covered: ["juice", "عصير", "عصاير", "عصاءر"] },
  { id: "pastries", title: { en: "Bakery", ar: "مخبوزات" }, items: ["croissant", "muffin", "danish", "bagel", "bun", "pate", "كرواسون", "كرواسان", "مافن", "دانش", "باتيه", "بيجل"], covered: ["bakery", "pastry", "pastrie", "croissant", "مخبوزات", "معجنات", "كرواسون"] },
  { id: "sandwiches", title: { en: "Sandwiches", ar: "ساندوتشات" }, items: ["sandwich", "wrap", "toast", "ساندوتش", "سندوتش", "ساندويتش", "توست", "راب"], covered: ["sandwich", "ساندوتشات", "سندوتشات", "ساندويتشات", "ساندوتش"] },
  { id: "salads", title: { en: "Salads", ar: "سلطات" }, items: ["salad", "سلطه"], covered: ["salad", "سلطات", "سلطه"] },
  { id: "shakes", title: { en: "Shakes and smoothies", ar: "ميلك شيك وسموذي" }, items: ["milkshake", "shake", "smoothie", "سموذي", "شيك"], covered: ["shake", "smoothie", "milkshake", "سموذي", "شيك"] },
  { id: "tea", title: { en: "Tea", ar: "شاي" }, items: ["tea", "شاي"], covered: ["tea", "شاي", "hot", "ساخنه"] },
];

const keysOf = (title: Partial<Localized>) => [...wordsOf(title.en), ...wordsOf(title.ar)].map((word) => word.key);
const holds = (title: Partial<Localized>, words: readonly string[]) => {
  const own = keysOf(title);
  return words.some((word) => wordsOf(word).some((entry) => own.includes(entry.key)));
};

export type Suggestion = { id: string; title: Localized; /** The items that would move. */ items: CatalogProduct[]; /** The sections they are in now. */ from: CatalogCategory[] };

/** The ideas a section of this name answers: one of them merged or deleted is not suggested again. */
export const ideasFor = (title: Localized): string[] => IDEAS.filter((idea) => holds(title, idea.covered) || findSection([{ id: idea.id, title }], idea.title)).map((idea) => idea.id);

/**
 * Sections the menu could use: none yet covers the kind, and at least two items of other sections belong to it. A section
 * is never emptied by it (that would only rename it), except the "Menu" section of items that had no heading.
 */
export function suggestSections(draft: CatalogDraft, dismissed: readonly string[] = [], limit = 3): Suggestion[] {
  const unheaded = (category: CatalogCategory) => category.title.en === "Menu";
  const taken = new Set<string>();
  const result: Suggestion[] = [];
  for (const idea of IDEAS) {
    if (result.length >= limit) break;
    if (dismissed.includes(idea.id)) continue;
    if (draft.categories.some((category) => holds(category.title, idea.covered) || findSection([category], idea.title))) continue;
    const found = draft.products.filter((product) => !taken.has(product.id) && holds(product.title, idea.items));
    if (found.length < 2) continue;
    const from = draft.categories.filter((category) => found.some((product) => sectionOf(product) === category.id));
    if (from.some((category) => !unheaded(category) && itemsIn(draft.products, category.id).every((product) => found.includes(product)))) continue;
    for (const product of found) taken.add(product.id);
    result.push({ id: idea.id, title: idea.title, items: found, from });
  }
  return result;
}

/** What a ticked idea moved, to put it back when unticked. */
export type Moved = { section: string; title: Localized; from: Record<string, string> };

export function takeIdea(draft: CatalogDraft, idea: Pick<Suggestion, "title" | "items">): { draft: CatalogDraft; moved: Moved } {
  const section = newSection(idea.title);
  const ids = new Set(idea.items.map((product) => product.id));
  const from: Record<string, string> = {};
  for (const product of draft.products) if (ids.has(product.id)) from[product.id] = sectionOf(product);
  const products = draft.products.map((product) => (ids.has(product.id) ? { ...product, categoryIds: movedTo(product, section.id) } : product));
  return { draft: { ...draft, categories: [...draft.categories, section], products }, moved: { section: section.id, title: idea.title, from } };
}

/** The idea unticked: its items go back where they were, and its section goes unless the owner put something else in it. */
export function dropIdea(draft: CatalogDraft, moved: Moved): CatalogDraft {
  const known = new Set(draft.categories.map((category) => category.id));
  const fallback = draft.categories.find((category) => category.id !== moved.section)?.id;
  const products = draft.products.map((product) => {
    if (!product.categoryIds?.includes(moved.section)) return product;
    const old = moved.from[product.id];
    const back = old && known.has(old) ? old : old ? fallback : undefined;
    return back ? { ...product, categoryIds: movedTo(product, back, moved.section) } : product;
  });
  const kept = itemsIn(products, moved.section).length > 0;
  return { ...draft, products, categories: kept ? draft.categories : draft.categories.filter((category) => category.id !== moved.section) };
}
