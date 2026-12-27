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

// The dishes a big section is most often made of, to name a group by what is in it. An item counts for the first that matches.
const KINDS: ReadonlyArray<{ title: Localized; words: string }> = [
  { title: { en: "Sandwiches", ar: "ساندوتشات" }, words: "sandwich wrap toast ساندوتش سندوتش ساندويتش توست راب" },
  { title: { en: "Salads", ar: "سلطات" }, words: "salad سلطة" },
  { title: { en: "Eggs", ar: "بيض" }, words: "egg eggs omelette omelet shakshuka بيض أومليت شكشوكة" },
  { title: { en: "Pizza", ar: "بيتزا" }, words: "pizza بيتزا" },
  { title: { en: "Pasta", ar: "مكرونة" }, words: "pasta مكرونة باستا" },
  { title: { en: "Burgers", ar: "برجر" }, words: "burger برجر برغر" },
  { title: { en: "Crepes", ar: "كريب" }, words: "crepe كريب" },
  { title: { en: "Sweets", ar: "حلويات" }, words: "cake cheesecake waffle pancake pancakes brownie cookie كيك وافل" },
  { title: { en: "Juices", ar: "عصائر" }, words: "juice عصير" },
  { title: { en: "Iced drinks", ar: "مشروبات مثلجة" }, words: "iced ice آيس" },
  { title: { en: "Coffee", ar: "قهوة" }, words: "coffee latte espresso cappuccino mocha قهوة لاتيه إسبريسو كابتشينو موكا" },
  { title: { en: "Tea", ar: "شاي" }, words: "tea شاي" },
  { title: { en: "Plates", ar: "أطباق" }, words: "plate platter طبق" },
];
const keys = (text: string | undefined) => wordsOf(text).map((word) => word.key);
const isKind = (title: Partial<Localized>, words: string) => {
  const own = [...keys(title.en), ...keys(title.ar)];
  return keys(words).some((word) => own.includes(word));
};
type Kind = (typeof KINDS)[number];
/** The kinds that are not the section's own name: a part is never called what the whole section is called. */
const kindsFor = (title: Partial<Localized> | null) => KINDS.filter((kind) => !title || !isKind(title, `${kind.title.en} ${kind.title.ar} ${kind.words}`));

/** What most of these items are: one dish when it is nearly all of them, else the two biggest ("Eggs and plates"); null when
 *  they cover less than two thirds. */
function nameFrom(items: readonly CatalogProduct[], kinds: readonly Kind[]): Localized | null {
  const counts = new Map<Kind, number>();
  for (const item of items) {
    const kind = KINDS.find((each) => isKind(item.title, each.words));
    if (kind && kinds.includes(kind)) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const [first, second] = [...counts].sort((a, b) => b[1] - a[1]);
  if (!first) return null;
  const enough = Math.ceil((items.length * 2) / 3);
  if (first[1] >= items.length * 0.8 || !second || second[1] < 2 || first[1] + second[1] < enough) return first[1] >= enough ? first[0].title : null;
  return { en: `${first[0].title.en} and ${second[0].title.en.toLowerCase()}`, ar: `${first[0].title.ar} و${second[0].title.ar}` };
}

export type Group = {
  /** Unique on the screen. */
  key: string;
  /** Null when its items give no clear name: the owner is asked for one before guests see it. */
  title: Partial<Localized> | null;
  items: CatalogProduct[];
};

/**
 * A section as it is filled with photos. A small one is one group under its own name. A big one is cut by the dish that splits
 * it most evenly (the sandwiches and the rest), or, when no dish does, into runs in menu order. Each part is named by its own
 * items, never by the section's name, and two parts never share a name.
 */
export function uploadGroups(section: Section): Group[] {
  const { id, title, items } = section;
  if (items.length <= BIG_SECTION) return [{ key: id, title, items }];
  const kinds = kindsFor(title);
  let best: CatalogProduct[][] | null = null;
  for (const kind of kinds) {
    const inside = items.filter((item) => isKind(item.title, kind.words));
    const rest = items.filter((item) => !inside.includes(item));
    if (inside.length < 5 || rest.length < 5 || inside.length > BIG_SECTION || rest.length > BIG_SECTION) continue;
    if (!best || Math.min(inside.length, rest.length) > Math.min(best[0]!.length, best[1]!.length)) best = [rest, inside];
  }
  const size = Math.ceil(items.length / Math.ceil(items.length / BIG_SECTION));
  const parts = best ?? Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
  const names = parts.map((part) => nameFrom(part, kinds));
  return parts.map((part, index) => ({
    key: `${id}:${index + 1}`, items: part,
    title: names.filter((name) => name && name.en === names[index]?.en).length === 1 ? names[index]! : null,
  }));
}

/** What making the groups real did, by the section they were cut from: the new sections' ids and the name it had before. */
export type Splits = Record<string, { made: string[]; title: Partial<Localized> | null }>;

/** The section takes the first group's name; the other groups become sections of their own, right after it. */
export function makeSections(menu: CatalogDraft, sectionId: string, groups: ReadonlyArray<{ title: Localized; ids: readonly string[] }>): { draft: CatalogDraft; made: string[] } {
  const at = menu.categories.findIndex((category) => category.id === sectionId);
  if (at < 0 || groups.length < 2) return { draft: menu, made: [] };
  const sections = groups.slice(1).map((group) => newSection(group.title));
  const to = new Map(groups.slice(1).flatMap((group, index) => group.ids.map((item) => [item, sections[index]!.id] as const)));
  return {
    made: sections.map((section) => section.id),
    draft: {
      ...menu,
      categories: [...menu.categories.slice(0, at), { ...menu.categories[at]!, title: groups[0]!.title }, ...sections, ...menu.categories.slice(at + 1)],
      products: menu.products.map((product) => {
        const next = to.get(product.id);
        return next && sectionOf(product) === sectionId ? { ...product, categoryIds: [next] } : product;
      }),
    },
  };
}

/** The made sections' items back in the first one under its old name, and those sections gone. */
export function joinSections(menu: CatalogDraft, sectionId: string, split: Splits[string]): CatalogDraft {
  if (!menu.categories.some((category) => category.id === sectionId)) return menu;
  return {
    ...menu,
    categories: menu.categories.filter((category) => !split.made.includes(category.id))
      .map((category) => (category.id === sectionId && split.title ? { ...category, title: split.title as Localized } : category)),
    products: menu.products.map((product) => (split.made.includes(sectionOf(product)) ? { ...product, categoryIds: [sectionId] } : product)),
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

/** One tile: a small section, or one part of a big one. `name` null: its items give none. */
export type Tile = Group & { sectionId: string; /** The item ids to try first when matching its photos; none when the tile is the whole section. */ expected?: string[] };
/** A section filled in parts: cut by the screen, or already made into real sections (`made`). */
export type Big = { section: Section; title: Partial<Localized> | null; tiles: Tile[]; made: Splits[string] | null };

/** The tiles of the menu: the small sections, then the big ones with their parts. */
export function tilesOf(sections: readonly Section[], splits: Splits): { plain: Tile[]; big: Big[] } {
  const plain: Tile[] = [];
  const big: Big[] = [];
  const taken = new Set<string>();
  for (const section of sections) {
    if (taken.has(section.id)) continue;
    const split = splits[section.id];
    const made = (split?.made ?? []).map((id) => sections.find((each) => each.id === id)).filter((each): each is Section => Boolean(each));
    if (split && made.length) {
      made.forEach((each) => taken.add(each.id));
      big.push({ section, title: split.title, made: split, tiles: [section, ...made].map((each) => ({ key: each.id, sectionId: each.id, title: each.title, items: each.items })) });
      continue;
    }
    const groups = uploadGroups(section);
    if (groups.length === 1) plain.push({ ...groups[0]!, sectionId: section.id });
    else big.push({ section, title: section.title, made: null, tiles: groups.map((group) => ({ ...group, sectionId: section.id, expected: group.items.map((item) => item.id) })) });
  }
  return { plain, big };
}

/** These items and their sections as they are now, to take a move or a removal of their photos back. */
export type PhotoSnapshot = { items: CatalogProduct[]; sections: CatalogDraft["categories"] };
export function snapshotPhotos(menu: CatalogDraft, ids: readonly string[]): PhotoSnapshot {
  const items = menu.products.filter((product) => ids.includes(product.id));
  const sections = new Set(items.map(sectionOf));
  return { items, sections: menu.categories.filter((category) => sections.has(category.id)) };
}
/** Their photos put back; names, prices and everything else stay as they are now. */
export function restorePhotos(menu: CatalogDraft, before: PhotoSnapshot): CatalogDraft {
  return {
    ...menu,
    products: menu.products.map((product) => {
      const was = before.items.find((item) => item.id === product.id);
      if (!was) return product;
      const next = { ...product, options: was.options, imageAssetId: was.imageAssetId ?? null };
      if (was.details) next.details = was.details;
      else delete next.details;
      return next;
    }),
    categories: menu.categories.map((category) => {
      const was = before.sections.find((section) => section.id === category.id);
      return was ? { ...category, imageAssetId: was.imageAssetId ?? null } : category;
    }),
  };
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
