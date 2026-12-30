/** What a plan change means, in the words the question before it shows. The tiers' and Pro's contents come from the Worker's
 * own list (domain/entitlements.ts), so the question cannot promise or take away something the plan does not. */
import { arCount, enCount } from "@/apps/shared/plural";
import { getEntitlements, planFeatures, planHasProFeature, proFeatures, type PlanFeature, type PlanTier, type ProFeature } from "@/workers/phase1-foundation/src/domain/entitlements";

const featureWords: Record<PlanFeature | ProFeature, readonly [en: string, ar: string]> = {
  catalog: ["menu", "القائمة"], cart: ["cart", "السلة"], offers: ["offers", "العروض"], groupOrders: ["group orders", "طلبات المجموعة"],
  waiterScan: ["waiter scan", "مسح النادل"], cashierRing: ["cashier ring", "رنين الكاشير"],
  loyalty: ["loyalty", "الولاء"], staffExtras: ["staff tools", "أدوات الموظفين"], regulars: ["regular customers", "العملاء الدائمين"], menuTimes: ["menu times", "أوقات القائمة"], menuTimesEdit: ["changing menu times", "تعديل أوقات القائمة"],
  analyticsPack: ["button presses and busy hours", "عدّ الضغطات وساعات الزحمة"], aiOnboarding: ["AI setup assistant", "مساعد الإعداد الذكي"],
  fullSales: ["all sales and order history, comparisons, advice and downloads", "كل المبيعات وسجل الطلبات والمقارنات والنصائح والتنزيل"],
  guestAdvice: ["advice that names past guests", "نصائح بأسماء العملاء السابقين"], telegramBot: ["Telegram bot", "بوت تيليجرام"],
};

export interface StaffPlan { tier: number; pro: boolean }

const planOf = (tier: number) => getEntitlements(`T${tier}` as PlanTier);

/** Every feature the plan has: the tier's own, then Pro's. A business with no plan has none. */
function featuresOf(plan: StaffPlan | null): Array<PlanFeature | ProFeature> {
  if (!plan) return [];
  return [...planFeatures.filter((feature) => planOf(plan.tier).features[feature]),
    ...proFeatures.filter((feature) => planHasProFeature(`T${plan.tier}`, plan.pro, feature))];
}

/** The sections that become all day with this change, by name, with their page when they are on more than one; "" when none do. */
export function becomeAllDay(sections: ReadonlyArray<{ page: string; title: { en?: string; ar?: string } }> | undefined, tier: number, ar: boolean): string {
  if (!sections?.length || planOf(tier).features.menuTimes) return "";
  const pages = new Set(sections.map((section) => section.page)).size > 1;
  return sections.map(({ page, title }) => `${(ar ? title.ar || title.en : title.en || title.ar) ?? ""}${pages ? ` (${page})` : ""}`).join(ar ? "، " : ", ");
}

/** `from` is null for a business with no tier yet, which has nothing beyond the home page. */
export function planChange(from: StaffPlan | null, to: StaffPlan, livePages: number, ar: boolean) {
  const before = featuresOf(from), after = featuresOf(to);
  const list = (features: ReadonlyArray<PlanFeature | ProFeature>) => features.map((feature) => featureWords[feature][ar ? 1 : 0]).join(ar ? "، " : ", ");
  const stops = list(before.filter((feature) => !after.includes(feature)));
  const starts = list(after.filter((feature) => !before.includes(feature)));
  const limit = (images: number | null) => images === null ? (ar ? "بلا حد" : "no limit") : String(images);
  const oldImages = from ? planOf(from.tier).maxPageImages : undefined, newImages = planOf(to.tier).maxPageImages;
  const was = oldImages !== undefined && oldImages !== newImages ? (ar ? ` (الآن ${limit(oldImages)})` : ` (now ${limit(oldImages)})`) : "";
  const pages = !livePages ? (ar ? "لا توجد صفحة منشورة يفتحها العملاء الآن." : "No page is open to customers yet.")
    : ar ? `تتغير الآن ${arCount(livePages, ["صفحة منشورة واحدة", "صفحتان منشورتان", "صفحات منشورة", "صفحة منشورة"])}.`
      : `${enCount(livePages, "live page")} ${livePages === 1 ? "changes" : "change"} now.`;
  return { pages, stops, starts, photos: `${ar ? "الصور في كل صفحة: " : "Photos per page: "}${limit(newImages)}${was}` };
}
