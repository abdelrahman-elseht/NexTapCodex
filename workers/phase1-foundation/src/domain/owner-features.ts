// Owns branch tracking and Wi-Fi lead invariants; excludes authentication, rendering, and GA4 credentials.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { getTrackingOptions, isTrackingActionId, trackingCap, type TrackingOptions } from "./profile-tracking";

export type TrackedAction = string;

export interface WifiFormField {
  name: string; type: "text" | "email" | "phone" | "number"; required: boolean; label: string;
}

export async function getOwnerWifiForm(db: D1Database, input: {
  identityId: string; issuer: string; subject: string; businessId: string; pageId: string;
}): Promise<{ entitled: true; id: string | null; revision: number; assigned: boolean; enabled: boolean; retentionDays: number; fields: WifiFormField[] }> {
  await assertOwnerWifiPage(db, input);
  const row = await db.prepare(`SELECT id,revision,enabled,retention_days AS retentionDays,fields_json AS fields
    FROM wifi_forms WHERE page_id=?`).bind(input.pageId)
    .first<{ id: string; revision: number; enabled: number; retentionDays: number; fields: string }>();
  const assignment = await db.prepare("SELECT assigned FROM page_feature_assignments WHERE page_id=? AND feature_id='wifi_leads'")
    .bind(input.pageId).first<{ assigned: number }>();
  return { entitled: true, id: row?.id ?? null, revision: row?.revision ?? 0,
    assigned: assignment?.assigned === 1, enabled: row?.enabled === 1, retentionDays: row?.retentionDays ?? 7,
    fields: row ? JSON.parse(row.fields) as WifiFormField[] : [] };
}

export async function saveOwnerWifiForm(db: D1Database, input: {
  identityId: string; issuer: string; subject: string; businessId: string; pageId: string; expectedRevision: number;
  enabled: boolean; retentionDays: number; fields: WifiFormField[];
}): Promise<{ id: string; revision: number; assigned: boolean; enabled: boolean; retentionDays: number; fields: WifiFormField[] }> {
  await assertOwnerWifiPage(db, input);
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0 || !Number.isInteger(input.retentionDays) ||
      input.retentionDays < 1 || input.retentionDays > 7 || input.fields.length > 20 ||
      new Set(input.fields.map((field) => field.name)).size !== input.fields.length ||
      input.fields.some((field) => !/^[a-z][a-z0-9_]{0,39}$/.test(field.name) ||
        !["text", "email", "phone", "number"].includes(field.type) || !field.label.trim() || field.label.length > 80)) {
    throw new DomainError("invalid_wifi_fields", 400);
  }
  const current = await db.prepare("SELECT id,revision FROM wifi_forms WHERE page_id=?")
    .bind(input.pageId).first<{ id: string; revision: number }>();
  if ((current?.revision ?? 0) !== input.expectedRevision) throw new DomainError("revision_conflict", 409);
  const now = new Date().toISOString();
  const id = current?.id ?? crypto.randomUUID();
  const next = input.expectedRevision + 1;
  // The owner's switch decides whether the page collects visitor details; the plan check below (wifi_leads entitlement) still applies.
  const assigned = input.enabled;
  const statements = [current
    ? db.prepare(`UPDATE wifi_forms SET revision=?,enabled=?,retention_days=?,fields_json=?,updated_at=?
        WHERE id=? AND page_id=? AND revision=? AND EXISTS (SELECT 1 FROM business_feature_entitlements
          WHERE business_id=? AND feature_id='wifi_leads' AND enabled=1)`)
      .bind(next,Number(input.enabled),input.retentionDays,JSON.stringify(input.fields),now,id,input.pageId,input.expectedRevision,input.businessId)
    : db.prepare(`INSERT INTO wifi_forms(id,page_id,revision,enabled,retention_days,fields_json,updated_at)
        SELECT ?,?,?, ?,?,?,? WHERE EXISTS (SELECT 1 FROM business_feature_entitlements
          WHERE business_id=? AND feature_id='wifi_leads' AND enabled=1)`)
      .bind(id,input.pageId,next,Number(input.enabled),input.retentionDays,JSON.stringify(input.fields),now,input.businessId),
  // wifi_forms is the source of truth for visitor fields; do not mirror them into profile-view.
  db.prepare(`INSERT INTO page_feature_assignments(page_id,feature_id,assigned,updated_at)
    SELECT ?,'wifi_leads',?,? WHERE EXISTS (SELECT 1 FROM wifi_forms WHERE page_id=? AND revision=?)
    ON CONFLICT(page_id,feature_id) DO UPDATE SET assigned=excluded.assigned,updated_at=excluded.updated_at`)
    .bind(input.pageId,Number(assigned),now,input.pageId,next),
  db.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    SELECT ?,?,'wifi_form.configure',?,'wifi_form',?,'succeeded',?,? WHERE EXISTS
    (SELECT 1 FROM wifi_forms WHERE page_id=? AND revision=?)`)
    .bind(crypto.randomUUID(),input.identityId,input.businessId,id,JSON.stringify({ enabled: input.enabled, assigned,
      retentionDays: input.retentionDays, fieldNames: input.fields.map((field) => field.name) }),now,input.pageId,next)];
  const writes = await db.batch(statements);
  if (writes.some((write) => !write.success) || writes[0]?.meta.changes !== 1 || writes[2]?.meta.changes !== 1) {
    throw new DomainError("wifi_form_update_failed", 409);
  }
  return { id, revision: next, assigned, enabled: input.enabled, retentionDays: input.retentionDays, fields: input.fields };
}

async function assertOwnerWifiPage(db: D1Database, input: {
  identityId: string; issuer: string; subject: string; businessId: string; pageId: string;
}): Promise<void> {
  const row = await db.prepare(`SELECT 1 AS allowed FROM owner_identities i
    JOIN owner_memberships m ON m.identity_id=i.id AND m.business_id=? AND m.membership_kind='owner' AND m.active=1
    JOIN owner_service_settings s ON s.business_id=m.business_id AND s.enabled=1
    JOIN business_pages p ON p.id=? AND p.business_id=m.business_id AND p.deleted_at IS NULL
    JOIN owner_page_assignment_state pa ON pa.page_id=p.id
    JOIN owner_page_module_assignments ma ON ma.page_id=p.id AND ma.module_id='wifi_leads' AND ma.assigned=1
    JOIN business_feature_entitlements e ON e.business_id=m.business_id AND e.feature_id='wifi_leads' AND e.enabled=1
    WHERE i.id=? AND i.issuer=? AND i.subject=? AND i.active=1`)
    .bind(input.businessId,input.pageId,input.identityId,input.issuer,input.subject).first<{ allowed: number }>();
  if (row?.allowed !== 1) throw new DomainError("forbidden",403);
}

export async function trackingSelectionForPublication(db: D1Database, input: {
  businessId: string; pageId: string; eligibleProductIds: string[];
}): Promise<{ actions: TrackedAction[]; productIds: string[] }> {
  const row = await db.prepare(`SELECT b.plan_tier,s.selected_actions_json AS actions,s.selected_product_ids_json AS products
    FROM business_pages p JOIN businesses b ON b.id=p.business_id
    LEFT JOIN page_tracking_settings s ON s.page_id=p.id
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`)
    .bind(input.pageId, input.businessId).first<{ plan_tier: string | null; actions: string | null; products: string | null }>();
  if (!row) throw new DomainError("page_not_found", 404);
  const cap = trackingCap(row.plan_tier);
  const selectedActions = row.actions ? JSON.parse(row.actions) as TrackedAction[] : [];
  const eligible = new Set(input.eligibleProductIds);
  const selectedProducts = row.products ? (JSON.parse(row.products) as string[]).filter((id) => eligible.has(id)) : [];
  const actionCount = Math.min(selectedActions.length, cap);
  return { actions: selectedActions.slice(0, actionCount),
    productIds: selectedProducts.slice(0, Math.max(0, cap - actionCount)) };
}

export async function ownerTrackingOptions(db: D1Database, input: { businessId: string; pageId: string }): Promise<TrackingOptions> {
  return getTrackingOptions(db, input);
}

export async function saveTrackingSettings(db: D1Database, input: {
  businessId: string; pageId: string; expectedRevision: number; actions: TrackedAction[];
  productIds: string[]; updatedAt: string;
}): Promise<{ revision: number; actions: TrackedAction[]; productIds: string[] }> {
  const row = await db.prepare(`SELECT b.plan_tier FROM business_pages p JOIN businesses b ON b.id=p.business_id
    WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL`).bind(input.pageId, input.businessId)
    .first<{ plan_tier: string | null }>();
  if (!row) throw new DomainError("page_not_found", 404);
  const cap = trackingCap(row.plan_tier);
  const actions = [...new Set(input.actions)];
  const products = [...new Set(input.productIds)];
  if (actions.length !== input.actions.length || products.length !== input.productIds.length || actions.length + products.length > cap) {
    throw new DomainError("tracking_selection_limit", 400);
  }
  if (actions.some((action) => !isTrackingActionId(action))) {
    throw new DomainError("invalid_tracking_action", 400);
  }
  const available = await getTrackingOptions(db, { businessId: input.businessId, pageId: input.pageId });
  const availableActions = new Set(available.groups.flatMap((group) => group.options.filter((option) => option.kind === "action").map(({ id }) => id)));
  if (actions.some((action) => !availableActions.has(action))) throw new DomainError("tracking_action_ineligible", 400);
  if (products.length) {
    const availableProducts = new Set(available.groups.find((group) => group.id === "products")?.options.map(({ id }) => id) ?? []);
    if (products.some((id) => !availableProducts.has(id))) throw new DomainError("tracking_product_ineligible", 400);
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
