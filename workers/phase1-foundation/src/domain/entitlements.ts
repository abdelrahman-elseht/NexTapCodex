import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";

export type PlanTier = "T1" | "T2" | "T3" | "T4";

export interface PlanEntitlements {
  planTier: PlanTier;
  catalog: boolean;
  cart: boolean;
  canChoosePalette: boolean;
  maxPageImages: number | null;
}

const plans: Record<PlanTier, PlanEntitlements> = {
  T1: { planTier: "T1", catalog: false, cart: false, canChoosePalette: false, maxPageImages: 35 },
  T2: { planTier: "T2", catalog: true, cart: true, canChoosePalette: false, maxPageImages: 85 },
  T3: { planTier: "T3", catalog: true, cart: true, canChoosePalette: true, maxPageImages: 135 },
  T4: { planTier: "T4", catalog: true, cart: true, canChoosePalette: true, maxPageImages: null },
};

export function getEntitlements(planTier: string | null | undefined): PlanEntitlements {
  if (!planTier || !Object.hasOwn(plans, planTier)) throw new DomainError("image_plan_unconfigured", 409);
  return plans[planTier as PlanTier];
}

export async function getBusinessEntitlements(db: D1Database, businessId: string): Promise<PlanEntitlements> {
  const business = await db.prepare("SELECT plan_tier FROM businesses WHERE id = ? AND status = 'active'")
    .bind(businessId).first<{ plan_tier: string | null }>();
  if (!business) throw new DomainError("business_not_found", 404);
  return getEntitlements(business.plan_tier);
}

export async function getBusinessPlanUsage(db: D1Database, businessId: string) {
  const row = await db.prepare(`SELECT b.plan_tier AS planTier,b.revision,
      (SELECT COALESCE(SUM(page_usage.image_count),0) FROM (
        SELECT r.page_id,COUNT(DISTINCT r.media_asset_id) AS image_count FROM page_media_references r
        JOIN business_pages p ON p.id=r.page_id WHERE p.business_id=b.id GROUP BY r.page_id
      ) page_usage) AS imageUsage
    FROM businesses b WHERE b.id=? AND b.status='active'`).bind(businessId)
    .first<{ planTier: string | null; revision: number; imageUsage: number }>();
  if (!row) throw new DomainError("business_not_found", 404);
  // An unconfigured or legacy tier is reported as null so staff can still read and assign it.
  const entitlements = row.planTier && Object.hasOwn(plans, row.planTier) ? plans[row.planTier as PlanTier] : null;
  return { tier: entitlements ? Number(entitlements.planTier.slice(1)) : null, planTier: entitlements?.planTier ?? null,
    revision: row.revision, entitlements, imageUsage: row.imageUsage, imageLimit: entitlements?.maxPageImages ?? null };
}

export async function changeBusinessPlanTier(db: D1Database, input: {
  businessId: string; actorId: string; tier: number; reason: string; expectedRevision: number;
}) {
  if (!Number.isInteger(input.tier) || input.tier < 1 || input.tier > 4) throw new DomainError("invalid_plan_tier", 400);
  const reason = input.reason.trim();
  if (!reason || reason.length > 500) throw new DomainError("invalid_reason", 400);
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0) throw new DomainError("invalid_revision", 400);
  const planTier = `T${input.tier}` as PlanTier;
  const updatedAt = new Date().toISOString();
  const revision = input.expectedRevision + 1;
  const writes = await db.batch([
    db.prepare(`UPDATE businesses SET plan_tier=?,revision=revision+1,updated_at=?
      WHERE id=? AND status='active' AND revision=?`)
      .bind(planTier, updatedAt, input.businessId, input.expectedRevision),
    db.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'business.plan_tier.change',?,'business',?,'succeeded',?,? WHERE changes()=1`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.businessId,
        JSON.stringify({ tier: input.tier, reason, revision }), updatedAt),
  ]);
  if (writes.some((write) => !write.success)) throw new DomainError("plan_tier_update_failed", 503);
  if (writes[0]?.meta.changes !== 1) {
    const exists = await db.prepare("SELECT revision FROM businesses WHERE id=? AND status='active'")
      .bind(input.businessId).first<{ revision: number }>();
    if (!exists) throw new DomainError("business_not_found", 404);
    throw new DomainError("revision_conflict", 409);
  }
  if (writes[1]?.meta.changes !== 1) throw new DomainError("plan_tier_audit_failed", 503);
  return getBusinessPlanUsage(db, input.businessId);
}
