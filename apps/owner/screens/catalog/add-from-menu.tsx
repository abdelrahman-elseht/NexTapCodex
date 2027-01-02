// Owns the window behind "Add here" then "From your menu": the menu to tick (item-ticks.tsx), then "Add N items". The items
// already in the category stand ticked and cannot be ticked again. index.tsx saves and offers Undo.
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { TourButton } from "@/apps/owner/ui";
import { arCount, enCount } from "@/apps/shared/plural";
import type { CatalogCategory, CatalogProduct, Locale } from "./catalog-model";
import { ItemTicks } from "./item-ticks";
import { BottomSheet, SheetFrame } from "./sheet-parts";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

type Props = {
  businessId: string; pageId: string; locale: Locale;
  /** The category being filled. */
  category: CatalogCategory;
  categories: CatalogCategory[]; products: CatalogProduct[]; saving: boolean;
  /** Why the last press saved nothing. */
  error: string;
  onAdd: (ids: string[]) => void; onClose: () => void;
  /** Something is ticked and not added yet (the screen's LeaveGuard asks before it is lost). */
  onDirty?: ((dirty: boolean) => void) | undefined;
};

export function AddFromMenu({ businessId, pageId, locale, category, categories, products, saving, error, onAdd, onClose, onDirty }: Props) {
  const [ticked, setTicked] = useState<string[]>([]);
  const name = category.title[locale] || category.title.en || category.title.ar || category.id;
  const holds = (product: CatalogProduct) => Boolean(product.categoryIds?.includes(category.id));
  // Counted from the menu as it is now: an item deleted or added elsewhere meanwhile is not sent.
  const chosen = products.filter((product) => ticked.includes(product.id) && !holds(product)).map((product) => product.id);
  const count = chosen.length;
  useEffect(() => { onDirty?.(count > 0); }, [count > 0]);
  useEffect(() => () => onDirty?.(false), []);

  return <BottomSheet locale={locale} onClose={onClose}>
    <SheetFrame locale={locale} title={text(locale, `Add to ${name}`, `أضف إلى ${name}`)} onClose={onClose} tour={<TourButton sub="catalog-from-menu" />}
      footer={<>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="button" size="touch-lg" data-help="tour.from-menu.add" className="w-full text-base font-semibold" disabled={!count || saving} onClick={() => onAdd(chosen)}>
          {saving ? text(locale, "Saving…", "جارٍ الحفظ…")
            : !count ? text(locale, "Tick the items to add", "علّم على المنتجات لإضافتها")
              : text(locale, `Add ${enCount(count, "item")}`, `أضف ${arCount(count, ["منتجًا واحدًا", "منتجين", "منتجات", "منتجًا"])}`)}
        </Button>
      </>}>
      <ItemTicks businessId={businessId} pageId={pageId} locale={locale} categories={categories} products={products} ticked={ticked}
        fixed={(product) => holds(product) ? { on: true, why: text(locale, `Already in ${name}`, `موجود في ${name}`) } : null}
        onToggle={(id) => setTicked((now) => now.includes(id) ? now.filter((one) => one !== id) : [...now, id])} />
    </SheetFrame>
  </BottomSheet>;
}
