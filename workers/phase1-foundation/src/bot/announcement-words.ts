// Owns what the text model may write for an announcement (the other language, or the owner's words written better) and the check that its text
// states nothing the owner did not: the same numbers, and no price, discount, gift or day of its own. A text that fails is dropped and the
// owner's words go on. Excludes the model call itself (openrouter.ts) and the steps (announcement.ts).
import { ANNOUNCEMENT_MAX_LENGTH } from "../domain/schedule-validation";
import type { ActionContext } from "./chat";
import { HOUR_WORDS } from "./hours-read";
import { ModelUnavailableError } from "./models";
import { plain } from "./number-words";
import { readDays, word } from "./special-menu-read";

const PRE = "(?:و)?(?:لل|[بل])?(?:ال)?";
/** What a text may only say when the owner said it, in both languages. */
const CLAIMS = [
  word(`${PRE}(?:مجان|مجانا|مجاني|مجانيه|بلاش|ببلاش|هديه|هدايا)|free|gifts?|complimentary`),
  word(`${PRE}(?:خصم|خصومات|تخفيض|تخفيضات|عرض|عروض|اوفر|اوفرات)|discount(?:s|ed)?|offers?|deals?|sale`),
  word(`${PRE}(?:جنيه|جنيهات|سعر|اسعار|قرش)|egp|le|pounds?|prices?`),
  / pct /,
  word(`${PRE}(?:نهارده|انهارده|ليله|ليل)|انهارده|اليوم|بليل|today|tonight|night`),
  word("بكره|بكرا|tomorrow"),
];

function numbersOf(words: string): string {
  const numbers = new Set((words.match(/\d+(?:d\d+)?/g) ?? []).map((digits) => Number(digits.replace("d", "."))));
  // "one" and "واحد" are also plain words
  for (const token of words.split(" ")) { const said = HOUR_WORDS[token]; if (said && said > 1) numbers.add(said); }
  return [...numbers].sort((a, b) => a - b).join(" ");
}

/** Whether `written` says only what `said` does. */
export function saysOnly(written: string, said: string): boolean {
  const [now, before] = [written, said].map((text) => ` ${plain(text)} `) as [string, string], days = readDays(before).days;
  return numbersOf(now) === numbersOf(before) && CLAIMS.every((claim) => !claim.test(now) || claim.test(before)) && readDays(now).days.every((day) => days.includes(day));
}

/** The model's text, or null when it is down, has none, or says something of its own. */
export async function writtenFrom(ctx: ActionContext, said: string, to: "ar" | "en", better: boolean): Promise<string | null> {
  try {
    const written = (await ctx.models.text.writeAnnouncement(said, to, better))?.trim();
    return written && written.length <= ANNOUNCEMENT_MAX_LENGTH && saysOnly(written, said) ? written : null;
  } catch (error) {
    if (error instanceof ModelUnavailableError) return null;
    throw error;
  }
}
