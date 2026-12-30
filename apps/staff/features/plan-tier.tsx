/** Staff plan card: one of three tiers and the Pro switch, with the monthly price in words (no billing). A change asks first,
 * saying what starts and stops on the live pages (plan-change.ts).
 * Owners never choose tiers; the Worker enforces capability, revision and audit. */
import { useState, type FormEvent } from "react";
import { EmptyState } from "@/apps/shared/data-state";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { Input } from "@/apps/shared/components/ui/input";
import { staffApi, type StaffPlanTier } from "./staff-api";
import { StillNeeded } from "./screens/shared";
import { ConfirmSheet } from "./screens/confirm-sheet";
import { NoRight, useAllowed } from "./staff-rights";
import { monthlyPriceLabel, planLabel } from "./staff-wording";
import { becomeAllDay, planChange } from "./plan-change";
import { AsyncRegion as Region, failed, useRequest } from "./staff-state";
import { arCount, enCount } from "@/apps/shared/plural";

export const planTiers = [
  { tier: 1, images: "35", en: "Home page only", ar: "الصفحة الرئيسية فقط" },
  { tier: 2, images: "120", en: "Menu up to 60 items, cart, offers, group orders, waiter scan, live orders", ar: "منيو حتى 60 صنفًا والسلة والعروض وطلبات المجموعة ومسح الويتر والطلبات المباشرة" },
  { tier: 3, images: "∞", en: "Adds 300 items, loyalty, staff tools, regular customers", ar: "يضيف 300 صنف والولاء وأدوات الموظفين والعملاء الدائمين" },
] as const;

export const proWords = {
  en: "Button presses and the AI setup assistant; from tier 2 all sales and history, on tier 3 the Telegram bot",
  ar: "عدّ الضغطات ومساعد الإعداد الذكي، ومن الباقة 2 كل المبيعات والسجل، ومع الباقة 3 بوت تيليجرام",
};

/** The one Pro switch beside the three tiers, here and on the New business screen. */
export function ProSwitch({ checked, disabled, onChange, locale }: { checked: boolean; disabled?: boolean; onChange?: (pro: boolean) => void; locale: "en" | "ar" }) {
  return <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm has-[:checked]:border-primary has-[:disabled]:cursor-default has-[:disabled]:text-muted-foreground has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
    <input type="checkbox" role="switch" name="plan-pro" className="accent-primary" checked={checked} disabled={disabled} readOnly={!onChange} onChange={(event) => onChange?.(event.target.checked)} />
    <span className="grid gap-0.5"><span className="font-medium">Pro</span><span className="text-muted-foreground">{proWords[locale]}</span></span>
  </label>;
}

type PlanCardProps = { businessId: string; businessName: string; livePages: number; branchPages: number; locale: "en" | "ar"; onChanged?: () => void };

/** A role that may not change plans is shown the plan, grey, with the current one: the plan read itself is refused to it. */
export function PlanTierCard({ planTier, pro, ...props }: PlanCardProps & { planTier: string | null; pro: boolean }) {
  return useAllowed("entitlement:manage") ? <EditablePlanCard {...props} /> : <LockedPlanCard planTier={planTier} pro={pro} branchPages={props.branchPages} locale={props.locale} />;
}

export function LockedPlanCard({ planTier, pro, branchPages, locale }: { planTier: string | null; pro: boolean; branchPages: number; locale: "en" | "ar" }) {
  const ar = locale === "ar";
  const current = planTiers.find((option) => planTier === `T${option.tier}`);
  return <Card>
    <CardHeader><CardTitle>{ar ? "خطة الاشتراك" : "Plan"}</CardTitle></CardHeader>
    <CardContent className="grid gap-4">
      <fieldset className="grid gap-2 sm:grid-cols-2" disabled>
        <legend className="sr-only">{ar ? "الباقة الحالية" : "Current tier"}</legend>
        {planTiers.map((option) => <label key={option.tier} className="flex items-start gap-3 rounded-lg border p-3 text-sm text-muted-foreground has-[:checked]:border-muted-foreground">
          <input type="radio" name="plan-tier" className="mt-1" checked={option === current} readOnly />
          <span className="grid gap-0.5"><span className="font-medium">{ar ? "الباقة" : "Tier"} {option.tier}</span><span>{ar ? option.ar : option.en} · {option.images} {ar ? "صورة" : "images"}</span></span>
        </label>)}
      </fieldset>
      <ProSwitch checked={pro} disabled locale={locale} />
      {current && <p className="text-sm text-muted-foreground tabular-nums">{monthlyPriceLabel(current.tier, pro, branchPages, locale)}</p>}
      <Button type="button" className="justify-self-start" disabled>{ar ? "تحديث الخطة" : "Update plan"}</Button>
      <NoRight right="entitlement:manage" does={["change the plan", "بتغيير الخطة"]} locale={locale} />
    </CardContent>
  </Card>;
}

/** onChanged lets the page read the business again after a change. */
function EditablePlanCard({ businessId, businessName, livePages, branchPages, locale, onChanged }: PlanCardProps) {
  const ar = locale === "ar";
  const plan = useRequest((signal) => staffApi.planTier(businessId, signal), `plan-tier:${businessId}`);
  // The saved message lives here, not in the form: the form remounts with the new revision and would drop it.
  const [saved, setSaved] = useState("");
  return <Card>
    <CardHeader>
      <CardTitle>{ar ? "خطة الاشتراك" : "Plan"}</CardTitle>
      <CardDescription>{ar ? "تحدد NexTap الخطة. التخفيض لا يحذف المحتوى؛ الحدود الجديدة تطبق على التعديلات القادمة، والصفحات المنشورة يعاد نشرها فورًا بمحتواها الحالي." : "Assigned by NexTap. A downgrade keeps existing content; new limits apply to future edits, and live pages are republished at once with their current content."}</CardDescription>
    </CardHeader>
    <CardContent>
      <Region state={plan.state} retry={plan.reload} empty={<EmptyState title={ar ? "الخطة غير متاحة" : "Plan unavailable"} description={ar ? "تعذر تحميل بيانات الخطة." : "The plan details did not load."} />}>
        {(data) => <PlanTierForm key={data.revision} value={data} businessId={businessId} businessName={businessName} livePages={livePages} branchPages={branchPages} locale={locale} savedText={saved} onSaved={(text) => { setSaved(text); plan.reload(); onChanged?.(); }} />}
      </Region>
    </CardContent>
  </Card>;
}

/** What the staff member reads after a change: how many live pages now follow the new plan, and how many kept their old version. */
export function planSavedText(pages: ReadonlyArray<{ republished: boolean; error?: string }>, ar: boolean): string {
  const done = pages.filter((page) => page.republished).length;
  const failed = pages.filter((page) => page.error).length;
  if (!pages.length) return ar ? "تم تحديث الخطة. لا توجد صفحات منشورة بعد." : "Plan updated. No page is live yet.";
  const arPages = arCount(pages.length, ["صفحة واحدة", "صفحتين", "صفحات", "صفحة"]);
  const base = ar ? `تم تحديث الخطة وإعادة نشر ${done === pages.length ? arPages : `${done} من ${arPages}`}.` : `Plan updated. ${done} of ${enCount(pages.length, "live page")} republished.`;
  return failed ? base + (ar ? ` لم يتم نشر ${arCount(failed, ["صفحة واحدة", "صفحتين", "صفحات", "صفحة"])}؛ انشر من تطبيق المالك.` : ` ${failed} kept the old version; publish ${failed === 1 ? "it" : "them"} from the owner app.`) : base;
}

export function PlanTierForm({ value, businessId, businessName, livePages, branchPages, locale, savedText, onSaved }: { value: StaffPlanTier; businessId: string; businessName: string; livePages: number; branchPages: number; locale: "en" | "ar"; savedText: string; onSaved: (text: string) => void }) {
  const ar = locale === "ar";
  const [tier, setTier] = useState<number | null>(value.tier);
  const [pro, setPro] = useState(value.pro);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState(savedText);
  const unchanged = tier === value.tier && pro === value.pro;
  const [asking, setAsking] = useState(false);
  function ask(event: FormEvent) {
    event.preventDefault();
    if (tier !== null && !unchanged && reason.trim()) setAsking(true);
  }
  async function save() {
    if (tier === null || unchanged || !reason.trim()) return;
    setPending(true); setStatus("");
    try {
      const saved = await staffApi.savePlanTier(businessId, { tier, pro, reason: reason.trim(), expectedRevision: value.revision });
      const text = planSavedText(saved.data.republished ?? [], ar);
      setStatus(text);
      onSaved(text);
    } catch (error) { setStatus(failed(error).message); } finally { setPending(false); }
  }
  const change = tier === null ? null : planChange(value.tier === null ? null : { tier: value.tier, pro: value.pro }, { tier, pro }, livePages, ar);
  const allDay = tier === null ? "" : becomeAllDay(value.timedSections, tier, ar);
  return <form className="grid gap-4" onSubmit={ask}>
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">{ar ? "الحالية:" : "Current:"}</span>
      <Badge variant={value.tier === null ? "outline" : "default"}>{value.tier === null ? (ar ? "غير محددة" : "Not assigned") : planLabel(value.tier, value.pro, locale)}</Badge>
      <span className="text-muted-foreground tabular-nums">{ar ? "الصور في أكثر الصفحات صوراً" : "Images on the fullest page"}: {value.imageUsage} / {value.imageLimit ?? "∞"}</span>
    </div>
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">{ar ? "اختر الباقة" : "Choose tier"}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {planTiers.map((option) => {
          const over = option.images !== "∞" && value.imageUsage > Number(option.images);
          return <label key={option.tier} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm has-[:checked]:border-primary has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
            <input type="radio" name="plan-tier" className="mt-1 accent-primary" checked={tier === option.tier} onChange={() => setTier(option.tier)} />
            <span className="grid gap-0.5">
              <span className="font-medium">{ar ? "الباقة" : "Tier"} {option.tier}</span>
              <span className="text-muted-foreground">{ar ? option.ar : option.en} · {option.images} {ar ? "صورة" : "images"}</span>
              {over && <span className="text-destructive">{ar ? "الاستخدام الحالي يتجاوز هذا الحد؛ لن تُقبل صور جديدة." : "Current usage exceeds this limit; new uploads will be blocked."}</span>}
            </span>
          </label>;
        })}
      </div>
    </fieldset>
    <ProSwitch checked={pro} onChange={setPro} locale={locale} />
    {tier !== null && <p className="text-sm font-medium tabular-nums" data-testid="plan-price">{monthlyPriceLabel(tier, pro, branchPages, locale)}</p>}
    <label className="grid gap-1.5 text-sm" htmlFor="plan-tier-reason">
      <span className="font-medium">{ar ? "السبب (مطلوب للسجل)" : "Reason (required for the audit log)"}</span>
      <Input id="plan-tier-reason" value={reason} maxLength={500} required onChange={(event) => setReason(event.target.value)} />
    </label>
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={pending || unchanged || tier === null || !reason.trim()}>{pending ? (ar ? "جارٍ الحفظ…" : "Saving…") : ar ? "تحديث الخطة" : "Update plan"}</Button>
      {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
    </div>
    {!pending && (!unchanged || reason !== "") && <StillNeeded locale={locale} items={[(unchanged || tier === null) && (ar ? "خطة أخرى" : "another plan"), !reason.trim() && (ar ? "السبب" : "the reason")]} />}
    <ConfirmSheet open={asking} locale={locale} title={ar ? <>تغيير <bdi>{businessName}</bdi> إلى {planLabel(tier, pro, locale)}؟</> : <>Change <bdi>{businessName}</bdi> to {planLabel(tier, pro, locale)}?</>}
      confirm={ar ? "تغيير الخطة" : "Change the plan"} onClose={() => setAsking(false)} onConfirm={() => void save()}>
      {change && <>
        <p>{change.pages}</p>
        {change.stops && <p><b className="text-foreground">{ar ? "يتوقف:" : "Stops:"}</b> {change.stops}</p>}
        {allDay && <p><b className="text-foreground">{ar ? "تصبح متاحة طوال اليوم:" : "Become all day:"}</b> {allDay}. {ar ? "تبقى أوقاتها محفوظة." : "Their times stay saved."}</p>}
        {change.starts && <p><b className="text-foreground">{ar ? "يبدأ:" : "Starts:"}</b> {change.starts}</p>}
        <p>{change.photos}</p>
      </>}
    </ConfirmSheet>
  </form>;
}
