// Owns the numbers a request says in words or digits, as its readers (offer-read.ts, loyalty-read.ts) match them: the message
// as plain words, a number, a percent, the count words and "at least". Pure. Excludes what a number is for.
import { normaliseName } from "./item-search";
import { westernDigits } from "./numbers";

/** Normalised words with every percent sign written "pct", thousands joined and a decimal point kept as "10d5". */
export const plain = (text: string) => normaliseName(westernDigits(text).replace(/(\d),(?=\d{3}(?!\d))/g, "$1").replace(/(\d)\.(?=\d)/g, "$1d")
  .replace(/[%٪]|(?:في\s*|ب)(?:ال)?مي[هة]|percent/gi, " pct "));
export const numberOf = (token: string) => Number(token.replace("d", "."));

export const NUMBER = "\\d+(?:d\\d+)?";
export const PERCENT = `(?:${NUMBER} pct|pct ${NUMBER})`;
export const MIN_WORD = "فوق|اكتر من|اكبر من|(?:ب)?(?:ال)?حد (?:ال)?ادني|اقل (?:طلب|اوردر)|over|above|more than|at least|minimum|min";
export const COUNTS: Readonly<Record<string, number>> = { واحد: 1, واحده: 1, one: 1, a: 1, an: 1, اتنين: 2, اثنين: 2, two: 2, تلاته: 3, تلات: 3, ثلاثه: 3, three: 3, اربعه: 4, اربع: 4, four: 4,
  خمسه: 5, خمس: 5, five: 5, سته: 6, ست: 6, six: 6, سبعه: 7, سبع: 7, seven: 7, تمانيه: 8, تمن: 8, eight: 8, تسعه: 9, تسع: 9, nine: 9 };
