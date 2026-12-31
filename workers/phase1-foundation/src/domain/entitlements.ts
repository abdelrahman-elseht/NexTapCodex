import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";

export type PlanTier = "T1" | "T2" | "T3";

/**
 * What a plan gets (owner, 2026-12-30): three tiers, and Pro as its own switch beside them, never six tiers. One list, read
 * by the server, publication and the owner app. T1 home page only; T2 menu, cart, offers, group orders, the waiter scan page
 * and live orders to the cashier with the ring and the number of tables, on one cashier phone with one cashier PIN and one
 * manager PIN (owner 2026-12-16); T3 adds loyalty, the staff extras (more cashiers and waiters with PINs, waiter table
 * sections, ringing on several phones, late badge, order limits), regular customers and menu times. The palette is not a tier feature
 * (owner decision 2026-12-15): the owner picks it once on any tier, then staff change it (domain/palettes.ts).
 */
export const planFeatures = ["catalog", "cart", "offers", "groupOrders", "waiterScan", "cashierRing",
  "loyalty", "staffExtras", "regulars", "menuTimes"] as const;
export type PlanFeature = typeof planFeatures[number];

/** What only Pro has: button presses and busy hours, the AI setup assistant, all sales and orders with comparisons, advice
 * that names past guests, the Telegram bot, and changing menu times (domain/menu-times.ts; the times themselves come with tier 3). A type of its own, so the type check refuses one where Pro is not asked. */
export const proFeatures = ["analyticsPack", "aiOnboarding", "fullSales", "guestAdvice", "telegramBot", "menuTimesEdit"] as const;
export type ProFeature = typeof proFeatures[number];

/** The lowest tier that includes each feature; every tier above it has it too. */
const featureFromTier: Record<PlanFeature, 1 | 2 | 3> = {
  catalog: 2, cart: 2, offers: 2, groupOrders: 2, waiterScan: 2, cashierRing: 2,
  loyalty: 3, staffExtras: 3, regulars: 3, menuTimes: 3,
};

/** The lowest tier whose Pro includes each Pro feature. */
const proFeatureFromTier: Record<ProFeature, 1 | 2 | 3> = {
  analyticsPack: 1, aiOnboarding: 1, fullSales: 2, guestAdvice: 3, telegramBot: 3, menuTimesEdit: 3,
};

/** The tier's part of a plan; Pro is never in here. A null limit is none of the plan's own: the technical limits still hold. */
export interface PlanEntitlements {
  planTier: PlanTier;
  catalog: boolean;
  cart: boolean;
  maxPageImages: number | null;
  maxItems: number;
  /** Choices on one item: a group counts as one, however many answers it has. */
  maxItemChoices: number | null;
  maxChoiceAnswers: number | null;
  features: Readonly<Record<PlanFeature, boolean>>;
}

const limits: Record<PlanTier, Pick<PlanEntitlements, "maxPageImages" | "maxItems" | "maxItemChoices" | "maxChoiceAnswers">> = {
  T1: { maxPageImages: 35, maxItems: 0, maxItemChoices: 0, maxChoiceAnswers: 0 },
  T2: { maxPageImages: 120, maxItems: 60, maxItemChoices: 3, maxChoiceAnswers: 20 },
  T3: { maxPageImages: null, maxItems: 300, maxItemChoices: null, maxChoiceAnswers: null },
};

const tierNumber = (planTier: PlanTier): number => Number(planTier.slice(1));

function buildPlan(planTier: PlanTier): PlanEntitlements {
  const tier = tierNumber(planTier);
  const features = Object.freeze(Object.fromEntries(planFeatures.map((feature) => [feature, tier >= featureFromTier[feature]])) as Record<PlanFeature, boolean>);
  return Object.freeze({ planTier, catalog: features.catalog, cart: features.cart, ...limits[planTier], features });
}

const plans: Record<PlanTier, PlanEntitlements> = { T1: buildPlan("T1"), T2: buildPlan("T2"), T3: buildPlan("T3") };

/** The tier number (1 to 3) a feature first appears in, for the owner app's "needs tier N" locks. */
export function featureMinimumTier(feature: PlanFeature): number {
  return featureFromTier[feature];
}

/** True when the tier includes the feature; an unknown or missing tier has nothing beyond the home page. */
export function tierHasFeature(planTier: string | null | undefined, feature: PlanFeature): boolean {
  return Boolean(planTier && Object.hasOwn(plans, planTier) && plans[planTier as PlanTier].features[feature]);
}

/** What a plan is missing for a Pro feature: the tier it needs, and `requiredPro` when Pro is off. */
export interface ProFeatureNeed { requiredTier: number; requiredPro?: true }

/** Null when the plan has the Pro feature, otherwise what it needs. `pro` is `businesses.plan_pro` (0 or 1) or a boolean, and
 * always asked for: read it in the same query as the tier. An unknown or missing tier has no Pro feature. */
export function proFeatureNeed(planTier: string | null | undefined, pro: boolean | number, feature: ProFeature): ProFeatureNeed | null {
  const requiredTier = proFeatureFromTier[feature];
  const hasTier = Boolean(planTier && Object.hasOwn(plans, planTier) && tierNumber(planTier as PlanTier) >= requiredTier);
  const hasPro = pro === true || pro === 1;
  return hasTier && hasPro ? null : { requiredTier, ...(hasPro ? {} : { requiredPro: true as const }) };
}

/** True when the plan has the Pro feature: Pro is on and the tier is high enough. */
export function planHasProFeature(planTier: string | null | undefined, pro: boolean | number, feature: ProFeature): boolean {
  return proFeatureNeed(planTier, pro, feature) === null;
}

/** Server-side refusal: 403 `feature_not_entitled` with the feature and the tier it needs. */
export function requireFeature(planTier: string | null | undefined, feature: PlanFeature): void {
  if (!tierHasFeature(planTier, feature)) {
    throw new DomainError("feature_not_entitled", 403, "feature_not_entitled", { feature, requiredTier: featureFromTier[feature] });
  }
}

/** The same refusal for a Pro feature, with `requiredPro: true` when Pro is what is missing. */
export function requireProFeature(planTier: string | null | undefined, pro: boolean | number, feature: ProFeature): void {
  const need = proFeatureNeed(planTier, pro, feature);
  if (need) throw new DomainError("feature_not_entitled", 403, "feature_not_entitled", { feature, ...need });
}

/** Reads the business's tier and refuses the feature when the tier lacks it. */
export async function requireBusinessFeature(db: D1Database, businessId: string, feature: PlanFeature): Promise<void> {
  const business = await db.prepare("SELECT plan_tier FROM businesses WHERE id = ? AND status = 'active'")
    .bind(businessId).first<{ plan_tier: string | null }>();
  if (!business) throw new DomainError("business_not_found", 404);
  requireFeature(business.plan_tier, feature);
}

/** Reads the business's tier and Pro, and refuses the Pro feature when the plan lacks it. */
export async function requireBusinessProFeature(db: D1Database, businessId: string, feature: ProFeature): Promise<void> {
  const business = await db.prepare("SELECT plan_tier,plan_pro FROM businesses WHERE id = ? AND status = 'active'")
    .bind(businessId).first<{ plan_tier: string | null; plan_pro: number }>();
  if (!business) throw new DomainError("business_not_found", 404);
  requireProFeature(business.plan_tier, business.plan_pro, feature);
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

/** The plan, its limits and image use, and which features need Pro; imageUsage is the fullest page's distinct images, since the limit is per page (owner OK 2026-12-15). */
export async function getBusinessPlanUsage(db: D1Database, businessId: string) {
  const row = await db.prepare(`SELECT b.plan_tier AS planTier,b.plan_pro AS pro,b.revision,
      (SELECT COALESCE(MAX(page_usage.image_count),0) FROM (
        SELECT r.page_id,COUNT(DISTINCT r.media_asset_id) AS image_count FROM page_media_references r
        JOIN business_pages p ON p.id=r.page_id WHERE p.business_id=b.id AND r.${COUNTED_IMAGE_SQL} GROUP BY r.page_id
      ) page_usage) AS imageUsage
    FROM businesses b WHERE b.id=? AND b.status='active'`).bind(businessId)
    .first<{ planTier: string | null; pro: number; revision: number; imageUsage: number }>();
  if (!row) throw new DomainError("business_not_found", 404);
  // An unconfigured or legacy tier is reported as null so staff can still read and assign it.
  const entitlements = row.planTier && Object.hasOwn(plans, row.planTier) ? plans[row.planTier as PlanTier] : null;
  return { tier: entitlements ? tierNumber(entitlements.planTier) : null, planTier: entitlements?.planTier ?? null, pro: row.pro === 1,
    revision: row.revision, entitlements, imageUsage: row.imageUsage, imageLimit: entitlements?.maxPageImages ?? null,
    itemLimit: entitlements?.maxItems ?? null, choiceLimit: entitlements?.maxItemChoices ?? null, answerLimit: entitlements?.maxChoiceAnswers ?? null,
    featureTiers: featureFromTier, proFeatureTiers: proFeatureFromTier,
    proFeatures: Object.fromEntries(proFeatures.map((feature) => [feature, planHasProFeature(row.planTier, row.pro, feature)])) as Record<ProFeature, boolean> };
}

/** Changes the tier and Pro together: one revision, one audit row. Without `pro` the business keeps the one it has. */
export async function changeBusinessPlanTier(db: D1Database, input: {
  businessId: string; actorId: string; tier: number; pro?: boolean | undefined; reason: string; expectedRevision: number;
}) {
  if (!Number.isInteger(input.tier) || input.tier < 1 || input.tier > 3) throw new DomainError("invalid_plan_tier", 400);
  const reason = input.reason.trim();
  if (!reason || reason.length > 500) throw new DomainError("invalid_reason", 400);
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0) throw new DomainError("invalid_revision", 400);
  const planTier = `T${input.tier}` as PlanTier;
  const updatedAt = new Date().toISOString();
  const revision = input.expectedRevision + 1;
  const writes = await db.batch([
    db.prepare(`UPDATE businesses SET plan_tier=?,plan_pro=COALESCE(?,plan_pro),revision=revision+1,updated_at=?
      WHERE id=? AND status='active' AND revision=?`)
      .bind(planTier, input.pro === undefined ? null : Number(input.pro), updatedAt, input.businessId, input.expectedRevision),
    db.prepare(`INSERT INTO audit_events(id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'business.plan_tier.change',?,'business',?,'succeeded',?,? WHERE changes()=1`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.businessId,
        JSON.stringify({ tier: input.tier, ...(input.pro === undefined ? {} : { pro: input.pro }), reason, revision }), updatedAt),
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
