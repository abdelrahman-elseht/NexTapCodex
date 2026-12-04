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
