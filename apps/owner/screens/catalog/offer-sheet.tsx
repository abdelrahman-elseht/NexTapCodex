// Owns the sheet that opens from a product's Offer on the list: no offer, percent off or a new price, what the customer
// pays, the start and end, and the title, text and label. The choice and its saving belong to use-offers.ts. An offer
// that also holds other products or was built in the Offers editor is only shown, so it is never changed by accident.
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { cn } from "@/apps/shared/utils";
import { plainDigits } from "@/apps/owner/number-text";
import { pathFor } from "../../ui";
import { Chips, Field, Segmented } from "../live-editor/editors/controls";
import { OFFER_BADGES, offerAmountProblem, type OfferChoice } from "../live-editor/editors/offer-fields";
import type { OfferSchedule } from "../live-editor/editors/offers-api";
import { customerPays, isOwnOffer, money, shortDay } from "./offer-view";
import { nameOf, ProductThumb } from "./product-row";
import type { CatalogProduct, Locale } from "./catalog-model";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

/** A quiet line with its current value; pressing it opens its fields in place. */
function Line({ label, value, open, onToggle, help, children }: { label: string; value: string; open: boolean; onToggle: () => void; help: string; children: ReactNode }) {
  return <div className="border-t">
    <button type="button" aria-expanded={open} data-help={help} onClick={onToggle} className="flex min-h-12 w-full items-center justify-between gap-3 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <span className="text-sm font-medium">{label}</span>
      <span className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground"><span className="truncate">{value}</span>
        <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0", open && "rotate-180")} /></span>
    </button>
    {open && <div className="pb-3">{children}</div>}
  </div>;
}

function whenShown(value: string | undefined, locale: Locale): string | null {
  const at = value ? new Date(value) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  return `${shortDay(at.toISOString(), locale, Date.now())}, ${new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { hour: "2-digit", minute: "2-digit" }).format(at)}`;
}

export type OfferSheetProps = {
  businessId: string; pageId: string; locale: Locale; currency: string; product: CatalogProduct; offer: OfferSchedule | null;
  choice: OfferChoice; onChoice: (next: OfferChoice) => void; busy: boolean; error: string; onSave: () => void; onClose: () => void;
  /** The name of another product in a shared offer. */
  productName: (id: string) => string;
};

export function OfferSheet({ businessId, pageId, locale, currency, product, offer, choice, onChoice, busy, error, onSave, onClose, productName }: OfferSheetProps) {
  const [open, setOpen] = useState<"starts" | "ends" | "words" | null>(null);
  const toggle = (line: "starts" | "ends" | "words") => setOpen((now) => now === line ? null : line);
  const shared = offer !== null && !isOwnOffer(offer);
  const set = (patch: Partial<OfferChoice>) => onChoice({ ...choice, ...patch });
  const pays = customerPays(choice, product.priceMinor);
  const problem = choice.mode !== "none" && choice.amount.trim() ? offerAmountProblem(choice, locale) : null;
  const tooHigh = choice.mode === "price" && pays !== null && product.priceMinor !== null && pays >= product.priceMinor;
  const amountLabel = choice.mode === "percent" ? text(locale, "Percent off", "نسبة الخصم") : text(locale, "New price", "السعر الجديد");
  const words = [choice.title, choice.description].filter((entry) => entry?.trim()).join(" · ")
    || OFFER_BADGES.find((badge) => badge.value === choice.badge)?.[locale] || text(locale, "None", "بلا");

  return <Sheet open onOpenChange={(next) => { if (!next && !busy) onClose(); }}>
    <SheetContent side="bottom" dir={locale === "ar" ? "rtl" : "ltr"} showCloseButton={false} className="mx-auto max-h-[92dvh] w-full max-w-lg gap-0 rounded-t-2xl">
      <div data-help="catalog.offer" className="grid gap-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-3">
          <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={product} />
          <div className="min-w-0 flex-1">
            <SheetTitle className="break-words text-base font-semibold">{nameOf(product, locale)}</SheetTitle>
            <p className="text-sm text-muted-foreground">{product.priceMinor === null ? text(locale, "No price", "بلا سعر") : `${money(product.priceMinor)} ${currency}`}</p>
          </div>
          <Button type="button" variant="secondary" size="touch" disabled={busy} onClick={onClose}>{text(locale, "Close", "إغلاق")}</Button>
        </div>
        {shared ? <div data-help="catalog.offer.shared" className="grid gap-2 text-sm">
          <p>{offer.draft.productIds.length > 1
            ? text(locale, `This product is in an offer with other products: ${offer.draft.productIds.filter((id) => id !== product.id).map(productName).join(", ")}.`, `هذا المنتج في عرض مع منتجات أخرى: ${offer.draft.productIds.filter((id) => id !== product.id).map(productName).join("، ")}.`)
            : text(locale, "This offer was made in the Offers editor and holds more than this sheet can.", "هذا العرض أُنشئ من محرر العروض ويحمل أكثر مما تعرضه هذه النافذة.")}</p>
          <p className="text-muted-foreground">{text(locale, "Change it on Pages: press the menu in the preview, then Offers.", "غيّره من «الصفحات»: اضغط القائمة في المعاينة ثم «العروض».")}</p>
          <Link to={pathFor(businessId, pageId, "pages")} className="inline-flex min-h-11 w-fit items-center font-medium underline underline-offset-4">{text(locale, "Open Pages", "افتح الصفحات")}</Link>
        </div> : <>
          <Segmented label={text(locale, "Offer", "العرض")} value={choice.mode} onChange={(mode) => set({ mode })} options={[
            { value: "none", label: text(locale, "No offer", "بلا عرض") },
            { value: "percent", label: text(locale, "% off", "خصم %") },
            { value: "price" as const, label: text(locale, "New price", "سعر جديد") },
          ]} />
          {choice.mode !== "none" && <>
            <Field id="offer-amount" label={amountLabel} {...(problem ? { error: problem } : {})}>
              <div className="flex items-center gap-2">
                <Input id="offer-amount" data-help="catalog.offer.amount" inputMode="decimal" autoComplete="off" value={choice.amount} aria-invalid={Boolean(problem || tooHigh)}
                  onChange={(event) => set({ amount: plainDigits(event.target.value) })} className="h-12 text-lg font-semibold tabular-nums" />
                <span className="text-sm text-muted-foreground">{choice.mode === "percent" ? "%" : currency}</span>
              </div>
            </Field>
            {tooHigh ? <p role="alert" className="text-sm text-destructive">{text(locale, "The new price must be lower than the price.", "يجب أن يكون السعر الجديد أقل من السعر.")}</p>
              : pays !== null && <p className="text-sm text-muted-foreground">{product.priceMinor === null
                ? text(locale, `Customer pays ${money(pays)}.`, `يدفع العميل ${money(pays)}.`)
                : text(locale, `Customer pays ${money(pays)} instead of ${money(product.priceMinor)}.`, `يدفع العميل ${money(pays)} بدلًا من ${money(product.priceMinor)}.`)}</p>}
            <div>
              <Line label={text(locale, "Starts", "يبدأ")} help="catalog.offer.starts" value={whenShown(choice.startsAt, locale) ?? text(locale, "Now", "الآن")} open={open === "starts"} onToggle={() => toggle("starts")}>
                <Input type="datetime-local" aria-label={text(locale, "Starts", "يبدأ")} value={choice.startsAt ?? ""} onChange={(event) => set({ startsAt: event.target.value })} className="h-11" />
                <p className="mt-1 text-xs text-muted-foreground">{text(locale, "Empty means now.", "فارغ يعني الآن.")}</p>
              </Line>
              <Line label={text(locale, "Ends", "ينتهي")} help="catalog.offer.ends" value={whenShown(choice.endsAt, locale) ?? text(locale, "After 7 days", "بعد 7 أيام")} open={open === "ends"} onToggle={() => toggle("ends")}>
                <Input type="datetime-local" aria-label={text(locale, "Ends", "ينتهي")} value={choice.endsAt ?? ""} onChange={(event) => set({ endsAt: event.target.value })} className="h-11" />
                <p className="mt-1 text-xs text-muted-foreground">{offer
                  ? text(locale, "Empty keeps the end it has now.", "الفارغ يُبقي موعد الانتهاء الحالي.")
                  : text(locale, "Empty means 7 days after the start.", "فارغ يعني بعد 7 أيام من البداية.")}</p>
              </Line>
              <Line label={text(locale, "Title, text, label", "العنوان والنص والشارة")} help="catalog.offer.words" value={words} open={open === "words"} onToggle={() => toggle("words")}>
                <div className="grid gap-3">
                  <Field id="offer-title" label={text(locale, "Title (optional)", "العنوان (اختياري)")}>
                    <Input id="offer-title" value={choice.title ?? ""} maxLength={80} onChange={(event) => set({ title: event.target.value })} className="h-11" />
                  </Field>
                  <Field id="offer-description" label={text(locale, "Description (optional)", "الوصف (اختياري)")}>
                    <Input id="offer-description" value={choice.description ?? ""} maxLength={160} onChange={(event) => set({ description: event.target.value })} className="h-11" />
                  </Field>
                  <Chips label={text(locale, "Badge", "الشارة")} selected={choice.badge ? [choice.badge] : []} options={OFFER_BADGES.map((badge) => ({ value: badge.value, label: badge[locale] }))}
                    onToggle={(badge) => set({ badge: choice.badge === badge ? null : badge })} />
                </div>
              </Line>
            </div>
          </>}
          {choice.mode === "none" && offer && <p className="text-sm text-muted-foreground">{offer.onPage
            ? text(locale, "Customers stop seeing this offer at once.", "يتوقف ظهور هذا العرض للعملاء فورًا.")
            : text(locale, "The offer is removed.", "يُحذف العرض.")}</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="button" size="touch-lg" data-help="catalog.offer.save" className="w-full text-base font-semibold"
            disabled={busy || (choice.mode === "none" && !offer)} aria-busy={busy} onClick={onSave}>
            {busy ? text(locale, "Saving…", "جارٍ الحفظ…") : choice.mode === "none" && offer ? text(locale, "End offer", "أنهِ العرض") : text(locale, "Save offer", "احفظ العرض")}
          </Button>
        </>}
      </div>
    </SheetContent>
  </Sheet>;
}
