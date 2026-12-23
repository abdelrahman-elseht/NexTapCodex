// Owns what counts as clean Arabic in text the model wrote for a page (About, service cards, descriptions, add-ons, translated names):
// only the letters of standard Arabic, no Persian or Urdu letters (ی ک گ پ چ ژ ڤ ٹ ڈ ں ھ ہ ے ...), no Latin script, and no other script.
// A Latin word is allowed only as a brand or name token the owner gave (the business name). Two signs of a broken answer are refused too (run 3, P2):
// brackets that do not pair ("...ويدجر - هاش براون)"), a lone letter standing as a word (other than the conjunction و), the same letter three times in a row
// ("قهوووة") and a run of more than 15 letters with no space (letters run together, not a word). Pure; callers retry the call once and then drop
// only the field that failed (bot/openrouter.ts). An empty title or name is `emptyProblem`'s business, because only the caller knows which fields its shape requires.

export type ArabicCopyProblem = "persian_or_urdu_letter" | "latin_script" | "other_script" | "unbalanced_brackets" | "stray_letter" | "repeated_letter" | "overlong_word";

/** Longer than any real Arabic menu word with its prefixes ("والمشروبات" is 10). */
const MAX_ARABIC_WORD_LETTERS = 15;

/** Standard Arabic letters: hamza to ghayn (U+0621-063A), feh to yeh (U+0641-064A, which holds ك ي and the alef variants, ة and ى are inside the first two ranges), tatweel (U+0640). Anything else in the Arabic script is a Persian, Urdu or other letter. */
const STANDARD_ARABIC_LETTER = /^[\u0621-\u063A\u0640-\u064A]$/u;
const ARABIC_SCRIPT_LETTER = /^\p{Script=Arabic}$/u;
const LATIN_LETTER = /^\p{Script=Latin}$/u;

/** The first problem with Arabic text, or null when it is clean. `allowedLatin` are the brand or name words (as the owner gave them) that may stay in Latin letters. */
export function arabicCopyProblem(value: string, allowedLatin: readonly string[] = []): ArabicCopyProblem | null {
  let rest = value.normalize("NFKC");
  // A whole allowed word (case-insensitive, on word edges) may stay in Latin letters, whatever it is made of.
  for (const word of [...new Set(allowedLatin.flatMap((entry) => entry.split(/[^\p{L}\p{N}]+/u)).filter((word) => word.length > 1))].sort((a, b) => b.length - a.length)) {
    rest = rest.replace(new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "giu"), " ");
  }
  let problem: ArabicCopyProblem | null = null;
  // brackets must pair, in order
  const open: string[] = [];
  for (const char of value) {
    if ("([{".includes(char)) open.push(char);
    else if (")]}".includes(char) && open.pop() !== "([{"[")]}".indexOf(char)]) return "unbalanced_brackets";
  }
  if (open.length) return "unbalanced_brackets";
  // a single Arabic letter as a word of its own (marks and tatweel taken out first, so "مَكان" stays one word); و ("and") is often written apart in Egyptian menus
  const words = rest.replace(/[\p{M}\u0640]/gu, "").split(/[^\p{L}]+/u).filter((word) => ARABIC_SCRIPT_LETTER.test(word[0] ?? ""));
  if (words.some((word) => word.length === 1 && word !== "و")) return "stray_letter";
  // a letter three times running, or letters run together past any real word, is a broken or invented word (P2)
  if (words.some((word) => /(\p{L})\1\1/u.test(word))) return "repeated_letter";
  if (words.some((word) => [...word].length > MAX_ARABIC_WORD_LETTERS)) return "overlong_word";
  for (const char of rest) {
    if (char === "\u0640") continue; // tatweel (a stretching mark) is a letter by category only
    if (/[\u06F0-\u06F9]/u.test(char)) return "persian_or_urdu_letter"; // Persian digits (۴ ۵ ۶ differ from the Arabic-Indic ones)
    if (!/^\p{L}$/u.test(char)) continue; // digits, marks, spaces and punctuation are not letters
    if (ARABIC_SCRIPT_LETTER.test(char)) { if (!STANDARD_ARABIC_LETTER.test(char)) return "persian_or_urdu_letter"; }
    else if (LATIN_LETTER.test(char)) problem ??= "latin_script";
    else problem ??= "other_script";
  }
  return problem;
}

/** True when a required title or name is missing or only blanks. */
export const emptyProblem = (value: unknown): boolean => typeof value !== "string" || !value.trim();
