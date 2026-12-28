// Owns what the two name boxes and the two place boxes of the "cafe" screen hold and what typing in one writes. A page
// made with only a Latin name keeps it in the Arabic page's own slot, where today's rule shows it in neither box: here it
// shows as the English name, and is kept as that name when the Arabic one is typed. The place works the same way: the
// page's own slot holds one language, and the other is kept beside it (`i18n`), as the page editor keeps it. Pure.
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { readField, statusAfterEdit, statusOf, withStatus, writeField } from "../../onboarding/fields";
import type { FieldStatuses } from "../../onboarding/types";

export type NameKey = "nameAr" | "nameEn" | "area";

const ARABIC = /[\u0600-\u06FF\u0750-\u077F]/u;
const onlyName = (model: ProfileModel, fields: FieldStatuses) => (statusOf(fields, "nameAr") === "empty" && statusOf(fields, "nameEn") === "empty"
  && model.language === "ar" && !ARABIC.test(model.businessName) ? model.businessName : "");

export function nameValue(model: ProfileModel, fields: FieldStatuses, key: NameKey): string {
  return readField(model, key, statusOf(fields, key)) || (key === "nameEn" ? onlyName(model, fields) : "");
}

export function typeName(model: ProfileModel, fields: FieldStatuses, key: NameKey, value: string): { model: ProfileModel; fields: FieldStatuses } {
  const latin = key === "nameAr" ? onlyName(model, fields) : "";
  let next = latin ? writeField(model, "nameEn", latin) : model;
  let statuses = latin ? withStatus(fields, "nameEn", "ok") : fields;
  next = writeField(next, key, value);
  statuses = withStatus(statuses, key, statusAfterEdit(statusOf(statuses, key), value));
  if (key !== "area" && !value.trim() && !nameValue(next, statuses, key === "nameAr" ? "nameEn" : "nameAr").trim()) next = noName(next);
  return { model: next, fields: statuses };
}

/** Both name boxes were emptied: the page's own slot may still hold a copy of the other language's name (a page made with
 *  only a Latin name), which would stay on the page and come back into the box. The other language is written first, so the
 *  page keeps its language. */
function noName(model: ProfileModel): ProfileModel {
  const [second, own] = model.language === "ar" ? ["nameEn", "nameAr"] as const : ["nameAr", "nameEn"] as const;
  return writeField(writeField(model, second, ""), own, "");
}

export type PlaceLanguage = "en" | "ar";
type Texts = Record<string, Record<string, unknown> | undefined>;

const otherPlace = (model: ProfileModel): string => {
  const value = (model.i18n as Texts | undefined)?.[model.language === "ar" ? "en" : "ar"]?.location;
  return typeof value === "string" ? value : "";
};
/** The page's own slot holds the other language's words: nothing was written in the page's language yet. */
const borrowed = (model: ProfileModel): boolean => {
  const own = model.location.trim(), other = otherPlace(model);
  return Boolean(own) && ARABIC.test(own) !== (model.language === "ar") && (!other || other === model.location);
};

export function placeValue(model: ProfileModel, fields: FieldStatuses, language: PlaceLanguage): string {
  if (statusOf(fields, "area") === "empty") return "";
  if (language === model.language) return borrowed(model) ? "" : model.location;
  return otherPlace(model) || (borrowed(model) ? model.location : "");
}

export function typePlace(model: ProfileModel, fields: FieldStatuses, language: PlaceLanguage, value: string): { model: ProfileModel; fields: FieldStatuses } {
  // writing a field may settle which language a page with no name yet is in
  const base = writeField(model, "area", model.location);
  const own = base.language;
  const second = own === "ar" ? "en" : "ar";
  const held = { en: placeValue(base, fields, "en"), ar: placeValue(base, fields, "ar"), [language]: value };
  const other = held[second].trim() ? held[second] : "";
  const next = writeField(base, "area", held[own].trim() ? held[own] : other);
  const i18n = { ...(next.i18n as Texts | undefined) };
  const block = { ...i18n[second] };
  if (other) block.location = other; else delete block.location;
  if (Object.keys(block).length) i18n[second] = block; else delete i18n[second];
  const written = { ...next, i18n } as ProfileModel;
  if (!Object.keys(i18n).length) delete written.i18n;
  return { model: written, fields: withStatus(fields, "area", statusAfterEdit(statusOf(fields, "area"), written.location)) };
}
