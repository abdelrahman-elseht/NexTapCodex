// Owns the text model's prompt for an announcement and the reading of its answer: the right script, and the Arabic copy rules. Excludes the call
// (openrouter.ts) and whether the text says only what the owner said (announcement-words.ts).
import { ANNOUNCEMENT_MAX_LENGTH } from "../domain/schedule-validation";
import { arabicNamed, named, type ArabicTally } from "./openrouter-parse";

/** An announcement's other language, or a better wording in its own (bot/announcement-words.ts checks what it says). */
export const announcementPrompt = (to: "ar" | "en", better: boolean) => `Reply {"text":string}: this café announcement to its guests ${better ? "written more clearly and warmly in the same language, about as long" : `in ${to === "ar" ? "Egyptian Arabic" : "English"}`}. Keep every number, day and time exactly; add no price, offer, date or promise that is not in it.`;

/** One letter over the limit is kept, so a text that is too long is refused and never cut. */
export function parseAnnouncement(json: unknown, to: "ar" | "en", tally: ArabicTally): string | null {
  const written = (json as { text?: unknown } | null)?.text, max = ANNOUNCEMENT_MAX_LENGTH + 1;
  return (to === "ar" ? arabicNamed(written, max, tally) : named(written, to, max)) ?? null;
}
