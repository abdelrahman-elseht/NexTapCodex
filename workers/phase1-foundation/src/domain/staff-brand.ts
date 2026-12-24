// Owns canonical staff-managed business brand settings and timezone validation.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { getProfilePalette } from "./palettes";
import { isDefaultQrStyle, storedQrStyle, type QrStyle } from "./qr-style";
import { storedSiteTemplateId } from "./site-template-choice";

export type BusinessBrandPaletteId = string;

export interface BusinessBrandSettings {
  businessId: string;
  revision: number;
  paletteId: BusinessBrandPaletteId;
  logoAssetId: string | null;
  coverAssetId: string | null;
  /** The profile QR look (domain/qr-style.ts); the default when none is stored. */
  qrStyle: QrStyle;
  updatedAt: string;
  /** When the owner made their one palette pick (domain/palettes.ts chooseOwnerPalette); null until then. */
  ownerPaletteChosenAt: string | null;
  /** The guest page template (domain/site-templates.ts); null is the classic page. A non-classic template's colours win over the palette. */
  siteTemplateId: string | null;
  /** When the owner made their one template pick (domain/site-template-choice.ts); null until then. Staff changes keep it. */
  ownerTemplateChosenAt: string | null;
}

interface BusinessBrandSettingsRow {
  business_id: string;
  revision: number;
  palette_id: string | null;
  logo_media_asset_id: string | null;
  cover_media_asset_id: string | null;
  qr_style_json: string | null;
  updated_at: string;
  owner_palette_chosen_at: string | null;
  site_template_id: string | null;
  owner_template_chosen_at: string | null;
}

export async function getBusinessBrandSettings(db: D1Database, businessId: string): Promise<BusinessBrandSettings> {
  assertBusinessId(businessId);
  await initBusinessBrandSettings(db, businessId);
  // the two reads wait for that write, not for each other; a missing business is still what is reported first
  const found = requireBusiness(db, businessId);
  const read = (async () => db.prepare(`SELECT business_id, revision, palette_id, logo_media_asset_id,
      cover_media_asset_id, qr_style_json, updated_at, owner_palette_chosen_at, site_template_id, owner_template_chosen_at
      FROM business_brand_settings WHERE business_id = ?`)
    .bind(businessId).first<BusinessBrandSettingsRow>())();
  await Promise.allSettled([found, read]);
  await found;
  const row = await read;
  if (!row) throw new DomainError("business_not_found", 404);
  const storedPaletteId = row.palette_id;
  const palette = storedPaletteId ? await getProfilePalette(db, storedPaletteId) : null;
  return mapSettings(row, palette ? storedPaletteId! : "default");
}

export async function updateBusinessBrandSettings(db: D1Database, input: {
  businessId: string;
  expectedRevision: number;
  paletteId: BusinessBrandPaletteId;
  logoAssetId: string | null;
  coverAssetId: string | null;
  /** Omitted keeps the stored template; null goes back to the classic page. Never touches owner_template_chosen_at. */
  siteTemplateId?: string | null | undefined;
  actorId: string;
}): Promise<BusinessBrandSettings> {
  assertBusinessId(input.businessId);
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 1) {
    throw new DomainError("invalid_revision", 400);
  }
  const palette = await getProfilePalette(db, input.paletteId);
  if (!palette || palette.status !== "active") throw new DomainError("invalid_brand_palette", 400);
  if (!input.actorId.trim()) throw new DomainError("invalid_actor", 400);
  validateAssetId(input.logoAssetId);
  validateAssetId(input.coverAssetId);
  const setTemplate = input.siteTemplateId !== undefined;
  const siteTemplateId = setTemplate ? storedSiteTemplateId(input.siteTemplateId ?? null) : null;

  await ensureBusinessBrandSettings(db, input.businessId);
  const nextRevision = input.expectedRevision + 1;
  const updatedAt = new Date().toISOString();
  const writes = await db.batch([
    db.prepare(`UPDATE business_brand_settings SET palette_id = ?, logo_media_asset_id = ?, cover_media_asset_id = ?,
        site_template_id = CASE WHEN ? = 1 THEN ? ELSE site_template_id END,
        revision = revision + 1, updated_at = ?
      WHERE business_id = ? AND revision = ?
        AND (? IS NULL OR EXISTS (SELECT 1 FROM media_assets WHERE id = ? AND business_id = ?
          AND privacy = 'private' AND media_role IN ('original','draft') AND deleted_at IS NULL))
        AND (? IS NULL OR EXISTS (SELECT 1 FROM media_assets WHERE id = ? AND business_id = ?
          AND privacy = 'private' AND media_role IN ('original','draft') AND deleted_at IS NULL))`)
      .bind(input.paletteId, input.logoAssetId, input.coverAssetId, setTemplate ? 1 : 0, siteTemplateId, updatedAt,
        input.businessId, input.expectedRevision,
        input.logoAssetId, input.logoAssetId, input.businessId,
        input.coverAssetId, input.coverAssetId, input.businessId),
    db.prepare(`INSERT INTO audit_events
      (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, ?, 'business.brand.update', ?, 'business_brand_settings', ?, 'succeeded', ?, ?
      WHERE changes() = 1`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.businessId,
        JSON.stringify({ revision: nextRevision, ...(setTemplate ? { siteTemplateId: siteTemplateId ?? "classic" } : {}) }), updatedAt),
  ]);
  if (writes.some((write) => !write.success)) throw new DomainError("brand_settings_write_failed", 503);
  if (writes[0]?.meta.changes !== 1) {
    const business = await db.prepare("SELECT 1 AS found FROM businesses WHERE id = ?").bind(input.businessId).first();
    if (!business) throw new DomainError("business_not_found", 404);
    const row = await db.prepare(`SELECT revision FROM business_brand_settings WHERE business_id = ?`)
      .bind(input.businessId).first<{ revision: number }>();
    if (row?.revision !== input.expectedRevision) throw new DomainError("revision_conflict", 409);
    throw new DomainError("brand_asset_not_found", 404);
  }
  if (writes[1]?.meta.changes !== 1) throw new DomainError("brand_audit_write_failed", 503);
  return getBusinessBrandSettings(db, input.businessId);
}

/** Saves the profile QR look (null or the default stores NULL), revision-fenced with the rest of the brand row, and audits it. */
export async function updateBusinessQrStyle(db: D1Database, input: {
  businessId: string;
  expectedRevision: number;
  qrStyle: QrStyle | null;
  actorId: string;
}): Promise<BusinessBrandSettings> {
  assertBusinessId(input.businessId);
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 1) throw new DomainError("invalid_revision", 400);
  if (!input.actorId.trim()) throw new DomainError("invalid_actor", 400);
  const json = input.qrStyle && !isDefaultQrStyle(input.qrStyle) ? JSON.stringify(input.qrStyle) : null;
  await ensureBusinessBrandSettings(db, input.businessId);
  const updatedAt = new Date().toISOString();
  const writes = await db.batch([
    db.prepare(`UPDATE business_brand_settings SET qr_style_json = ?, revision = revision + 1, updated_at = ?
      WHERE business_id = ? AND revision = ?`).bind(json, updatedAt, input.businessId, input.expectedRevision),
    db.prepare(`INSERT INTO audit_events
      (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, ?, 'business.qr_style.update', ?, 'business_brand_settings', ?, 'succeeded', ?, ?
      WHERE changes() = 1`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.businessId,
        JSON.stringify({ revision: input.expectedRevision + 1, default: json === null }), updatedAt),
  ]);
  if (writes.some((write) => !write.success)) throw new DomainError("brand_settings_write_failed", 503);
  if (writes[0]?.meta.changes !== 1) throw new DomainError("revision_conflict", 409);
  if (writes[1]?.meta.changes !== 1) throw new DomainError("brand_audit_write_failed", 503);
  return getBusinessBrandSettings(db, input.businessId);
}

export function isSupportedIanaTimezone(value: unknown): value is string {
  if (typeof value !== "string" || value.trim() !== value || value.length === 0 || value.length > 100) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function assertSupportedIanaTimezone(value: unknown): asserts value is string {
  if (!isSupportedIanaTimezone(value)) throw new DomainError("invalid_timezone", 400);
}

async function ensureBusinessBrandSettings(db: D1Database, businessId: string): Promise<void> {
  await initBusinessBrandSettings(db, businessId);
  await requireBusiness(db, businessId);
}

async function initBusinessBrandSettings(db: D1Database, businessId: string): Promise<void> {
  const initialized = await db.prepare(`INSERT OR IGNORE INTO business_brand_settings (business_id, updated_at)
    SELECT id, ? FROM businesses WHERE id = ?`)
    .bind(new Date().toISOString(), businessId).run();
  if (!initialized.success) throw new DomainError("brand_settings_init_failed", 503);
}

async function requireBusiness(db: D1Database, businessId: string): Promise<void> {
  const business = await db.prepare("SELECT 1 AS found FROM businesses WHERE id = ?").bind(businessId).first();
  if (!business) throw new DomainError("business_not_found", 404);
}

function assertBusinessId(value: string): void {
  if (!value.trim()) throw new DomainError("invalid_business", 400);
}

function validateAssetId(value: string | null): void {
  if (value !== null && (!value.trim() || value.length > 200)) throw new DomainError("invalid_brand_asset", 400);
}

function mapSettings(row: BusinessBrandSettingsRow, paletteId: string): BusinessBrandSettings {
  return {
    businessId: row.business_id,
    revision: row.revision,
    paletteId,
    logoAssetId: row.logo_media_asset_id,
    coverAssetId: row.cover_media_asset_id,
    qrStyle: storedQrStyle(row.qr_style_json),
    updatedAt: row.updated_at,
    ownerPaletteChosenAt: row.owner_palette_chosen_at ?? null,
    siteTemplateId: row.site_template_id ?? null,
    ownerTemplateChosenAt: row.owner_template_chosen_at ?? null,
  };
}
