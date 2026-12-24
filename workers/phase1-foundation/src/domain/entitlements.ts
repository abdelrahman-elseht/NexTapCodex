import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";

export type PlanTier = "T1" | "T2" | "T3" | "T4";

/**
 * What a tier gets (owner tier plan, Dec 14 2026). One list, read by the server, publication and the owner app.
 * T1 home page only; T2 menu, cart, offers, group orders and the waiter scan page (dine-in) with WhatsApp delivery and
 * pickup; T3 adds live orders to the cashier with the ring (on one cashier phone with one cashier PIN and one manager PIN,
 * owner 2026-12-16), the number of tables (owner 2026-12-24) and the analytics pack; T4 adds loyalty and the staff extras (more cashiers and waiters with PINs, waiter
 * table sections, ringing on several phones, late badge, order limits). The palette is not a
 * tier feature (owner decision 2026-12-15): the owner picks it once on any tier, then staff change it (domain/palettes.ts).
 */
export const planFeatures = ["catalog", "cart", "offers", "groupOrders", "waiterScan", "cashierRing", "analyticsPack",
  "loyalty", "staffExtras", "aiOnboarding"] as const;
export type PlanFeature = typeof planFeatures[number];

/** The lowest tier that includes each feature; every tier above it has it too. */
const featureFromTier: Record<PlanFeature, 1 | 2 | 3 | 4> = {
  catalog: 2, cart: 2, offers: 2, groupOrders: 2, waiterScan: 2,
  cashierRing: 3, analyticsPack: 3, aiOnboarding: 3,
  loyalty: 4, staffExtras: 4,
};

export interface PlanEntitlements {
  planTier: PlanTier;
  catalog: boolean;
  cart: boolean;
  maxPageImages: number | null;
  features: Readonly<Record<PlanFeature, boolean>>;
}

const imageLimits: Record<PlanTier, number | null> = { T1: 35, T2: 65, T3: 135, T4: null };

function buildPlan(planTier: PlanTier): PlanEntitlements {
  const tier = Number(planTier.slice(1));
  const features = Object.freeze(Object.fromEntries(planFeatures.map((feature) => [feature, tier >= featureFromTier[feature]])) as Record<PlanFeature, boolean>);
  return Object.freeze({ planTier, catalog: features.catalog, cart: features.cart,
    maxPageImages: imageLimits[planTier], features });
}

const plans: Record<PlanTier, PlanEntitlements> = { T1: buildPlan("T1"), T2: buildPlan("T2"), T3: buildPlan("T3"), T4: buildPlan("T4") };

/** The tier number (1 to 4) a feature first appears in, for the owner app's "needs tier N" locks. */
export function featureMinimumTier(feature: PlanFeature): number {
  return featureFromTier[feature];
}

/** The tiers that include a feature, for SQL filters such as the tap rollup's page list. */
export function tiersWithFeature(feature: PlanFeature): PlanTier[] {
  return (Object.keys(plans) as PlanTier[]).filter((tier) => plans[tier].features[feature]);
}

/** True when the tier includes the feature; an unknown or missing tier has nothing beyond the home page. */
export function tierHasFeature(planTier: string | null | undefined, feature: PlanFeature): boolean {
  return Boolean(planTier && Object.hasOwn(plans, planTier) && plans[planTier as PlanTier].features[feature]);
}

/** Server-side refusal: 403 `feature_not_entitled` with the feature and the tier it needs. */
export function requireFeature(planTier: string | null | undefined, feature: PlanFeature): void {
  if (!tierHasFeature(planTier, feature)) {
    throw new DomainError("feature_not_entitled", 403, "feature_not_entitled", { feature, requiredTier: featureFromTier[feature] });
  }
}

/** Reads the business's tier and refuses the feature when the tier lacks it. */
export async function requireBusinessFeature(db: D1Database, businessId: string, feature: PlanFeature): Promise<void> {
  const business = await db.prepare("SELECT plan_tier FROM businesses WHERE id = ? AND status = 'active'")
    .bind(businessId).first<{ plan_tier: string | null }>();
  if (!business) throw new DomainError("business_not_found", 404);
  requireFeature(business.plan_tier, feature);
}

/** Brand images that never count toward the page image limit (owner 2026-12-15: "No, leave them out"). The references stay,
 * so a logo or cover in use still can't be deleted; only the counts skip them. Same photo also used in a gallery still counts. */
export const UNCOUNTED_IMAGE_KEYS = ["section:profile-view:root.logo", "section:profile-view:root.cover", "section:profile-view:root.footerLogo"] as const;
/** SQL condition on page_media_references for rows that count toward the image limit. */
export const COUNTED_IMAGE_SQL = `reference_key NOT IN (${UNCOUNTED_IMAGE_KEYS.map((key) => `'${key}'`).join(",")})`;

/**
 * A save over the page's image limit: refused only when it adds to the page's counted photos. A page already over its
 * limit (after a move to a lower tier) can still save text, hours and swapped photos, but never gains one (job 7 item 3).
 * after: the page's counted photos once the save lands.
 */
export async function assertImageLimit(db: D1Database, pageId: string, after: number, limit: number | null): Promise<void> {
  if (limit === null || after <= limit) return;
  const now = await db.prepare(`SELECT COUNT(DISTINCT media_asset_id) AS count FROM page_media_references WHERE page_id = ? AND ${COUNTED_IMAGE_SQL}`)
    .bind(pageId).first<{ count: number }>();
  if (after > (now?.count ?? 0)) throw new DomainError("image_count_limit_exceeded", 409);
}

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

/** The plan and image use; imageUsage is the fullest page's distinct images, since the limit is per page (owner OK 2026-12-15). */
export async function getBusinessPlanUsage(db: D1Database, businessId: string) {
  const row = await db.prepare(`SELECT b.plan_tier AS planTier,b.revision,
      (SELECT COALESCE(MAX(page_usage.image_count),0) FROM (
        SELECT r.page_id,COUNT(DISTINCT r.media_asset_id) AS image_count FROM page_media_references r
        JOIN business_pages p ON p.id=r.page_id WHERE p.business_id=b.id AND r.${COUNTED_IMAGE_SQL} GROUP BY r.page_id
      ) page_usage) AS imageUsage
    FROM businesses b WHERE b.id=? AND b.status='active'`).bind(businessId)
    .first<{ planTier: string | null; revision: number; imageUsage: number }>();
  if (!row) throw new DomainError("business_not_found", 404);
  // An unconfigured or legacy tier is reported as null so staff can still read and assign it.
  const entitlements = row.planTier && Object.hasOwn(plans, row.planTier) ? plans[row.planTier as PlanTier] : null;
  return { tier: entitlements ? Number(entitlements.planTier.slice(1)) : null, planTier: entitlements?.planTier ?? null,
    revision: row.revision, entitlements, imageUsage: row.imageUsage, imageLimit: entitlements?.maxPageImages ?? null,
    featureTiers: featureFromTier };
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
