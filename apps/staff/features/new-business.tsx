/** Staff "New business" screen: creates the business, its main page and the owner's invitation, and picks up a setup that
 * stopped half way (docs/specs/ui-refactor/TASKS.md section 8). The list of businesses is business-directory.tsx. */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Building2, ChevronLeft } from "lucide-react";
import { useLocale } from "@/apps/shared/locale";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { staffApi } from "./staff-api";
import { presetNames } from "./presentation";
import { failed, useRequest } from "./staff-state";
import { monthlyPriceLabel, planTierLabel } from "./staff-wording";
import { ProSwitch } from "./plan-tier";
import { StillNeeded } from "./screens/shared";
import { NoRight, useAllowed } from "./staff-rights";

const newBusinessSetupKey = "nextap.staff.new-business-setup";
type NewBusinessSetup = { name: string; tier: "T1" | "T2" | "T3"; pro: boolean; pageTitle: string; slug: string; timezone: string; ownerEmail: string; businessId: string; pageCreated: boolean; invitationCreated: boolean; invitationKey: string; complete: boolean };
function restoreNewBusinessSetup(): Partial<NewBusinessSetup> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(newBusinessSetupKey) ?? "null");
    return value && typeof value === "object" ? value as Partial<NewBusinessSetup> : {};
  } catch { return {}; }
}

function CreateBusiness({ onAnother }: { onAnother: () => void }) {
  const locale = useLocale(); const ar = locale === "ar";
  const canEdit = useAllowed("edit"); const canPlan = useAllowed("entitlement:manage");
  const [restored] = useState(restoreNewBusinessSetup);
  const [name, setName] = useState(restored.name ?? "");
  // A setup saved by the older screen may hold a tier that is gone.
  const [tierPicked, setTier] = useState<"T1" | "T2" | "T3">(restored.tier && ["T1", "T2", "T3"].includes(restored.tier) ? restored.tier : "T1");
  const [proPicked, setPro] = useState(restored.pro === true);
  // Only a role that may change plans picks one, also when a setup kept in this tab or the business type says otherwise:
  // the Worker refuses the rest anything but T1 without Pro.
  const tier = canPlan ? tierPicked : "T1"; const pro = canPlan && proPicked;
  const [presetId, setPresetId] = useState("");
  // Picking a business type moves the tier to the type's suggestion until staff pick a tier themselves (owner, Dec 17 2026:
  // a type with no catalog and no cart starts on tier 1).
  const [tierTouched, setTierTouched] = useState(false);
  const presets = useRequest((signal) => staffApi.businessTypePresets(signal), "business-type-presets");
  const presetList = presets.state.status === "success" ? presets.state.data.presets : [];
  const suggestedTier = presetList.find((preset) => preset.id === presetId)?.suggestedPlanTier;
  function chooseType(next: string) {
    setPresetId(next);
    const suggestion = presetList.find((preset) => preset.id === next)?.suggestedPlanTier;
    if (suggestion && !tierTouched && !businessId) setTier(suggestion);
  }
  const [pageTitle, setPageTitle] = useState(restored.pageTitle ?? "");
  const [slug, setSlug] = useState(restored.slug ?? "");
  const [timezone, setTimezone] = useState(restored.timezone ?? "Africa/Cairo");
  const [ownerEmail, setOwnerEmail] = useState(restored.ownerEmail ?? "");
  const [businessId, setBusinessId] = useState(restored.businessId ?? "");
  const [pageCreated, setPageCreated] = useState(restored.pageCreated ?? false);
  const [invitationCreated, setInvitationCreated] = useState(restored.invitationCreated ?? false);
  const [invitationKey, setInvitationKey] = useState(restored.invitationKey ?? "");
  const [complete, setComplete] = useState(restored.complete ?? false);
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (complete) { sessionStorage.removeItem(newBusinessSetupKey); return; }
    sessionStorage.setItem(newBusinessSetupKey, JSON.stringify({ name, tier, pro, pageTitle, slug, timezone, ownerEmail,
      businessId, pageCreated, invitationCreated, invitationKey, complete } satisfies NewBusinessSetup));
  }, [businessId, complete, invitationCreated, invitationKey, name, ownerEmail, pageCreated, pageTitle, pro, slug, tier, timezone]);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setPending(true); setStatus("");
    const email = ownerEmail.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatus(locale === "ar" ? "أدخل بريداً إلكترونياً صالحاً للمالك." : "Enter a valid owner email address.");
      setPending(false);
      return;
    }
    let mainPageReady = pageCreated;
    let createdBusinessId = businessId;
    // Whether the business exists by now: a failure after that must say so, or staff create it again.
    let businessMade = Boolean(businessId);
    try {
      if (!createdBusinessId) {
        createdBusinessId = `biz-${crypto.randomUUID()}`;
        const result = await staffApi.createBusiness({ businessId: createdBusinessId, name: name.trim(), imagePlanTier: tier, pro });
        createdBusinessId = result.data.businessId;
        businessMade = true;
        setBusinessId(createdBusinessId);
      }
      if (!pageCreated) {
        await staffApi.createMainPage(createdBusinessId, {
          pageId: `page-${crypto.randomUUID()}`, title: pageTitle.trim(), slug: slug.trim(),
          language: locale, templateId: "profile-default", initialProfile: { businessName: name.trim() }, timezone: timezone.trim(), businessTypePresetId: presetId,
        // Added meanwhile from the business's own screen, or by a first try that did succeed.
        }).catch((error: unknown) => { if (failed(error, locale).code !== "main_page_exists") throw error; });
        mainPageReady = true;
        setPageCreated(true);
      }
      if (email && !invitationCreated) {
        const key = invitationKey || crypto.randomUUID();
        setInvitationKey(key);
        // A newly created business starts at grant revision 1. Reuse the same key on retry
        // so a delivery failure can safely replay the existing invitation operation.
        const invitation = await staffApi.issueOwnerInvitation(createdBusinessId, { email, expectedGrantRevision: 1, idempotencyKey: key });
        if (invitation.data.deliveryStatus !== "sent") {
          setStatus(locale === "ar" ? "تم إعداد النشاط والصفحة وتسجيل الدعوة، لكن لم يتأكد وصول البريد. أعد المحاولة لإرسالها." : "Business and page created; the invitation is recorded, but email delivery is unconfirmed. Retry to send it.");
          return;
        }
        setInvitationCreated(true);
      }
      setComplete(true);
      setStatus(locale === "ar" ? (email ? "تم إعداد النشاط وصفحته الرئيسية وإرسال دعوة المالك." : "تم إعداد النشاط وصفحته الرئيسية.") : (email ? "Business and main page created; owner invitation sent." : "Business and main page created."));
    } catch (error) {
      const { code, message } = failed(error, locale);
      if (!mainPageReady && /^(slug_reserved|invalid_slug)$/.test(code)) {
        setStatus(locale === "ar" ? "تم إنشاء النشاط، والناقص صفحته فقط: عنوان الصفحة مستخدم أو غير صالح. اختر عنوانًا آخر ثم أعد المحاولة." : "The business was created; only its page is missing. That page address is taken or not valid. Choose another address and try again.");
        return;
      }
      setStatus(mainPageReady
        ? locale === "ar" ? "تم إنشاء النشاط وصفحته الرئيسية، لكن تعذر إرسال دعوة المالك. أعد المحاولة لإكمال الدعوة." : "Business and main page created, but the owner invitation could not be completed. Retry to finish the invitation."
        : businessMade ? locale === "ar" ? "تم إنشاء النشاط، والناقص صفحته فقط: تعذر إعدادها. أعد المحاولة للمتابعة." : "The business was created; only its page is missing, it could not be set up. Retry to continue." : message
      );
    }
    finally { setPending(false); }
  }
  return <form className="grid gap-3" onSubmit={submit}>
    <label className="grid gap-2 text-sm font-medium" htmlFor="new-business-name">{locale === "ar" ? "اسم النشاط التجاري" : "Business name"}<Input id="new-business-name" value={name} onChange={(event) => setName(event.target.value)} required maxLength={200} autoComplete="organization" disabled={Boolean(businessId)} /></label>
    {!businessId && <fieldset className="grid gap-2"><legend className="mb-2 text-sm font-medium">{ar ? "الخطة" : "Plan"}</legend><div className="grid grid-cols-3 gap-1.5">{(["T1", "T2", "T3"] as const).map((value) => <label key={value} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg text-sm transition-[transform,background-color] duration-150 focus-within:ring-2 focus-within:ring-ring active:scale-95 has-[:disabled]:cursor-default has-[:disabled]:opacity-50 has-[:disabled]:active:scale-100 motion-reduce:transition-none ${tier === value ? "bg-primary font-semibold text-primary-foreground" : "bg-muted"}`}><input type="radio" className="sr-only" name="new-business-tier" value={value} checked={tier === value} disabled={!canPlan} onChange={() => { setTier(value); setTierTouched(true); }} />{planTierLabel(value, locale)}</label>)}</div>
      <ProSwitch checked={pro} disabled={!canPlan} onChange={setPro} locale={locale} />
      {canEdit && <NoRight right="entitlement:manage" does={["choose the tier or Pro", "باختيار الباقة أو Pro"]} locale={locale} />}
      <p className="text-sm font-medium tabular-nums" data-testid="plan-price">{monthlyPriceLabel(Number(tier.slice(1)), pro, 1, locale)}</p></fieldset>}
    <label className="grid gap-2 text-sm font-medium" htmlFor="new-business-type">{locale === "ar" ? "نوع النشاط" : "Business type"}<select id="new-business-type" value={presetId} onChange={(event) => chooseType(event.target.value)} required={!pageCreated} disabled={pageCreated} className="h-11 rounded-md border bg-background px-3 text-sm font-normal"><option value="">{locale === "ar" ? "اختر النوع" : "Choose a type"}</option>{Object.entries(presetNames).map(([id, name]) => <option key={id} value={id}>{locale === "ar" ? name.ar : name.en}</option>)}</select></label>
    {!businessId && suggestedTier && <p className="text-xs text-muted-foreground" role="status">{suggestedTier === "T1"
        ? (locale === "ar" ? "هذا النوع بلا قائمة منتجات ولا سلة، فيبدأ على الباقة 1." : "This type has no catalog and no cart, so it starts on Tier 1.")
        : (locale === "ar" ? `قائمة المنتجات والسلة تبدآن من ${planTierLabel(suggestedTier, locale)}.` : `Its catalog and cart start at ${planTierLabel(suggestedTier, locale)}.`)}
        {tier !== suggestedTier && (locale === "ar" ? ` الباقة المختارة: ${planTierLabel(tier, locale)}.` : ` Chosen: ${planTierLabel(tier, locale)}.`)}</p>}
    <label className="grid gap-2 text-sm font-medium" htmlFor="new-main-page-title">{locale === "ar" ? "اسم الصفحة" : "Page name"}<Input id="new-main-page-title" value={pageTitle} onChange={(event) => setPageTitle(event.target.value)} required maxLength={200} disabled={pageCreated} /></label>
    <label className="grid gap-2 text-sm font-medium" htmlFor="new-main-page-slug">{locale === "ar" ? "عنوان الصفحة" : "Page address"}<Input id="new-main-page-slug" value={slug} onChange={(event) => setSlug(event.target.value)} required maxLength={80} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" autoCapitalize="none" disabled={pageCreated} /><span className="text-xs text-muted-foreground">{locale === "ar" ? "أحرف لاتينية صغيرة وأرقام وواصلات فقط." : "Lowercase letters, numbers and hyphens."}</span></label>
    <details className="border-b pb-2">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm"><span>{ar ? "المنطقة الزمنية" : "Time zone"}</span><bdi dir="ltr" className="text-muted-foreground">{timezone}</bdi></summary>
      <Input id="new-business-timezone" aria-label={ar ? "المنطقة الزمنية" : "Time zone"} value={timezone} onChange={(event) => setTimezone(event.target.value)} required placeholder="Africa/Cairo" disabled={pageCreated} />
    </details>
    <label className="grid gap-2 text-sm font-medium" htmlFor="new-owner-email">{locale === "ar" ? "البريد الإلكتروني للمالك (اختياري)" : "Owner email (optional)"}<Input id="new-owner-email" type="text" inputMode="email" autoComplete="email" value={ownerEmail} onChange={(event) => setOwnerEmail(event.target.value)} maxLength={320} disabled={Boolean(invitationKey) || invitationCreated || complete} /><span className="text-xs text-muted-foreground">{locale === "ar" ? "إذا أضفت بريداً، تُرسل الدعوة بعد إنشاء الصفحة." : "The invitation is sent once the page is created."}</span></label>
    {status && <p className="text-sm" role="status">{status}</p>}
    <Button type="submit" size="touch-lg" disabled={!canEdit || pending || complete || (!businessId && !name.trim()) || (!pageCreated && (!pageTitle.trim() || !slug.trim() || !timezone.trim() || !presetId))}><Building2 aria-hidden="true" />{pending ? (locale === "ar" ? "جارٍ الإعداد…" : "Setting up…") : locale === "ar" ? complete ? "تم إعداد النشاط" : pageCreated ? "إعادة محاولة الدعوة" : businessId ? "إعادة محاولة الصفحة الرئيسية" : "إنشاء النشاط والصفحة" : complete ? "Setup complete" : pageCreated ? "Retry owner invitation" : businessId ? "Retry main page" : "Create business and page"}</Button>
    <NoRight right="edit" does={["create a business", "بإنشاء نشاط"]} locale={locale} />
    {canEdit && !pending && !complete && <StillNeeded locale={locale} items={[
      !businessId && !name.trim() && (locale === "ar" ? "اسم النشاط التجاري" : "business name"),
      !pageCreated && !presetId && (locale === "ar" ? "نوع النشاط" : "business type"),
      !pageCreated && !pageTitle.trim() && (locale === "ar" ? "اسم الصفحة" : "page name"),
      !pageCreated && !slug.trim() && (locale === "ar" ? "عنوان الصفحة" : "page address"),
      !pageCreated && !timezone.trim() && (locale === "ar" ? "المنطقة الزمنية" : "time zone"),
    ]} />}
    {businessId && !pending && <Button size="touch-lg" variant={complete ? "default" : "secondary"} nativeButton={false} render={<Link to={`/business/${encodeURIComponent(businessId)}`} />}>{ar ? "فتح النشاط" : "Open the business"}</Button>}
    {businessId && <Button type="button" size="touch" variant="outline" disabled={pending} onClick={onAnother}>{locale === "ar" ? "بدء نشاط آخر" : "Start another business"}</Button>}
  </form>;
}

export function NewBusinessScreen() {
  const locale = useLocale(); const ar = locale === "ar";
  const [round, setRound] = useState(0);
  return <div id="new-business" className="grid max-w-lg gap-4">
    <div className="flex items-center gap-3">
      <Button variant="secondary" size="icon" className="size-11" nativeButton={false} aria-label={ar ? "العودة إلى الأنشطة" : "Back to businesses"} render={<Link to="/" />}><ChevronLeft aria-hidden="true" className="rtl:rotate-180" /></Button>
      <h1 className="text-xl font-semibold tracking-tight">{ar ? "نشاط جديد" : "New business"}</h1>
    </div>
    <CreateBusiness key={round} onAnother={() => { sessionStorage.removeItem(newBusinessSetupKey); setRound(round + 1); }} />
  </div>;
}
