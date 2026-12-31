// Owns which plan features a business has (tier, Pro, photo and menu limits), read once per business from /plan-usage, and the note a screen shows in place of a locked feature.
import { useEffect, useState, type ReactNode } from "react";
import { ownerBusinessPath, ownerRequest } from "@/apps/owner/api";
import { PageHeader } from "@/apps/owner/ui";

/** Features the Worker gates by tier, then those only Pro has (workers/phase1-foundation/src/domain/entitlements.ts). */
export type PlanFeature = "catalog" | "cart" | "offers" | "groupOrders" | "waiterScan" | "cashierRing" | "loyalty" | "staffExtras" | "regulars" | "menuTimes"
  | "analyticsPack" | "aiOnboarding" | "fullSales" | "guestAdvice" | "telegramBot" | "menuTimesEdit";

/** The features only Pro has, in the order the plan table lists them. */
export const proOnly: ReadonlySet<PlanFeature> = new Set<PlanFeature>(["analyticsPack", "aiOnboarding", "fullSales", "guestAdvice", "telegramBot", "menuTimesEdit"]);

export interface PlanFeatureState {
  tier: number | null;
  /** Pro on or off; absent: not known. */
  pro?: boolean;
  features: Partial<Record<PlanFeature, boolean>>;
  featureTiers: Partial<Record<PlanFeature, number>>;
  /** Photos one page may hold; absent: no limit, or none known. */
  imageLimit?: number;
  /** Items in the menu, choices on one item and answers in one choice; absent: no limit of the plan's own, or none known. */
  itemLimit?: number;
  choiceLimit?: number;
  answerLimit?: number;
}

/** The tier each feature starts at, used when the Worker's answer does not list it. Matches the Worker's featureFromTier and, for Pro features, proFeatureFromTier. */
export const defaultFeatureTiers: Record<PlanFeature, number> = {
  catalog: 2, cart: 2, offers: 2, groupOrders: 2, waiterScan: 2, cashierRing: 2, loyalty: 3, staffExtras: 3, regulars: 3, menuTimes: 3,
  analyticsPack: 1, aiOnboarding: 1, fullSales: 2, guestAdvice: 3, telegramBot: 3, menuTimesEdit: 3,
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
    read = ownerRequest<{ tier: number | null; pro?: boolean; entitlements: { features?: PlanFeatureState["features"] } | null; proFeatures?: PlanFeatureState["features"];
      featureTiers?: PlanFeatureState["featureTiers"]; proFeatureTiers?: PlanFeatureState["featureTiers"]; imageLimit?: number | null;
      itemLimit?: number | null; choiceLimit?: number | null; answerLimit?: number | null }>(ownerBusinessPath(businessId, "/plan-usage"))
      .then((plan) => ({ tier: plan.tier, ...(typeof plan.pro === "boolean" ? { pro: plan.pro } : {}),
        features: { ...plan.entitlements?.features, ...plan.proFeatures }, featureTiers: { ...plan.featureTiers, ...plan.proFeatureTiers },
        ...(plan.imageLimit ? { imageLimit: plan.imageLimit } : {}), ...(plan.itemLimit != null ? { itemLimit: plan.itemLimit } : {}),
        ...(plan.choiceLimit != null ? { choiceLimit: plan.choiceLimit } : {}), ...(plan.answerLimit != null ? { answerLimit: plan.answerLimit } : {}) }))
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
  regulars: { en: "Regular customers", ar: "العملاء الدائمون" },
  menuTimes: { en: "Menu times", ar: "أوقات القائمة" },
  menuTimesEdit: { en: "Changing menu times", ar: "تعديل أوقات القائمة" },
  fullSales: { en: "All sales and orders", ar: "كل المبيعات والطلبات" },
  guestAdvice: { en: "Advice about past guests", ar: "نصائح عن العملاء السابقين" },
  telegramBot: { en: "The Telegram bot", ar: "بوت تيليجرام" },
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

/** The note for a feature only Pro has, on a plan whose tier is high enough. */
export function ProLock({ feature, locale }: { feature?: PlanFeature; locale: "en" | "ar" }) {
  const ar = locale === "ar";
  return <div role="status" data-testid="owner-feature-locked" data-feature={feature} data-pro="" className="grid gap-1 rounded-md border border-dashed p-3 text-sm">
    <p className="font-medium">{feature ? `${names[feature][locale]}: ` : ""}{ar ? "متوفر مع Pro" : "Comes with Pro"}</p>
    <p className="text-muted-foreground">{ar ? "اطلب من NexTap تغيير باقتك." : "Ask NexTap to change your plan."}</p>
  </div>;
}

/** True when Pro is all a locked feature is missing: show ProLock, not FeatureLock. */
export function lockedByPro(plan: PlanFeatureState | null | undefined, feature: PlanFeature): boolean {
  const need = lockedTier(plan, feature);
  return need !== null && proOnly.has(feature) && plan?.pro === false && plan.tier !== null && plan.tier >= need;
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
    {lockedByPro(plan, feature) ? <ProLock feature={feature} locale={locale} />
      : tier !== null ? <FeatureLock feature={feature} tier={tier} locale={locale} />
      : <p className="text-sm text-muted-foreground">{locale === "ar" ? "جارٍ التحميل…" : "Loading…"}</p>}
  </div>;
}
