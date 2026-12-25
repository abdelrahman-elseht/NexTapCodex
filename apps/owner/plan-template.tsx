// Owns the owner's one time template choice and browsing flow; excludes template definitions and page rendering.
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { chooseOwnerTemplate, ownerBusinessPath, ownerBusinessRequest, OwnerConflictError, type OwnerProfilePalettes } from "@/apps/owner/api";
import { Alert } from "@/apps/shared/components/ui/alert";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { LoadingState } from "@/apps/shared/data-state";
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
  en: { title: "Page template", heading: "Choose your page template", hint: "Preview each style on our Northside demo page. You can choose once; after that, contact NexTap to change it.", use: "Use this template", saving: "Saving…", contact: "Your template is set. To change it, contact NexTap.", retry: "Try again", failed: "Templates could not be loaded.", saveFailed: "Template could not be saved.", previous: "Previous template", next: "Next template", loading: "Loading preview" },
  ar: { title: "قالب الصفحة", heading: "اختر قالب صفحتك", hint: "عاين كل تصميم على صفحة نورث سايد التجريبية. يمكنك الاختيار مرة واحدة، وبعدها تواصل مع NexTap لتغييره.", use: "استخدم هذا القالب", saving: "جارٍ الحفظ…", contact: "تم تحديد قالبك. لتغييره تواصل مع NexTap.", retry: "حاول مرة أخرى", failed: "تعذر تحميل القوالب.", saveFailed: "تعذر حفظ القالب.", previous: "القالب السابق", next: "القالب التالي", loading: "جارٍ تحميل المعاينة" },
} as const;
export const templatePreviewPath = (businessId: string, templateId: string, locale: Locale) => ownerBusinessPath(businessId, `/site-templates/${encodeURIComponent(templateId)}/preview?lang=${locale}`);
export const templateContactNote = (locale: Locale) => copy[locale].contact;
// The order the owner sees: group by group in tab order, each group in catalog order (the catalog array itself is not grouped).
const displayOrder = groupOrder.flatMap((group) => siteTemplates.filter((template) => template.group === group));
export function neighbourTemplate(id: string, step: number): SiteTemplate | null {
  const index = displayOrder.findIndex((template) => template.id === id);
  const next = index + Math.sign(step);
  return index < 0 || next < 0 || next >= displayOrder.length ? null : displayOrder[next] ?? null;
}

function GroupTabs({ locale, active, onChange, idPrefix }: { locale: Locale; active: SiteTemplateGroup; onChange: (group: SiteTemplateGroup) => void; idPrefix: string }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  function move(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = groupOrder.length - 1;
    else if (event.key === "ArrowRight" || event.key === "ArrowLeft") next = (index + (event.key === "ArrowRight" ? 1 : -1) + groupOrder.length) % groupOrder.length;
    else return;
    event.preventDefault(); onChange(groupOrder[next]!); refs.current[next]?.focus();
  }
  return <div role="tablist" aria-label={locale === "ar" ? "مجموعات القوالب" : "Template groups"} className="flex overflow-x-auto" dir={locale === "ar" ? "rtl" : "ltr"}>
    {groupOrder.map((group, index) => <button key={group} ref={(element) => { refs.current[index] = element; }} id={`${idPrefix}-${group}-tab`} type="button" role="tab" aria-selected={active === group} aria-controls={`${idPrefix}-${group}-panel`} tabIndex={active === group ? 0 : -1} onClick={() => onChange(group)} onKeyDown={(event) => move(event, index)} className={`min-h-11 shrink-0 border-b px-3 py-2 text-sm ${active === group ? "border-primary font-semibold" : "border-transparent"}`}>{groupNames[locale][group]}</button>)}
  </div>;
}

function Swatches({ group, selected, onSelect, idPrefix, openerRef, horizontal = false }: { group: SiteTemplateGroup; selected: string; onSelect: (template: SiteTemplate, button: HTMLButtonElement) => void; idPrefix: string; openerRef?: React.MutableRefObject<HTMLButtonElement | null>; horizontal?: boolean }) {
  return <div id={`${idPrefix}-${group}-panel`} role="tabpanel" aria-labelledby={`${idPrefix}-${group}-tab`} className={horizontal ? "flex gap-2" : "grid grid-cols-2 gap-2"}>
    {siteTemplates.filter((template) => template.group === group).map((template) => <button key={template.id} type="button" data-template={template.id} aria-pressed={selected === template.id} className={`flex min-h-11 items-center gap-2 rounded-lg border p-2.5 text-start text-sm hover:border-primary aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary/40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${horizontal ? "shrink-0" : "w-full"}`} onClick={(event) => { if (openerRef) openerRef.current = event.currentTarget; onSelect(template, event.currentTarget); }}>
      <span aria-hidden="true" className="flex shrink-0 -space-x-1.5 rtl:space-x-reverse"><span className="inline-block size-6 rounded-full border-2 border-background" style={{ backgroundColor: template.colors.main }} /><span className="inline-block size-6 rounded-full border-2 border-background" style={{ backgroundColor: template.colors.accent }} /></span><bdi className="min-w-0 truncate">{template.nameEn}</bdi>
    </button>)}
  </div>;
}

export function TemplateChoices({ locale, selected, disabled = false, onSelect }: { locale: Locale; selected: string; disabled?: boolean; onSelect: (template: SiteTemplate) => void }) {
  const selectedTemplate = siteTemplates.find((item) => item.id === selected) ?? siteTemplates[0]!;
  const [group, setGroup] = useState(selectedTemplate.group);
  return <><GroupTabs locale={locale} active={group} onChange={setGroup} idPrefix="picker" /><Swatches group={group} selected={selected} idPrefix="picker" onSelect={(template) => { if (!disabled) onSelect(template); }} /></>;
}

export function OwnerPlanTemplate({ businessId, locale, onChoice }: { businessId: string; locale: Locale;
  /** Told when the plan's answer is in (may the owner still choose?), and after they choose. */
  onChoice?: (canChoose: boolean, chosenNow: boolean) => void }) {
  const t = copy[locale];
  const [options, setOptions] = useState<Options | null>(null);
  const [selected, setSelected] = useState<SiteTemplate | null>(null);
  const [group, setGroup] = useState<SiteTemplateGroup>("calm");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string>();
  // Chosen on this visit: a lesson then tells it from a style that was already set.
  const [chosen, setChosen] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const touchStartX = useRef<number | null>(null);
  const previewBox = useRef<HTMLDivElement>(null);
  // The path+query of the document the preview iframe last finished loading; while it differs from the src, the loading state shows (the same one the live editor shows for its own preview).
  const [loadedPreview, setLoadedPreview] = useState<string | null>(null);
  useEffect(() => {
    const request = new AbortController(); setFailed(false);
    ownerBusinessRequest<Options>(businessId, "/profile-palettes", { signal: request.signal }).then((value) => { if (!request.signal.aborted) { setOptions(value); const currentTemplate = siteTemplates.find((item) => item.id === (value.brand.siteTemplateId ?? "classic")); if (currentTemplate) setGroup(currentTemplate.group); } }).catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, [businessId, attempt]);
  useEffect(() => { if (options) onChoice?.(Boolean(options.canChooseTemplate), chosen); }, [options?.canChooseTemplate, chosen]);
  async function choose() {
    if (!selected || !options?.canChooseTemplate || savingRef.current) return;
    savingRef.current = true; setSaving(true); setError(undefined);
    try {
      const brand = await chooseOwnerTemplate(businessId, selected.id, options.brand.revision);
      setOptions({ canChooseTemplate: false, brand: { ...options.brand, ...brand, ownerTemplateChosenAt: brand.ownerTemplateChosenAt ?? new Date().toISOString() } });
      setGroup(selected.group);
      setSelected(null);
      setChosen(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t.saveFailed);
      if (failure instanceof OwnerConflictError) setAttempt((value) => value + 1);
    } finally { savingRef.current = false; setSaving(false); }
  }
  function selectTemplate(template: SiteTemplate) { setSelected(template); setGroup(template.group); setError(undefined); }
  function close() { if (!saving) setSelected(null); }
  useEffect(() => {
    if (!selected) return;
    const handleKey = (event: KeyboardEvent) => {
      if ((event.key !== "ArrowLeft" && event.key !== "ArrowRight") || (event.target as HTMLElement).getAttribute("role") === "tab") return;
      event.preventDefault();
      const forward = event.key === (locale === "ar" ? "ArrowLeft" : "ArrowRight");
      step(forward ? 1 : -1);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [selected, locale]);
  const current = options?.brand.siteTemplateId ?? "classic";
  const selectedIndex = selected ? displayOrder.findIndex((template) => template.id === selected.id) + 1 : 0;
  const previewSrc = selected ? templatePreviewPath(businessId, selected.id, locale) : "";
  const previewLoading = Boolean(selected) && loadedPreview !== previewSrc;
  function previewLoaded() {
    // A load event from a template the owner already stepped past must not hide the loading state of the one now requested.
    const doc = previewBox.current?.querySelector("iframe")?.contentDocument;
    if (doc) setLoadedPreview(`${doc.location.pathname}${doc.location.search}`);
  }
  const step = (direction: number) => { if (!selected) return; const next = neighbourTemplate(selected.id, direction); if (next) selectTemplate(next); };
  return <Card>
    <CardHeader><CardTitle role="heading" aria-level={2}>{t.title}</CardTitle></CardHeader>
    <CardContent data-help="template.choices" className="grid gap-3">
      {failed ? <div className="flex items-center gap-3 text-sm"><p>{t.failed}</p><Button type="button" variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>{t.retry}</Button></div> : !options ? null : <>
        {!options.canChooseTemplate && (chosen
          ? <p role="status" data-help-report="template.use" data-help-state="saved" className="text-sm text-muted-foreground">{templateContactNote(locale)}</p>
          : <p role="status" data-help="template.set" className="text-sm text-muted-foreground">{templateContactNote(locale)}</p>)}
        {options.canChooseTemplate && <><h3 className="text-sm font-semibold">{t.heading}</h3><p className="text-sm text-muted-foreground">{t.hint}</p></>}
        <GroupTabs locale={locale} active={group} onChange={setGroup} idPrefix="picker" />
        <Swatches group={group} selected={current} idPrefix="picker" onSelect={(template, button) => { opener.current = button; selectTemplate(template); }} />
      </>}
    </CardContent>
    <MorphDialog open={Boolean(selected)} origin={null} title={selected ? <bdi>{selected.nameEn}</bdi> : t.title} locale={locale} onRequestClose={close} onClosed={() => { setLoadedPreview(null); opener.current?.focus(); }} dialogStyle={{ padding: 0 }} surfaceStyle={{ width: "min(390px, 100%)", height: "min(844px, 100dvh)", maxHeight: "100dvh", borderRadius: "0px" }}>
      {selected && <><div className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <span aria-live="polite" className="text-sm">{selectedIndex} {locale === "ar" ? "من" : "of"} {displayOrder.length}</span>
        <div className="flex gap-1" dir={locale === "ar" ? "rtl" : "ltr"}><Button type="button" variant="ghost" size="touch-icon" aria-label={t.previous} disabled={!neighbourTemplate(selected.id, -1)} onClick={() => step(-1)}><ChevronLeft aria-hidden="true" style={{ transform: locale === "ar" ? "scaleX(-1)" : undefined }} /></Button><Button type="button" variant="ghost" size="touch-icon" aria-label={t.next} disabled={!neighbourTemplate(selected.id, 1)} onClick={() => step(1)}><ChevronRight aria-hidden="true" style={{ transform: locale === "ar" ? "scaleX(-1)" : undefined }} /></Button></div>
      </div><div ref={previewBox} aria-busy={previewLoading} className="relative min-h-0 flex-1 overflow-hidden" style={{ height: 0 }}><PreviewFrame src={previewSrc} title={locale === "ar" ? "معاينة قالب الصفحة" : "Page template preview"} onMessage={() => undefined} onLoaded={previewLoaded} />{previewLoading && <div className="pointer-events-none absolute inset-0 grid content-center bg-background p-4"><LoadingState label={t.loading} /></div>}</div>
      <div className="grid shrink-0 gap-1 border-t" onTouchStart={(event) => { touchStartX.current = event.touches[0]?.clientX ?? null; }} onTouchEnd={(event) => { if (touchStartX.current === null) return; const endX = event.changedTouches[0]?.clientX ?? touchStartX.current; const delta = endX - touchStartX.current; if (Math.abs(delta) > 40) step((delta < 0 ? 1 : -1) * (locale === "ar" ? -1 : 1)); touchStartX.current = null; }}>
        <GroupTabs locale={locale} active={group} onChange={(value) => { setGroup(value); const first = siteTemplates.find((item) => item.group === value); if (first) selectTemplate(first); }} idPrefix="dialog" />
        <div className="overflow-x-auto px-3 py-2"><Swatches group={group} selected={selected.id} idPrefix="dialog" onSelect={selectTemplate} horizontal /></div>
      </div><div className="shrink-0 border-t p-3">{error && <Alert variant="destructive" className="mb-2 text-start">{error}</Alert>}{options?.canChooseTemplate ? <Button type="button" size="touch" data-help="template.use" disabled={saving} onClick={() => void choose()}>{saving ? t.saving : t.use}</Button> : <p role="status" className="text-sm text-muted-foreground">{templateContactNote(locale)}</p>}</div></>}
    </MorphDialog>
  </Card>;
}
