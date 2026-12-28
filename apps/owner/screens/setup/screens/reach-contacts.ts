// Owns the "reach" screen's rules over the page's one list of numbers and links (domain/profile-contacts.ts): the main
// number's box or boxes, what typing in one saves, which group every other entry is shown in, adding, and the field
// statuses a change leaves. Excludes the screen (reach.tsx) and reading typed text (the live editor's recognise.ts).
// Pure: no DOM, no network.
import { plainDigits } from "@/apps/owner/number-text";
import { phoneOf, sameNumber } from "@/apps/owner/screens/live-editor/contact/number-help";
import { phoneDigits, recognise, valueFor, type Problem } from "@/apps/owner/screens/live-editor/contact/recognise";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { contactEntries, hasContactList, isLinkKind, isPaymentKind, newContactEntry, withContactEntries, type ContactEntry } from "@/workers/phase1-foundation/src/domain/profile-contacts";
import { writeField } from "../../onboarding/fields";
import type { FieldStatuses } from "../../onboarding/types";

export type MainKey = "both" | "calls" | "whatsapp";
export type MainBox = { key: MainKey; value: string };

const firstOf = (entries: readonly ContactEntry[], kind: ContactEntry["kind"]) => entries.find((entry) => entry.kind === kind);

/** One box while calls and WhatsApp are one number (or there is none yet), else one for each number there is. */
export function mainBoxes(model: ProfileModel): MainBox[] {
  const entries = contactEntries(model);
  const calls = firstOf(entries, "mobile")?.value.trim() ?? "";
  const whatsapp = firstOf(entries, "whatsapp")?.value.trim() ?? "";
  if (calls && whatsapp) return sameNumber(calls, whatsapp) ? [{ key: "both", value: calls }] : [{ key: "calls", value: calls }, { key: "whatsapp", value: whatsapp }];
  if (calls) return [{ key: "calls", value: calls }];
  if (whatsapp) return [{ key: "whatsapp", value: whatsapp }];
  return [{ key: "both", value: "" }];
}

/** "010 0123 4567" for an Egyptian mobile; anything else as it is kept. */
export const spaced = (value: string): string => {
  const local = /^\+201\d{9}$/.test(value) ? `0${value.slice(3)}` : value;
  return /^01\d{9}$/.test(local) ? `${local.slice(0, 3)} ${local.slice(3, 7)} ${local.slice(7)}` : value;
};

/** A phone as the add window knows one (recognise.ts): an Egyptian mobile or landline, a hotline that starts with 1, or a full number with its
 *  country code. Under five digits ("123") is too short to be a café's number. */
const isPhone = (digits: string): boolean => digits.length >= 5 && ["mobile", "landline"].includes(recognise(digits)?.kind ?? "");

/** The number a box's text stands for ("" removes it), or why it is not one. */
export function numberIn(key: MainKey, text: string): { value: string } | { problem: Problem } {
  if (!text.trim()) return { value: "" };
  if (key === "whatsapp") {
    const read = valueFor("whatsapp", text);
    if ("problem" in read) return read;
    return /^https?:/i.test(read.value) || isPhone(read.value) ? { value: read.value } : { problem: "number" };
  }
  const digits = phoneDigits(text);
  return digits && isPhone(digits) ? { value: digits } : { problem: "number" };
}

/** What to say about a number that is not taken: too short is the usual slip. */
export function numberWords(text: string, locale: "en" | "ar"): string {
  const short = plainDigits(text).replace(/\D/g, "").length < 10;
  if (locale === "ar") return short ? "الرقم يبدو ناقصًا. راجعه." : "راجع هذا الرقم.";
  return short ? "This number looks too short. Check it." : "Check this number.";
}

const PHONE_KINDS: ReadonlySet<ContactEntry["kind"]> = new Set(["mobile", "landline", "whatsapp", "sms"]);

/** What to say about a number on the page that cannot be one; null when it is fine (cash numbers are checked as they are typed). */
export function entryProblem(entry: ContactEntry, locale: "en" | "ar"): string | null {
  const value = entry.value.trim();
  if (!PHONE_KINDS.has(entry.kind) || !value || /^https?:/i.test(value) || isPhone(phoneDigits(value) || "")) return null;
  return numberWords(value, locale);
}

/** The first number to check before publishing: typed in a main box and not taken, or already on the page. */
export function numberToCheck(model: ProfileModel, typed: Partial<Record<MainKey, string>>, locale: "en" | "ar"): string | null {
  for (const { key } of mainBoxes(model)) {
    const text = typed[key];
    if (text !== undefined && "problem" in numberIn(key, text)) return numberWords(text, locale);
  }
  for (const entry of contactEntries(model)) {
    const problem = entryProblem(entry, locale);
    if (problem) return problem;
  }
  return null;
}

/** A main number typed into its box. A new number for "calls and WhatsApp" is both; a landline is for calls only. */
export function writeMain(model: ProfileModel, key: MainKey, value: string): ProfileModel {
  let entries = contactEntries(model);
  const set = (kind: "mobile" | "whatsapp", next: string) => {
    const found = firstOf(entries, kind);
    if (!next) entries = entries.filter((entry) => entry !== found);
    else if (found) entries = entries.map((entry) => (entry === found ? { ...entry, value: next } : entry));
    else if (kind === "mobile") entries = [newContactEntry("mobile", next), ...entries];
    else {
      // next to the phone, and not saved to their contacts twice
      const after = entries.findIndex((entry) => entry.kind === "mobile") + 1;
      entries = [...entries.slice(0, after), { ...newContactEntry("whatsapp", next), contact: !sameNumber(next, phoneOf(entries)) }, ...entries.slice(after)];
    }
  };
  // a mobile has WhatsApp; a short or landline number does not
  const hasWhatsapp = (number: string) => /^(?:01\d{9}|\+\d{9,15})$/.test(number);
  const old = firstOf(entries, "mobile")?.value.trim() ?? "";
  if (key === "calls") {
    set("mobile", value);
    // a landline or hotline typed first and corrected to a mobile gets WhatsApp back; a mobile without it was the owner's choice
    if (old && !hasWhatsapp(old) && hasWhatsapp(value) && !firstOf(entries, "whatsapp")) set("whatsapp", value);
  }
  else if (key === "whatsapp") set("whatsapp", value);
  else {
    set("mobile", value);
    set("whatsapp", hasWhatsapp(value) ? value : "");
  }
  return withContactEntries(model, entries);
}

/** Every entry that is not a main number's box, in the group the screen shows it in. */
export function groupsOf(model: ProfileModel): { numbers: ContactEntry[]; follow: ContactEntry[]; pay: ContactEntry[] } {
  const entries = contactEntries(model);
  const boxes = mainBoxes(model).map((box) => box.key);
  const main = new Set<ContactEntry | undefined>([
    boxes.includes("both") || boxes.includes("calls") ? firstOf(entries, "mobile") : undefined,
    boxes.includes("both") || boxes.includes("whatsapp") ? firstOf(entries, "whatsapp") : undefined,
    // the address row holds the first location
    firstOf(entries, "location"),
  ]);
  const rest = entries.filter((entry) => !main.has(entry));
  return {
    numbers: rest.filter((entry) => !isPaymentKind(entry.kind) && !isLinkKind(entry.kind)),
    follow: rest.filter((entry) => isLinkKind(entry.kind)),
    pay: rest.filter((entry) => isPaymentKind(entry.kind)),
  };
}

/** What "Add a number or link" gives, put on the list. A first phone becomes the main one, and a first map link is the address's. */
export function addEntries(model: ProfileModel, added: readonly ContactEntry[]): ProfileModel {
  let entries = contactEntries(model);
  for (const one of added) {
    const place = firstOf(entries, "location");
    if (one.kind === "location" && place && !place.value.trim()) entries = entries.map((entry) => (entry === place ? { ...one, id: entry.id } : entry));
    else if (one.kind === "mobile" && !firstOf(entries, "mobile")) entries = [one, ...entries];
    else entries = [...entries, one];
  }
  return withContactEntries(model, entries);
}

/** The place typed as an address or a map link; the list's own location entry follows it. */
export function writeAddress(model: ProfileModel, text: string): ProfileModel {
  const next = writeField(model, "address", text);
  if (!hasContactList(model)) return next;
  const value = next.actions.directions;
  const entries = contactEntries(model);
  const place = firstOf(entries, "location");
  return withContactEntries(next, place ? entries.map((entry) => (entry === place ? { ...entry, value } : entry)) : [...entries, newContactEntry("location", value)]);
}

/** The statuses after a change: an emptied field is empty, a newly filled one the owner's own; unsure stays until confirmed. */
export function statusesAfter(fields: FieldStatuses, model: ProfileModel): FieldStatuses {
  const next = { ...fields };
  const held = { phone: model.contact.phone, whatsapp: model.contact.whatsapp ?? "", address: model.actions.directions };
  for (const key of ["phone", "whatsapp", "address"] as const) {
    if (!held[key].trim()) next[key] = "empty";
    else if (next[key] === "empty") next[key] = "ok";
  }
  return next;
}
