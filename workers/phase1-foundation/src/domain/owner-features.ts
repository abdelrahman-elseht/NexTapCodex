// Owns branch tracking and Wi-Fi lead invariants; excludes authentication, rendering, and GA4 credentials.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";

export type TrackedAction = "whatsapp" | "phone" | "directions" | "reviews" | "catalog";
const caps = [3, 10, 25, 80] as const;

export async function trackingSelectionForPublication(db: D1Database, input: {
  businessId: string; pageId: string; eligibleProductIds: string[];
}): Promise<{ actions: TrackedAction[]; productIds: string[] }> {
  const row = await db.prepare(`SELECT b.plan_tier,s.selected_actions_json AS actions,s.selected_product_ids_json AS products
    FROM business_pages p JOIN businesses b ON b.id=p.business_id
    LEFT JOIN page_tracking_settings s ON s.page_id=p.id
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`)
    .bind(input.pageId, input.businessId).first<{ plan_tier: string | null; actions: string | null; products: string | null }>();
  if (!row) throw new DomainError("page_not_found", 404);
  const tierIndex = Number(row.plan_tier?.replace("T", "")) - 1;
  if (!Number.isInteger(tierIndex) || tierIndex < 0 || tierIndex > 3) throw new DomainError("plan_unconfigured", 409);
  const selectedActions = row.actions ? JSON.parse(row.actions) as TrackedAction[] : [];
  const eligible = new Set(input.eligibleProductIds);
  const selectedProducts = row.products ? (JSON.parse(row.products) as string[]).filter((id) => eligible.has(id)) : [];
  const actionCount = Math.min(selectedActions.length, caps[tierIndex]!);
  return { actions: selectedActions.slice(0, actionCount),
    productIds: selectedProducts.slice(0, Math.max(0, caps[tierIndex]! - actionCount)) };
}

export async function saveTrackingSettings(db: D1Database, input: {
  businessId: string; pageId: string; expectedRevision: number; actions: TrackedAction[];
  productIds: string[]; updatedAt: string;
}): Promise<{ revision: number; actions: TrackedAction[]; productIds: string[] }> {
  const row = await db.prepare(`SELECT b.plan_tier FROM business_pages p JOIN businesses b ON b.id=p.business_id
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(input.pageId, input.businessId)
    .first<{ plan_tier: string | null }>();
  if (!row) throw new DomainError("page_not_found", 404);
  const tierIndex = Number(row.plan_tier?.replace("T", "")) - 1;
  if (!Number.isInteger(tierIndex) || tierIndex < 0 || tierIndex > 3) throw new DomainError("plan_unconfigured", 409);
  const actions = [...new Set(input.actions)];
  const products = [...new Set(input.productIds)];
  if (actions.length !== input.actions.length || products.length !== input.productIds.length || actions.length + products.length > caps[tierIndex]!) {
    throw new DomainError("tracking_selection_limit", 400);
  }
  if (actions.some((action) => !["whatsapp", "phone", "directions", "reviews", "catalog"].includes(action))) {
    throw new DomainError("invalid_tracking_action", 400);
  }
  if (products.length) {
    const allowed = await db.prepare(`SELECT COUNT(*) AS count FROM catalog_products cp JOIN page_catalogs pc ON pc.page_id=cp.page_id
      WHERE cp.page_id=? AND cp.id IN (${products.map(() => "?").join(",")}) AND cp.visible=1 AND pc.page_id=?`)
      .bind(input.pageId, ...products, input.pageId).first<{ count: number }>();
    if (allowed?.count !== products.length) throw new DomainError("tracking_product_ineligible", 400);
  }
  const current = await db.prepare("SELECT revision FROM page_tracking_settings WHERE page_id=? AND EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=?)")
    .bind(input.pageId, input.pageId, input.businessId).first<{ revision: number }>();
  const actual = current?.revision ?? 0;
  if (actual !== input.expectedRevision) throw new DomainError("revision_conflict", 409);
  const next = actual + 1;
  const write = await db.prepare(`INSERT INTO page_tracking_settings (page_id,revision,selected_actions_json,selected_product_ids_json,updated_at)
    VALUES (?,?,?,?,?) ON CONFLICT(page_id) DO UPDATE SET revision=excluded.revision,
    selected_actions_json=excluded.selected_actions_json,selected_product_ids_json=excluded.selected_product_ids_json,updated_at=excluded.updated_at
    WHERE page_tracking_settings.revision=?`)
    .bind(input.pageId, next, JSON.stringify(actions), JSON.stringify(products), input.updatedAt, actual).run();
  if (!write.success || write.meta.changes !== 1) throw new DomainError("revision_conflict", 409);
  return { revision: next, actions, productIds: products };
}

export async function submitWifiLead(db: D1Database, input: {
  pageId: string; id: string; idempotencyKey: string; values: Record<string, string>; now: string;
}): Promise<{ id: string; created: boolean }> {
  if (!input.idempotencyKey.trim() || input.idempotencyKey.length > 200 || Object.keys(input.values).length > 20 ||
      new TextEncoder().encode(JSON.stringify(input.values)).byteLength > 8192) {
    throw new DomainError("invalid_lead", 400);
  }
  const form = await db.prepare(`SELECT f.id,f.retention_days,f.fields_json FROM wifi_forms f
    JOIN page_feature_assignments a ON a.page_id=f.page_id AND a.feature_id='wifi_leads' AND a.assigned=1
    JOIN business_pages p ON p.id=f.page_id JOIN businesses b ON b.id=p.business_id
    JOIN business_feature_entitlements e ON e.business_id=b.id AND e.feature_id='wifi_leads' AND e.enabled=1
    WHERE f.page_id=? AND f.enabled=1 AND p.deleted_at IS NULL AND p.availability_state='available' AND b.status='active'`)
    .bind(input.pageId).first<{ id: string; retention_days: number; fields_json: string }>();
  if (!form) throw new DomainError("wifi_leads_unavailable", 404);
  const fields = JSON.parse(form.fields_json) as Array<{ name: string; type: string; required: boolean }>;
  const names = new Set(fields.map((field) => field.name));
  if (Object.keys(input.values).some((key) => !names.has(key)) || fields.some((field) => field.required && !input.values[field.name]?.trim()) ||
    Object.values(input.values).some((value) => typeof value !== "string" || value.length > 500) ||
    fields.some((field) => {
      const value = input.values[field.name];
      if (value === undefined || value === "") return false;
      if (field.type === "email") return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
      if (field.type === "phone") return !/^\+?[0-9().\-\s]{7,30}$/.test(value);
      if (field.type === "number") return !Number.isFinite(Number(value)) || !value.trim();
      return false;
    })) throw new DomainError("invalid_lead_fields", 400);
  const existing = await db.prepare("SELECT id FROM wifi_leads WHERE form_id=? AND idempotency_key=?")
    .bind(form.id, input.idempotencyKey).first<{ id: string }>();
  if (existing) return { id: existing.id, created: false };
  const expires = new Date(new Date(input.now).getTime() + Math.min(7, form.retention_days) * 86400000).toISOString();
  try {
    const result = await db.prepare(`INSERT INTO wifi_leads (id,page_id,form_id,idempotency_key,values_json,created_at,expires_at)
      VALUES (?,?,?,?,?,?,?)`).bind(input.id, input.pageId, form.id, input.idempotencyKey, JSON.stringify(input.values), input.now, expires).run();
    if (result.success && result.meta.changes === 1) return { id: input.id, created: true };
  } catch {
    // Concurrent submissions race on the form-scoped unique idempotency key.
  }
  const raced = await db.prepare("SELECT id FROM wifi_leads WHERE form_id=? AND idempotency_key=?")
    .bind(form.id, input.idempotencyKey).first<{ id: string }>();
  if (raced) return { id: raced.id, created: false };
  throw new DomainError("lead_submit_failed", 500);
}

export async function expireWifiLeads(db: D1Database, now: string): Promise<number> {
  const result = await db.prepare("DELETE FROM wifi_leads WHERE expires_at <= ?").bind(now).run();
  if (!result.success) throw new DomainError("lead_expiry_failed", 500);
  return result.meta.changes;
}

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
