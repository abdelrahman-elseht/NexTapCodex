/** Staff presentation controls for palettes, page business-type presets and quick actions. */
import { useState, type FormEvent } from "react";
import { Copy, Archive, Pencil } from "lucide-react";
import { EmptyState } from "@/apps/shared/data-state";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { Input } from "@/apps/shared/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/apps/shared/components/ui/select";
import { QuickActionsSelect } from "@/apps/shared/quick-actions-select";
import { staffApi, type StaffBusinessTypePreset, type StaffPage, type StaffPalette } from "./staff-api";
import { AsyncRegion as Region, failed, useRequest } from "./staff-state";

const fulfilmentLabels = { dine_in: { en: "Dine-in", ar: "داخل المكان" }, pickup: { en: "Pickup", ar: "استلام" }, delivery: { en: "Delivery", ar: "توصيل" } } as const;
export const presetNames: Record<string, { en: string; ar: string }> = {
  general: { en: "General business", ar: "نشاط عام" }, restaurant: { en: "Restaurant / café", ar: "مطعم / كافيه" },
  clothing: { en: "Clothing shop", ar: "محل ملابس" }, pharmacy: { en: "Pharmacy", ar: "صيدلية" }, salon: { en: "Salon / services", ar: "صالون / خدمات" },
};

export function Swatch({ color, label }: { color: string; label: string }) {
  return <span role="img" aria-label={`${label} ${color}`} className="inline-block size-5 shrink-0 rounded-full border" style={{ backgroundColor: color }} />;
}

export function PalettesScreen({ locale }: { locale: "en" | "ar" }) {
  const ar = locale === "ar";
  const palettes = useRequest((signal) => staffApi.palettes(signal), "palettes");
  const [editing, setEditing] = useState<StaffPalette | null>(null);
  return <div className="grid gap-6">
    <div className="grid gap-1"><h1 className="text-2xl font-semibold tracking-tight">{ar ? "لوحات الألوان" : "Color palettes"}</h1><p className="text-sm text-muted-foreground">{ar ? "قوالب الألوان التي يعيّنها فريق NexTap، ويختار منها صاحب النشاط مرة واحدة في أي خطة أثناء بناء صفحته؛ بعدها تغيّرها أنت من محرر العلامة. التصميم ثابت؛ يتغير اللونان الأساسي والثانوي فقط." : "Color templates NexTap staff assign and owners pick from once, on any tier, while building their page; after that you change it in the brand editor. The design stays fixed; only the primary and secondary colors change."}</p></div>
    <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
      <Card><CardHeader><CardTitle>{ar ? "اللوحات" : "Palettes"}</CardTitle></CardHeader><CardContent>
        <Region state={palettes.state} retry={palettes.reload} empty={<EmptyState title={ar ? "لا توجد لوحات" : "No palettes yet"} description={ar ? "أنشئ أول لوحة." : "Create the first palette."} />}>
          {(data) => <ul className="grid gap-2">{data.palettes.map((palette) => <PaletteRow key={palette.id} palette={palette} locale={locale} onEdit={() => setEditing(palette)} onChanged={palettes.reload} />)}</ul>}
        </Region>
      </CardContent></Card>
      <Card><CardHeader><CardTitle>{editing ? (ar ? "تعديل اللوحة" : "Edit palette") : (ar ? "لوحة جديدة" : "New palette")}</CardTitle><CardDescription>{ar ? "التغيير يظهر للعامة بعد إعادة نشر الصفحات." : "Changes appear publicly after affected pages are republished."}</CardDescription></CardHeader><CardContent>
        <PaletteForm key={editing?.id ?? "new"} palette={editing} locale={locale} onDone={() => { setEditing(null); palettes.reload(); }} onCancel={() => setEditing(null)} />
      </CardContent></Card>
    </div>
  </div>;
}

function PaletteRow({ palette, locale, onEdit, onChanged }: { palette: StaffPalette; locale: "en" | "ar"; onEdit: () => void; onChanged: () => void }) {
  const ar = locale === "ar";
  const [status, setStatus] = useState("");
  const name = ar ? palette.nameAr : palette.nameEn;
  async function run(action: () => Promise<unknown>, done: string) { setStatus(""); try { await action(); setStatus(done); onChanged(); } catch (error) { setStatus(failed(error).message); } }
  return <li className="grid gap-2 rounded-lg border p-3" aria-label={name}>
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex gap-1"><Swatch color={palette.primaryColor} label={ar ? "أساسي" : "Primary"} /><Swatch color={palette.secondaryColor} label={ar ? "ثانوي" : "Secondary"} /></div>
      <span className="font-medium">{name}</span>
      <span className="text-xs text-muted-foreground">{palette.id}</span>
      {palette.status === "archived" && <Badge variant="outline">{ar ? "مؤرشفة" : "Archived"}</Badge>}
      <div className="ms-auto flex gap-1">
        <Button type="button" size="sm" variant="ghost" onClick={onEdit}><Pencil aria-hidden="true" />{ar ? "تعديل" : "Edit"}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => run(() => staffApi.clonePalette(palette.id, { nameEn: `${palette.nameEn} copy`, nameAr: `${palette.nameAr} نسخة` }), ar ? "تم النسخ." : "Palette cloned.")}><Copy aria-hidden="true" />{ar ? "نسخ" : "Clone"}</Button>
        {palette.status === "active" && palette.id !== "default" && <Button type="button" size="sm" variant="ghost" onClick={() => run(() => staffApi.archivePalette(palette.id, palette.revision), ar ? "تمت الأرشفة." : "Palette archived.")}><Archive aria-hidden="true" />{ar ? "أرشفة" : "Archive"}</Button>}
      </div>
    </div>
    {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
  </li>;
}

function PaletteForm({ palette, locale, onDone, onCancel }: { palette: StaffPalette | null; locale: "en" | "ar"; onDone: () => void; onCancel: () => void }) {
  const ar = locale === "ar";
  const [nameEn, setNameEn] = useState(palette?.nameEn ?? "");
  const [nameAr, setNameAr] = useState(palette?.nameAr ?? "");
  const [primaryColor, setPrimary] = useState(palette?.primaryColor ?? "#5b2333");
  const [secondaryColor, setSecondary] = useState(palette?.secondaryColor ?? "#c8a45d");
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault(); setPending(true); setStatus("");
    const input = { nameEn: nameEn.trim(), nameAr: nameAr.trim(), primaryColor, secondaryColor };
    try {
      if (palette) await staffApi.updatePalette(palette.id, { ...input, expectedRevision: palette.revision }); else await staffApi.createPalette(input);
      onDone();
    } catch (error) { setStatus(failed(error).message); } finally { setPending(false); }
  }
  return <form className="grid gap-3" onSubmit={save} aria-label={palette ? (ar ? "تعديل اللوحة" : "Edit palette") : (ar ? "لوحة جديدة" : "New palette")}>
    <label className="grid gap-1.5 text-sm font-medium">{ar ? "الاسم بالإنجليزية" : "English name"}<Input value={nameEn} required maxLength={100} onChange={(event) => setNameEn(event.target.value)} /></label>
    <label className="grid gap-1.5 text-sm font-medium">{ar ? "الاسم بالعربية" : "Arabic name"}<Input dir="rtl" value={nameAr} required maxLength={100} onChange={(event) => setNameAr(event.target.value)} /></label>
    <div className="grid grid-cols-2 gap-3">
      <label className="grid gap-1.5 text-sm font-medium">{ar ? "اللون الأساسي" : "Primary color"}<input type="color" className="h-9 w-full cursor-pointer rounded-lg border" value={primaryColor} onChange={(event) => setPrimary(event.target.value)} /></label>
      <label className="grid gap-1.5 text-sm font-medium">{ar ? "اللون الثانوي" : "Secondary color"}<input type="color" className="h-9 w-full cursor-pointer rounded-lg border" value={secondaryColor} onChange={(event) => setSecondary(event.target.value)} /></label>
    </div>
    <div aria-hidden="true" className="flex h-10 overflow-hidden rounded-lg border"><div className="flex-[2]" style={{ backgroundColor: primaryColor }} /><div className="flex-1" style={{ backgroundColor: secondaryColor }} /></div>
    <div className="flex flex-wrap items-center gap-2">
      <Button type="submit" disabled={pending || !nameEn.trim() || !nameAr.trim()}>{pending ? (ar ? "جارٍ الحفظ…" : "Saving…") : palette ? (ar ? "حفظ التغييرات" : "Save changes") : (ar ? "إنشاء اللوحة" : "Create palette")}</Button>
      {palette && <Button type="button" variant="ghost" onClick={onCancel}>{ar ? "إلغاء" : "Cancel"}</Button>}
    </div>
    {status && <p role="alert" className="text-sm text-destructive">{status}</p>}
  </form>;
}

/** Palette picker backed by the staff palette list; used by the business brand editor. */
export function PalettePicker({ value, onChange, locale }: { value: string; onChange: (id: string) => void; locale: "en" | "ar" }) {
  const ar = locale === "ar";
  const palettes = useRequest((signal) => staffApi.palettes(signal), "palettes:picker");
  return <fieldset className="grid gap-2"><legend className="text-sm font-medium">{ar ? "لوحة الملف الشخصي" : "Profile palette"}</legend>
    <Region state={palettes.state} retry={palettes.reload} empty={<EmptyState title={ar ? "لا توجد لوحات" : "No palettes"} />}>
      {(data) => <div className="grid gap-2 sm:grid-cols-2">{data.palettes.filter((palette) => palette.status === "active" || palette.id === value).map((palette) =>
        <label key={palette.id} className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm has-[:checked]:border-primary has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
          <input type="radio" name="brand-palette" className="accent-primary" checked={value === palette.id} onChange={() => onChange(palette.id)} />
          <span className="flex gap-1"><Swatch color={palette.primaryColor} label={ar ? "أساسي" : "Primary"} /><Swatch color={palette.secondaryColor} label={ar ? "ثانوي" : "Secondary"} /></span>
          <span>{ar ? palette.nameAr : palette.nameEn}</span>
        </label>)}</div>}
    </Region>
  </fieldset>;
}

/**
 * Page business-type preset assignment shown in the profile factory. The parent owns the status
 * message because a successful save reloads the page record, which remounts this control.
 */
export function BusinessTypeControl({ businessId, page, locale, status, onStatus, onSaved }: {
  businessId: string; page: StaffPage; locale: "en" | "ar"; status: string; onStatus: (message: string) => void; onSaved: () => void;
}) {
  const ar = locale === "ar";
  const presets = useRequest((signal) => staffApi.businessTypePresets(signal), "business-type-presets");
  const current = page.businessTypePresetId ?? "general";
  const [presetId, setPresetId] = useState(current);
  const [pending, setPending] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault(); setPending(true); onStatus("");
    try { await staffApi.assignBusinessTypePreset(businessId, page.id, { presetId, expectedRevision: page.draftRevision }); onStatus(ar ? "تم الحفظ. أعد نشر الصفحة لتطبيقه." : "Saved. Republish the page to apply it publicly."); onSaved(); }
    catch (error) { onStatus(failed(error).message); } finally { setPending(false); }
  }
  return <section className="grid gap-3 rounded-lg border p-4" aria-labelledby="business-type-heading">
    <div className="grid gap-0.5"><h2 id="business-type-heading" className="text-sm font-semibold">{ar ? "نوع النشاط" : "Business type"}</h2><p className="text-sm text-muted-foreground">{ar ? "يحدد مسميات الكتالوج وطرق الاستلام والحقول المقترحة. التصميم نفسه لا يتغير." : "Sets catalog wording, fulfilment options and suggested product fields. The design itself does not change."}</p></div>
    <Region state={presets.state} retry={presets.reload} empty={<EmptyState title={ar ? "لا توجد أنواع" : "No business types"} />}>
      {(data) => { const selected = data.presets.find((preset) => preset.id === presetId); return <form className="grid gap-3" onSubmit={save}>
        <label className="grid gap-1.5 text-sm font-medium" htmlFor="business-type-select">{ar ? "النوع" : "Type"}
          <Select value={presetId} onValueChange={(next) => setPresetId(next ?? current)}><SelectTrigger id="business-type-select" className="w-full sm:w-72"><SelectValue /></SelectTrigger><SelectContent>{data.presets.map((preset) => <SelectItem key={preset.id} value={preset.id}>{presetNames[preset.id]?.[locale] ?? preset.id}</SelectItem>)}</SelectContent></Select>
        </label>
        {selected && <PresetSummary preset={selected} locale={locale} />}
        <div className="flex flex-wrap items-center gap-3"><Button type="submit" disabled={pending || presetId === current}>{pending ? (ar ? "جارٍ الحفظ…" : "Saving…") : (ar ? "حفظ نوع النشاط" : "Save business type")}</Button>{status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}</div>
      </form>; }}
    </Region>
  </section>;
}

export function QuickActionsControl({ businessId, page, locale, onSaved }: {
  businessId: string; page: StaffPage & { quickActionsPerRow: number }; locale: "en" | "ar"; onSaved: () => void;
}) {
  const ar = locale === "ar";
  const [columns, setColumns] = useState(page.quickActionsPerRow);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await staffApi.saveQuickActions(businessId, page.id, { quickActionsPerRow: columns, expectedRevision: page.draftRevision });
      onSaved();
    } catch (cause) {
      setError(failed(cause).message);
    } finally {
      setPending(false);
    }
  }

  return <form className="grid gap-3 border-t pt-4" onSubmit={save}>
    <QuickActionsSelect columns={columns} locale={locale} onChange={setColumns} disabled={pending} />
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={pending || columns === page.quickActionsPerRow}>
        {pending ? (ar ? "جارٍ الحفظ…" : "Saving…") : (ar ? "حفظ تخطيط الإجراءات السريعة" : "Save quick action layout")}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  </form>;
}

function PresetSummary({ preset, locale }: { preset: StaffBusinessTypePreset; locale: "en" | "ar" }) {
  const ar = locale === "ar";
  const rows: Array<[string, string]> = [
    [ar ? "اسم الكتالوج" : "Catalog called", preset.vocabulary.catalog[locale]],
    [ar ? "السلة" : "Cart", preset.sections.cart ? preset.vocabulary.cart[locale] : (ar ? "غير مفعلة" : "Off")],
    [ar ? "طرق الاستلام" : "Fulfilment", preset.fulfilmentModes.length ? preset.fulfilmentModes.map((mode) => fulfilmentLabels[mode][locale]).join(" · ") : (ar ? "لا يوجد" : "None")],
    [ar ? "حقول مقترحة" : "Suggested fields", preset.fieldSuggestions.length ? preset.fieldSuggestions.map((field) => field.label[locale]).join(" · ") : (ar ? "لا يوجد" : "None")],
  ];
  return <dl className="grid gap-2 sm:grid-cols-2">{rows.map(([term, value]) => <div key={term} className="grid gap-0.5 border-b pb-2"><dt className="text-xs text-muted-foreground">{term}</dt><dd className="text-sm font-medium">{value}</dd></div>)}</dl>;
}
