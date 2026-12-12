// Owns what a guest page carries about the loyalty program: whether it is on and the line shown under the optional
// WhatsApp number at checkout (default text built from the program, the owner's own text, or none). Pure; excludes
// storing the program (loyalty.ts) and how the page draws the line (public/profile-assets/site/phone.js).
import type { LoyaltyProgram } from "./loyalty";

export type PageLoyalty = { line: { en: string; ar: string } | null };

const lowerFirst = (text: string) => (/^[A-Z][a-z]*(\s|$)/.test(text) ? text[0]!.toLowerCase() + text.slice(1) : text);

/** null when the program is off (the page then shows no loyalty text); otherwise the line in both languages, or null for "no line". */
export function pageLoyalty(program: LoyaltyProgram): PageLoyalty | null {
  if (!program.enabled) return null;
  if (program.lineMode === "off") return { line: null };
  if (program.lineMode === "custom" && program.lineEn && program.lineAr) return { line: { en: program.lineEn, ar: program.lineAr } };
  return { line: {
    en: `Collect ${program.stampsNeeded} stamps, get ${lowerFirst(program.rewardEn)}`,
    ar: `اجمع ${program.stampsNeeded} أختام واحصل على ${program.rewardAr}`,
  } };
}
