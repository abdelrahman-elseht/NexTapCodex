/**
 * Staff palette creator: one brand colour (and, if staff want, their own accent) becomes a whole café palette. The colour
 * maths is the Worker's own (domain/palette-colors.ts), so the colours shown and saved here are the ones guests get, and
 * every text pair the guest, waiter and free-item pages draw passes WCAG AA before Save is offered. Excludes palette
 * listing, cloning and archiving (presentation.tsx) and the server check on save (domain/palettes.ts).
 */
import { useMemo, useState, type FormEvent } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { republishNote } from "./staff-wording";
import {
  hexOf, isHexColor, paletteFromBrand, readableTokens, rgbOf, type PairResult, type PalettePage, type ReadablePalette,
} from "@/workers/phase1-foundation/src/domain/palette-colors";
import { staffApi, type StaffPalette } from "./staff-api";
import { failed } from "./staff-state";
import { StillNeeded } from "./screens/shared";
import { useAllowed } from "./staff-rights";

type Locale = "en" | "ar";
const pageNames: Record<PalettePage, [string, string]> = {
  guest: ["Guest page", "صفحة الزائر"], waiter: ["Waiter scan page", "صفحة النادل"], "free-item": ["Free item page", "صفحة المنتج المجاني"],
};

/** Arabic names of the contrast pairs (their English names live with the pairs in palette-colors.ts). */
const pairNamesAr: Record<string, string> = {
  "cream-on-main": "نص كريمي على اللون الأساسي (الأشرطة والأزرار والتذييل)",
  "muted-on-main": "نص كريمي خافت على اللون الأساسي (السطور الثانية)",
  "main-on-paper": "نص باللون الأساسي على خلفية الصفحة الكريمية",
  "main-on-band": "نص باللون الأساسي على الأشرطة البيج (الأزرار السريعة والدفع)",
  "main-on-soft": "نص باللون الأساسي على الحقول الفاتحة (إجمالي السلة)",
  "badge-on-main": "عدد السلة الأبيض على اللون الأساسي",
  "accent-on-main": "نص لون التمييز على اللون الأساسي (الأسعار وعدد العروض والشارات)",
  "accent-on-glass": "أسعار بلون التمييز على زجاج بطاقات المنيو",
  "main-on-accent": "نص باللون الأساسي على أزرار لون التمييز (زر العرض وشارة الخصم)",
  "ink-on-accent": "النص الداكن وعلامة + على زر الإضافة (نفد)",
  "cream-on-announcement": "نص كريمي على شريط التحديث",
  "cream-on-ink-dark": "نص كريمي على زر الإيصال الداكن",
  "accent-on-glass-bar": "فقاعة لون التمييز على زجاج الشريط السفلي",
  "white-on-main": "نص أبيض على اللون الأساسي (العنوان والزر الرئيسي)",
  "main-on-white": "نص باللون الأساسي على الأزرار البيضاء",
  "title-on-white": "العنوان باللون الأساسي على البطاقة البيضاء",
};

/** Colour well with the hex beside it, so staff can paste a brand's exact colour. */
function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  const [text, setText] = useState(value);
  return <div className="grid gap-1.5 text-sm font-medium">
    <span>{label}</span>
    <div className="flex items-center gap-2">
      <input type="color" aria-label={label} className="h-9 w-12 shrink-0 cursor-pointer rounded-lg border" value={value}
        onChange={(event) => { setText(event.target.value); onChange(event.target.value); }} />
      <Input aria-label={`${label} (hex)`} className="font-mono" value={text} maxLength={7} spellCheck={false}
        onChange={(event) => { const next = event.target.value.trim(); setText(next); if (isHexColor(next)) onChange(next.toLowerCase()); }} />
    </div>
  </div>;
}

/** A small guest page drawn in the palette's final tokens: bar, price and offer button, beige band, update bar. */
export function PaletteGuestPreview({ result, locale }: { result: ReadablePalette; locale: Locale }) {
  const ar = locale === "ar";
  const t = readableTokens(rgbOf(result.primary), rgbOf(result.accent));
  const cream = "#f8f4ec";
  return <div aria-hidden="true" className="grid gap-2 rounded-xl p-3 text-xs" style={{ backgroundColor: result.primary, color: cream }}>
    <div className="rounded-md px-2 py-1 text-center" style={{ backgroundColor: hexOf(t.announcement) }}>{ar ? "تحديث: مفتوح حتى ١١ مساءً" : "Update: open until 11 PM"}</div>
    <div className="flex items-center justify-between">
      <span className="text-sm font-semibold">{ar ? "عروض اليوم" : "Today's offers"}</span>
      <span style={{ color: result.accent }}>{ar ? "٣ عروض" : "3 offers"}</span>
    </div>
    <div className="flex items-center justify-between rounded-lg px-2 py-2" style={{ backgroundColor: `rgb(${t.gLift.join(" ")})` }}>
      <span>{ar ? "فلات وايت" : "Flat white"}<b className="ms-2" style={{ color: result.accent }}>85 EGP</b></span>
      <span className="rounded-md px-2 py-0.5 font-semibold" style={{ backgroundColor: result.accent, color: hexOf(t.ink) }}>+</span>
    </div>
    <div className="rounded-md px-2 py-1.5 text-center font-semibold" style={{ backgroundColor: result.accent, color: result.primary }}>{ar ? "اطلب العرض" : "Get offer"}</div>
    <div className="rounded-md px-2 py-1.5 font-semibold" style={{ backgroundColor: "#e7dac3", color: result.primary }}>{ar ? "اتصل · واتساب · الموقع" : "Call · WhatsApp · Directions"}</div>
    <div className="rounded-md px-2 py-1.5 font-semibold" style={{ backgroundColor: cream, color: result.primary }}>{ar ? "سلتك" : "Your cart"}</div>
  </div>;
}

/** Every contrast pair, grouped by page, with its ratio against the minimum. */
export function PaletteChecks({ pairs, locale }: { pairs: PairResult[]; locale: Locale }) {
  const ar = locale === "ar";
  const failing = pairs.filter((pair) => !pair.passes).length;
  return <details className="rounded-lg border p-3 text-sm" open={failing > 0}>
    <summary className="cursor-pointer font-medium">
      {failing === 0
        ? (ar ? `كل فحوص القراءة ناجحة (${pairs.length})` : `All ${pairs.length} readability checks pass`)
        : (ar ? `${failing} من ${pairs.length} فحوص لا تنجح` : `${failing} of ${pairs.length} readability checks fail`)}
    </summary>
    {(Object.keys(pageNames) as PalettePage[]).map((page) => <div key={page} className="mt-2 grid gap-1">
      <p className="text-xs font-semibold text-muted-foreground">{pageNames[page][ar ? 1 : 0]}</p>
      <ul className="grid gap-1">{pairs.filter((pair) => pair.page === page).map((pair) => <li key={pair.id} className="flex items-start gap-2">
        {pair.passes ? <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <X aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />}
        <span className="flex-1">{ar ? pairNamesAr[pair.id] ?? pair.label : pair.label}</span>
        <span className="font-mono text-xs" aria-label={ar ? `النسبة ${pair.ratio} والحد ${pair.minimum}` : `ratio ${pair.ratio}, needs ${pair.minimum}`}>{pair.ratio.toFixed(2)} / {pair.minimum}</span>
      </li>)}</ul>
    </div>)}
  </details>;
}

/** Create or edit form. Saves the readable colours, never the raw input. */
export function PaletteCreator({ palette, locale, onDone, onCancel }: { palette: StaffPalette | null; locale: Locale; onDone: (message: string) => void; onCancel: () => void }) {
  const canManage = useAllowed("palettes:manage");
  const ar = locale === "ar";
  const [nameEn, setNameEn] = useState(palette?.nameEn ?? "");
  const [nameAr, setNameAr] = useState(palette?.nameAr ?? "");
  const [brand, setBrand] = useState((palette?.primaryColor ?? "#5b2333").toLowerCase());
  const [ownAccent, setOwnAccent] = useState(Boolean(palette));
  const [accent, setAccent] = useState((palette?.secondaryColor ?? "#c8a45d").toLowerCase());
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const result = useMemo(() => paletteFromBrand(brand, ownAccent ? accent : null), [brand, ownAccent, accent]);
  const movedMain = result.primary !== brand;
  const movedAccent = ownAccent && result.accent !== accent;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!result.passes) return;
    setPending(true); setStatus("");
    const input = { nameEn: nameEn.trim(), nameAr: nameAr.trim(), primaryColor: result.primary, secondaryColor: result.accent };
    try {
      if (palette) await staffApi.updatePalette(palette.id, { ...input, expectedRevision: palette.revision }); else await staffApi.createPalette(input);
      onDone(`${ar ? "تم حفظ اللوحة." : "Palette saved."} ${republishNote(locale)}`);
    } catch (error) { setStatus(failed(error).message); } finally { setPending(false); }
  }

  return <form className="grid gap-3" onSubmit={save} aria-label={palette ? (ar ? "تعديل اللوحة" : "Edit palette") : (ar ? "لوحة جديدة" : "New palette")}>
    <label className="grid gap-1.5 text-sm font-medium">{ar ? "الاسم بالإنجليزية" : "English name"}<Input value={nameEn} required maxLength={100} onChange={(event) => setNameEn(event.target.value)} /></label>
    <label className="grid gap-1.5 text-sm font-medium">{ar ? "الاسم بالعربية" : "Arabic name"}<Input dir="rtl" value={nameAr} required maxLength={100} onChange={(event) => setNameAr(event.target.value)} /></label>
    <ColorField label={ar ? "لون العلامة" : "Brand colour"} value={brand} onChange={setBrand} />
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-primary" checked={ownAccent} onChange={(event) => setOwnAccent(event.target.checked)} />{ar ? "أختار لون التمييز بنفسي" : "I'll pick the accent colour myself"}</label>
    {ownAccent && <ColorField label={ar ? "لون التمييز" : "Accent colour"} value={accent} onChange={setAccent} />}
    <div className="grid gap-1 text-sm">
      <p className="font-medium">{ar ? "الألوان التي سيراها الزوار" : "Colours guests will see"}</p>
      <p className="flex items-center gap-2 font-mono text-xs">
        <span className="inline-block size-5 rounded-full border" style={{ backgroundColor: result.primary }} />{result.primary}
        <span className="ms-2 inline-block size-5 rounded-full border" style={{ backgroundColor: result.accent }} />{result.accent}
      </p>
      {movedMain && <p className="text-muted-foreground">{ar ? `غمّقنا اللون الأساسي من ${brand} إلى ${result.primary} ليُقرأ النص.` : `The main colour is darkened from ${brand} to ${result.primary} so text reads on it.`}</p>}
      {movedAccent && <p className="text-muted-foreground">{ar ? `فتّحنا لون التمييز من ${accent} إلى ${result.accent}.` : `The accent is lightened from ${accent} to ${result.accent} so it reads with the main colour.`}</p>}
      {!ownAccent && <p className="text-muted-foreground">{ar ? "لون التمييز مقترح من لون العلامة." : "The accent is suggested from the brand colour."}</p>}
    </div>
    <PaletteGuestPreview result={result} locale={locale} />
    <PaletteChecks pairs={result.pairs} locale={locale} />
    {!result.passes && <p role="alert" className="text-sm text-destructive">{ar ? "لا يمكن جعل هذه الألوان مقروءة. جرّب لون علامة أغمق أو لون تمييز آخر." : "These colours can't be made readable. Try a darker brand colour or another accent."}</p>}
    <div className="flex flex-wrap items-center gap-2">
      <Button type="submit" disabled={!canManage || pending || !result.passes || !nameEn.trim() || !nameAr.trim()}>{pending ? (ar ? "جارٍ الحفظ…" : "Saving…") : palette ? (ar ? "حفظ التغييرات" : "Save changes") : (ar ? "إنشاء اللوحة" : "Create palette")}</Button>
      {palette && <Button type="button" variant="ghost" onClick={onCancel}>{ar ? "إلغاء" : "Cancel"}</Button>}
    </div>
    {canManage && !pending && <StillNeeded locale={locale} items={[!nameEn.trim() && (ar ? "الاسم بالإنجليزية" : "English name"), !nameAr.trim() && (ar ? "الاسم بالعربية" : "Arabic name")]} />}
    {status && <p role="alert" className="text-sm text-destructive">{status}</p>}
  </form>;
}
