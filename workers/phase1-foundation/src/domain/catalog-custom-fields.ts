// Owns the business's catalog option groups and custom field definitions (their validated writes) and the check of a
// catalog save's product custom-field values against those definitions. Moved unchanged out of catalog.ts, which
// re-exports the two writes and calls the check from saveCatalog.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import type { CatalogProductInput } from "./catalog";

export async function saveCatalogOptionGroup(db: D1Database, input: {
  businessId: string; id: string; name: string; options: Array<{ value: string; label: { en: string; ar: string } }>;
}): Promise<void> {
  const name = input.name.trim();
  if (!name || name.length > 100 || input.options.length < 1 || input.options.length > 100 ||
    new Set(input.options.map((option) => option.value)).size !== input.options.length ||
    input.options.some((option) => !option.value.trim() || option.value.length > 80 ||
      !option.label.en.trim() || !option.label.ar.trim() || option.label.en.length > 200 || option.label.ar.length > 200)) {
    throw new DomainError("invalid_catalog_option_group", 400);
  }
  const result = await db.prepare(`INSERT INTO catalog_option_groups (id,business_id,name,options_json) VALUES (?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name,options_json=excluded.options_json WHERE catalog_option_groups.business_id=excluded.business_id`)
    .bind(input.id, input.businessId, name, JSON.stringify(input.options)).run();
  if (!result.success || result.meta.changes !== 1) throw new DomainError("catalog_option_group_conflict", 409);
}

export async function saveCatalogCustomField(db: D1Database, input: {
  businessId: string; id: string; fieldKey: string; label: { en: string; ar: string };
  valueType: "text" | "number" | "boolean" | "select" | "multi_select"; optionGroupId?: string; required: boolean;
}): Promise<void> {
  if (!/^[a-z][a-z0-9_]{0,79}$/.test(input.fieldKey) || !input.label.en.trim() || !input.label.ar.trim() ||
    input.label.en.length > 100 || input.label.ar.length > 100 ||
    ((input.valueType === "select" || input.valueType === "multi_select") !== Boolean(input.optionGroupId))) {
    throw new DomainError("invalid_catalog_custom_field", 400);
  }
  if (input.optionGroupId) {
    const optionGroup = await db.prepare("SELECT 1 AS found FROM catalog_option_groups WHERE id=? AND business_id=?")
      .bind(input.optionGroupId, input.businessId).first<{ found: number }>();
    if (!optionGroup) throw new DomainError("catalog_option_group_not_found", 404);
  }
  const result = await db.prepare(`INSERT INTO catalog_custom_fields
    (id,business_id,field_key,label_json,value_type,option_group_id,required) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET field_key=excluded.field_key,label_json=excluded.label_json,value_type=excluded.value_type,
      option_group_id=excluded.option_group_id,required=excluded.required WHERE catalog_custom_fields.business_id=excluded.business_id`)
    .bind(input.id, input.businessId, input.fieldKey, JSON.stringify(input.label), input.valueType,
      input.optionGroupId ?? null, Number(input.required)).run();
  if (!result.success || result.meta.changes !== 1) throw new DomainError("catalog_custom_field_conflict", 409);
}

export async function validateCustomFieldValues(db: D1Database, businessId: string, products: CatalogProductInput[]): Promise<void> {
  const rows = await db.prepare(`SELECT f.field_key AS fieldKey,f.value_type AS valueType,f.option_group_id AS optionGroupId,
      f.required,g.options_json AS options
    FROM catalog_custom_fields f LEFT JOIN catalog_option_groups g
      ON g.id=f.option_group_id AND g.business_id=f.business_id WHERE f.business_id=?`)
    .bind(businessId).all<{ fieldKey: string; valueType: string; optionGroupId: string | null; required: number; options: string | null }>();
  const definitions = new Map((rows.results ?? []).map((row) => [row.fieldKey, {
    ...row, values: row.options ? new Set((JSON.parse(row.options) as Array<{ value: string }>).map((option) => option.value)) : new Set<string>(),
  }]));
  for (const product of products) {
    const values = product.customFields ?? {};
    if (Object.keys(values).some((key) => !definitions.has(key)) ||
      [...definitions].some(([key, field]) => field.required && !Object.hasOwn(values, key))) {
      throw new DomainError("invalid_catalog_custom_fields", 400);
    }
    for (const [key, value] of Object.entries(values)) {
      const field = definitions.get(key)!;
      const valid = field.valueType === "text" ? typeof value === "string" && value.length <= 1000
        : field.valueType === "number" ? typeof value === "number" && Number.isFinite(value)
        : field.valueType === "boolean" ? typeof value === "boolean"
        : field.valueType === "select" ? typeof value === "string" && field.values.has(value)
        : field.valueType === "multi_select" && Array.isArray(value) && value.length <= field.values.size &&
          new Set(value).size === value.length && value.every((option) => typeof option === "string" && field.values.has(option));
      if (!valid) throw new DomainError("invalid_catalog_custom_fields", 400);
    }
  }
}
