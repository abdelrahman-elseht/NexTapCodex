// Owns how the report's night ideas say hours, money and counts in both languages, in plain modern standard Arabic. Used by the
// facts and their "why" (report-idea-facts.ts). Pure. Excludes what a fact is and the model's own sentences (report-idea-check.ts).
import { arMinutes } from "../domain/arabic-minutes";

/** Whole local hours, `to` not included: 24 is midnight. */
export type Span = { from: number; to: number };
export type Both = { en: string; ar: string };

export const hour12 = (hour: number) => hour % 12 || 12;
const half = (hour: number): Both => hour === 0 || hour === 24 ? { en: "AM", ar: "منتصف الليل" } : hour < 12 ? { en: "AM", ar: "صباحًا" } : { en: "PM", ar: hour < 15 ? "ظهرًا" : "مساءً" };

/** "from 8 to 10 PM", "from 11 AM to 1 PM": the half of the day once when both have it. */
export function spanWords({ from, to }: Span): Both {
  const [first, last] = [half(from), half(to)];
  const say = (start: string, end: string, one: string, two: string) => `${start} ${hour12(from)}${one === two ? "" : ` ${one}`} ${end} ${hour12(to)} ${two}`;
  return { en: say("from", "to", first.en, last.en), ar: say("من", "إلى", first.ar, last.ar) };
}

const figure = (minor: number) => (minor / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
export const moneyWords = (minor: number, currency: string): Both => ({ en: `${currency} ${figure(minor)}`, ar: `${figure(minor)} ${currency === "EGP" ? "ج.م" : currency}` });

export const ordersEn = (count: number) => `${count} ${count === 1 ? "order" : "orders"}`;
const rest = (count: number) => count % 100;
/** `after`: after a word like "على" or "فيها", where two reads "طلبين". */
export const ordersAr = (count: number, after = false) => count === 1 ? "طلب واحد" : count === 2 ? after ? "طلبين" : "طلبان"
  : `${count} ${rest(count) >= 3 && rest(count) <= 10 ? "طلبات" : rest(count) >= 11 ? "طلبًا" : "طلب"}`;
const few = (count: number) => rest(count) >= 3 && rest(count) <= 10;

/** "ضاعت 3 طلبات ... قيمتها": the verb and the pronoun follow the count. */
export function lostWords(count: number, span: Span, worth: Both | null): Both {
  const when = spanWords(span);
  return { en: `${ordersEn(count)} ${count === 1 ? "was" : "were"} lost ${when.en}${worth ? `, worth ${worth.en}` : ""}.`,
    ar: `${few(count) ? "ضاعت" : "ضاع"} ${ordersAr(count)} ${when.ar}${worth ? `، ${count === 1 ? "قيمته" : count === 2 ? "قيمتهما" : "قيمتها"} ${worth.ar}` : ""}.` };
}
export function lateWords(count: number, minutes: number, span: Span): Both {
  const when = spanWords(span);
  return { en: `${ordersEn(count)} waited over ${minutes} ${minutes === 1 ? "minute" : "minutes"} for an answer ${when.en}.`, ar: `تأخر الرد على ${ordersAr(count, true)} أكثر من ${arMinutes(minutes)} ${when.ar}.` };
}
