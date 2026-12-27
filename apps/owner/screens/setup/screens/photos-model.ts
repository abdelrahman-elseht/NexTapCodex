// Owns the rules of the "photos" screen: the sections with their items, a big section cut into upload groups, making those
// groups real sections and putting them back, and putting one photo on one item. Pure. Excludes uploading and matching
// (photos-job.ts) and drawing (photos*.tsx).
import type { CatalogDraft, CatalogProduct, Localized } from "@/apps/owner/screens/catalog/catalog-model";
import { wordsOf } from "@/workers/phase1-foundation/src/onboarding/menu-words";
import { newSection, sectionOf } from "./menu-model";

/** A section with more items than this is filled in groups. */
export const BIG_SECTION = 25;

export type Section = { id: string; title: Partial<Localized> | null; imageAssetId?: string | null | undefined; items: CatalogProduct[] };

/** The sections that hold items, in menu order; items in no section come last (`id` ""). */
export function sectionsOf(menu: CatalogDraft): Section[] {
  const known = new Set(menu.categories.map((category) => category.id));
  const loose = menu.products.filter((product) => !known.has(sectionOf(product)));
  return [
    ...menu.categories.map((category) => ({ id: category.id, title: category.title, imageAssetId: category.imageAssetId, items: menu.products.filter((product) => sectionOf(product) === category.id) })),
    ...(loose.length ? [{ id: "", title: null, items: loose }] : []),
  ].filter((section) => section.items.length);
}

// The dishes a big section is most often made of, to name a group by what is in it.
const KINDS: ReadonlyArray<{ title: Localized; words: string }> = [
  { title: { en: "Sandwiches", ar: "ساندوتشات" }, words: "sandwich wrap toast ساندوتش سندوتش ساندويتش توست راب" },
  { title: { en: "Salads", ar: "سلطات" }, words: "salad سلطة" },
  { title: { en: "Eggs", ar: "البيض" }, words: "egg eggs omelette omelet shakshuka بيض أومليت شكشوكة" },
  { title: { en: "Pizza", ar: "بيتزا" }, words: "pizza بيتزا" },
  { title: { en: "Pasta", ar: "مكرونة" }, words: "pasta مكرونة باستا" },
  { title: { en: "Burgers", ar: "برجر" }, words: "burger برجر برغر" },
  { title: { en: "Crepes", ar: "كريب" }, words: "crepe كريب" },
  { title: { en: "Sweets", ar: "حلويات" }, words: "cake cheesecake waffle pancake brownie cookie كيك وافل" },
  { title: { en: "Juices", ar: "عصائر" }, words: "juice عصير" },
  { title: { en: "Iced drinks", ar: "مشروبات مثلجة" }, words: "iced ice آيس" },
  { title: { en: "Coffee", ar: "قهوة" }, words: "coffee latte espresso cappuccino mocha قهوة لاتيه إسبريسو كابتشينو موكا" },
  { title: { en: "Tea", ar: "شاي" }, words: "tea شاي" },
];
const keys = (text: string | undefined) => wordsOf(text).map((word) => word.key);
const isKind = (title: Partial<Localized>, words: string) => {
  const own = [...keys(title.en), ...keys(title.ar)];
  return keys(words).some((word) => own.includes(word));
};

export type Group = {
  /** Unique on the screen. */
  key: string;
  title: Partial<Localized> | null;
  items: CatalogProduct[];
  /** Named only by its number: the owner is asked for a name before guests see it. */
  numbered?: true;
};

const numbered = (title: Partial<Localized> | null, n: number): Localized => ({
  en: title?.en ? `${title.en} ${n}` : "", ar: title?.ar ? `${title.ar} ${n}` : "",
});

/**
 * A section as it is filled with photos. A small one is one group. A big one is cut in two by the dish that splits it most
 * evenly ("Breakfast" and "Sandwiches"), or, when no dish does, into numbered runs in menu order.
 */
export function uploadGroups(section: Section): Group[] {
  const { id, title, items } = section;
  if (items.length <= BIG_SECTION) return [{ key: id, title, items }];
  let best: { title: Localized; inside: CatalogProduct[]; rest: CatalogProduct[] } | null = null;
  for (const kind of KINDS) {
    // a section already named for this dish is not split by it
    if (title && isKind(title, `${kind.title.en} ${kind.title.ar} ${kind.words}`)) continue;
    const inside = items.filter((item) => isKind(item.title, kind.words));
    const rest = items.filter((item) => !inside.includes(item));
    if (inside.length < 5 || rest.length < 5 || inside.length > BIG_SECTION || rest.length > BIG_SECTION) continue;
    if (!best || Math.min(inside.length, rest.length) > Math.min(best.inside.length, best.rest.length)) best = { title: kind.title, inside, rest };
  }
  if (best) return [{ key: `${id}:1`, title, items: best.rest }, { key: `${id}:2`, title: best.title, items: best.inside }];
  const parts = Math.ceil(items.length / BIG_SECTION);
  const size = Math.ceil(items.length / parts);
  return Array.from({ length: parts }, (_, index) => ({ key: `${id}:${index + 1}`, title: numbered(title, index + 1), items: items.slice(index * size, (index + 1) * size), numbered: true as const }));
}

/** What making the groups real added: the new sections' ids, by the section they were cut from. */
export type Splits = Record<string, string[]>;

/** The groups after the first become sections of their own, right after the one they were cut from. */
export function makeSections(menu: CatalogDraft, sectionId: string, groups: ReadonlyArray<{ title: Localized; ids: readonly string[] }>): { draft: CatalogDraft; made: string[] } {
  const at = menu.categories.findIndex((category) => category.id === sectionId);
  if (at < 0) return { draft: menu, made: [] };
  const sections = groups.map((group) => newSection(group.title));
  const to = new Map(groups.flatMap((group, index) => group.ids.map((item) => [item, sections[index]!.id] as const)));
  return {
    made: sections.map((section) => section.id),
    draft: {
      ...menu,
      categories: [...menu.categories.slice(0, at + 1), ...sections, ...menu.categories.slice(at + 1)],
      products: menu.products.map((product) => {
        const next = to.get(product.id);
        return next && sectionOf(product) === sectionId ? { ...product, categoryIds: [next] } : product;
      }),
    },
  };
}

/** The made sections' items back in the first one, and those sections gone. */
export function joinSections(menu: CatalogDraft, sectionId: string, made: readonly string[]): CatalogDraft {
  if (!menu.categories.some((category) => category.id === sectionId)) return menu;
  return {
    ...menu,
    categories: menu.categories.filter((category) => !made.includes(category.id)),
    products: menu.products.map((product) => (made.includes(sectionOf(product)) ? { ...product, categoryIds: [sectionId] } : product)),
  };
}

/** The photo as the item's own (in place of the one it had), and as its section's picture when that has none. */
export function putPhoto(menu: CatalogDraft, productId: string, assetId: string): CatalogDraft {
  const item = menu.products.find((product) => product.id === productId);
  if (!item) return menu;
  return withCover({ ...menu, products: menu.products.map((product) => (product.id === productId ? { ...product, imageAssetId: assetId } : product)) }, productId, assetId);
}

/** A section with no photo of its own takes the first one an item of it gets, as today's setup does. */
export function withCover(menu: CatalogDraft, productId: string, assetId: string): CatalogDraft {
  const item = menu.products.find((product) => product.id === productId);
  if (!item || item.imageAssetId !== assetId) return menu;
  return { ...menu, categories: menu.categories.map((category) => (category.id === sectionOf(item) && !category.imageAssetId ? { ...category, imageAssetId: assetId } : category)) };
}

/** An item's flavour names in choice order, in the viewer's language. */
export function flavoursOf(product: CatalogProduct | undefined, locale: "en" | "ar"): string[] {
  const group = product?.options?.find((option) => option.id === "flavour");
  return (group?.values ?? []).map((value) => {
    const label: unknown = value && typeof value === "object" && "label" in value ? (value as { label: unknown }).label : value;
    if (typeof label === "string") return label;
    const names = (label ?? {}) as Partial<Localized>;
    return names[locale] || names.en || names.ar || "";
  });
}
