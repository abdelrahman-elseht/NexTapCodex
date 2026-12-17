// Owns the owner's one time guest page template choice and its Northside preview; excludes template definitions and rendering.
import { useEffect, useState } from "react";
import { chooseOwnerTemplate, ownerBusinessPath, ownerBusinessRequest, OwnerConflictError, type OwnerProfilePalettes } from "@/apps/owner/api";
import { Alert } from "@/apps/shared/components/ui/alert";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { siteTemplates, type SiteTemplate, type SiteTemplateGroup } from "@/workers/phase1-foundation/src/domain/site-templates";
import { MorphDialog } from "@/apps/owner/screens/live-editor/morph-dialog";
import { PreviewFrame } from "@/apps/owner/screens/live-editor/preview-frame";

type Locale = "en" | "ar";
type Options = Pick<OwnerProfilePalettes, "brand" | "canChooseTemplate">;
const groupOrder: SiteTemplateGroup[] = ["calm", "bold", "street", "bright"];
const groupNames: Record<Locale, Record<SiteTemplateGroup, string>> = {
  en: { calm: "Calm & classic", bold: "Playful & bold", street: "Street & poster", bright: "Bright & blue" },
  ar: { calm: "هادئ وكلاسيكي", bold: "مرح وجريء", street: "شارع وملصق", bright: "مشرق وأزرق" },
};
const copy = {
  en: { title: "Page template", heading: "Choose your page template", hint: "Preview each style on our Northside demo page. You can choose once; after that, contact NexTap to change it.", use: "Use this template", saving: "Saving…", contact: "Your template is set. To change it, contact NexTap.", retry: "Try again", failed: "Templates could not be loaded.", saveFailed: "Template could not be saved." },
  ar: { title: "قالب الصفحة", heading: "اختر قالب صفحتك", hint: "عاين كل تصميم على صفحة نورث سايد التجريبية. يمكنك الاختيار مرة واحدة، وبعدها تواصل مع NexTap لتغييره.", use: "استخدم هذا القالب", saving: "جارٍ الحفظ…", contact: "تم تحديد قالبك. لتغييره تواصل مع NexTap.", retry: "حاول مرة أخرى", failed: "تعذر تحميل القوالب.", saveFailed: "تعذر حفظ القالب." },
} as const;
export const templatePreviewPath = (businessId: string, templateId: string, locale: Locale) =>
  `${ownerBusinessPath(businessId, `/site-template-preview/${encodeURIComponent(templateId)}?lang=${locale}`)}`;
export const templateContactNote = (locale: Locale) => copy[locale].contact;

export function TemplateChoices({ locale, selected, disabled = false, onSelect }: { locale: Locale; selected: string; disabled?: boolean; onSelect: (template: SiteTemplate) => void }) {
  return <div className="grid gap-2">{groupOrder.map((group) => <section key={group} className="grid gap-2">
    <h3 className="text-sm font-semibold">{groupNames[locale][group]}</h3>
    <ul className="grid grid-cols-2 gap-2">{siteTemplates.filter((template) => template.group === group).map((template) => <li key={template.id}>
      <button type="button" data-template={template.id} aria-pressed={selected === template.id} disabled={disabled}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg border p-2.5 text-start text-sm hover:border-primary aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary/40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={() => onSelect(template)}>
        <span aria-hidden="true" className="flex shrink-0 -space-x-1.5 rtl:space-x-reverse"><span className="inline-block size-6 rounded-full border-2 border-background" style={{ backgroundColor: template.colors.main }} /><span className="inline-block size-6 rounded-full border-2 border-background" style={{ backgroundColor: template.colors.accent }} /></span>
        <span className="min-w-0 truncate">{locale === "ar" ? template.nameAr : template.nameEn}</span>
      </button>
    </li>)}</ul>
  </section>)}</div>;
}

export function OwnerPlanTemplate({ businessId, locale }: { businessId: string; locale: Locale }) {
  const t = copy[locale];
  const [options, setOptions] = useState<Options | null>(null);
  const [selected, setSelected] = useState<SiteTemplate | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string>();
  useEffect(() => {
    const request = new AbortController(); setFailed(false);
    ownerBusinessRequest<Options>(businessId, "/profile-palettes", { signal: request.signal }).then((value) => { if (!request.signal.aborted) setOptions(value); }).catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, [businessId, attempt]);
  async function choose() {
    if (!selected || !options?.canChooseTemplate || saving) return;
    setSaving(true); setError(undefined);
    try {
      const brand = await chooseOwnerTemplate(businessId, selected.id, options.brand.revision);
      setOptions({ canChooseTemplate: false, brand: { ...options.brand, ...brand, ownerTemplateChosenAt: brand.ownerTemplateChosenAt ?? new Date().toISOString() } });
      setSelected(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t.saveFailed);
      if (failure instanceof OwnerConflictError) setAttempt((value) => value + 1);
    } finally { setSaving(false); }
  }
  const current = options?.brand.siteTemplateId ?? "classic";
  return <Card>
    <CardHeader><CardTitle role="heading" aria-level={2}>{t.title}</CardTitle></CardHeader>
    <CardContent className="grid gap-3">
      {failed ? <div className="flex items-center gap-3 text-sm"><p>{t.failed}</p><Button type="button" variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>{t.retry}</Button></div> : !options ? null : <>
        {!options.canChooseTemplate && <p role="status" className="text-sm text-muted-foreground">{templateContactNote(locale)}</p>}
        {options.canChooseTemplate && <><h3 className="text-sm font-semibold">{t.heading}</h3><p className="text-sm text-muted-foreground">{t.hint}</p></>}
        <TemplateChoices locale={locale} selected={current} disabled={!options.canChooseTemplate} onSelect={setSelected} />
      </>}
    </CardContent>
    <MorphDialog open={Boolean(selected)} origin={null} title={selected ? (locale === "ar" ? selected.nameAr : selected.nameEn) : t.title} locale={locale}
      onRequestClose={() => !saving && setSelected(null)} onClosed={() => undefined}>
      {selected && <><div className="relative min-h-0 flex-1 overflow-hidden" style={{ height: "min(70dvh, 844px)" }}>
        <PreviewFrame src={templatePreviewPath(businessId, selected.id, locale)} title={locale === "ar" ? "معاينة قالب الصفحة" : "Page template preview"} onMessage={() => undefined} />
      </div><div className="grid gap-2 p-4">{error && <Alert variant="destructive" className="text-start">{error}</Alert>}
        <Button type="button" disabled={saving || !options?.canChooseTemplate} onClick={() => void choose()}>{saving ? t.saving : t.use}</Button>
      </div></>}
    </MorphDialog>
  </Card>;
}
