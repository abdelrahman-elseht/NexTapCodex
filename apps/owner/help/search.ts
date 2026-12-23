// Search on the phone, nothing sent anywhere. Both languages are searched whatever the app's language is; Arabic spelling
// is folded (hamza, taa marbuta, alef maqsura, marks, tatweel, Arabic digits, "ال") and small typing mistakes pass. Pure.
import type { HelpDoc } from "./types";

const STOP = new Set(["a", "an", "the", "to", "my", "i", "how", "do", "can", "is", "of", "on", "in", "and", "your",
  "من", "في", "علي", "عن", "ازاي", "عايز", "انا", "الي", "و", "يا"]);

export function words(text: string): string[] {
  return text.toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) % 16))
    .replace(/[’']/g, "")
    .split(/[^a-z0-9ء-ي]+/)
    .map((word) => (/^(و|ب|ل)?ال.{2,}/.test(word) ? word.replace(/^(و|ب|ل)?ال/, "") : word))
    .filter(Boolean);
}

/** Edit distance, counting two swapped letters as one mistake; stops caring above `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      let cost = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, before[j - 2]! + 1);
      next.push(cost);
    }
    before = row;
    row = next;
  }
  return row[b.length]!;
}

/** 3 the same word, 2 its beginning, 1 a small mistake, 0 no match. */
function match(typed: string, word: string): number {
  if (word === typed) return 3;
  if (typed.length >= 2 && word.startsWith(typed)) return 2;
  const max = typed.length >= 8 ? 2 : typed.length >= 4 ? 1 : 0;
  return max && distance(typed, word, max) <= max ? 1 : 0;
}

const both = (value: { en: string; ar: string } | undefined) => (value ? `${value.en} ${value.ar}` : "");

/** Topics that hold every typed word, best first; titles and search words count more than the body. */
export function search(docs: readonly HelpDoc[], query: string): HelpDoc[] {
  const all = words(query);
  const typed = all.some((word) => !STOP.has(word)) ? all.filter((word) => !STOP.has(word)) : all;
  if (!typed.length) return [];
  return docs.map((doc) => {
    const strong = words([both(doc.title), both(doc.job), both(doc.words)].join(" "));
    const weak = words([...doc.steps.flatMap((step) => [both(step.title), both(step.line)]), ...(doc.answer ?? []).map(both)].join(" "));
    let score = 0;
    for (const word of typed) {
      const best = Math.max(0, ...strong.map((one) => match(word, one) * 4), ...weak.map((one) => match(word, one)));
      if (!best) return { doc, score: 0 };
      // The title's own words lead the list.
      score += best + Math.max(0, ...words(both(doc.title)).map((one) => match(word, one)));
    }
    return { doc, score };
  }).filter((found) => found.score > 0).sort((a, b) => b.score - a.score).map((found) => found.doc);
}
