// Owns the owner plan and usage screen: tier, Pro, photos and menu items used, what the tier includes and what needs Pro.
// Tier and Pro are changed by staff only. Over the photo limit it opens the list of counted photos (plan-photos.tsx) at
// `#photos`, so the phone's Back returns here.
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { PlanPhotos, type Group } from "@/apps/owner/plan-photos";
import { Alert } from "@/apps/shared/components/ui/alert";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/apps/shared/components/ui/sheet";
import { EmptyState, ErrorState, LoadingState } from "@/apps/shared/data-state";
import type { ApiError } from "@/apps/shared";
import { ApiRequestError } from "@/apps/shared/api-client";
import { ownerBusinessPath, ownerGet, ownerRequest } from "@/apps/owner/api";
import { contactUrl } from "@/apps/owner/contact";
import { ShowPage } from "@/apps/owner/ui";
import { OwnerPlanTemplate } from "@/apps/owner/plan-template";
import { defaultFeatureTiers, featureName, type PlanFeature } from "@/apps/owner/plan-features";
import { arCount } from "@/apps/shared/plural";

export interface PlanUsage {
  tier: number | null;
  revision: number;
  imageUsage: number;
  imageLimit: number | null;
  entitlements: { catalog: boolean; cart: boolean; features?: Partial<Record<PlanFeature, boolean>> } | null;
  /** The tier each feature starts at, so a locked feature can say which tier includes it. */
  featureTiers?: Partial<Record<PlanFeature, number>>;
  /** Pro on or off, with what Pro gives this tier and the lowest tier of each Pro feature. */
  pro?: boolean;
  proFeatures?: Partial<Record<PlanFeature, boolean>>;
  proFeatureTiers?: Partial<Record<PlanFeature, number>>;
  /** Items the plan's menu may hold; 0: no menu on this tier. */
  itemLimit?: number | null;
}

/** The features only Pro has, in the order the plan table lists them. */
const PRO_FEATURES: readonly PlanFeature[] = ["analyticsPack", "aiOnboarding", "fullSales", "guestAdvice", "telegramBot"];

const copy = {
  en: {
    title: "Plan & usage", description: "Your plan is managed by NexTap. Contact NexTap to change it.",
    plan: "Current plan", tier: "Tier", images: "Images on your fullest page", unlimited: "Unlimited",
    features: "Included features", catalog: "Catalog", cart: "Inquiry cart",
    included: "Included", notIncluded: "Not included", unset: "No plan assigned yet",
    unsetDetail: "NexTap has not assigned a plan to this business. Contact NexTap support.",
    nearLimit: "You have used most of your image limit.",
    atLimit: "Image limit reached. New uploads are blocked.",
    overLimit: (extra: number) => `Your page has ${extra} more ${extra === 1 ? "photo" : "photos"} than this plan allows. You can still edit it; to add a photo, remove ${extra + 1} first.`,
    seePhotos: "See which photos to remove",
    contact: "Contact NexTap to change your plan",
    contactDetail: "Your plan is managed by NexTap. Send us a message and we will get back to you.",
    email: "Email", whatsapp: "WhatsApp",
    fromTier: (tier: number) => `Tier ${tier}`,
    pro: "Pro", proOn: "On", proOff: "Off", items: "Items in this page's menu",
    proPart: "Needs Pro", withPro: "Comes with Pro", tierWithPro: (tier: number) => `Tier ${tier} with Pro`,
  },
  ar: {
    title: "الخطة والاستخدام", description: "تدير NexTap خطتك. تواصل مع NexTap لتغييرها.",
    plan: "الخطة الحالية", tier: "الباقة", images: "الصور في أكثر صفحاتك صوراً", unlimited: "غير محدود",
    features: "الميزات المتاحة", catalog: "الكتالوج", cart: "سلة الاستفسار",
    included: "متاح", notIncluded: "غير متاح", unset: "لم تُحدد خطة بعد",
    unsetDetail: "لم تحدد NexTap خطة لهذا النشاط. تواصل مع دعم NexTap.",
    nearLimit: "استخدمت معظم حد الصور.",
    atLimit: "تم الوصول لحد الصور. رفع صور جديدة متوقف.",
    overLimit: (extra: number) => `في صفحتك ${arCount(extra, ["صورة واحدة", "صورتان", "صور", "صورة"])} أكثر مما تسمح به هذه الخطة. يمكنك تعديلها كالمعتاد، ولإضافة صورة احذف ${arCount(extra + 1, ["صورة واحدة", "صورتين", "صور", "صورة"])} أولاً.`,
    seePhotos: "اعرض الصور لأحذف منها",
    contact: "تواصل مع NexTap لتغيير خطتك",
    contactDetail: "تدير NexTap خطتك. أرسل لنا رسالة وسنعاود التواصل معك.",
    email: "البريد الإلكتروني", whatsapp: "واتساب",
    fromTier: (tier: number) => `الباقة ${tier}`,
    pro: "Pro", proOn: "مفعّل", proOff: "غير مفعّل", items: "الأصناف في منيو هذه الصفحة",
    proPart: "يحتاج Pro", withPro: "متوفر مع Pro", tierWithPro: (tier: number) => `الباقة ${tier} مع Pro`,
  },
} as const;

type PlanCopy = (typeof copy)["en" | "ar"];

export function OwnerPlanUsage({ businessId, pageId, locale }: { businessId: string; pageId: string; locale: "en" | "ar" }) {
  const t = copy[locale];
  const location = useLocation();
  const navigate = useNavigate();
  const showPhotos = location.hash === "#photos";
  const [state, setState] = useState<{ status: "loading" } | { status: "error"; error: ApiError } | { status: "ready"; plan: PlanUsage; businessId: string }>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setState({ status: "loading" });
    ownerRequest<PlanUsage>(ownerBusinessPath(businessId, "/plan-usage"))
      .then((plan) => { if (active) setState({ status: "ready", plan, businessId }); })
      .catch((error: unknown) => { if (active) setState({ status: "error", error: { code: "plan_usage_unavailable", message: error instanceof Error ? error.message : "Plan details could not be loaded." } }); });
    return () => { active = false; };
  }, [businessId, attempt]);

  const ready = state.status === "ready" && state.businessId === businessId ? state.plan : null;
  const itemUsage = useItemUsage(businessId, pageId, Boolean(ready?.itemLimit));
  if (showPhotos && ready && ready.imageLimit !== null) {
    const back = () => {
      if ((location.state as { fromPlan?: boolean } | null)?.fromPlan) void navigate(-1);
      else void navigate({ search: location.search }, { replace: true });
    };
    // The places the plan locks, so their photos get no "Open": Products and categories, and Offers.
    const closed: Group[] = [...(ready.entitlements?.catalog === false ? ["products", "categories"] as const : []), ...(ready.entitlements?.features?.offers === false ? ["offers"] as const : [])];
    return <PlanPhotos businessId={businessId} pageId={pageId} locale={locale} limit={ready.imageLimit} fullest={ready.imageUsage} closed={closed} onBack={back} />;
  }
  const openPhotos = () => void navigate({ search: location.search, hash: "#photos" }, { state: { fromPlan: true } });

  return (
    <div data-testid="owner-main" data-page="owner-usage">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-0.5">
          <h1 className="text-xl font-semibold tracking-tight">{t.title}</h1>
          <p className="text-sm text-muted-foreground">{t.description}</p>
          <ShowPage />
        </div>
        <PlanContact t={t} locale={locale} />
      </div>
      {state.status === "loading" && <LoadingState />}
      {state.status === "error" && <ErrorState error={state.error} onRetry={() => setAttempt((value) => value + 1)} />}
      {ready && <PlanDetails plan={ready} businessId={businessId} locale={locale} onPhotos={openPhotos} itemUsage={itemUsage} />}
    </div>
  );
}

/** The items in this page's menu, read only on a plan with a menu. A page with no menu yet has none; unread shows nothing. */
function useItemUsage(businessId: string, pageId: string, wanted: boolean): number | undefined {
  const key = `${businessId}/${pageId}`;
  const [read, setRead] = useState<{ key: string; count: number } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    const keep = (count: number) => { if (active) setRead({ key, count }); };
    ownerGet<{ products?: unknown[] }>(businessId, pageId, "/catalog")
      .then((catalog) => keep(catalog.products?.length ?? 0))
      .catch((error: unknown) => { if (error instanceof ApiRequestError && error.status === 404) keep(0); });
    return () => { active = false; };
  }, [businessId, pageId, wanted, key]);
  return wanted && read?.key === key ? read.count : undefined;
}

function PlanContact({ t, locale }: { t: PlanCopy; locale: "en" | "ar" }) {
  return (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" data-help="tour.usage.contact" />}>{t.contact}</SheetTrigger>
      <SheetContent side={locale === "ar" ? "left" : "right"}>
        <SheetHeader className="pr-12">
          <SheetTitle>{t.contact}</SheetTitle>
          <SheetDescription>{t.contactDetail}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-wrap gap-2 px-4">
          <Button variant="outline" nativeButton={false} render={<a href="mailto:support@nextap.com" />}>{t.email}</Button>
          <Button variant="outline" nativeButton={false} render={<a href={contactUrl("plan", locale)} target="_blank" rel="noreferrer" />}>{t.whatsapp}</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function PlanDetails({ plan, businessId, locale, onPhotos, itemUsage }: { plan: PlanUsage; businessId: string; locale: "en" | "ar"; onPhotos?: () => void; itemUsage?: number | undefined }) {
  const t = copy[locale];
  const { entitlements, tier: current } = plan;
  if (current === null || !entitlements) return <EmptyState title={t.unset} description={t.unsetDetail} />;

  // Every tier feature, in the order the tiers add them; a missing one names the tier that includes it.
  const listed = entitlements.features;
  const features: ReadonlyArray<readonly [string, boolean, number]> = listed
    ? (Object.keys(defaultFeatureTiers) as PlanFeature[]).filter((feature) => !PRO_FEATURES.includes(feature)).sort((a, b) => defaultFeatureTiers[a] - defaultFeatureTiers[b])
      .map((feature) => [featureName(feature, locale), listed[feature] === true, plan.featureTiers?.[feature] ?? defaultFeatureTiers[feature]] as const)
    : [[t.catalog, entitlements.catalog, 2], [t.cart, entitlements.cart, 2]];
  // What Pro gives: a locked one says Pro alone when the tier is high enough, otherwise the tier too.
  const proRows = plan.proFeatures ? PRO_FEATURES.map((feature) => {
    const enabled = plan.proFeatures?.[feature] === true;
    const need = plan.proFeatureTiers?.[feature] ?? defaultFeatureTiers[feature];
    const locked = current >= need ? t.withPro : plan.pro ? t.fromTier(need) : t.tierWithPro(need);
    return [featureName(feature, locale), enabled, enabled ? t.included : locked] as const;
  }) : [];
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card data-help="tour.usage.plan">
        <CardHeader><CardTitle>{t.plan}</CardTitle><CardDescription data-testid="plan-tier">{t.tier} {current}{plan.pro === undefined ? "" : ` · ${t.pro}: ${plan.pro ? t.proOn : t.proOff}`}</CardDescription></CardHeader>
        <CardContent className="grid gap-3">
          {plan.imageLimit === null ? (
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-muted-foreground">{t.images}</span>
              <span className="font-medium tabular-nums">{plan.imageUsage} / {t.unlimited}</span>
            </div>
          ) : (
            <ImageUsageRing used={plan.imageUsage} limit={plan.imageLimit} t={t} />
          )}
          {Boolean(plan.itemLimit) && itemUsage !== undefined && (
            <div className="flex items-baseline justify-between gap-3 text-sm" data-testid="plan-items">
              <span className="text-muted-foreground">{t.items}</span>
              <span className={`font-medium tabular-nums${itemUsage > plan.itemLimit! ? " text-destructive" : ""}`} dir="ltr">{itemUsage} / {plan.itemLimit}</span>
            </div>
          )}
          {plan.imageLimit !== null && plan.imageUsage > plan.imageLimit && onPhotos && (
            <Button type="button" size="touch-lg" className="w-full text-base" data-testid="see-photos" onClick={onPhotos}>{t.seePhotos}</Button>
          )}
        </CardContent>
      </Card>
      <Card data-help="tour.usage.features">
        <CardHeader><CardTitle>{t.features}</CardTitle></CardHeader>
        <CardContent>
          <FeatureList rows={features.map(([label, enabled, tier]) => [label, enabled, enabled ? t.included : t.fromTier(tier)] as const)} />
          {proRows.length > 0 && <>
            <h3 className="mt-5 mb-2 text-sm font-semibold">{t.proPart}</h3>
            <FeatureList rows={proRows} />
          </>}
        </CardContent>
      </Card>
      <div className="md:col-span-2">
        <OwnerPlanTemplate key={businessId} businessId={businessId} locale={locale} />
      </div>
    </div>
  );
}

function FeatureList({ rows }: { rows: ReadonlyArray<readonly [string, boolean, string]> }) {
  return (
    <ul className="grid gap-2">
      {rows.map(([label, enabled, badge]) => (
        <li key={label} className="flex items-center justify-between gap-3 text-sm" data-included={enabled ? "yes" : "no"}>
          <span>{label}</span>
          <Badge variant={enabled ? "default" : "outline"}>{badge}</Badge>
        </li>
      ))}
    </ul>
  );
}

function ImageUsageRing({ used, limit, t }: { used: number; limit: number; t: PlanCopy }) {
  const atLimit = used >= limit;
  const nearLimit = used >= limit * 0.8;
  const color = atLimit ? "text-destructive" : nearLimit ? "text-amber-600" : "text-primary";
  const usageLabel = `${used} / ${limit}`;
  const progress = atLimit ? 100 : (used / limit) * 100;
  return (
    <>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted-foreground">{t.images}</span>
        <svg width="96" height="96" viewBox="0 0 96 96" role="meter" aria-label={t.images}
          aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used} aria-valuetext={usageLabel}>
          <circle cx="48" cy="48" r="44" fill="none" stroke="currentColor" strokeWidth="6" className="text-muted-foreground/20" />
          <circle cx="48" cy="48" r="44" fill="none" stroke="currentColor" strokeWidth="6" className={color}
            pathLength="100" strokeDasharray={`${progress} 100`} transform="rotate(-90 48 48)" />
          <text x="48" y="48" textAnchor="middle" dominantBaseline="central" fill="currentColor"
            className="font-medium tabular-nums" direction="ltr">{usageLabel}</text>
        </svg>
      </div>
      {nearLimit && (
        <Alert variant={atLimit ? "destructive" : "default"} className={atLimit ? "text-start" : "text-start text-amber-600"}>
          {used > limit ? t.overLimit(used - limit) : atLimit ? t.atLimit : t.nearLimit}
        </Alert>
      )}
    </>
  );
}
