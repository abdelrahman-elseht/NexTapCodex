// Owns one choice group drawn as the customer meets it, with its Edit: on a product's page and on the offer card.
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { isPricedChoice, type CatalogOption, type CatalogProduct, type Locale } from "./catalog-model";
import { money } from "./offer-view";
import { groupRule, shownChoice } from "./option-model";
import { ProductThumb } from "./product-row";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

/** One group as the customer meets it: its name, Required or Optional, how many, and the choices. */
export function GroupBox({ businessId, pageId, locale, currency, group, products, onEdit, bundle, plain }: {
  businessId: string; pageId: string; locale: Locale; currency: string; group: CatalogOption; products: CatalogProduct[]; onEdit: () => void;
  /** An offer's group: a choice that costs nothing more says so. */
  bundle?: boolean;
  /** An extra price written short ("+20"), as the new setup's drawing has it. */
  plain?: boolean;
}) {
  const rule = groupRule(group, locale);
  const name = group.title[locale] || group.title.en || group.title.ar || "";
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;
  // Choices sit two to a line while there is room; a menu item's photo and name need more of it.
  const photos = group.values.some((choice) => shownChoice(choice, products, locale).item?.imageAssetId);
  return <section data-help="catalog.product.group" data-help-item={group.id} aria-label={name} className="grid gap-1.5 rounded-2xl border px-3 py-2">
    <div className="flex items-center gap-2">
      <h3 dir="auto" className="min-w-0 break-words font-semibold">{name}</h3>
      <span className={cn("shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium", rule.required ? "border-foreground bg-foreground text-background" : "text-muted-foreground")}>{rule.word}</span>
      <Button type="button" variant="ghost" size="touch" data-help="catalog.product.group.edit" className="-me-2 ms-auto shrink-0 font-semibold" aria-label={text(locale, `Edit ${name}`, `عدّل ${name}`)} onClick={onEdit}>{text(locale, "Edit", "تعديل")}<Next aria-hidden="true" /></Button>
    </div>
    <p className="-mt-2.5 text-xs text-muted-foreground">{rule.pick}</p>
    <ul className={cn("grid gap-x-2 gap-y-2 pb-1", photos ? "grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))]" : "grid-cols-[repeat(auto-fill,minmax(min(100%,7rem),1fr))]")}>
      {group.values.map((choice, index) => {
        const shown = shownChoice(choice, products, locale);
        return <li key={index} className={cn("flex min-w-0 items-start gap-2", shown.soldOut && "opacity-60")}>
          <span aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0 border-2 border-input", group.selection === "multi" ? "rounded-[5px]" : "rounded-full")} />
          {/* A menu item shows its photo; a choice's own photo is the window's, not the chip's, as on the customer page. */}
          {shown.item?.imageAssetId && <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={shown.item} className="size-10" />}
          <span className="grid min-w-0 text-sm"><span dir="auto" className="break-words">{shown.name}</span>
            {shown.soldOut ? <span className="text-xs text-destructive">{text(locale, "Sold out", "نفد")}</span>
              : shown.price ? <span className="text-xs text-muted-foreground tabular-nums">+{plain ? money(shown.price).replace(/\.00$/, "") : `${money(shown.price)} ${currency}`}</span>
              : bundle && isPricedChoice(choice) && choice.priceMinorDelta === 0 ? <span className="text-xs text-muted-foreground">{text(locale, "Included", "ضمن السعر")}</span> : null}</span>
        </li>;
      })}
    </ul>
  </section>;
}
