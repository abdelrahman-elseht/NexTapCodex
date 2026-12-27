// Owns what the two name boxes of the "cafe" screen hold and what typing in one writes. A page made with only a Latin
// name keeps it in the Arabic page's own slot, where today's rule shows it in neither box: here it shows as the English
// name, and is kept as that name when the Arabic one is typed. Pure.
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
  return { model: next, fields: statuses };
}
