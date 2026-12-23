// Owns the section names of a menu read: the reader (a model) prints one heading in several forms ("المشروبات الساخنة", "Hot Drinks",
// "المشروبات الساخنة Hot Drinks", a reversed word order), and the rows of a page that carry none. This turns them into one name per
// section, by fixed rules (no model): a heading is split into its Arabic and English parts by script, two headings are the same section
// when their Arabic parts or their English parts match after folding case, diacritics, letter variants and word order, and a
// row with no heading takes the heading of the row before it, also when that row is on the photo before (a menu runs on over several
// screenshots; upload order). Pure. Excludes reading the rows (bot/openrouter-parse.ts)
// and asking d1 which section a row belongs to (menu.ts).

export interface SectionParts { ar: string; en: string }

/** A heading split by script: Arabic words and Latin words each keep their own order; digits and marks follow the script before them. */
export function sectionParts(heading: string): SectionParts {
  const ar: string[] = [], en: string[] = [];
  let last = en;
  for (const word of heading.replace(/\s+/g, " ").trim().split(" ")) {
    if (!word) continue;
    if (/\p{Script=Arabic}/u.test(word)) last = ar;
    else if (/\p{Script=Latin}/u.test(word)) last = en;
    else if (/^[&/|\-–—·:,،+]+$/.test(word)) continue;
    last.push(word);
  }
  return { ar: ar.join(" "), en: en.join(" ") };
}

const bareWords = (text: string) => text.replace(/[&/|\-–—·:,،+]+/g, " ").split(/\s+/).filter(Boolean);
/** The words of a name with no diacritics or tatweel, one form of alef, ya and ta marbuta, lower case and no `& / | - :` marks, in printed order (menu-dedupe.ts compares item names with it). */
export const foldWords = (text: string): string[] => bareWords(text.normalize("NFKD").replace(/[\p{M}\u0640]/gu, "").toLowerCase()
  .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه"));
/** What two spellings of one Arabic or English heading share: the folded words in sorted order (an RTL heading often comes back reversed). */
const foldKey = (text: string): string => foldWords(text).sort().join(" ");

interface Member { text: string; parts: SectionParts; known: boolean; count: number; both: boolean }

/** The most used spelling, preferring the one printed beside its other-language twin (a bilingual heading is read as printed). */
const pick = (members: readonly Member[], part: keyof SectionParts) => {
  const spelled = new Map<string, { count: number; both: boolean }>();
  for (const member of members) {
    const text = member.parts[part];
    if (!text) continue;
    const seen = spelled.get(text) ?? { count: 0, both: false };
    spelled.set(text, { count: seen.count + member.count, both: seen.both || member.both });
  }
  return [...spelled.entries()].sort((a, b) => Number(b[1].both) - Number(a[1].both) || b[1].count - a[1].count)[0]?.[0] ?? "";
};

/**
 * One name for each section. `known` are names the owner already has (their exact text wins, so an import joins the existing
 * section); `headings` are the names the rows carry, repeats counted. A bilingual name is "arabic english" as printed.
 * Returns each seen name's canonical name.
 */
export function canonicalSections(headings: readonly string[], known: readonly string[] = []): Map<string, string> {
  const members = new Map<string, Member>();
  for (const text of [...known.map((name) => ({ name, known: true })), ...headings.map((name) => ({ name, known: false }))]) {
    const name = text.name.replace(/\s+/g, " ").trim();
    if (!name) continue;
    const seen = members.get(name);
    if (seen) { seen.count += 1; seen.known ||= text.known; continue; }
    const parts = sectionParts(name);
    members.set(name, { text: name, parts, known: text.known, count: 1, both: Boolean(parts.ar && parts.en) });
  }
  const list = [...members.values()];
  const group = list.map((_, index) => index);
  const root = (index: number): number => group[index] === index ? index : (group[index] = root(group[index]!));
  const byKey = new Map<string, number>();
  list.forEach((member, index) => {
    for (const key of [member.parts.ar && `ar:${foldKey(member.parts.ar)}`, member.parts.en && `en:${foldKey(member.parts.en)}`]) {
      if (!key) continue;
      const other = byKey.get(key);
      if (other === undefined) byKey.set(key, index); else group[root(index)] = root(other);
    }
  });
  const clusters = new Map<number, Member[]>();
  list.forEach((member, index) => clusters.set(root(index), [...(clusters.get(root(index)) ?? []), member]));
  const result = new Map<string, string>();
  for (const cluster of clusters.values()) {
    const owned = cluster.find((member) => member.known);
    const name = owned?.text ?? (cluster.length === 1 ? cluster[0]!.text : [pick(cluster, "ar"), pick(cluster, "en")].filter(Boolean).join(" "));
    for (const member of cluster) result.set(member.text, name);
  }
  return result;
}

/** A row as read: its photo (none for a PDF's text) and the section it printed. */
interface SectionedRow { row: { section?: string | undefined }; image?: object | undefined }

/**
 * The rows of one read with one name for each section: a row with no heading takes the one of the row before it (reading order, and on
 * from the last row of the photo before, in upload order: a menu runs on over screenshots; a PDF's text and a photo do not carry into each
 * other; the review still asks d1, which only a confident answer changes), then every heading is replaced by its canonical name. Returns the rows and the sections in order of first use, the owner's own `known` ones first.
 */
export function normalizeSections<T extends SectionedRow>(raw: readonly T[], known: readonly string[]): { raw: T[]; sections: string[] } {
  let current: string | undefined, from: object | undefined;
  const headed = raw.map((entry) => {
    if (entry.image !== from) { if (!entry.image || !from) current = undefined; from = entry.image; }
    if (entry.row.section) current = entry.row.section;
    return entry.row.section ?? current;
  });
  const names = canonicalSections(headed.filter((section): section is string => Boolean(section)), known);
  const rows = raw.map((entry, index) => {
    const section = headed[index] && names.get(headed[index]!.replace(/\s+/g, " ").trim());
    return section ? { ...entry, row: { ...entry.row, section } } : entry;
  });
  const sections = [...new Set([...known.map((name) => names.get(name.replace(/\s+/g, " ").trim())), ...rows.map((entry) => entry.row.section)].filter((name): name is string => Boolean(name)))];
  return { raw: rows, sections };
}
