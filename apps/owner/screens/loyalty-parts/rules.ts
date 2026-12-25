// Owns the Loyalty screen's pure rules: what the typed boxes mean, what a press on a customer's card sends, how the free
// item's name reads inside a sentence, and the line each stamp rule shows. Requests and layout are the screen's files; the
// server's rules live in the Worker (domain/loyalty.ts).
import { pageLoyalty } from "@/workers/phase1-foundation/src/domain/loyalty-page-line";
import { arCount } from "@/apps/shared/plural";
import { typedDigits, type Program } from "../counter/counter-api";
import { readWhole } from "../../number-text";
import { amountText } from "../loyalty-minimum";

export type NumberKey = "stampsNeeded" | "cooldownMinutes" | "cashierDailyCap" | "undoMinutes";
// Same bounds as the Worker (routes/owner-loyalty.ts, migration 0036). The owner sets all of these (owner rule, Dec 13).
export const limits: Record<NumberKey, [number, number]> = { stampsNeeded: [2, 20], cooldownMinutes: [0, 43200], cashierDailyCap: [1, 9999], undoMinutes: [1, 120] };
/** The gap between stamps can be typed in minutes, hours or days; the Worker always gets minutes (0 to 43200, 30 days). */
export type GapUnit = "min" | "h" | "d";
export const gapFactor: Record<GapUnit, number> = { min: 1, h: 60, d: 1440 };
export const gapLimits = (unit: GapUnit): [number, number] => (unit === "d" ? [0, 30] : unit === "h" ? [0, 720] : limits.cooldownMinutes);
/** How a saved gap first shows: whole days as days, whole hours as hours, anything else as minutes. */
export const gapShown = (minutes: number): { unit: GapUnit; text: string } =>
  minutes >= 1440 && minutes % 1440 === 0 ? { unit: "d", text: String(minutes / 1440) }
    : minutes >= 60 && minutes % 60 === 0 ? { unit: "h", text: String(minutes / 60) } : { unit: "min", text: String(minutes) };
/** Whole number in range from what was typed (Arabic digits too), or null. "01" reads as 1. */
export function wholeIn(raw: string, [min, max]: [number, number]): number | null {
  const value = readWhole(raw);
  return typeof value === "number" && value >= min && value <= max ? value : null;
}
export const pinOk = (raw: string) => /^\d{4,6}$/.test(typedDigits(raw).trim());

// The customer's card.

export type CardCount = { stamps: number; stampsNeeded: number; rewardsReady: number };
/** Stamps toward the next free item, what the circles show. */
export const towardNext = (card: CardCount) => Math.max(0, card.stamps - card.rewardsReady * card.stampsNeeded);

export type Press = "add" | "remove" | "give" | "take";
/** The count under today's stamps needed, as the card's next stamp would read it (the Worker's domain/loyalty-target.ts). */
export const countToday = (card: { stamps: number; stampsNeeded: number }, needed: number) =>
  Math.floor(card.stamps / card.stampsNeeded) * needed + (card.stamps % card.stampsNeeded);
/** What a press asks the Worker to set, and what Undo sets afterwards; null when the card cannot take it. A free item is
 *  one card's worth of stamps. The Worker moves a fixed card to today's number, so both counts are read under it. */
export function pressed(card: { stamps: number; stampsNeeded: number }, needed: number, press: Press): { next: number; back: number } | null {
  const back = countToday(card, needed);
  const next = back + (press === "add" ? 1 : press === "remove" ? -1 : press === "give" ? needed : -needed);
  return next < 0 || next > needed * 10 ? null : { next, back };
}
export const cardOf = (stamps: number, needed: number): CardCount => ({ stamps, stampsNeeded: needed, rewardsReady: Math.floor(stamps / needed) });

/** A new number a card can move to: an Egyptian mobile, or another country's number written with its code. */
export function mobileNumber(typed: string): boolean {
  const digits = typedDigits(typed).replace(/[\s().+-]/g, "").replace(/^00/, "").replace(/^20(?=1\d{9}$)/, "0");
  return /^01[0125]\d{8}$/.test(digits) || /^[1-9]\d{7,14}$/.test(digits);
}

// Words.

/** The free item's name inside a sentence: "a free coffee", not "A free coffee". */
export const inSentence = (reward: string) => reward.trim().replace(/^(An?|Free|The)\b/, (word) => word.toLowerCase());
/** The name without its article, for "the free coffee" and "1 free coffee". */
export const bareName = (reward: string) => inSentence(reward).replace(/^(a|an|the) /, "");

export const stampsWords = (count: number, ar: boolean) => ar ? arCount(count, ["ختم واحد", "ختمان", "أختام", "ختمًا"]) : `${count} ${count === 1 ? "stamp" : "stamps"}`;

/** "30 minutes", "2 hours", "No wait". */
export function gapWords(minutes: number, ar: boolean): string {
  if (minutes === 0) return ar ? "بلا انتظار" : "No wait";
  const { unit, text } = gapShown(minutes), count = Number(text);
  if (ar) return arCount(count, unit === "d" ? ["يوم واحد", "يومان", "أيام", "يومًا"] : unit === "h" ? ["ساعة واحدة", "ساعتان", "ساعات", "ساعة"] : ["دقيقة واحدة", "دقيقتان", "دقائق", "دقيقة"]);
  const name = unit === "d" ? "day" : unit === "h" ? "hour" : "minute";
  return `${count} ${name}${count === 1 ? "" : "s"}`;
}
export const minimumWords = (minor: number, ar: boolean) => minor === 0 ? (ar ? "أي طلب" : "Any order")
  : ar ? `${amountText(minor, false)} أو أكثر` : `${amountText(minor, false)} or more`;
export const limitWords = (program: Program, ar: boolean) => ar
  ? `${stampsWords(program.cashierDailyCap, true)} في اليوم. ${arCount(program.undoMinutes, ["دقيقة واحدة", "دقيقتان", "دقائق", "دقيقة"])} للتراجع`
  : `${stampsWords(program.cashierDailyCap, false)} a day. ${program.undoMinutes} ${program.undoMinutes === 1 ? "minute" : "minutes"} to undo`;
/** The program's own line under the phone box, whether or not stamps are on. */
export const programLine = (program: Program) => pageLoyalty({ ...program, groupStamps: program.groupStamps ?? "owner", minOrderMinor: program.minOrderMinor ?? 0, enabled: true, lineMode: "default" })!.line!;
export function lineWords(program: Program, ar: boolean): string {
  if (program.lineMode === "off") return ar ? "بدون سطر" : "No line";
  if (program.lineMode === "custom") return ar ? program.lineAr : program.lineEn;
  return programLine(program)[ar ? "ar" : "en"];
}
/** Whether the guest page shows something else after this change: it keeps what it has until the next publish. */
export function pageChanges(before: Program, after: Program): boolean {
  const shown = (one: Program) => JSON.stringify(pageLoyalty({ ...one, groupStamps: one.groupStamps ?? "owner", minOrderMinor: one.minOrderMinor ?? 0 }));
  return shown(before) !== shown(after);
}
