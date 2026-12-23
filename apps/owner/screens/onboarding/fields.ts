// Owns how the wizard's fields live in the profile-view draft and the status rules around them: reading a field out of the
// draft, writing it back, what an edit does to its status, which fields are red, and what the AI's reading fills in. The opening hours are
// a week (hours-week.ts; AI text is read by hours-text.ts); the About text is about.ts; the links, payments and Wi-Fi are quick-actions.ts and
// wifi.ts. Excludes requests (api.ts) and the screens. Pure: no DOM, no network.
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { DomainError } from "@/workers/phase1-foundation/src/domain/errors";
import { validatePublishableProfile } from "@/workers/phase1-foundation/src/domain/profile-validation";
import { clearHours, withWeek } from "./hours-week";
import { parseHoursText } from "./hours-text";
import type { FieldKey, FieldStatus, FieldStatuses, ProfileReading, TextFieldKey } from "./types";

const MAPS_SEARCH = "https://www.google.com/maps/search/?api=1&query=";

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const otherOf = (language: "en" | "ar") => (language === "ar" ? "en" : "ar");
const isUrl = (value: string) => /^https?:\/\//i.test(value.trim());

function translatedName(model: ProfileModel, language: "en" | "ar"): string {
  return text(record(record(model.i18n)[language]).businessName);
}

const ARABIC_LETTER = /[\u0600-\u06FF\u0750-\u077F]/u;
/** Whether the page already holds text for a field that the wizard may call the owner's own: the Arabic name needs Arabic letters, so a Latin name kept in the page's own name slot (a page with only an English name) is not "an Arabic name". */
export const holdsOwnText = (model: ProfileModel, key: TextFieldKey): boolean => {
  const value = readField(model, key).trim();
  return Boolean(value) && (key !== "nameAr" || ARABIC_LETTER.test(value));
};

/** What the owner sees in a field. A field whose status is empty always reads blank, whatever fallback text the page holds. */
export function readField(model: ProfileModel, key: TextFieldKey, status: FieldStatus = "ok"): string {
  if (status === "empty") return "";
  switch (key) {
    case "nameAr": return model.language === "ar" ? model.businessName : translatedName(model, "ar");
    case "nameEn": return model.language === "en" ? model.businessName : translatedName(model, "en");
    case "area": return model.location;
    case "phone": return model.contact.phone;
    case "whatsapp": return model.contact.whatsapp ?? "";
    case "address": return text(model.addressText) || model.actions.directions;
    case "hours": return model.openingHours.map((row) => [row.day, row.hours].filter(Boolean).join(" ")).join("، ");
  }
}

/** The page's name for publishing: its own language's name, else the other one, so one typed name is enough. */
function withNames(model: ProfileModel, own: string, other: string): ProfileModel {
  const language = model.language;
  const i18n = record(model.i18n);
  const otherBlock = { ...record(i18n[otherOf(language)]) };
  if (other.trim()) otherBlock.businessName = other; else delete otherBlock.businessName;
  const nextI18n: Record<string, unknown> = { ...i18n };
  if (Object.keys(otherBlock).length) nextI18n[otherOf(language)] = otherBlock; else delete nextI18n[otherOf(language)];
  const businessName = own.trim() ? own : other;
  const next = { ...model, businessName, brandName: businessName, i18n: nextI18n } as ProfileModel;
  if (!Object.keys(nextI18n).length) delete next.i18n;
  return next;
}

/** A fresh page is written in Arabic and shows both languages, Arabic first; a page that already has a name keeps its language. */
export function withBilingualPage(model: ProfileModel): ProfileModel {
  const fresh = !model.businessName.trim();
  return { ...model, ...(fresh ? { language: "ar" as const, direction: "rtl" as const, guestLanguage: "ar" as const } : {}), languageSwitch: true };
}

export function writeField(model: ProfileModel, key: TextFieldKey, value: string): ProfileModel {
  const base = withBilingualPage(model);
  switch (key) {
    case "nameAr": return base.language === "ar" ? withNames(base, value, translatedName(base, "en")) : withNames(base, base.businessName, value);
    case "nameEn": return base.language === "en" ? withNames(base, value, translatedName(base, "ar")) : withNames(base, base.businessName, value);
    case "area": return { ...base, location: value };
    case "phone": return { ...base, contact: { ...base.contact, phone: value } };
    case "whatsapp": return { ...base, contact: { ...base.contact, whatsapp: value } };
    case "hours": {
      // hours are a week the owner sets on the page step; text only comes here from the AI's reading, and empty clears them
      const week = value.trim() ? parseHoursText(value) : null;
      return value.trim() ? (week ? withWeek(base, week) : base) : clearHours(base);
    }
    case "address": {
      const directions = !value.trim() ? "" : isUrl(value) ? value.trim() : `${MAPS_SEARCH}${encodeURIComponent(value.trim())}`;
      const next: ProfileModel = { ...base, actions: { ...base.actions, directions } };
      if (value.trim() && !isUrl(value)) next.addressText = value; else delete next.addressText;
      return next;
    }
  }
}

/** What typing does to a status: a typed value in an empty field is the owner's own (ok); an unsure one stays red until Confirm. */
export function statusAfterEdit(status: FieldStatus, value: string): FieldStatus {
  return value.trim() ? (status === "empty" ? "ok" : status) : "empty";
}

/** The page step's fields: the three text boxes, then the hours (their own editor). */
export const PAGE_FIELDS = ["nameAr", "nameEn", "area", "hours"] as const satisfies readonly TextFieldKey[];
export const QUICK_FIELDS = ["phone", "whatsapp", "address"] as const satisfies readonly TextFieldKey[];

export const statusOf = (fields: FieldStatuses, key: TextFieldKey): FieldStatus => fields[key];
export const withStatus = (fields: FieldStatuses, key: TextFieldKey, status: FieldStatus): FieldStatuses => ({ ...fields, [key]: status });

export const redKeys = (fields: FieldStatuses, keys: readonly TextFieldKey[]): TextFieldKey[] => keys.filter((key) => statusOf(fields, key) === "unsure");
export const allRedKeys = (fields: FieldStatuses): TextFieldKey[] => redKeys(fields, [...PAGE_FIELDS, ...QUICK_FIELDS]);

/** Clears every red field's value and status so nothing unconfirmed publishes. */
export function clearRedFields(model: ProfileModel, fields: FieldStatuses): { model: ProfileModel; fields: FieldStatuses } {
  return allRedKeys(fields).reduce((state, key) => ({ model: writeField(state.model, key, ""), fields: withStatus(state.fields, key, "empty") }), { model, fields });
}

/** What the Worker's publish check says the page lacks (`profile-hero`: the business name; `contact-actions`: a phone or WhatsApp number): the
 *  Worker's own validatePublishableProfile, the one function, so the wizard never keeps a rule of its own. Empty when the page is ready. */
export function publishMissing(model: ProfileModel): string[] {
  try { validatePublishableProfile(model); return []; } catch (error) {
    const missing = error instanceof DomainError ? error.details?.missing : null;
    return Array.isArray(missing) ? missing.filter((field): field is string => typeof field === "string") : [];
  }
}

/** Publish needs a business name and a phone or WhatsApp number (the Worker's own rule). */
export const contactMinimumMet = (model: ProfileModel): boolean => publishMissing(model).length === 0;

/** What the page would still lack once every red field is cleared (a value the owner has not confirmed is never published): `name` and `contact`. */
export function missingWithoutReds(model: ProfileModel, fields: FieldStatuses): Array<"name" | "contact"> {
  const missing = publishMissing(clearRedFields(model, fields).model);
  return [...(missing.includes("profile-hero") ? ["name" as const] : []), ...(missing.includes("contact-actions") ? ["contact" as const] : [])];
}

/** `hoursHint` is the opening-hours text the AI read when it is not one this app can turn into a week: shown for the owner to set the week by it. */
export type ReadingOutcome = { model: ProfileModel; fields: FieldStatuses; hoursHint: string };

/** Puts what the AI read into the draft. The owner's own values stay; the phone and WhatsApp numbers are always red until confirmed. */
export function applyReading(model: ProfileModel, fields: FieldStatuses, reading: ProfileReading): ReadingOutcome {
  let nextModel = model;
  let nextFields = fields;
  let hoursHint = "";
  // A number may be printed once for both ways of reaching the business: each box takes the other's when it read none for itself.
  const found = (key: TextFieldKey): { value: string; status: FieldStatus } | null => {
    const numbers = key === "phone" || key === "whatsapp";
    const entry = numbers ? reading.fields[key] ?? reading.fields[key === "phone" ? "whatsapp" : "phone"] : reading.fields[key];
    const value = entry?.value?.trim();
    if (!entry || !value) return null;
    return { value, status: numbers ? "unsure" : entry.status };
  };
  for (const key of [...PAGE_FIELDS, ...QUICK_FIELDS] as const) {
    if (statusOf(nextFields, key) !== "empty") continue;
    const hit = found(key);
    if (!hit) continue;
    if (key === "hours") {
      // hours the reader is sure of become the week, red until confirmed; any other text is only shown as a hint
      const week = parseHoursText(hit.value);
      if (!week) { hoursHint = hit.value; continue; }
      nextModel = withWeek(nextModel, week);
      nextFields = withStatus(nextFields, key, "unsure");
      continue;
    }
    nextModel = writeField(nextModel, key, hit.value);
    nextFields = withStatus(nextFields, key, hit.status);
  }
  return { model: nextModel, fields: nextFields, hoursHint };
}

export const hasValue = (key: FieldKey, fields: FieldStatuses): boolean => fields[key] !== "empty";
