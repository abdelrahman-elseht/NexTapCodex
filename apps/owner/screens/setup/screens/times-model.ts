// Owns the rules of the new setup's "times" screen: which group of sections a section belongs to by its name (else by its
// items), each group's one time, the items that have a time of their own, what is kept beside the menu, and the catalog changes that write the guest
// page's "Ready in" fact (domain/prep-time.ts) on items. No reader and no request. Every change gives the same result when
// made again on a newer menu (use-menu.ts). Pure: no screen, no network. Excludes drawing (times.tsx, times-sheets.tsx).
import type { CatalogCategory, CatalogDraft, CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { prepMinutesOf, withPrepMinutes } from "@/workers/phase1-foundation/src/domain/prep-time";
import { SETUP_HAND_MAX, SETUP_MOVED_MAX, SETUP_TIME_GROUPS, setupId, type SetupTimeGroup, type SetupTimes } from "@/workers/phase1-foundation/src/domain/setup-screens";
import { itemsIn, say, sectionOf, type Lang } from "./menu-model";

export const TIME_GROUPS = SETUP_TIME_GROUPS;
export type TimeGroup = SetupTimeGroup;

/** What each group starts at, generous on purpose so a guest never waits longer than the time shown. */
export const GROUP_MINUTES: Record<TimeGroup, number> = { drinks: 10, ready: 10, kitchen: 20, big: 25 };

export const GROUP_TITLE: Record<TimeGroup, { en: string; ar: string }> = {
  drinks: { en: "Drinks", ar: "المشروبات" },
  ready: { en: "Bakery and sweets", ar: "المخبوزات والحلويات" },
  kitchen: { en: "Kitchen", ar: "المطبخ" },
  big: { en: "Big dishes", ar: "الأطباق الكبيرة" },
};
/** Said under a group's name when its section names would only repeat it. */
export const GROUP_HINT: Record<TimeGroup, { en: string; ar: string }> = {
  drinks: { en: "Made when ordered", ar: "تُحضَّر عند الطلب" },
  ready: { en: "Ready made, only warmed", ar: "جاهزة، نسخّنها فقط" },
  kitchen: { en: "Made when ordered", ar: "تُحضَّر عند الطلب" },
  big: { en: "They take the longest", ar: "تستغرق أطول وقت" },
};

/** In this order: "steak" holds "tea" and "pancake" holds "cake", so the more exact kinds are asked first. */
const KINDS: ReadonlyArray<readonly [TimeGroup, readonly string[]]> = [
  ["big", ["pasta", "pizza", "grill", "steak", "main", "burger", "باستا", "بيتزا", "مشوي", "مشاوي", "ستيك", "برجر", "برغر", "وجبات", "طواجن", "رئيسي"]],
  ["kitchen", ["waffle", "crepe", "crêpe", "pancake", "breakfast", "break fast", "sandwich", "toast", "wrap", "club", "salad", "omelette", "egg",
    "وافل", "كريب", "بان كيك", "فطار", "إفطار", "افطار", "ساندوتش", "سندوتش", "ساندويتش", "توست", "راب", "كلوب", "سلطة", "سلطات", "أومليت", "بيض"]],
  ["ready", ["bakery", "pastry", "pastrie", "croissant", "muffin", "cake", "dessert", "sweet", "cookie", "brownie", "donut", "bagel", "tiramisu",
    "مخبوزات", "معجنات", "كرواسون", "كرواسان", "مافن", "كيك", "حلويات", "الحلو", "كوكيز", "براوني", "دونات", "بيجل", "تيراميسو", "جاتوه", "تورت"]],
  ["drinks", ["drink", "coffee", "tea", "juice", "frappe", "shake", "smoothie", "mojito", "cocktail", "boba", "bubble", "matcha", "chocolate", "signature",
    "latte", "cortado", "espresso", "soda", "cappuccino", "americano", "mocha", "macchiato", "flat white", "iced", "lemon", "water",
    "مشروب", "قهوة", "شاي", "عصير", "عصائر", "عصاير", "فرابيه", "شيك", "سموذي", "موهيتو", "كوكتيل", "بوبا", "بابلز", "ماتشا", "شوكليت", "سيجنتشر",
    "كورتادو", "لاتيه", "إسبريسو", "كابتشينو", "أمريكانو", "موكا", "آيس", "ليمون", "مياه"]],
];

function kindOfName(name: string): TimeGroup | null {
  const low = name.toLowerCase();
  return KINDS.find(([, words]) => words.some((word) => low.includes(word)))?.[0] ?? null;
}

/** A section's group: by its name, else by what most of its items are, else the kitchen. */
export function kindOf(section: CatalogCategory, items: readonly CatalogProduct[]): TimeGroup {
  const named = kindOfName(`${section.title.en ?? ""} ${section.title.ar ?? ""}`);
  if (named) return named;
  const counts = new Map<TimeGroup, number>();
  for (const item of items) {
    const kind = kindOfName(`${item.title.en ?? ""} ${item.title.ar ?? ""}`);
    if (kind) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return best && best[1] * 2 > items.length ? best[0] : "kitchen";
}

/** What is kept beside the menu (saved with the setup's progress). Without it the groups come from the names and the
 *  times from the items. */
export type TimesMemory = SetupTimes;
export const NO_MEMORY: TimesMemory = { moved: [], at: {}, hand: [] };

export const withPicked = (memory: TimesMemory, group: TimeGroup, minutes: number): TimesMemory => ({ ...memory, at: { ...memory.at, [group]: minutes } });
/** A section moved to another group, at the time it got there. */
export function withMoved(memory: TimesMemory, sectionId: string, group: TimeGroup, minutes: number): TimesMemory {
  const key = setupId(sectionId);
  const moved: TimesMemory["moved"] = [...memory.moved.filter(([id]) => id !== key), [key, group]];
  return withPicked({ ...memory, moved: moved.slice(-SETUP_MOVED_MAX) }, group, minutes);
}
/** An item given a time by hand (`on`), or put back with its group. */
export function withHand(memory: TimesMemory, itemId: string, on: boolean): TimesMemory {
  const key = setupId(itemId);
  const hand = memory.hand.filter((id) => id !== key);
  return { ...memory, hand: (on ? [...hand, key] : hand).slice(-SETUP_HAND_MAX) };
}

/** `byHand` holds the ids of the items given a time by hand: a group's time never changes theirs. */
export type GroupRow = { group: TimeGroup; sections: CatalogCategory[]; items: CatalogProduct[]; minutes: number; byHand: ReadonlySet<string> };

const minutesOf = (product: CatalogProduct) => prepMinutesOf(product.details);

/** The most common of these times, the shorter one on a tie. */
function common(times: readonly number[]): number {
  const counts = new Map<number, number>();
  for (const time of times) counts.set(time, (counts.get(time) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0];
}

/** The groups that have items, each with its one time: the picked one while some item still holds it, else what most
 *  items hold, else what the group starts at. Items timed by hand do not count. */
export function groupsOf(draft: CatalogDraft, memory: TimesMemory): GroupRow[] {
  const sections = draft.categories.map((section) => ({ section, items: draft.products.filter((product) => sectionOf(product) === section.id) }))
    .filter((entry) => entry.items.length > 0);
  const movedTo = new Map(memory.moved);
  const hand = new Set(memory.hand);
  return TIME_GROUPS.flatMap((group): GroupRow[] => {
    const own = sections.filter(({ section }) => (movedTo.get(setupId(section.id)) ?? kindOf(section, itemsIn(draft.products, section.id))) === group);
    if (!own.length) return [];
    const items = own.flatMap((entry) => entry.items);
    const byHand = new Set(items.filter((item) => hand.has(setupId(item.id))).map((item) => item.id));
    const saved = items.filter((item) => !byHand.has(item.id)).map(minutesOf).filter((time): time is number => time !== null);
    const picked = memory.at[group];
    const minutes = picked !== undefined && (!saved.length || saved.includes(picked)) ? picked : saved.length ? common(saved) : GROUP_MINUTES[group];
    return [{ group, sections: own.map((entry) => entry.section), items, minutes, byHand }];
  });
}

export type OwnTime = { item: CatalogProduct; minutes: number; group: GroupRow };
/** The items whose saved time is not their group's, or was given by hand. */
export const ownTimes = (rows: readonly GroupRow[]): OwnTime[] => rows.flatMap((group) => group.items.flatMap((item) => {
  const minutes = minutesOf(item);
  return minutes === null || (minutes === group.minutes && !group.byHand.has(item.id)) ? [] : [{ item, minutes, group }];
}));

type Change = (draft: CatalogDraft) => CatalogDraft;

/** `timeFor` gives an item its new time, or undefined to leave it. The same draft comes back when nothing changes. */
function write(draft: CatalogDraft, timeFor: (product: CatalogProduct) => number | undefined): CatalogDraft {
  let changed = false;
  const products = draft.products.map((product) => {
    const minutes = timeFor(product);
    if (minutes === undefined || minutes === minutesOf(product)) return product;
    const details = withPrepMinutes(product.details, minutes);
    if (details === product.details) return product; // no room for one more fact
    changed = true;
    const rest = { ...product };
    delete rest.details;
    return details ? { ...rest, details } : rest;
  });
  return changed ? { ...draft, products } : draft;
}

/** Whether an item follows its group's time: it has that time and it was not given by hand. */
const follows = (row: GroupRow, product: CatalogProduct) => minutesOf(product) === row.minutes && !row.byHand.has(product.id);

/** A group's new time on its items; an item with a time of its own keeps it, one with no time yet gets the group's. */
export function setGroup(row: GroupRow, minutes: number): Change {
  const ids = new Set(row.sections.map((section) => section.id));
  return (draft) => write(draft, (product) => (ids.has(sectionOf(product)) && (minutesOf(product) === null || follows(row, product)) ? minutes : undefined));
}

/** A section moved out of `from` into a group with another time: what followed the old time takes the new one. */
export function moveSection(from: GroupRow, sectionId: string, to: number): Change {
  return (draft) => write(draft, (product) => (sectionOf(product) === sectionId && follows(from, product) ? to : undefined));
}

/** "These times are right": every item with no time yet gets its group's. */
export function confirmTimes(rows: readonly GroupRow[]): Change {
  const times = new Map(rows.flatMap((row) => row.sections.map((section) => [section.id, row.minutes] as const)));
  return (draft) => write(draft, (product) => (minutesOf(product) === null ? times.get(sectionOf(product)) : undefined));
}

/** One item's own time (the group's puts it back). The others with no time yet get the group's, so one longer item never
 *  reads as the whole group's time. */
export function setItem(row: GroupRow, id: string, minutes: number): Change {
  const ids = new Set(row.sections.map((section) => section.id));
  return (draft) => write(draft, (product) => (product.id === id ? minutes : ids.has(sectionOf(product)) && minutesOf(product) === null ? row.minutes : undefined));
}

/** The item the picture of the guest page shows: one with a price and the group's time when there is one. */
export const sampleOf = (row: GroupRow): CatalogProduct | undefined =>
  row.items.find((item) => item.visible && item.priceMinor !== null && (minutesOf(item) ?? row.minutes) === row.minutes) ?? row.items.find((item) => item.visible) ?? row.items[0];

/** A group's sections in words, or what the group is when that would only repeat its name. */
export function groupNote(row: GroupRow, locale: Lang): string {
  const names = row.sections.map((section) => say(section.title, locale)).join(locale === "en" ? ", " : "، ");
  return names.toLowerCase() === GROUP_TITLE[row.group][locale].toLowerCase() ? GROUP_HINT[row.group][locale] : names;
}
