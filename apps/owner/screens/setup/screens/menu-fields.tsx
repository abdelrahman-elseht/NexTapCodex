// Owns the small pieces the menu screens of the new setup share: the two name boxes, a price box, a tick, a row of chips,
// one item's small photo and how a price is written. Excludes the screens and their windows.
import { Check } from "lucide-react";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { plainBox, readHundredths } from "@/apps/owner/number-text";
import type { CatalogCategory, CatalogProduct, Localized } from "@/apps/owner/screens/catalog/catalog-model";
import { money } from "@/apps/owner/screens/catalog/offer-view";
import { imageUrl, type EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { itemsIn, other, type Lang } from "./menu-model";

/** "95" or "12.50". */
export const priceWords = (minor: number) => money(minor).replace(/\.00$/, "");
/** What a price box holds: empty, a price, or not a price (undefined). */
export const readPrice = (typed: string) => readHundredths(typed);
export const priceText = (minor: number | null) => (minor === null ? "" : priceWords(minor));

/** The photo of a section or item as the owner app serves it, or "" when it has none. */
export function photoUrl(ctx: EditorContext, imageAssetId: string | null | undefined, type: "image/avif" | "image/webp" | null | undefined): string {
  return imageAssetId ? imageUrl(ctx, { src: "", alt: "", mediaAssetId: imageAssetId, mediaContentType: type ?? "image/avif" }) : "";
}

/** A section's picture: its own, else its first item's that has one, as the guest menu chooses. */
export function sectionPhoto(ctx: EditorContext, section: CatalogCategory, products: readonly CatalogProduct[]): string {
  if (section.imageAssetId) return photoUrl(ctx, section.imageAssetId, section.imageContentType);
  const item = itemsIn(products, section.id).find((product) => product.imageAssetId);
  return item ? photoUrl(ctx, item.imageAssetId, item.imageContentType) : "";
}

export function Thumb({ src, letter }: { src: string; letter: string }) {
  return (
    <span aria-hidden="true" className="grid size-11 shrink-0 place-content-center overflow-hidden rounded-xl bg-muted font-semibold text-muted-foreground uppercase">
      {src ? <img src={src} alt="" loading="lazy" decoding="async" className="size-11 object-cover" /> : letter}
    </span>
  );
}

export function Tick({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className={cn("grid size-6 shrink-0 place-content-center rounded-md border-2 transition-colors", on ? "border-foreground bg-foreground text-background" : "border-input")}>
      {on && <Check className="size-4" />}
    </span>
  );
}

/** Asks for the name in the page's language: the menu cannot be saved without it, and the other one is never put in its place. */
export const nameIt = (locale: Lang, language: Lang) => (language === "en" ? (locale === "en" ? "Name it in English." : "اكتب الاسم بالإنجليزية.")
  : (locale === "en" ? "Name it in Arabic." : "اكتب الاسم بالعربية."));

/** The name in both languages, the viewer's first. */
export function NameBoxes({ locale, value, onChange, wrong }: { locale: Lang; value: Localized; onChange: (next: Localized) => void; wrong?: Lang | null }) {
  return (
    <>
      {([locale, other(locale)] as const).map((lang) => (
        <label key={lang} className="grid gap-1 text-sm font-medium">
          {lang === "en" ? (locale === "en" ? "Name in English" : "الاسم بالإنجليزية") : (locale === "en" ? "Name in Arabic" : "الاسم بالعربية")}
          <Input dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} data-name={lang} maxLength={200} value={value[lang]} className="h-12 text-base" {...(wrong === lang ? { "aria-invalid": true } : {})}
            onChange={(event) => onChange({ ...value, [lang]: event.target.value })} />
        </label>
      ))}
    </>
  );
}

export function PriceBox({ label, value, onChange, wrong, className }: { label: string; value: string; onChange: (next: string) => void; wrong?: boolean; className?: string }) {
  return (
    <Input inputMode="decimal" dir="ltr" aria-label={label} placeholder={label} maxLength={12} value={value} className={cn("h-11 text-center text-base font-semibold", className)} {...(wrong ? { "aria-invalid": true } : {})}
      onChange={(event) => onChange(plainBox(event.target))} />
  );
}

export function Chips<Id extends string>({ label, list, chosen, onChoose }: { label: string; list: ReadonlyArray<{ id: Id; name: string }>; chosen: Id | null; onChoose: (id: Id) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {list.map((entry) => (
        <button key={entry.id} type="button" role="radio" aria-checked={entry.id === chosen} onClick={() => onChoose(entry.id)}
          className={cn("min-h-11 max-w-full rounded-xl px-4 text-sm font-medium break-words outline-none focus-visible:ring-3 focus-visible:ring-ring/50", entry.id === chosen ? "bg-foreground text-background" : "bg-muted")}>{entry.name}</button>
      ))}
    </div>
  );
}
