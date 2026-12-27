/** What a plan change means, in the words the question before it shows. The tiers' contents come from the Worker's own
 * list (domain/entitlements.ts), so the question cannot promise or take away something the plan does not. */
import { arCount, enCount } from "@/apps/shared/plural";
import { getEntitlements, planFeatures, type PlanFeature, type PlanTier } from "@/workers/phase1-foundation/src/domain/entitlements";

const featureWords: Record<PlanFeature, readonly [en: string, ar: string]> = {
  catalog: ["menu", "القائمة"], cart: ["cart", "السلة"], offers: ["offers", "العروض"], groupOrders: ["group orders", "طلبات المجموعة"],
  waiterScan: ["waiter scan", "مسح النادل"], cashierRing: ["cashier ring", "رنين الكاشير"], analyticsPack: ["analytics", "الإحصائيات"],
  loyalty: ["loyalty", "الولاء"], staffExtras: ["staff tools", "أدوات الموظفين"], aiOnboarding: ["photo setup helper", "مساعد التجهيز بالصور"],
};

const planOf = (tier: number) => getEntitlements(`T${tier}` as PlanTier);

/** `from` is null for a business with no tier yet, which has nothing beyond the home page. */
export function planChange(from: number | null, to: number, livePages: number, ar: boolean) {
  const before = from === null ? null : planOf(from), after = planOf(to);
  const list = (features: readonly PlanFeature[]) => features.map((feature) => featureWords[feature][ar ? 1 : 0]).join(ar ? "، " : ", ");
  const stops = list(planFeatures.filter((feature) => before?.features[feature] && !after.features[feature]));
  const starts = list(planFeatures.filter((feature) => !before?.features[feature] && after.features[feature]));
  const limit = (images: number | null) => images === null ? (ar ? "بلا حد" : "no limit") : String(images);
  const was = before && before.maxPageImages !== after.maxPageImages ? (ar ? ` (الآن ${limit(before.maxPageImages)})` : ` (now ${limit(before.maxPageImages)})`) : "";
  const pages = !livePages ? (ar ? "لا توجد صفحة منشورة يفتحها العملاء الآن." : "No page is open to customers yet.")
    : ar ? `تتغير الآن ${arCount(livePages, ["صفحة منشورة واحدة", "صفحتان منشورتان", "صفحات منشورة", "صفحة منشورة"])}.`
      : `${enCount(livePages, "live page")} ${livePages === 1 ? "changes" : "change"} now.`;
  return { pages, stops, starts, photos: `${ar ? "الصور في كل صفحة: " : "Photos per page: "}${limit(after.maxPageImages)}${was}` };
}
