// Owns what sits behind the offer card's "Edit": "Name and more" (items, name and text in both languages, sticker words,
// the lines for things not on the menu, and tags, ready time and crossed-out price), and the window that adds one such
// line. Excludes ending the offer (offer-card.tsx, handed in) and saving (offers-editor.tsx).
import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { plainDigits, priceProblem, readHundredths } from "@/apps/owner/number-text";
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { money } from "@/apps/owner/screens/catalog/offer-view";
import { QuietLine, SheetFrame, useFocusWrong } from "@/apps/owner/screens/catalog/sheet-parts";
import { arMinuteWord } from "@/workers/phase1-foundation/src/domain/arabic-minutes";
import { OFFER_STICKER_TEXT_MAX, isOfferStickerKind } from "@/workers/phase1-foundation/src/domain/offer-stickers";
import { pick, type Locale } from "../copy";
import { TEXT_LIMITS, offerDescriptionMax } from "../text-limits";
import { Chips, Field } from "./controls";
import { INCLUDE_TEXT_MAX, OFFER_TAGS, itemsSum, oldPrice, readyMinutesProblem, type Editing, type OfferLine } from "./offer-draft";

const lineText = (line: OfferLine, locale: Locale) => line[locale] || line.en || line.ar || "";

export function OfferMore({ locale, unit, products, editing, names, set, problem, ending, onItems, onBack }: {
  locale: Locale; unit: string; products: readonly CatalogProduct[]; editing: Editing;
  /** The items' names, as one line. */
  names: string;
  set: (patch: Partial<Editing>) => void; problem: string | null;
  /** How a saved offer is ended; null for a new one. */
  ending: ReactNode; onItems: () => void; onBack: () => void;
}) {
  const [extra, setExtra] = useState(false);
  // A save refused for the missing name opens this view with the name box marked and the cursor in it.
  const unnamed = Boolean(problem) && !editing.title.trim() && !editing.titleAr.trim();
  const boxes = useFocusWrong(unnamed ? problem : null);
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;
  const sum = itemsSum(editing.productIds, products);
  const before = oldPrice(editing, products);
  const beforeShown = editing.autoBefore ? before === null ? "" : String(before / 100) : editing.priceBefore;
  const beforeError = editing.autoBefore ? null : priceProblem(editing.priceBefore, locale);
  const readyError = readyMinutesProblem(editing.readyMinutes, locale);
  const price = readHundredths(editing.price);
  const canUseSum = !editing.autoBefore && sum !== null && (typeof price !== "number" || sum > price);

  return <SheetFrame locale={locale} inline title={pick(locale, "Name and more", "الاسم والمزيد")} onClose={onBack}
    footer={<>{problem && <p id="offer-problem" role="alert" className="text-sm text-destructive">{problem}</p>}
      <Button type="button" size="touch-lg" data-help="offers.more.done" className="w-full text-base font-semibold" onClick={onBack}>{pick(locale, "Done", "تم")}</Button></>}>
    <button type="button" data-help="offers.items" onClick={onItems} className="flex min-h-14 items-center gap-3 rounded-xl border px-3 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <span className="grid min-w-0 flex-1"><span className="text-sm font-semibold">{pick(locale, "Items", "الأصناف")}</span><span dir="auto" className="truncate text-sm text-muted-foreground">{names}</span></span>
      <Next aria-hidden="true" className="size-4 shrink-0" />
    </button>
    <div ref={boxes} className="contents">
    <Field id="bundle-title" label={pick(locale, "Name", "الاسم")} counter={{ value: editing.title, max: TEXT_LIMITS.offerTitle.max }}>
      <Input id="bundle-title" dir="auto" value={editing.title} aria-invalid={unnamed} aria-describedby={unnamed ? "offer-problem" : undefined} maxLength={TEXT_LIMITS.offerTitle.max} className="h-11" onChange={(event) => set({ title: event.target.value, autoTitle: false })} /></Field>
    <Field id="bundle-title-ar" label={pick(locale, "Name in Arabic (optional)", "الاسم بالعربية (اختياري)")} counter={{ value: editing.titleAr, max: TEXT_LIMITS.offerTitle.max }}>
      <Input id="bundle-title-ar" dir="rtl" value={editing.titleAr} maxLength={TEXT_LIMITS.offerTitle.max} className="h-11" onChange={(event) => set({ titleAr: event.target.value, autoTitle: false })} /></Field>
    </div>
    <Field id="bundle-description" label={pick(locale, "Text under the name (optional)", "نص تحت الاسم (اختياري)")} counter={{ value: editing.description, max: offerDescriptionMax(editing.title) }}>
      <Input id="bundle-description" dir="auto" value={editing.description} maxLength={TEXT_LIMITS.offerDescription.max} className="h-11" onChange={(event) => set({ description: event.target.value })} /></Field>
    <Field id="bundle-description-ar" label={pick(locale, "The same in Arabic (optional)", "نفس النص بالعربية (اختياري)")} counter={{ value: editing.descriptionAr, max: offerDescriptionMax(editing.titleAr) }}>
      <Input id="bundle-description-ar" dir="rtl" value={editing.descriptionAr} maxLength={TEXT_LIMITS.offerDescription.max} className="h-11" onChange={(event) => set({ descriptionAr: event.target.value })} /></Field>
    {isOfferStickerKind(editing.badge) && <div className="grid grid-cols-2 items-end gap-2">
      <Field id="sticker-text-en" label={pick(locale, "Sticker words (English)", "كلمات الملصق (إنجليزي)")}>
        <Input id="sticker-text-en" dir="ltr" value={editing.stickerText.en} maxLength={OFFER_STICKER_TEXT_MAX} className="h-11" onChange={(event) => set({ stickerText: { ...editing.stickerText, en: event.target.value }, autoBadge: false })} /></Field>
      <Field id="sticker-text-ar" label={pick(locale, "Sticker words (Arabic)", "كلمات الملصق (عربي)")}>
        <Input id="sticker-text-ar" dir="rtl" value={editing.stickerText.ar} maxLength={OFFER_STICKER_TEXT_MAX} className="h-11" onChange={(event) => set({ stickerText: { ...editing.stickerText, ar: event.target.value }, autoBadge: false })} /></Field>
    </div>}
    {editing.lines.length > 0 && <div className="grid gap-1">
      <span className="text-sm font-medium">{pick(locale, "Also on the card", "وأيضًا على البطاقة")}</span>
      <ul className="grid">{editing.lines.map((line, at) => <li key={at} className="flex items-center gap-2 border-b">
        <span dir="auto" className="min-w-0 flex-1 break-words text-sm">{lineText(line, locale)}</span>
        <Button type="button" variant="ghost" size="touch-icon" aria-label={pick(locale, `Remove ${lineText(line, locale)}`, `احذف ${lineText(line, locale)}`)} onClick={() => set({ lines: editing.lines.filter((_, index) => index !== at) })}><X aria-hidden="true" /></Button>
      </li>)}</ul>
    </div>}
    <QuietLine label={pick(locale, "Tags, ready time, old price", "الوسوم، الجاهزية، السعر القديم")} value="" help="offers.extra" bad={Boolean(beforeError || readyError)}
      open={extra || Boolean(beforeError || readyError || problem)} onToggle={() => setExtra((open) => !open)}>
      <div className="grid gap-4">
        <div className="grid gap-1.5">
          <span className="text-sm font-medium">{pick(locale, "Tags in the item window", "الوسوم في نافذة العنصر")}</span>
          <Chips label={pick(locale, "Tags in the item window", "الوسوم في نافذة العنصر")} selected={editing.tags}
            options={OFFER_TAGS.map((tag) => ({ value: tag.id as string, label: locale === "en" ? tag.en : tag.ar }))}
            onToggle={(id, on) => set({ tags: on ? [...editing.tags, id] : editing.tags.filter((entry) => entry !== id) })} />
        </div>
        <Field id="bundle-ready-in" label={pick(locale, "Ready in (optional)", "الجاهزية خلال (اختياري)")} hint={pick(locale, "Guests see roughly how long it takes. Empty hides it.", "يرى العميل المدة التقريبية. اتركه فارغًا لإخفائها.")} {...(readyError ? { error: readyError } : {})}>
          <div className="flex items-center gap-2"><Input id="bundle-ready-in" inputMode="numeric" value={editing.readyMinutes} aria-invalid={Boolean(readyError)} className="h-11 w-24" onChange={(event) => set({ readyMinutes: plainDigits(event.target.value) })} /><span className="text-sm text-muted-foreground">{pick(locale, "minutes", arMinuteWord(Number(editing.readyMinutes)))}</span></div></Field>
        <Field id="bundle-price-before" label={pick(locale, `Crossed-out price (${unit})`, `السعر المشطوب (${unit})`)} hint={pick(locale, "Shown crossed out beside the offer price. Empty shows none.", "يظهر مشطوبًا بجانب سعر العرض. اتركه فارغًا بلا شطب.")} {...(beforeError ? { error: beforeError } : {})}>
          <Input id="bundle-price-before" inputMode="decimal" value={beforeShown} aria-invalid={Boolean(beforeError)} className="h-11 w-40 tabular-nums" onChange={(event) => set({ autoBefore: false, priceBefore: plainDigits(event.target.value) })} /></Field>
        {canUseSum && <Button type="button" variant="outline" size="touch" className="h-auto min-h-11 justify-self-start whitespace-normal" onClick={() => set({ autoBefore: true })}>
          {pick(locale, `Use what the items cost: ${money(sum!)} ${unit}`, `استخدم سعر الأصناف: ${money(sum!)} ${unit}`)}</Button>}
      </div>
    </QuietLine>
    {ending}
  </SheetFrame>;
}

/** "Something not on your menu": one line, in the page's language first. */
export function OfferLineView({ locale, first, onAdd, onBack }: { locale: Locale; first: Locale | undefined; onAdd: (line: OfferLine) => void; onBack: () => void }) {
  const [line, setLine] = useState({ en: "", ar: "" });
  const order = (first ?? locale) === "ar" ? ["ar", "en"] as const : ["en", "ar"] as const;
  const en = line.en.trim(), ar = line.ar.trim();
  const ready = first ? Boolean(line[first].trim()) : Boolean(en || ar);
  const add = () => { if (ready) onAdd({ ...(en ? { en } : {}), ...(ar ? { ar } : {}) }); };
  return <SheetFrame locale={locale} inline title={pick(locale, "Something not on your menu", "شيء ليس في قائمتك")} onClose={onBack}
    footer={<Button type="button" size="touch-lg" data-help="offers.line.add" className="w-full text-base font-semibold" disabled={!ready} onClick={add}>{pick(locale, "Add", "أضف")}</Button>}>
    {order.map((lang, at) => <Input key={lang} autoFocus={at === 0} dir={lang === "ar" ? "rtl" : "ltr"} maxLength={INCLUDE_TEXT_MAX} value={line[lang]} className="h-11"
      aria-label={lang === "en" ? pick(locale, "In English", "بالإنجليزية") : pick(locale, "In Arabic", "بالعربية")}
      placeholder={lang === "en" ? "In English, like Free biscuit" : "بالعربية، مثل بسكويت مجاني"}
      onChange={(event) => setLine({ ...line, [lang]: event.target.value })}
      onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(); } }} />)}
    <p className="text-sm text-muted-foreground">{pick(locale, "It is a line on the offer card. Guests do not pick it.", "سطر على بطاقة العرض. العميل لا يختاره.")}</p>
  </SheetFrame>;
}
