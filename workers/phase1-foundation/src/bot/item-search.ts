// Owns finding menu items by name in Arabic, English or Franco: a normalised exact match for the no-model path, and the
// nearest items (up to 15) that become the decision model's closed options. Pure, no D1. Excludes intent and the
// two-step section-then-item choice (item-choice.ts).

/** sectionIds: the menu sections (page categories) the item is listed in; absent or empty for an item in none. */
export interface SearchItem { id: string; title: Record<string, string>; priceMinor: number | null; options?: unknown[]; sectionIds?: string[]; /** The item's menu description by language, when the photo step reads it (look-alike questions, second opinion). */ description?: Record<string, string> }
export interface SearchSection { id: string; title: Record<string, string> }
/** The page's menu as the closed questions see it. */
export interface MenuMap { items: readonly SearchItem[]; sections: readonly SearchSection[] }

/** Lower case, no Arabic diacritics or tatweel, alef forms to ا, ى to ي, ة to ه, digits western, spaces single. */
export function normaliseName(value: string): string {
  return value.toLocaleLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

const STOP_WORDS = new Set(["ال", "و", "في", "على", "من", "بقى", "بقت", "بقي", "خلص", "خلصت", "خلاص", "the", "is", "a", "of", "sold", "out",
  "سعر", "السعر", "بـ", "ب", "جنيه", "ج", "egp", "le", "ابعت", "خلي", "خليه", "خليها", "اعمل", "عايز", "عايزه", "النهارده", "رجع", "رجعت"]);

function tokens(value: string): string[] {
  return normaliseName(value).split(" ").map((token) => token.replace(/^ال(?=\p{L}{2,})/u, "")).filter((token) => token && !STOP_WORDS.has(token) && !/^\d+$/.test(token));
}

function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return 99;
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const current = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length]!;
}

function score(messageTokens: string[], item: SearchItem): number {
  let best = 0;
  for (const title of Object.values(item.title)) {
    const titleTokens = tokens(title);
    if (!titleTokens.length) continue;
    let matched = 0;
    for (const token of titleTokens) {
      const hit = messageTokens.some((word) => word === token || (token.length >= 4 && distance(word, token) <= (token.length >= 7 ? 2 : 1)));
      if (hit) matched += 1;
    }
    best = Math.max(best, matched / titleTokens.length + (matched === titleTokens.length ? 0.5 : 0));
  }
  return best;
}

/** The items whose whole name (any language) appears in the text. An item whose matched name sits inside another
 *  match's name ("لاتيه" inside "لاتيه كبير") is dropped, so one result means one exact match. */
export function exactMatches(text: string, items: readonly SearchItem[]): SearchItem[] {
  const message = ` ${tokens(text).join(" ")} `;
  const matched = items.flatMap((item) => {
    const names = Object.values(item.title).map((title) => tokens(title).join(" ")).filter((name) => name.length > 0 && message.includes(` ${name} `));
    return names.length ? [{ item, name: names.sort((a, b) => b.length - a.length)[0]! }] : [];
  });
  return matched.filter((entry) => !matched.some((other) => other !== entry && other.name.length > entry.name.length &&
    ` ${other.name} `.includes(` ${entry.name} `))).map((entry) => entry.item);
}

/** Up to `limit` items ranked by name similarity; items with no similarity follow in menu order, so the model always
 *  sees a full list for a voice note whose words the text search cannot read. */
export function nearestItems(text: string, items: readonly SearchItem[], limit = 15): SearchItem[] {
  const messageTokens = tokens(text);
  return items.map((item, index) => ({ item, index, score: score(messageTokens, item) }))
    .sort((a, b) => b.score - a.score || a.index - b.index).slice(0, limit).map((entry) => entry.item);
}
