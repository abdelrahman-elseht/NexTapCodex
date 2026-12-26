// Owns "What is in the offer?": the menu with photos and prices, one tap a tick. An item in another offer running at the
// same time cannot be ticked, since a product is in one offer at a time; its row names that offer and opens it.
import { useState } from "react";
import { Check, Search } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { arCount } from "@/apps/shared/plural";
import { cn } from "@/apps/shared/utils";
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { money } from "@/apps/owner/screens/catalog/offer-view";
import { matches } from "@/apps/owner/screens/catalog/product-list";
import { nameOf, ProductThumb } from "@/apps/owner/screens/catalog/product-row";
import { SheetFrame } from "@/apps/owner/screens/catalog/sheet-parts";
import { pick } from "../copy";
import type { EditorContext } from "./photo-picker";

const ITEMS_MAX = 50;

export function OfferItems({ ctx, products, picked, taken, unit, onUse, onBack }: {
  ctx: EditorContext; products: readonly CatalogProduct[]; picked: readonly string[];
  /** Items in another offer that runs at the same time: that offer's name, and how to open it here when the card can. */
  taken: ReadonlyMap<string, { name: string; open?: (() => void) | undefined }>; unit: string;
  onUse: (productIds: string[]) => void; onBack: () => void;
}) {
  const { locale } = ctx;
  // An item no longer on the menu cannot be shown, so it is not kept.
  const [ids, setIds] = useState(() => picked.filter((id) => products.some((product) => product.id === id)));
  const [query, setQuery] = useState("");
  const shown = products.filter((product) => matches(product, query));
  const count = ids.length;
  const toggle = (id: string) => setIds((now) => now.includes(id) ? now.filter((entry) => entry !== id) : now.length >= ITEMS_MAX ? now : [...now, id]);
  const use = count === 1 ? pick(locale, "Use this item", "استخدم هذا الصنف")
    : pick(locale, `Use these ${count} items`, count === 2 ? "استخدم هذين الصنفين" : `استخدم ${arCount(count, ["صنف واحد", "صنفين", "أصناف", "صنف"])}`);

  return <SheetFrame locale={locale} inline title={pick(locale, "What is in the offer?", "ماذا يشمل العرض؟")} onClose={onBack}
    footer={<Button type="button" size="touch-lg" data-help="offers.use" className="w-full text-base font-semibold" disabled={!count} onClick={() => onUse(ids)}>
      {count ? use : pick(locale, "Tap the items", "اضغط على الأصناف")}</Button>}>
    <label className="relative block">
      <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={pick(locale, "Search your menu", "ابحث في قائمتك")} placeholder={pick(locale, "Search your menu", "ابحث في قائمتك")} className="h-11 ps-10" />
    </label>
    <ul data-help="offers.products" className="grid">
      {shown.map((product) => {
        const on = ids.includes(product.id), other = taken.get(product.id);
        return <li key={product.id} className="border-b">
          <button type="button" aria-pressed={on} disabled={!on && other !== undefined} onClick={() => toggle(product.id)}
            className="flex min-h-16 w-full items-center gap-3 py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60">
            <ProductThumb businessId={ctx.businessId} pageId={ctx.pageId} locale={locale} product={product} className="size-12" />
            <span className="grid min-w-0 flex-1"><span dir="auto" className="break-words text-sm font-semibold">{nameOf(product, locale)}</span>
              {product.priceMinor !== null && <span className="text-xs text-muted-foreground tabular-nums">{money(product.priceMinor)} {unit}</span>}
              {other && <span className="break-words text-xs text-muted-foreground">{pick(locale, `Already in “${other.name}”`, `موجود في «${other.name}»`)}{!other.open && pick(locale, ". Change it on the item in Products.", ". غيّره من الصنف في المنتجات.")}</span>}</span>
            <span aria-hidden="true" className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border-2", on ? "border-foreground bg-foreground text-background" : "border-input")}>{on && <Check className="size-4" />}</span>
          </button>
          {other?.open && <Button type="button" variant="link" className="-mt-1 ms-15 h-auto min-h-11 whitespace-normal px-0 text-start font-semibold underline" onClick={other.open}>
            {pick(locale, `Open “${other.name}”`, `افتح «${other.name}»`)}</Button>}
        </li>;
      })}
    </ul>
    {!shown.length && <p className="text-sm text-muted-foreground">{products.length ? pick(locale, "No product matches this search.", "لا يوجد منتج يطابق البحث.") : pick(locale, "You have no products yet. Add one first.", "ليس لديك منتجات بعد. أضف منتجًا أولًا.")}</p>}
    {count >= ITEMS_MAX && <p role="status" className="text-sm text-muted-foreground">{pick(locale, "An offer can hold up to 50 products.", "يمكن أن يضم العرض حتى 50 منتجًا.")}</p>}
  </SheetFrame>;
}
