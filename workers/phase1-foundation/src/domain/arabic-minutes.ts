// Owns how minutes read in Arabic, for the guest page, the owner app and the staff's: دقيقة, دقيقتين, 3 to 10 دقائق, 11 and up
// دقيقة. One and two are words with no number. Plain functions with no imports. Excludes the other nouns (apps/shared/plural.ts).
// The guest page's own scripts (pager-show.js, order-ready.js) load no module and keep the same rule in a line of their own.

/** The word alone, for beside a number shown on its own (a typed box). An empty box or anything not a number reads دقيقة. */
export const arMinuteWord = (n: number): string => n === 2 ? "دقيقتين" : n >= 3 && n <= 10 ? "دقائق" : "دقيقة";

/** The minutes in a sentence: "دقيقة", "دقيقتين", "5 دقائق", "15 دقيقة". */
export const arMinutes = (n: number): string => n === 1 || n === 2 ? arMinuteWord(n) : `${n} ${arMinuteWord(n)}`;
