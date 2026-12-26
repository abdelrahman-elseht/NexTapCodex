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
    // "Why" as people say it, so it finds the questions, which ask it the formal way.
    .map((word) => (/^و?(?:ليه|ليش)$/.test(word) ? "لماذا" : word))
    // "ال" with "و", "ب" or "ل" before it; after "ل" the alef is not written ("للطلب").
    .map((word) => word.replace(/^(?:(?:و|ب|ل)?ال|و?لل)(?=.{2})/, ""))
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

/** Every typed word is in what the topic is called (its title or "I want to" phrase), allowing a short ending. */
function named(doc: HelpDoc, typed: readonly string[]) {
  const name = words(`${both(doc.title)} ${both(doc.job)}`);
  return typed.every((word) => name.some((one) => match(word, one) >= 2 || (one.length >= 4 && word.startsWith(one) && word.length === one.length + 1)));
}

/** Topics that hold every typed word, best first; titles and search words count more than the body. `all` is every topic
 *  there is: when one this person does not see is called what was typed, and none they see is, the answer is nothing,
 *  not a topic that only mentions it. */
export function search(docs: readonly HelpDoc[], query: string, all: readonly HelpDoc[] = docs): HelpDoc[] {
  const every = words(query);
  const typed = every.some((word) => !STOP.has(word)) ? every.filter((word) => !STOP.has(word)) : every;
  if (!typed.length) return [];
  const seen = new Set(docs.map((doc) => doc.id));
  if (all.some((doc) => !seen.has(doc.id) && named(doc, typed)) && !docs.some((doc) => named(doc, typed))) return [];
  return docs.map((doc) => {
    const strong = words([both(doc.title), both(doc.job), both(doc.words)].join(" "));
    const weak = words([...doc.steps.flatMap((step) => [both(step.title), both(step.line)]), ...(doc.answer ?? []).map(both)].join(" "));
    let score = 0;
    for (const word of typed) {
      const best = Math.max(0, ...strong.map((one) => match(word, one) * 4), ...weak.map((one) => match(word, one)));
      if (!best) return { doc, score: 0 };
      // The topic's own name (its title or "I want to" phrase) leads the list.
      score += best + Math.max(0, ...words(`${both(doc.title)} ${both(doc.job)}`).map((one) => match(word, one)));
    }
    return { doc, score };
  }).filter((found) => found.score > 0).sort((a, b) => b.score - a.score).map((found) => found.doc);
}
