// Owns the tree of small questions a product photo is matched through (workflow 1.6): the items of one catalog section grouped by what the dish
// looks like (dish first, then its flavour, topping or filling), so the decision model never sees more than MAX_OPTIONS choices at once. The
// grouping is asked once per section from the vision text model (text only) and validated strictly (every item exactly once, no invented id,
// a bounded depth); when it fails or is unavailable a deterministic grouping by the words the names share is used. Cached per section by a hash of
// the item ids, titles, menu descriptions and section name. The same pass asks (in parallel, text only) for a short visual description of each item from its
// name, menu description and section; they are validated strictly (exactly one per item, no invented id, a bounded length), kept in the cache entry with the
// tree, and the short form is added to each item's label so d1 sees what the dish looks like. Pure apart from the cache and the one model call; excludes asking d1 (photo-tree.ts) and the batch (product-photos.ts).
import type { VisionTextModel } from "./models";

/** Most choices in one question (plus "none of these"). */
export const MAX_OPTIONS = 6;
const MAX_DEPTH = 4;

/** `label` is what d1 reads (Arabic and English, or a visual description for a group); `short` is one plain phrase for wording a bucket. */
export type PhotoNode = { kind: "item"; id: string; label: string; short: string } | { kind: "group"; id: string; label: string; short: string; children: PhotoNode[] };
/** An item of the section: `label` as d1 is shown it; `en` / `ar` the titles the grouping reads; `about` its menu description (Arabic or English), `section` its section's name. */
export interface GroupItem { id: string; label: string; en?: string | undefined; ar?: string | undefined; about?: string | undefined; section?: string | undefined }
export type GroupSource = "model" | "fallback";

export const optionId = (node: PhotoNode) => node.kind === "item" ? `item:${node.id}` : `group:${node.id}`;
export const leaves = (node: PhotoNode): string[] => node.kind === "item" ? [node.id] : node.children.flatMap(leaves);

const clean = (value: unknown, max: number) => typeof value === "string" && value.trim() ? value.replace(/\s+/g, " ").trim().slice(0, max) : undefined;

/** A group's label for d1 names what it holds, so a photo of one of its items is not lost behind an abstract heading: "<description> (A, B, C, ...)". */
function withMembers(title: string, children: readonly PhotoNode[]): string {
  const names = children.map((child) => child.short);
  return `${title} (${names.slice(0, 6).join(", ")}${names.length > 6 ? ", ..." : ""})`.slice(0, 220);
}

/** More than MAX_OPTIONS siblings are split into balanced buckets, labelled by the first names they hold, until every level fits. */
function limitWidth(nodes: PhotoNode[], next: () => string): PhotoNode[] {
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
export function validateGroups(raw: unknown, items: readonly GroupItem[]): PhotoNode[] | null {
  const byId = new Map(items.map((item) => [item.id, item]));
  const seen = new Set<string>();
  let counter = 0;
  const next = () => `g${++counter}`;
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

const STOP = new Set(["with", "and", "the", "of", "من", "مع"]);
const words = (text: string | undefined) => (text ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").split(" ").filter((word) => word.length > 1 && !STOP.has(word));
const grams = (list: string[]) => [...new Set([...list, ...list.slice(1).map((word, index) => `${list[index]} ${word}`)])];

/** Without the model: items sharing a word or two-word phrase in their names are one group ("san sebastian", "muffin"), repeated inside a group
 * on the words that are left; the rest stay single. Labels are the shared phrase. */
export function fallbackGroups(items: readonly GroupItem[]): PhotoNode[] {
  let counter = 0;
  const next = () => `g${++counter}`;
  const leaf = (item: GroupItem): PhotoNode => ({ kind: "item", id: item.id, label: item.label, short: item.en ?? item.ar ?? item.label });
  const split = (list: readonly GroupItem[], banned: ReadonlySet<string>): PhotoNode[] => {
    const tokens = new Map(list.map((item) => [item.id, grams(words(item.en ?? item.ar)).filter((gram) => !gram.split(" ").some((word) => banned.has(word)))]));
    const counts = new Map<string, number>();
    for (const own of tokens.values()) for (const gram of own) counts.set(gram, (counts.get(gram) ?? 0) + 1);
    const best = [...counts].filter(([, count]) => count >= 2).sort((a, b) => b[1] - a[1] || b[0].split(" ").length - a[0].split(" ").length)[0];
    if (!best) return list.map(leaf);
    const [gram] = best;
    const inside = list.filter((item) => tokens.get(item.id)!.includes(gram)), rest = list.filter((item) => !tokens.get(item.id)!.includes(gram));
    const wider = new Set([...banned, ...gram.split(" ")]);
    if (!rest.length) return split(inside, wider);
    const children = limitWidth(split(inside, wider), next);
    const title = gram.replace(/^./, (letter) => letter.toUpperCase());
    return [children.length === 1 ? children[0]! : { kind: "group", id: next(), label: withMembers(`${title} (similar items)`, children), short: title, children }, ...split(rest, banned)];
  };
  return limitWidth(split(items, new Set()), next);
}

const MAX_LOOK = 160, SHORT_LOOK = 70;
/** The item's looks as `Map<id, look>`, or null unless it is exactly one non-empty look for each item (no invented id, none twice, none over MAX_LOOK characters). */
export function validateLooks(raw: unknown, items: readonly GroupItem[]): Map<string, string> | null {
  if (!Array.isArray(raw)) return null;
  const known = new Set(items.map((item) => item.id)), looks = new Map<string, string>();
  for (const entry of raw) {
    const row = entry && typeof entry === "object" ? entry as { id?: unknown; look?: unknown } : null;
    const look = clean(row?.look, MAX_LOOK + 1);
    if (typeof row?.id !== "string" || !known.has(row.id) || looks.has(row.id) || !look || look.length > MAX_LOOK) return null;
    looks.set(row.id, look);
  }
  return looks.size === items.length ? looks : null;
}
/** The look cut to a few words for a label. */
export const shortLook = (look: string): string => look.length <= SHORT_LOOK ? look : `${look.slice(0, SHORT_LOOK).replace(/\s+\S*$/, "")}...`;

async function hashOf(items: readonly GroupItem[]): Promise<string> {
  const text = JSON.stringify(items.map((item) => [item.id, item.en ?? "", item.ar ?? "", item.about ?? "", item.section ?? ""]).sort((a, b) => a[0]! < b[0]! ? -1 : 1));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const CACHE_LIMIT = 100;
/** `looks`: the validated visual descriptions by item id (empty when none could be had). */
type Grouped = { tree: PhotoNode[]; source: GroupSource; looks: ReadonlyMap<string, string> };
const cache = new Map<string, Grouped>();
export const clearGroupCache = () => cache.clear();

/** The section's tree and the items' looks, from the cache when its items are unchanged. The model failing, answering nothing usable or being absent gives the fallback tree and no looks (cached too, so one batch asks once). */
export async function groupSection(items: readonly GroupItem[], vision: Pick<VisionTextModel, "groupMenuItems" | "describeMenuItems"> | undefined): Promise<Grouped & { cached: boolean }> {
  const key = await hashOf(items);
  const hit = cache.get(key);
  if (hit) return { ...hit, cached: true };
  const asked = <T>(call: (() => Promise<T>) | undefined) => call ? call().catch(() => null) : Promise.resolve(null);
  const [raw, rawLooks] = await Promise.all([
    items.length > 1 ? asked(vision?.groupMenuItems && (() => vision.groupMenuItems!(items.map((item) => ({ id: item.id, ...(item.en ? { en: item.en } : {}), ...(item.ar ? { ar: item.ar } : {}) })), { batch: false }))) : null,
    asked(vision?.describeMenuItems && (() => vision.describeMenuItems!(items.map((item) => ({ id: item.id, ...(item.en ? { en: item.en } : {}), ...(item.ar ? { ar: item.ar } : {}), ...(item.about ? { about: item.about } : {}) })), items[0]?.section, { batch: false }))),
  ]);
  const looks = validateLooks(rawLooks, items) ?? new Map<string, string>();
  const labelled = items.map((item) => looks.has(item.id) ? { ...item, label: `${item.label} (${shortLook(looks.get(item.id)!)})` } : item);
  const tree = raw ? validateGroups(raw, labelled) : null;
  const found: Grouped = tree ? { tree, source: "model", looks } : { tree: fallbackGroups(labelled), source: "fallback", looks };
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, found);
  return { ...found, cached: false };
}
