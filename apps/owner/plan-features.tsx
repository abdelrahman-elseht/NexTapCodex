// Owns which plan features a business has (and its photo limit), read once per business from /plan-usage, and the note a screen shows in place of a locked feature.
import { useEffect, useState, type ReactNode } from "react";
import { ownerBusinessPath, ownerRequest } from "@/apps/owner/api";
import { PageHeader } from "@/apps/owner/ui";

/** Features the Worker gates by tier (workers/phase1-foundation/src/domain/entitlements.ts). */
export type PlanFeature = "catalog" | "cart" | "offers" | "groupOrders" | "waiterScan" | "cashierRing" | "analyticsPack" | "loyalty" | "staffExtras" | "aiOnboarding";

export interface PlanFeatureState {
  tier: number | null;
  features: Partial<Record<PlanFeature, boolean>>;
  featureTiers: Partial<Record<PlanFeature, number>>;
  /** Photos one page may hold; absent: no limit, or none known. */
  imageLimit?: number;
}

/** The tier each feature starts at, used when the Worker's answer does not list it. Matches the Worker's featureFromTier. */
export const defaultFeatureTiers: Record<PlanFeature, number> = {
  catalog: 2, cart: 2, offers: 2, groupOrders: 2, waiterScan: 2, cashierRing: 3, analyticsPack: 3, loyalty: 4, staffExtras: 4, aiOnboarding: 3,
};

/** The tier a locked feature needs, or null when the plan includes it (or the plan could not be read: the Worker still refuses). */
export function lockedTier(plan: PlanFeatureState | null | undefined, feature: PlanFeature): number | null {
  if (!plan || (plan.tier !== null && plan.features[feature] !== false)) return null;
  return plan.featureTiers[feature] ?? defaultFeatureTiers[feature];
}

const reads = new Map<string, Promise<PlanFeatureState | null>>();

/** Reads the plan once per business per app load; a failed read gives null, so nothing shows as locked by mistake. */
export function readPlanFeatures(businessId: string): Promise<PlanFeatureState | null> {
  let read = reads.get(businessId);
  if (!read) {
    read = ownerRequest<{ tier: number | null; entitlements: { features?: PlanFeatureState["features"] } | null; featureTiers?: PlanFeatureState["featureTiers"]; imageLimit?: number | null }>(ownerBusinessPath(businessId, "/plan-usage"))
      .then((plan) => ({ tier: plan.tier, features: plan.entitlements?.features ?? {}, featureTiers: plan.featureTiers ?? {}, ...(plan.imageLimit ? { imageLimit: plan.imageLimit } : {}) }))
      .catch(() => { reads.delete(businessId); return null; });
    reads.set(businessId, read);
  }
  return read;
}

/** Forgets the saved plan, for tests and after NexTap changes the tier. */
export function forgetPlanFeatures(): void { reads.clear(); }

/** The business's plan features: undefined while loading, null when the read failed. */
export function usePlanFeatures(businessId: string): PlanFeatureState | null | undefined {
  const [plan, setPlan] = useState<{ businessId: string; plan: PlanFeatureState | null } | null>(null);
  useEffect(() => {
    let active = true;
    void readPlanFeatures(businessId).then((read) => { if (active) setPlan({ businessId, plan: read }); });
    return () => { active = false; };
  }, [businessId]);
  return plan?.businessId === businessId ? plan.plan : undefined;
}

const names: Record<PlanFeature, { en: string; ar: string }> = {
  catalog: { en: "The menu", ar: "المنيو" },
  cart: { en: "The cart", ar: "السلة" },
  offers: { en: "Offers", ar: "العروض" },
  groupOrders: { en: "Group orders", ar: "الطلبات الجماعية" },
  waiterScan: { en: "The waiter scan page", ar: "صفحة المسح للنادل" },
  cashierRing: { en: "Live orders with the cashier ring, on one cashier phone with a cashier PIN", ar: "الطلبات المباشرة مع رنة الكاشير، على هاتف كاشير واحد برقم سري للكاشير" },
  analyticsPack: { en: "Tap counts", ar: "عدّ الضغطات" },
  loyalty: { en: "Loyalty stamps", ar: "أختام الولاء" },
  staffExtras: { en: "Staff tools (more cashiers and waiters with PINs, waiter sections, more than one phone, order limits, late orders)", ar: "أدوات الفريق (عدد أكبر من الكاشير والنُدُل بأرقام سرية، أقسام النُدُل، أكثر من هاتف، حدود الطلبات، الطلبات المتأخرة)" },
  aiOnboarding: { en: "The setup assistant that reads your photos", ar: "مساعد التجهيز الذي يقرأ صورك" },
};

export function featureName(feature: PlanFeature, locale: "en" | "ar"): string { return names[feature][locale]; }

/** Says which tier includes a feature this plan lacks. */
export function FeatureLock({ feature, tier, locale }: { feature: PlanFeature; tier: number; locale: "en" | "ar" }) {
  const ar = locale === "ar";
  return <div role="status" data-testid="owner-feature-locked" data-feature={feature} className="grid gap-1 rounded-md border border-dashed p-3 text-sm">
    <p className="font-medium">{ar ? `${names[feature].ar}: متوفر في الباقة ${tier} فأعلى` : `${names[feature].en}: included from tier ${tier}`}</p>
    <p className="text-muted-foreground">{ar ? "اطلب من NexTap تغيير باقتك." : "Ask NexTap to change your plan."}</p>
  </div>;
}

type GateProps = { feature: PlanFeature; locale: "en" | "ar"; page: string; title: string; children: ReactNode };

/** A whole screen that needs a feature: below its tier the screen shows its title and the lock instead of loading what the Worker refuses. */
export function FeatureGate({ businessId, ...props }: GateProps & { businessId: string }) {
  return <FeatureGateView plan={usePlanFeatures(businessId)} {...props} />;
}

/** What FeatureGate shows for a plan already read: the screen, the lock, or "Loading…" while the plan is undefined. */
export function FeatureGateView({ plan, feature, locale, page, title, children }: GateProps & { plan: PlanFeatureState | null | undefined }) {
  const tier = lockedTier(plan, feature);
  if (plan !== undefined && tier === null) return <>{children}</>;
  return <div data-testid="owner-main" data-page={page}>
    <PageHeader title={title} description="" />
    {tier !== null ? <FeatureLock feature={feature} tier={tier} locale={locale} />
      : <p className="text-sm text-muted-foreground">{locale === "ar" ? "جارٍ التحميل…" : "Loading…"}</p>}
  </div>;
}
