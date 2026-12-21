// Owns the tree of small questions a product photo is matched through (workflow 1.6): the items of one catalog section grouped by what the dish
// looks like (dish first, then its flavour, topping or filling), so the decision model never sees more than MAX_OPTIONS choices at once. The grouping
// is deterministic first: items that share a word or phrase of their names (Arabic or English, normalised) form a group ("San Sebastian", "Waffle",
// "Muffin", "Latte"), repeated inside a group on the words that are left. Only the items left single go to the vision text model (text only) to be
// grouped, validated strictly (every item exactly once, no invented id, a bounded depth); when that fails or is unavailable they stay single, so the
// rules alone are a valid tree. The model's raw answer is frozen per section (cached by a hash of the items, in memory and, when a store is given,
// beyond this isolate), so reruns give the same tree. Pure apart from the cache, the store and the one model call; excludes asking d1 (photo-tree.ts) and the batch (product-photos.ts).
import type { VisionTextModel } from "./models";

/** Most choices in one question (plus "none of these"). */
export const MAX_OPTIONS = 6;
const MAX_DEPTH = 4;

/** `label` is what d1 reads (Arabic and English, or a visual description for a group); `short` is one plain phrase for wording a bucket. */
export type PhotoNode = { kind: "item"; id: string; label: string; short: string } | { kind: "group"; id: string; label: string; short: string; children: PhotoNode[] };
/** An item of the section: `label` as d1 is shown it; `en` / `ar` the titles the grouping reads. */
export interface GroupItem { id: string; label: string; en?: string | undefined; ar?: string | undefined; /** The menu description (ingredients, toppings), for the look-alike questions only: never in the tree or its hash. */ description?: string | undefined }
/** `rules`: the shared words of the names alone; `model`: the model also grouped the items the rules left single. */
export type GroupSource = "rules" | "model";

export const optionId = (node: PhotoNode) => node.kind === "item" ? `item:${node.id}` : `group:${node.id}`;
export const leaves = (node: PhotoNode): string[] => node.kind === "item" ? [node.id] : node.children.flatMap(leaves);

const clean = (value: unknown, max: number) => typeof value === "string" && value.trim() ? value.replace(/\s+/g, " ").trim().slice(0, max) : undefined;

/** A group's label for d1 names what it holds, so a photo of one of its items is not lost behind an abstract heading: "<description> (A, B, C, ...)". */
function withMembers(title: string, children: readonly PhotoNode[]): string {
  const names = children.map((child) => child.short);
  return `${title} (${names.slice(0, 6).join(", ")}${names.length > 6 ? ", ..." : ""})`.slice(0, 220);
}

/** More than MAX_OPTIONS siblings are split into balanced buckets, labelled by the first names they hold, until every level fits. */
export function limitWidth(nodes: PhotoNode[], next: () => string): PhotoNode[] {
  let level = nodes;
  while (level.length > MAX_OPTIONS) {
    const buckets = Math.ceil(level.length / MAX_OPTIONS), size = Math.ceil(level.length / buckets);
    level = Array.from({ length: buckets }, (_, index): PhotoNode => {
      const children = level.slice(index * size, (index + 1) * size);
      const short = `one of ${children.slice(0, 3).map((child) => child.short).join(", ")}${children.length > 3 ? ", ..." : ""}`;
      return children.length === 1 ? children[0]! : { kind: "group", id: next(), label: withMembers("similar dishes", children), short, children };
    });
  }
  return level;
}

/**
 * The model's grouping as a tree, or null when it is not exactly this section's items: an array of entries, each an item id or a group
 * `{ label, labelAr?, children: [entries] }`. Every item must appear once, no unknown id, no empty group, depth at most MAX_DEPTH. A group with one
 * child is that child; a level over MAX_OPTIONS is split into buckets (`limitWidth`).
 */
export function validateGroups(raw: unknown, items: readonly GroupItem[], idPrefix = "g"): PhotoNode[] | null {
  const byId = new Map(items.map((item) => [item.id, item]));
  const seen = new Set<string>();
  let counter = 0;
  const next = () => `${idPrefix}${++counter}`;
  const entries = (value: unknown, depth: number): PhotoNode[] | null => {
    if (!Array.isArray(value) || depth > MAX_DEPTH) return null;
    const nodes: PhotoNode[] = [];
    for (const entry of value) {
      if (typeof entry === "string") {
        const item = byId.get(entry);
        if (!item || seen.has(entry)) return null;
        seen.add(entry);
        nodes.push({ kind: "item", id: item.id, label: item.label, short: item.en ?? item.ar ?? item.label });
        continue;
      }
      const group = entry && typeof entry === "object" ? entry as Record<string, unknown> : null;
      const title = clean(group?.label, 100), titleAr = clean(group?.labelAr, 100);
      const children = group && title ? entries(group.children, depth + 1) : null;
      if (!children?.length) return null;
      if (children.length === 1) { nodes.push(children[0]!); continue; }
      nodes.push({ kind: "group", id: next(), label: withMembers([titleAr, title].filter(Boolean).join(" / "), children), short: title!, children: limitWidth(children, next) });
    }
    return nodes;
  };
  const root = entries(Array.isArray(raw) ? raw : (raw as { groups?: unknown } | null)?.groups, 1);
  return root && seen.size === items.length ? limitWidth(root, next) : null;
}


// ---- the rules: shared words of the names, Arabic and English
/** Words that name a flavour, topping, size or temperature, never a dish: a group is never headed by one ("Chocolate" holds a muffin and a brookie). */
const NOT_A_DISH = new Set(["chocolate", "vanilla", "strawberry", "blueberry", "blubberry", "berry", "caramel", "salted", "plain", "mix", "mixed", "cheese", "chesse", "honey", "nutella", "nuttella", "kinder", "lotus", "pistachio", "oreo", "mango", "banana", "hazelnut", "small", "large", "medium", "big", "hot", "iced", "cold", "double", "single", "extra", "special", "classic", "original", "fresh", "new",
  "شوكولاته", "شيكولاته", "شوكولا", "فانيليا", "فراوله", "توت", "كراميل", "مملح", "سادهه", "ساده", "جبنه", "جبن", "عسل", "نوتيلا", "كيندر", "لوتس", "فستق", "اوريو", "مانجو", "موز", "بندق", "صغير", "كبير", "وسط", "ساخن", "بارد", "مثلج", "دبل", "سنجل", "اكسترا", "ميكس", "مشكل"]);
const STOP = new Set(["with", "and", "the", "of", "من", "مع", "و", "في", "بال", "ب"]);
const MARKS = /[\u064B-\u065F\u0670\u0640]/g;
/** One word as a comparison key: lower case, Arabic marks and letter variants folded (أ إ آ ا; ى ي; ة ه), the Arabic "ال" and a plural "s" dropped. */
function keyOf(word: string): string {
  let key = word.toLowerCase().replace(MARKS, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");
  if (/^[a-z]+$/.test(key)) key = key.length > 4 && key.endsWith("ies") ? `${key.slice(0, -3)}y` : key.length > 3 && key.endsWith("s") && !key.endsWith("ss") ? key.slice(0, -1) : key;
  else if (key.length > 4 && key.startsWith("ال")) key = key.slice(2);
  return key;
}
interface Gram { key: string; surface: string; words: string[] }
/** The words and adjacent two-word phrases of one name, each as a key (what is compared) and the surface the owner wrote (what is shown). */
function gramsOf(text: string | undefined): Gram[] {
  const words = (text ?? "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim().split(" ").filter((word) => word.length > 1 && !/^\d+$/.test(word))
    .map((surface) => ({ surface, key: keyOf(surface) })).filter((word) => !STOP.has(word.key));
  return [...words.map((word): Gram => ({ key: word.key, surface: word.surface, words: [word.key] })),
    ...words.slice(1).map((word, index): Gram => ({ key: `${words[index]!.key} ${word.key}`, surface: `${words[index]!.surface} ${word.surface}`, words: [words[index]!.key, word.key] }))];
}
const ownGrams = (item: GroupItem): Gram[] => { const seen = new Set<string>(); return [...gramsOf(item.en), ...gramsOf(item.ar)].filter((gram) => !seen.has(gram.key) && seen.add(gram.key)); };

/** The rules alone: items whose names share a word or two-word phrase (not a flavour word) form a group, the biggest first, repeated inside a group on the words that are left;
 * every other item stays single. Independent of the model, and of the order the items come in for which group wins a tie. */
export function ruleGroups(items: readonly GroupItem[]): PhotoNode[] {
  let counter = 0;
  const next = () => `r${++counter}`;
  const leaf = (item: GroupItem): PhotoNode => ({ kind: "item", id: item.id, label: item.label, short: item.en ?? item.ar ?? item.label });
  const split = (list: readonly GroupItem[], banned: ReadonlySet<string>): PhotoNode[] => {
    const own = new Map(list.map((item) => [item.id, ownGrams(item).filter((gram) => !gram.words.some((word) => banned.has(word) || NOT_A_DISH.has(word)))]));
    const counts = new Map<string, { count: number; gram: Gram }>();
    for (const grams of own.values()) for (const gram of grams) { const seen = counts.get(gram.key); counts.set(gram.key, { count: (seen?.count ?? 0) + 1, gram: seen?.gram ?? gram }); }
    const best = [...counts.values()].filter((entry) => entry.count >= 2)
      .sort((a, b) => b.count - a.count || b.gram.words.length - a.gram.words.length || (a.gram.key < b.gram.key ? -1 : 1))[0];
    if (!best) return list.map(leaf);
    const { gram } = best;
    const has = (item: GroupItem) => own.get(item.id)!.some((entry) => entry.key === gram.key);
    const inside = list.filter(has), rest = list.filter((item) => !has(item));
    const wider = new Set([...banned, ...gram.words]);
    if (!rest.length) return split(inside, wider);
    const children = limitWidth(split(inside, wider), next);
    const title = gram.surface.replace(/^./, (letter) => letter.toUpperCase());
    return [children.length === 1 ? children[0]! : { kind: "group", id: next(), label: withMembers(title, children), short: title, children }, ...split(rest, banned)];
  };
  return split(items, new Set());
}

// ---- freezing
/** Where the model's raw grouping is kept beyond one isolate (a KV namespace in the Worker). Optional: without it the freeze lasts as long as the isolate. */
export interface GroupStore { get(key: string): Promise<string | null>; put(key: string, value: string): Promise<void> }

/** A Worker KV namespace as the store, each grouping kept for 30 days. */
export const kvGroupStore = (kv: { get(key: string): Promise<string | null>; put(key: string, value: string, options: { expirationTtl: number }): Promise<void> }): GroupStore =>
  ({ get: (key) => kv.get(key), put: (key, value) => kv.put(key, value, { expirationTtl: 60 * 60 * 24 * 30 }) });

async function hashOf(items: readonly GroupItem[]): Promise<string> {
  const text = `v3|${JSON.stringify(items.map((item) => [item.id, item.en ?? "", item.ar ?? ""]).sort((a, b) => a[0]! < b[0]! ? -1 : 1))}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const CACHE_LIMIT = 100;
type Grouped = { tree: PhotoNode[]; source: GroupSource };
const cache = new Map<string, Grouped>();
export const clearGroupCache = () => cache.clear();

const stored = async (store: GroupStore | undefined, key: string): Promise<unknown> => {
  try { const text = await store?.get(`photo-groups:${key}`); return text ? JSON.parse(text) : null; } catch { return null; }
};

/**
 * The section's tree: the rules' groups, then (when two or more items stayed single) the model's groups of those items, then the single ones; a level over MAX_OPTIONS is split.
 * Frozen per section by a hash of the items: from the cache, else the stored raw answer, else one model call; the model failing or answering something invalid leaves those items single (the rules alone are valid, and are cached too).
 */
export async function groupSection(items: readonly GroupItem[], vision: Pick<VisionTextModel, "groupMenuItems"> | undefined, store?: GroupStore): Promise<Grouped & { cached: boolean }> {
  const key = await hashOf(items);
  const hit = cache.get(key);
  if (hit) return { ...hit, cached: true };
  const rules = ruleGroups(items);
  const left = rules.flatMap((node) => node.kind === "item" ? items.filter((item) => item.id === node.id) : []);
  let model: PhotoNode[] | null = null;
  if (left.length > 1) {
    const frozen = await stored(store, key);
    model = frozen ? validateGroups(frozen, left, "m") : null;
    if (!model && vision?.groupMenuItems) {
      const raw = await vision.groupMenuItems(left.map((item) => ({ id: item.id, ...(item.en ? { en: item.en } : {}), ...(item.ar ? { ar: item.ar } : {}) })), { batch: false }).catch(() => null);
      model = validateGroups(raw, left, "m");
      if (model) await store?.put(`photo-groups:${key}`, JSON.stringify(raw)).catch(() => undefined);
    }
  }
  let counter = 0;
  const grouped = model && model.some((node) => node.kind === "group");
  const root = grouped ? [...rules.filter((node) => node.kind === "group"), ...model!] : rules;
  const found: Grouped = { tree: limitWidth(root, () => `b${++counter}`), source: grouped ? "model" : "rules" };
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, found);
  return { ...found, cached: false };
}
