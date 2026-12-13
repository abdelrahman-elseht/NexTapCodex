// Owns what a guest page carries about the loyalty program: whether it is on and the line shown under the optional
// WhatsApp number at checkout (default text built from the program, the owner's own text, or none). Pure; excludes
// storing the program (loyalty.ts) and how the page draws the line (public/profile-assets/site/phone.js).
import type { LoyaltyProgram } from "./loyalty";

// group: set only when the owner gives each guest of a group order their own stamp (the page then asks friends for their number)
export type PageLoyalty = { line: { en: string; ar: string } | null; group?: true };

const lowerFirst = (text: string) => (/^[A-Z][a-z]*(\s|$)/.test(text) ? text[0]!.toLowerCase() + text.slice(1) : text);

/** null when the program is off (the page then shows no loyalty text); otherwise the line in both languages, or null for "no line". */
export function pageLoyalty(program: LoyaltyProgram): PageLoyalty | null {
  if (!program.enabled) return null;
  const group = program.groupStamps === "members" ? { group: true as const } : {};
  if (program.lineMode === "off") return { line: null, ...group };
  if (program.lineMode === "custom" && program.lineEn && program.lineAr) return { line: { en: program.lineEn, ar: program.lineAr }, ...group };
  return { line: {
    en: `Collect ${program.stampsNeeded} stamps, get ${lowerFirst(program.rewardEn)}`,
    ar: `اجمع ${program.stampsNeeded} أختام واحصل على ${program.rewardAr}`,
  }, ...group };
}
