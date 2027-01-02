// Owns "Sold out today" for the whole menu (docs/specs/ui-refactor/PRODUCTS_SCREEN.md, P-6): one line above the first
// category, shown only when something is sold out, and its window with "Sell again" for each item and one button for all.
// Reads nothing of its own: the products already carry soldOutUntilUtc.
import { useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { SheetDescription } from "@/apps/shared/components/ui/sheet";
import { asError, TourButton } from "../../ui";
import { isSoldOutNow, sellAllAgain, setSoldOut, soldOutNote, type SoldOutResult } from "../live-editor/editors/sold-out-switch";
import type { CatalogProduct, Locale } from "./catalog-model";
import { nameOf, ProductThumb } from "./product-row";
import { BottomSheet, SheetFrame } from "./sheet-parts";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

const arabicAll = ["الثلاثة", "الأربعة", "الخمسة", "الستة", "السبعة", "الثمانية", "التسعة", "العشرة"];

export function sellAllLabel(count: number, locale: Locale): string {
  if (locale === "en") return `Sell all ${count} again`;
  if (count === 2) return "أعد بيع الصنفين";
  const word = arabicAll[count - 3];
  return word ? `أعد بيع الأصناف ${word}` : `أعد بيع كل الأصناف (${count})`;
}

type Props = {
  businessId: string; pageId: string; locale: Locale; products: CatalogProduct[];
  /** These items are on sale again. */
  onSelling: (ids: string[]) => void;
  /** Said on the page once the window has closed by itself. */
  onDone: (words: string) => void;
};

export function SoldOutToday({ businessId, pageId, locale, products, onSelling, onDone }: Props) {
  const [open, setOpen] = useState(false);
  // The id being sent, "all", or nothing.
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState({ words: "", failed: false });
  const soldOut = products.filter((product) => isSoldOutNow(product.soldOutUntilUtc));
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;

  async function sell(of: string, ids: string[], request: () => Promise<SoldOutResult>) {
    if (busy) return;
    setBusy(of); setNote({ words: "", failed: false });
    try {
      const result = await request();
      const words = result.live && ids.length > 1 ? text(locale, "Guests can order them again.", "يمكن للعملاء طلبها مرة أخرى.") : soldOutNote(result, locale);
      onSelling(ids);
      if (ids.length >= soldOut.length) { setOpen(false); onDone(words); }
      else setNote({ words: result.live ? "" : words, failed: false });
    } catch (reason) {
      setNote({ words: asError(reason).message || text(locale, "It could not be changed. Try again.", "تعذر التغيير. حاول مرة أخرى."), failed: true });
    } finally {
      setBusy("");
    }
  }

  if (!soldOut.length) return null;
  return <>
    <button type="button" data-testid="sold-out-today" data-help="catalog.sold-out-today" aria-haspopup="dialog" onClick={() => { setNote({ words: "", failed: false }); setOpen(true); }}
      className="mt-2 flex min-h-12 w-full items-center justify-between gap-3 rounded-lg bg-muted px-3 text-start text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.99]">
      <span className="font-semibold">{text(locale, "Sold out today", "نفد اليوم")} · <span className="tabular-nums">{soldOut.length}</span></span>
      <span className="flex items-center gap-1 text-muted-foreground">{text(locale, "See all", "عرض الكل")}<Next aria-hidden="true" className="size-4" /></span>
    </button>
    {open && <BottomSheet locale={locale} onClose={() => setOpen(false)}>
      <SheetFrame locale={locale} title={text(locale, "Sold out today", "نفد اليوم")} onClose={() => setOpen(false)} tour={<TourButton sub="catalog-sold-out" />}
        footer={soldOut.length > 1 && <Button type="button" size="touch-lg" data-testid="sell-all-again" data-help="tour.sold-out.all" className="w-full text-base font-semibold" disabled={Boolean(busy)} focusableWhenDisabled={busy === "all"}
          aria-label={busy === "all" ? text(locale, "Saving…", "جارٍ الحفظ…") : undefined}
          onClick={() => { const ids = soldOut.map((product) => product.id); void sell("all", ids, () => sellAllAgain(businessId, pageId, ids)); }}>
          {busy === "all" ? <Loader2 aria-hidden="true" className="size-5 motion-safe:animate-spin" /> : sellAllLabel(soldOut.length, locale)}
        </Button>}>
        <SheetDescription data-help="tour.sold-out.until" className="text-sm text-muted-foreground">{text(locale, "Customers can’t order these. They come back by themselves at 4 AM.", "لا يمكن للعملاء طلبها. تعود وحدها الساعة 4 صباحًا.")}</SheetDescription>
        <ul className="grid divide-y" data-help="catalog.sold-out.sheet">
          {soldOut.map((product) => <li key={product.id} data-help="tour.sold-out.item" className="flex items-center gap-3 py-2">
            <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={product} className="size-12" />
            <span className="min-w-0 flex-1 break-words text-sm font-semibold">{nameOf(product, locale)}</span>
            <Button type="button" variant="outline" size="touch" className="shrink-0 font-semibold" data-help="catalog.sold-out.again" disabled={Boolean(busy)} focusableWhenDisabled={busy === product.id}
              aria-label={text(locale, `Sell ${nameOf(product, locale)} again`, `إعادة بيع ${nameOf(product, locale)}`)}
              onClick={() => void sell(product.id, [product.id], () => setSoldOut(businessId, pageId, product.id, false))}>
              {busy === product.id ? <Loader2 aria-hidden="true" className="size-4 motion-safe:animate-spin" /> : text(locale, "Sell again", "إعادة البيع")}
            </Button>
          </li>)}
        </ul>
        {note.words && <p role={note.failed ? "alert" : "status"} className={note.failed ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{note.words}</p>}
      </SheetFrame>
    </BottomSheet>}
  </>;
}
