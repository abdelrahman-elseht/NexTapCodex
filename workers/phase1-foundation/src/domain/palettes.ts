// Owns staff-managed color palettes and owner selection; palettes are business-scoped via brand settings.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { palettePasses, readablePalette } from "./palette-colors";

export interface ProfilePalette {
  id: string; nameEn: string; nameAr: string; primaryColor: string; secondaryColor: string;
  status: "active" | "archived"; revision: number; createdAt: string; createdBy: string; updatedAt: string; updatedBy: string;
}
interface PaletteRow {
  id: string; name_en: string; name_ar: string; primary_color: string; secondary_color: string; status: "active" | "archived";
  revision: number; created_at: string; created_by: string; updated_at: string; updated_by: string;
}
const paletteColumns = `id,name_en,name_ar,primary_color,secondary_color,status,revision,created_at,created_by,updated_at,updated_by`;

export async function listProfilePalettes(db: D1Database, activeOnly = false): Promise<ProfilePalette[]> {
  const rows = await db.prepare(`SELECT ${paletteColumns} FROM profile_palettes ${activeOnly ? "WHERE status='active'" : ""} ORDER BY name_en,id`).all<PaletteRow>();
  return (rows.results ?? []).map(mapPalette);
}

export async function getProfilePalette(db: D1Database, id: string): Promise<ProfilePalette | null> {
  const row = await db.prepare(`SELECT ${paletteColumns} FROM profile_palettes WHERE id=?`).bind(id).first<PaletteRow>();
  return row ? mapPalette(row) : null;
}

export async function resolvePaletteColors(db: D1Database, id: string | null | undefined): Promise<{ id: string; primary: string; secondary: string }> {
  const palette = id ? await getProfilePalette(db, id) : null;
  const fallback = palette ?? await getProfilePalette(db, "default");
  if (!fallback) throw new DomainError("default_palette_missing", 500);
  return { id: fallback.id, primary: fallback.primaryColor, secondary: fallback.secondaryColor };
}

export async function createProfilePalette(db: D1Database, input: {
  nameEn: string; nameAr: string; primaryColor: string; secondaryColor: string; actorId: string;
}): Promise<ProfilePalette> {
  validatePaletteInput(input);
  const now = new Date().toISOString();
  const id = `palette_${crypto.randomUUID().replaceAll("-", "")}`;
  const writes = await db.batch([
    db.prepare(`INSERT INTO profile_palettes (id,name_en,name_ar,primary_color,secondary_color,status,revision,created_at,created_by,updated_at,updated_by)
      VALUES (?,?,?,?,?,'active',1,?,?,?,?)`)
      .bind(id, input.nameEn.trim(), input.nameAr.trim(), input.primaryColor.toUpperCase(), input.secondaryColor.toUpperCase(),
        now, input.actorId, now, input.actorId),
    db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'staff.palette.create',NULL,'profile_palette',?,'succeeded',?,? WHERE changes()=1`)
      .bind(crypto.randomUUID(), input.actorId, id, JSON.stringify({ revision: 1 }), now),
  ]);
  if (writes.some((write) => !write.success) || writes.some((write) => write.meta.changes !== 1)) {
    throw new DomainError("palette_write_failed", 503);
  }
  return (await getProfilePalette(db, id))!;
}

export async function cloneProfilePalette(db: D1Database, input: {
  sourceId: string; nameEn: string; nameAr: string; actorId: string;
}): Promise<ProfilePalette> {
  const source = await getProfilePalette(db, input.sourceId);
  if (!source || source.status !== "active") throw new DomainError("palette_not_found", 404);
  // a seeded palette from before the contrast check is copied as its readable version, so the copy can be saved
  const readable = readablePalette(source.primaryColor, source.secondaryColor);
  return createProfilePalette(db, { nameEn: input.nameEn, nameAr: input.nameAr,
    primaryColor: readable.primary, secondaryColor: readable.accent, actorId: input.actorId });
}

export async function updateProfilePalette(db: D1Database, input: {
  id: string; expectedRevision: number; nameEn: string; nameAr: string; primaryColor: string; secondaryColor: string; actorId: string;
}): Promise<ProfilePalette> {
  validatePaletteInput(input);
  validateRevision(input.expectedRevision);
  const now = new Date().toISOString();
  const writes = await db.batch([
    db.prepare(`UPDATE profile_palettes SET name_en=?,name_ar=?,primary_color=?,secondary_color=?,revision=revision+1,updated_at=?,updated_by=?
      WHERE id=? AND status='active' AND revision=?`)
      .bind(input.nameEn.trim(), input.nameAr.trim(), input.primaryColor.toUpperCase(), input.secondaryColor.toUpperCase(), now,
        input.actorId, input.id, input.expectedRevision),
    db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'staff.palette.update',NULL,'profile_palette',?,'succeeded',?,? WHERE changes()=1`)
      .bind(crypto.randomUUID(), input.actorId, input.id, JSON.stringify({ revision: input.expectedRevision + 1 }), now),
  ]);
  assertMutation(writes);
  return (await getProfilePalette(db, input.id))!;
}

export async function archiveProfilePalette(db: D1Database, input: {
  id: string; expectedRevision: number; actorId: string;
}): Promise<ProfilePalette> {
  validateRevision(input.expectedRevision);
  if (input.id === "default") throw new DomainError("default_palette_cannot_be_archived", 409);
  const now = new Date().toISOString();
  const writes = await db.batch([
    db.prepare(`UPDATE profile_palettes SET status='archived',revision=revision+1,updated_at=?,updated_by=?
      WHERE id=? AND status='active' AND revision=?`).bind(now, input.actorId, input.id, input.expectedRevision),
    db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'staff.palette.archive',NULL,'profile_palette',?,'succeeded',?,? WHERE changes()=1`)
      .bind(crypto.randomUUID(), input.actorId, input.id, JSON.stringify({ revision: input.expectedRevision + 1 }), now),
  ]);
  assertMutation(writes);
  return (await getProfilePalette(db, input.id))!;
}

/**
 * The owner's one palette pick, made while first building the page (owner decision 2026-12-15). It works on every tier,
 * once: a second pick is refused with palette_already_chosen, and from then on only staff change the palette (staff brand
 * editor, domain/staff-brand.ts), which leaves owner_palette_chosen_at as it is.
 */
export async function chooseOwnerPalette(db: D1Database, input: {
  businessId: string; expectedRevision: number; paletteId: string; actorId: string;
}): Promise<{ businessId: string; revision: number; paletteId: string; updatedAt: string; ownerPaletteChosenAt: string }> {
  validateRevision(input.expectedRevision);
  if (!input.actorId.trim()) throw new DomainError("invalid_actor", 400);
  const palette = await getProfilePalette(db, input.paletteId);
  if (!palette || palette.status !== "active") throw new DomainError("palette_not_available", 409);
  const now = new Date().toISOString();
  const writes = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO business_brand_settings (business_id,palette_id,updated_at)
      SELECT id,'default',? FROM businesses WHERE id=?`).bind(now, input.businessId),
    db.prepare(`UPDATE business_brand_settings SET palette_id=?,owner_palette_chosen_at=?,revision=revision+1,updated_at=?
      WHERE business_id=? AND revision=? AND owner_palette_chosen_at IS NULL`)
      .bind(input.paletteId, now, now, input.businessId, input.expectedRevision),
    db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'business.palette.owner_choose',?,'business_brand_settings',?,'succeeded',?,? WHERE changes()=1`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.businessId,
        JSON.stringify({ paletteId: input.paletteId, revision: input.expectedRevision + 1 }), now),
  ]);
  if (writes.some((write) => !write.success)) throw new DomainError("palette_assignment_failed", 503);
  if (writes[1]?.meta.changes !== 1) {
    const row = await db.prepare("SELECT revision,owner_palette_chosen_at FROM business_brand_settings WHERE business_id=?")
      .bind(input.businessId).first<{ revision: number; owner_palette_chosen_at: string | null }>();
    if (!row) throw new DomainError("business_not_found", 404);
    if (row.owner_palette_chosen_at) throw new DomainError("palette_already_chosen", 409);
    throw new DomainError("revision_conflict", 409);
  }
  if (writes[2]?.meta.changes !== 1) throw new DomainError("palette_audit_failed", 503);
  return { businessId: input.businessId, revision: input.expectedRevision + 1, paletteId: input.paletteId, updatedAt: now,
    ownerPaletteChosenAt: now };
}

function validatePaletteInput(input: { nameEn: string; nameAr: string; primaryColor: string; secondaryColor: string; actorId: string }): void {
  if (!input.nameEn.trim() || input.nameEn.trim().length > 100 || !input.nameAr.trim() || input.nameAr.trim().length > 100) {
    throw new DomainError("invalid_palette_name", 400);
  }
  if (!/^#[0-9A-Fa-f]{6}$/.test(input.primaryColor) || !/^#[0-9A-Fa-f]{6}$/.test(input.secondaryColor)) {
    throw new DomainError("invalid_palette_color", 400);
  }
  // Every text and background pair the guest, waiter and free-item pages draw from a palette must read (WCAG AA); the
  // staff creator offers the nearest colours that do (domain/palette-colors.ts), so only a hand-made request lands here.
  if (!palettePasses(input.primaryColor, input.secondaryColor)) throw new DomainError("palette_contrast_failed", 400);
  if (!input.actorId.trim()) throw new DomainError("invalid_actor", 400);
}

function validateRevision(revision: number): void {
  if (!Number.isInteger(revision) || revision < 1) throw new DomainError("invalid_revision", 400);
}

function assertMutation(writes: Array<{ success: boolean; meta: { changes: number } }>): void {
  if (writes.some((write) => !write.success)) throw new DomainError("palette_write_failed", 503);
  if (writes[0]?.meta.changes !== 1) throw new DomainError("revision_conflict", 409);
  if (writes[1]?.meta.changes !== 1) throw new DomainError("palette_audit_failed", 503);
}

function mapPalette(row: PaletteRow): ProfilePalette {
  return { id: row.id, nameEn: row.name_en, nameAr: row.name_ar, primaryColor: row.primary_color,
    secondaryColor: row.secondary_color, status: row.status, revision: row.revision, createdAt: row.created_at,
    createdBy: row.created_by, updatedAt: row.updated_at, updatedBy: row.updated_by };
}
