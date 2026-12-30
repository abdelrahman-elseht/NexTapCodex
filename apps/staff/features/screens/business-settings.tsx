/** Staff business settings: shared brand, plan tier, and business name/archive controls, used on Overview and Settings. */
import { lazy, Suspense, useState, type FormEvent } from "react";
import { EmptyState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { staffApi, type StaffOverview } from "../staff-api";
import { AsyncRegion as Region, failed, useRequest, type LoadState } from "../staff-state";
import { PlanTierCard } from "../plan-tier";
import { NoRight, useAllowed } from "../staff-rights";
import { PalettePicker } from "../presentation";
import { BusinessLifecycle } from "./business-lifecycle";
import { formatStaffDate, staffLabels } from "../staff-labels";
import { photoChoiceLabel, republishNote } from "../staff-wording";
import { siteTemplates, type SiteTemplateGroup } from "@/workers/phase1-foundation/src/domain/site-templates";
import type { StaffBusinessMediaAsset } from "../staff-api";

// The QR drawing code loads only when Settings opens, never with the staff app's first screen.
const QrStyleCard = lazy(() => import("./qr-style-card"));

/** Brand, QR code, plan tier, and business name/archive cards of the Settings screen. */
export function BusinessSettings({ businessId, locale, overviewState, reloadOverview }: { businessId: string; locale: "en" | "ar"; overviewState: LoadState<StaffOverview>; reloadOverview: () => void }) {
  const ar = locale === "ar";
  const [brandStatus, setBrandStatus] = useState("");
  const [lifecycleNotice, setLifecycleNotice] = useState({ text: "", error: false });
  const labels = staffLabels[locale].overview;
  const brand = useRequest((signal) => staffApi.brand(businessId, signal), `brand:${businessId}`);
  // The plan card stays up while the overview is read again, so what a plan change answered is not dropped with it.
  const [seen, setSeen] = useState<StaffOverview | null>(null);
  if (overviewState.status === "success" && overviewState.data !== seen) setSeen(overviewState.data);
  const current = seen?.business.businessId === businessId ? seen : null;
  return <>
      <Card><CardHeader><CardTitle>{labels.brand}</CardTitle><CardDescription>{ar ? "إعدادات العمل المشتركة لكل الصفحات." : "Shared identity settings used by all pages in this business."}</CardDescription></CardHeader><CardContent><Region state={brand.state} retry={brand.reload} empty={<EmptyState title={ar ? "تعذر تحميل إعدادات العلامة" : "Brand settings unavailable"} description={ar ? "تعذر العثور على إعدادات العلامة الحالية." : "No current brand settings were returned."} />}>{(settings) => <BrandSettingsEditor value={settings} businessId={businessId} locale={locale} onStatus={setBrandStatus} onSaved={brand.reload} />}</Region>{brandStatus && <p role="status" className="mt-3 text-sm text-muted-foreground">{brandStatus}</p>}</CardContent></Card>
      <Card><CardHeader><CardTitle>{ar ? "رمز QR للصفحات" : "Profile QR code"}</CardTitle><CardDescription>{ar ? "شكل رمز QR الذي يطبعه أصحاب النشاط لكل فرع، وتنزيل رموز كل الصفحات." : "The look of the QR owners print for each branch, and downloads for every page."}</CardDescription></CardHeader><CardContent><Suspense fallback={<p className="text-sm text-muted-foreground">{ar ? "جارٍ التحميل…" : "Loading…"}</p>}><QrStyleCard businessId={businessId} locale={locale} /></Suspense></CardContent></Card>
      {current && current.business.status !== "archived" && <PlanTierCard businessId={businessId} businessName={current.business.name}
        livePages={current.pages.filter((page) => page.publicationVersion > 0 && page.availabilityState === "available" && !page.archivedAt).length}
        branchPages={current.pages.filter((page) => !page.archivedAt).length}
        planTier={current.business.planTier} pro={current.business.planPro === 1} locale={locale} onChanged={reloadOverview} />}
      <Region state={overviewState} retry={reloadOverview} empty={null}>{(data) => <BusinessLifecycle business={data.business} businessId={businessId} locale={locale} notice={lifecycleNotice} onNotice={setLifecycleNotice} onSaved={reloadOverview} />}</Region>
  </>;
}
export function BrandSettingsEditor({ value, businessId, locale, onStatus, onSaved }: { value: { revision: number; paletteId: string; logoAssetId: string | null; coverAssetId: string | null; siteTemplateId?: string | null; ownerTemplateChosenAt?: string | null }; businessId: string; locale: "en" | "ar"; onStatus: (message: string) => void; onSaved: () => void }) {
  const canEdit = useAllowed("edit");
  const [revision, setRevision] = useState(value.revision); const [paletteId, setPaletteId] = useState<string>(value.paletteId); const [siteTemplateId, setSiteTemplateId] = useState<string | null>(value.siteTemplateId ?? null); const [logoAssetId, setLogoAssetId] = useState(value.logoAssetId ?? ""); const [coverAssetId, setCoverAssetId] = useState(value.coverAssetId ?? ""); const [status, setStatus] = useState(""); const [pending, setPending] = useState(false); const ar = locale === "ar";
  // Photos already uploaded to this business's pages: the logo and cover are picked from them, by page, size and date.
  const media = useRequest((signal) => staffApi.businessMedia(businessId, "", signal), `brand-photos:${businessId}`);
  const photos = media.state.status === "success" ? media.state.data.assets : [];
  async function save(event: FormEvent) { event.preventDefault(); setPending(true); setStatus(""); onStatus(""); try { const saved = await staffApi.saveBrand(businessId, { expectedRevision: revision, paletteId, logoAssetId: logoAssetId.trim() || null, coverAssetId: coverAssetId.trim() || null, siteTemplateId }); setRevision(saved.data.revision); const message = `${ar ? "تم حفظ العلامة." : "Brand saved."} ${republishNote(locale)}`; setStatus(message); onStatus(message); onSaved(); } catch (error) { setStatus(failed(error).message); } finally { setPending(false); } }
  const groupNames: Record<SiteTemplateGroup, { en: string; ar: string }> = { calm: { en: "Calm & classic", ar: "هادئ وكلاسيكي" }, bold: { en: "Playful & bold", ar: "مرح وجريء" }, street: { en: "Street & poster", ar: "شارع وملصق" }, bright: { en: "Bright & blue", ar: "مشرق وأزرق" } };
  const templatesByGroup = (Object.keys(groupNames) as SiteTemplateGroup[]).map((group) => [group, siteTemplates.filter((template) => template.group === group && template.id !== "classic")] as const);
  return <form className="grid gap-4" onSubmit={save}><label className="grid gap-1.5 text-sm font-medium" htmlFor="business-site-template">{ar ? "قالب الصفحة" : "Page template"}
    <select id="business-site-template" className="h-11 rounded-md border bg-background px-3 text-sm font-normal" value={siteTemplateId ?? "classic"} onChange={(event) => setSiteTemplateId(event.target.value === "classic" ? null : event.target.value)} disabled={pending}>
      <option value="classic">{ar ? "كلاسيكي" : "Classic"}</option>
      {templatesByGroup.map(([group, templates]) => <optgroup key={group} label={groupNames[group][locale]}>{templates.map((template) => <option key={template.id} value={template.id} dir="ltr">{template.nameEn}</option>)}</optgroup>)}
    </select>
  </label>
  {value.ownerTemplateChosenAt && <p className="text-xs text-muted-foreground">{ar ? `اختار المالك في ${formatStaffDate(value.ownerTemplateChosenAt, locale)}` : `Owner picked on ${formatStaffDate(value.ownerTemplateChosenAt, locale)}`}</p>}
  <PalettePicker value={paletteId} onChange={setPaletteId} locale={locale} disabled={siteTemplateId !== null} />
  {siteTemplateId !== null && <p className="text-xs text-muted-foreground">{ar ? "تُستخدم ألوان القالب" : "The template's colours are used"}</p>}
    <PhotoChoice id="business-logo-asset" label={ar ? "الشعار" : "Logo"} value={logoAssetId} onChange={setLogoAssetId} photos={photos} locale={locale} />
    <PhotoChoice id="business-cover-asset" label={ar ? "صورة الغلاف" : "Cover photo"} value={coverAssetId} onChange={setCoverAssetId} photos={photos} locale={locale} />
    <div className="flex flex-wrap items-center gap-3"><Button type="submit" disabled={!canEdit || pending || (paletteId === value.paletteId && siteTemplateId === (value.siteTemplateId ?? null) && logoAssetId === (value.logoAssetId ?? "") && coverAssetId === (value.coverAssetId ?? ""))}>{pending ? (ar ? "جارٍ الحفظ…" : "Saving…") : ar ? "حفظ العلامة" : "Save brand settings"}</Button>{status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}</div>
    <NoRight right="edit" does={["change the brand", "بتغيير العلامة"]} locale={locale} />
  </form>;
}

/** Standalone Settings screen body: loads the overview itself. */
export function BusinessSettingsScreen({ businessId, locale }: { businessId: string; locale: "en" | "ar" }) {
  const overview = useRequest((signal) => staffApi.overview(businessId, signal, false), `settings-overview:${businessId}`);
  return <BusinessSettings businessId={businessId} locale={locale} overviewState={overview.state} reloadOverview={overview.reload} />;
}

/** A photo picker for the logo or cover: the business's uploaded images, never their ids. Keeps a saved photo that isn't in the list. */
function PhotoChoice({ id, label, value, onChange, photos, locale }: { id: string; label: string; value: string; onChange: (value: string) => void; photos: StaffBusinessMediaAsset[]; locale: "en" | "ar" }) {
  const ar = locale === "ar";
  const images = photos.filter((photo, index) => photo.contentType.startsWith("image/") && photos.findIndex((other) => other.id === photo.id) === index);
  return <label className="grid gap-1.5 text-sm font-medium" htmlFor={id}>{label}
    <select id={id} className="h-11 rounded-md border bg-background px-3 text-sm font-normal" value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{ar ? "بدون" : "None"}</option>
      {value && !images.some((photo) => photo.id === value) && <option value={value}>{ar ? "الصورة المحفوظة حالياً" : "The photo saved now"}</option>}
      {images.map((photo) => <option key={photo.id} value={photo.id}>{photoChoiceLabel(photo, locale, formatStaffDate)}</option>)}
    </select>
    <span className="text-xs font-normal text-muted-foreground">{ar ? "اختر من الصور المرفوعة لصفحات هذا النشاط." : "Pick from the photos uploaded to this business's pages."}</span>
  </label>;
}
