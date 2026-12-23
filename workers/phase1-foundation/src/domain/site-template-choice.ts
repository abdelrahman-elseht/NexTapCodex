// Owns which guest page template a business uses: id validation against the catalog and the owner's one-time pick.
// The catalog is domain/site-templates.ts; the staff change goes through domain/staff-brand.ts (updateBusinessBrandSettings);
// the renderer is profile-ui/site/site-template.ts. Mirrors the owner palette pick in domain/palettes.ts (chooseOwnerPalette).
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { siteTemplates } from "./site-templates";

/**
 * The stored form of a template id: null for the classic page (also for "classic"), the id for any other catalog
 * template. An id outside the catalog is refused with invalid_site_template (400).
 */
export function storedSiteTemplateId(value: string | null): string | null {
  if (value === null || value === "classic") return null;
  if (!siteTemplates.some((template) => template.id === value)) throw new DomainError("invalid_site_template", 400);
  return value;
}

/**
 * The owner's one template pick, separate from the palette pick: an owner who already used their palette pick still gets
 * one template pick. A second pick is refused with template_already_chosen; from then on only staff change the template,
 * which leaves owner_template_chosen_at as it is.
 */
export async function chooseOwnerSiteTemplate(db: D1Database, input: {
  businessId: string; expectedRevision: number; siteTemplateId: string; actorId: string;
}): Promise<{ businessId: string; revision: number; siteTemplateId: string | null; updatedAt: string; ownerTemplateChosenAt: string }> {
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 1) throw new DomainError("invalid_revision", 400);
  if (!input.actorId.trim()) throw new DomainError("invalid_actor", 400);
  const siteTemplateId = storedSiteTemplateId(input.siteTemplateId);
  const now = new Date().toISOString();
  const writes = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO business_brand_settings (business_id,palette_id,updated_at)
      SELECT id,'default',? FROM businesses WHERE id=?`).bind(now, input.businessId),
    db.prepare(`UPDATE business_brand_settings SET site_template_id=?,owner_template_chosen_at=?,revision=revision+1,updated_at=?
      WHERE business_id=? AND revision=? AND owner_template_chosen_at IS NULL`)
      .bind(siteTemplateId, now, now, input.businessId, input.expectedRevision),
    db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'business.site_template.owner_choose',?,'business_brand_settings',?,'succeeded',?,? WHERE changes()=1`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.businessId,
        JSON.stringify({ siteTemplateId: siteTemplateId ?? "classic", revision: input.expectedRevision + 1 }), now),
  ]);
  if (writes.some((write) => !write.success)) throw new DomainError("site_template_write_failed", 503);
  if (writes[1]?.meta.changes !== 1) {
    const row = await db.prepare("SELECT revision,owner_template_chosen_at FROM business_brand_settings WHERE business_id=?")
      .bind(input.businessId).first<{ revision: number; owner_template_chosen_at: string | null }>();
    if (!row) throw new DomainError("business_not_found", 404);
    if (row.owner_template_chosen_at) throw new DomainError("template_already_chosen", 409);
    throw new DomainError("revision_conflict", 409);
  }
  if (writes[2]?.meta.changes !== 1) throw new DomainError("site_template_audit_failed", 503);
  return { businessId: input.businessId, revision: input.expectedRevision + 1, siteTemplateId, updatedAt: now,
    ownerTemplateChosenAt: now };
}
