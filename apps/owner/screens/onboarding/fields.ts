// Owns how the wizard's fields live in the profile-view draft and the status rules around them: reading a field out of the
// draft, writing it back, what an edit does to its status, which fields are red, and what the AI's reading fills in.
// Excludes requests (api.ts) and the screens. Pure: no DOM, no network.
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { ProfileCta } from "@/workers/phase1-foundation/src/domain/profile-cta";
import type { FieldKey, FieldStatus, FieldStatuses, ProfileReading, TextFieldKey } from "./types";

export type BookingWay = "whatsapp" | "call" | "none";
const MAPS_SEARCH = "https://www.google.com/maps/search/?api=1&query=";

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const otherOf = (language: "en" | "ar") => (language === "ar" ? "en" : "ar");
const isUrl = (value: string) => /^https?:\/\//i.test(value.trim());

function translatedName(model: ProfileModel, language: "en" | "ar"): string {
  return text(record(record(model.i18n)[language]).businessName);
}

/** What the owner sees in a field. A field whose status is empty always reads blank, whatever fallback text the page holds. */
export function readField(model: ProfileModel, key: TextFieldKey, status: FieldStatus = "ok"): string {
  if (status === "empty") return "";
  switch (key) {
    case "nameAr": return model.language === "ar" ? model.businessName : translatedName(model, "ar");
    case "nameEn": return model.language === "en" ? model.businessName : translatedName(model, "en");
    case "tagline": return text(model.about?.heading);
    case "area": return model.location;
    case "phone": return model.contact.whatsapp?.trim() || model.contact.phone;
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
    case "tagline": return { ...base, about: { ...base.about, heading: value } };
    case "area": return { ...base, location: value };
    case "phone": return { ...base, contact: { ...base.contact, phone: value, whatsapp: value } };
    case "hours": {
      const next: ProfileModel = { ...base, openingHours: value.trim() ? [{ day: "", hours: value }] : [] };
      delete next.openingWeek; delete next.openingExceptions; // the typed text replaces any structured week
      return next;
    }
    case "address": {
      const directions = !value.trim() ? "" : isUrl(value) ? value.trim() : `${MAPS_SEARCH}${encodeURIComponent(value.trim())}`;
      const next: ProfileModel = { ...base, actions: { ...base.actions, directions } };
      if (value.trim() && !isUrl(value)) next.addressText = value; else delete next.addressText;
      return next;
    }
  }
}

/** How guests book, as the owner chose it: WhatsApp, a call, or no booking (the button then opens the page itself). */
export function readBookingWay(model: ProfileModel): BookingWay {
  const to = model.bookNow?.to;
  return to === "call" ? "call" : to === "link" ? "none" : "whatsapp";
}

/** `pageUrl` must be an https address for the no-booking choice; without one the button is left on its default. */
export function writeBookingWay(model: ProfileModel, way: BookingWay, pageUrl: string | null): ProfileModel {
  const rest: ProfileModel = { ...model };
  delete rest.bookNow;
  let bookNow: ProfileCta | undefined;
  if (way === "call") bookNow = { to: "call" };
  else if (way === "whatsapp") bookNow = { to: "whatsapp" };
  else if (pageUrl && pageUrl.startsWith("https://")) bookNow = { to: "link", address: pageUrl };
  if (bookNow) rest.bookNow = bookNow;
  return rest;
}

/** What typing does to a status: a typed value in an empty field is the owner's own (ok); an unsure one stays red until Confirm. */
export function statusAfterEdit(status: FieldStatus, value: string): FieldStatus {
  return value.trim() ? (status === "empty" ? "ok" : status) : "empty";
}

export const PAGE_FIELDS = ["nameAr", "nameEn", "tagline", "area"] as const satisfies readonly TextFieldKey[];
export const CONTACT_FIELDS = ["phone", "hours", "address"] as const satisfies readonly TextFieldKey[];

/** Status of the one number box: the red of either stored number wins. */
export function numberStatus(fields: FieldStatuses): FieldStatus {
  return fields.phone === "unsure" || fields.whatsapp === "unsure" ? "unsure" : fields.phone === "ok" || fields.whatsapp === "ok" ? "ok" : "empty";
}
export function statusOf(fields: FieldStatuses, key: TextFieldKey): FieldStatus {
  return key === "phone" ? numberStatus(fields) : fields[key];
}
export function withStatus(fields: FieldStatuses, key: TextFieldKey, status: FieldStatus): FieldStatuses {
  return key === "phone" ? { ...fields, phone: status, whatsapp: status } : { ...fields, [key]: status };
}

export const redKeys = (fields: FieldStatuses, keys: readonly TextFieldKey[]): TextFieldKey[] => keys.filter((key) => statusOf(fields, key) === "unsure");
export const allRedKeys = (fields: FieldStatuses): TextFieldKey[] => redKeys(fields, [...PAGE_FIELDS, ...CONTACT_FIELDS]);

/** Clears every red field's value and status so nothing unconfirmed publishes. */
export function clearRedFields(model: ProfileModel, fields: FieldStatuses): { model: ProfileModel; fields: FieldStatuses } {
  return allRedKeys(fields).reduce((state, key) => ({ model: writeField(state.model, key, ""), fields: withStatus(state.fields, key, "empty") }), { model, fields });
}

/** Publish needs a business name and a phone or WhatsApp number (the Worker's own rule). */
export function contactMinimumMet(model: ProfileModel): boolean {
  return Boolean(model.businessName.trim() && (model.contact.phone.trim() || (model.contact.whatsapp ?? "").trim()));
}

export type ReadingOutcome = { model: ProfileModel; fields: FieldStatuses };

/** Puts what the AI read into the draft. The owner's own values stay; numbers are always red until confirmed. */
export function applyReading(model: ProfileModel, fields: FieldStatuses, reading: ProfileReading): ReadingOutcome {
  let nextModel = model;
  let nextFields = fields;
  const found = (key: TextFieldKey): { value: string; status: FieldStatus } | null => {
    const entry = key === "phone" ? reading.fields.whatsapp ?? reading.fields.phone : reading.fields[key];
    const value = entry?.value?.trim();
    if (!entry || !value) return null;
    return { value, status: key === "phone" ? "unsure" : entry.status };
  };
  for (const key of [...PAGE_FIELDS, "phone", "hours", "address"] as const) {
    if (statusOf(nextFields, key) !== "empty") continue;
    const hit = found(key);
    if (!hit) continue;
    nextModel = writeField(nextModel, key, hit.value);
    nextFields = withStatus(nextFields, key, hit.status);
  }
  return { model: nextModel, fields: nextFields };
}

export const hasValue = (key: FieldKey, fields: FieldStatuses): boolean => fields[key] !== "empty";
