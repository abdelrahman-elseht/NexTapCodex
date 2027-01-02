// Owns splitting the words of a message into the menu items they name exactly, the longest name first, and the words beside each. "و" and "ال"
// stuck to a name are not part of it. Pure. Excludes what the other words mean (timed-offer-read.ts) and names that are not exact (offer-items.ts).
import { normaliseName, type SearchItem } from "./item-search";

/** One item of the message: the menu items with that exact name (several when they share it, none when it has no such name) and the other words. */
export interface NamedPart { ids: string[]; said: string; extra: string[] }

const bare = (word: string) => word.replace(/^ال(?=.{2})/, "");
export const itemWords = (text: string) => text.split(" ").filter(Boolean).map(bare);
/** Every word of the menu's names. */
export const menuWords = (items: readonly SearchItem[]) => new Set(items.flatMap((item) => Object.values(item.title)).flatMap((title) => itemWords(normaliseName(title))));

/** Words whose "و" is their own, so "فلات وايت" stays one name. */
const OWN_WAW = /^(?:واحد|واحده|وايت|وافل|وجبه|وجبات|ورق|وسط|ورد|ويدجز|وينجز|وينج|ويبد|ويفر|واي|ونص|وربع)$/;
/** What a word may be with what is stuck to it taken off: "والكابتشينو", "للكابتشينو". */
const forms = (word: string) => [word, word.replace(/^و(?=.{2})/, ""), word.replace(/^و?لل(?=.{2})/, ""), word.replace(/^و?[لع](?=.{3})/, "")].map(bare);

export function namedItems(words: readonly string[], items: readonly SearchItem[], joins: ReadonlySet<string>): NamedPart[] {
  const names = new Map<string, Set<string>>(), known = menuWords(items);
  for (const item of items) for (const title of Object.values(item.title)) {
    const name = itemWords(normaliseName(title)).join(" ");
    if (name) names.set(name, (names.get(name) ?? new Set()).add(item.id));
  }
  const longest = Math.max(1, ...[...names.keys()].map((name) => name.split(" ").length)), parts: NamedPart[] = [];
  let part: NamedPart = { ids: [], said: "", extra: [] };
  const next = () => { if (part.ids.length || part.extra.length) parts.push(part); part = { ids: [], said: "", extra: [] }; };
  for (let at = 0; at < words.length; at += 1) {
    let size = Math.min(longest, words.length - at), found: Set<string> | undefined;
    for (; size > 0; size -= 1) {
      const rest = words.slice(at + 1, at + size).map(bare), said = forms(words[at]!).map((first) => [first, ...rest].join(" ")).find((name) => names.has(name));
      if (!said) continue;
      found = names.get(said);
      // two names side by side are two items, joined or not
      if (part.ids.length) next();
      part = { ...part, ids: [...found!], said };
      break;
    }
    if (found) { at += size - 1; continue; }
    const word = words[at]!, joined = /^و.{2}/.test(word) && !OWN_WAW.test(word) && !known.has(bare(word)) && (part.ids.length > 0 || part.extra.length > 0);
    if (joins.has(word)) next();
    else if (joined) { next(); part.extra.push(word.slice(1)); }
    else part.extra.push(word);
  }
  next();
  return parts;
}
