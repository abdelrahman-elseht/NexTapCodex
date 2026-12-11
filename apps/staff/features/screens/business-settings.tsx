/** Staff business settings: shared brand, plan tier, and business name/archive controls, used on Overview and Settings. */
import { useState, type FormEvent } from "react";
import { EmptyState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { staffApi, type StaffOverview } from "../staff-api";
import { AsyncRegion as Region, failed, useRequest, type LoadState } from "../staff-state";
import { PlanTierCard } from "../plan-tier";
import { PalettePicker } from "../presentation";
import { Field } from "./shared";
import { BusinessLifecycle } from "./business-lifecycle";
import { staffLabels } from "../staff-labels";

/** Brand, plan tier, and business name/archive cards; the caller owns the overview request so a rename refreshes its header too. */
export function BusinessSettings({ businessId, locale, overviewState, reloadOverview }: { businessId: string; locale: "en" | "ar"; overviewState: LoadState<StaffOverview>; reloadOverview: () => void }) {
  const ar = locale === "ar";
  const labels = staffLabels[locale].overview;
  const brand = useRequest((signal) => staffApi.brand(businessId, signal), `brand:${businessId}`);
  return <>
      <Card><CardHeader><CardTitle>{labels.brand}</CardTitle><CardDescription>{ar ? "إعدادات العمل المشتركة لكل الصفحات." : "Shared identity settings used by all pages in this business."}</CardDescription></CardHeader><CardContent><Region state={brand.state} retry={brand.reload} empty={<EmptyState title={ar ? "تعذر تحميل إعدادات العلامة" : "Brand settings unavailable"} description={ar ? "تعذر العثور على إعدادات العلامة الحالية." : "No current brand settings were returned."} />}>{(settings) => <BrandSettingsEditor key={settings.revision} value={settings} businessId={businessId} locale={locale} onSaved={brand.reload} />}</Region></CardContent></Card>
      <PlanTierCard businessId={businessId} locale={locale} />
      <Region state={overviewState} retry={reloadOverview} empty={null}>{(data) => <BusinessLifecycle business={data.business} businessId={businessId} locale={locale} onSaved={reloadOverview} />}</Region>
  </>;
}
export function BrandSettingsEditor({ value, businessId, locale, onSaved }: { value: { revision: number; paletteId: string; logoAssetId: string | null; coverAssetId: string | null }; businessId: string; locale: "en" | "ar"; onSaved: () => void }) {
  const [paletteId, setPaletteId] = useState<string>(value.paletteId); const [logoAssetId, setLogoAssetId] = useState(value.logoAssetId ?? ""); const [coverAssetId, setCoverAssetId] = useState(value.coverAssetId ?? ""); const [status, setStatus] = useState(""); const [pending, setPending] = useState(false); const ar = locale === "ar";
  async function save(event: FormEvent) { event.preventDefault(); setPending(true); setStatus(""); try { await staffApi.saveBrand(businessId, { expectedRevision: value.revision, paletteId, logoAssetId: logoAssetId.trim() || null, coverAssetId: coverAssetId.trim() || null }); setStatus(ar ? "تم حفظ إعدادات العلامة." : "Business brand settings saved."); onSaved(); } catch (error) { setStatus(failed(error).message); } finally { setPending(false); } }
  return <form className="grid gap-4" onSubmit={save}><PalettePicker value={paletteId} onChange={setPaletteId} locale={locale} />
    <Field id="business-logo-asset" label={ar ? "معرّف أصل الشعار" : "Logo asset ID"} value={logoAssetId} onChange={setLogoAssetId} help={ar ? "استخدم مكتبة الوسائط للبحث عن أصل في صفحات هذا النشاط." : "Use the media library to find an asset on any page in this business."} />
    <Field id="business-cover-asset" label={ar ? "معرّف أصل الغلاف" : "Cover asset ID"} value={coverAssetId} onChange={setCoverAssetId} help={ar ? "استخدم مكتبة الوسائط للبحث عن أصل في صفحات هذا النشاط." : "Use the media library to find an asset on any page in this business."} />
    <div className="flex flex-wrap items-center gap-3"><Button type="submit" disabled={pending || (paletteId === value.paletteId && logoAssetId === (value.logoAssetId ?? "") && coverAssetId === (value.coverAssetId ?? ""))}>{pending ? (ar ? "جارٍ الحفظ…" : "Saving…") : ar ? "حفظ العلامة" : "Save brand settings"}</Button>{status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}</div>
  </form>;
}

/** Standalone Settings screen body: loads the overview itself. */
export function BusinessSettingsScreen({ businessId, locale }: { businessId: string; locale: "en" | "ar" }) {
  const overview = useRequest((signal) => staffApi.overview(businessId, signal, false), `settings-overview:${businessId}`);
  return <BusinessSettings businessId={businessId} locale={locale} overviewState={overview.state} reloadOverview={overview.reload} />;
}
