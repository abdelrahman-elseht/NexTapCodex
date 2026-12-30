// Owns one product on the Products list: its photo and name (which open the product's page), the price box, and the strip
// with Offer, Ready in, Served and Sold out today. Emits draft updates; the offer is changed in its sheet (offer-sheet.tsx)
// and when it is served in its window (menu-times/served-sheet.tsx).
// An item in several categories has those once; under its other categories it is the short row (AlsoRow).
import { useState } from "react";
import { ChevronLeft, ChevronRight, ImageIcon } from "lucide-react";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { plainBox } from "@/apps/owner/number-text";
import { Switch } from "../live-editor/editors/controls";
import { useSoldOut } from "../live-editor/editors/sold-out-switch";
import { imageUrl } from "../live-editor/editors/photo-picker";
import { arMinutes } from "@/workers/phase1-foundation/src/domain/arabic-minutes";
import { hasPrepRoom, prepMinutesOf, prepWordsOf } from "@/workers/phase1-foundation/src/domain/prep-time";
import { priceBoxProblem, prepBoxProblem, priceText, prepText, typedPrep, typedPrice, type Boxes } from "./boxes";
import { needsMainPrice, noGuestPrice, type CatalogProduct, type Locale } from "./catalog-model";
import type { OfferCell } from "./offer-view";
import type { ServedCell } from "./served-view";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;
export const nameOf = (product: CatalogProduct, locale: Locale) => product.title[locale] || product.title.en || product.title.ar || product.productCode;

/** The product's small photo, loaded only when it nears the screen. */
export function ProductThumb({ businessId, pageId, locale, product, className }: {
  businessId: string; pageId: string; locale: Locale; product: CatalogProduct; className?: string;
}) {
  const src = product.imageAssetId ? imageUrl({ businessId, pageId, locale }, { src: "", alt: "", mediaAssetId: product.imageAssetId,
    ...(product.imageContentType ? { mediaContentType: product.imageContentType } : {}) }) : "";
  return <span className={cn("flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted", className)}>
    {src ? <img src={src} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
      : <ImageIcon aria-hidden="true" className="size-5 text-muted-foreground" />}
  </span>;
}

/** The short row under a category the item was added to later: it opens the same item. */
export function AlsoRow({ businessId, pageId, locale, product, alsoIn, onOpen }: {
  businessId: string; pageId: string; locale: Locale; product: CatalogProduct; alsoIn: string; onOpen: () => void;
}) {
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;
  return <button type="button" onClick={onOpen} data-testid={`also-${product.productCode}`} className="flex min-h-14 w-full items-center gap-3 border-b py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
    <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={product} className="size-11" />
    <span className="grid min-w-0 flex-1">
      <span className="break-words text-sm font-semibold">{nameOf(product, locale)}</span>
      <span className="break-words text-xs text-muted-foreground">{locale === "en" ? `Also in ${alsoIn}` : `أيضًا في ${alsoIn}`}{!product.visible && (locale === "en" ? " · Hidden" : " · مخفي")}</span>
    </span>
    <Next aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
  </button>;
}

const cell = "grid min-h-14 min-w-0 content-center justify-items-start rounded-lg bg-muted px-3 py-1.5 text-start";
const cellLabel = "w-full break-words text-xs leading-4 text-muted-foreground";
// A value wraps and is never cut: a price must be read in full.
const cellValue = "w-full break-words text-sm font-semibold tabular-nums";
const press = "outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.97] disabled:opacity-60";

type Props = {
  businessId: string; pageId: string; locale: Locale; product: CatalogProduct; boxes: Boxes | undefined; currency: string;
  /** Null when the offers could not be read: the part says so and does nothing. */
  offer: OfferCell | null;
  /** When it is served. `locked`: the tier that has menu times, on a plan below it. `disabled`: the plan is still loading. */
  served: ServedCell & { locked?: number; disabled?: boolean };
  onServed: () => void;
  /** The product's title is missing, so a save is refused until it has one. */
  needsTitle: boolean;
  onBoxes: (patch: Boxes) => void; onChange: (patch: Partial<CatalogProduct>) => void; onOpen: () => void; onOffer: () => void;
  onSoldOut: (until: string | null) => void;
  /** Where the quick actions menu's "Mark items sold out" goes. */
  quickAction?: boolean;
  /** For a product in no category: one press puts it in one. */
  putIn?: { id: string; name: string }[] | undefined;
};

export function ProductRow({ businessId, pageId, locale, product, boxes, currency, offer, served, onServed, needsTitle, onBoxes, onChange, onOpen, onOffer, onSoldOut, quickAction, putIn }: Props) {
  const [typingPrep, setTypingPrep] = useState(false);
  const soldOut = useSoldOut({ businessId, pageId, productId: product.id, until: product.soldOutUntilUtc, locale, onChange: onSoldOut });
  const title = nameOf(product, locale);
  const priceError = priceBoxProblem(boxes, locale), prepError = prepBoxProblem(boxes, locale);
  const minutes = prepMinutesOf(product.details), words = prepWordsOf(product.details ?? {}, locale), room = hasPrepRoom(product.details);
  const prepShown = prepError ? boxes!.prep! : words ?? (minutes === null ? "+" : text(locale, `${minutes} min`, arMinutes(minutes)));
  const faults = [
    needsTitle && text(locale, "Needs a title", "يحتاج إلى عنوان"),
    !product.categoryIds?.length && text(locale, "Not shown: no category", "لا يظهر: بلا فئة"),
    noGuestPrice(product) && (needsMainPrice(product) ? text(locale, "Not shown: no main price", "لا يظهر: بلا سعر أساسي") : text(locale, "Not shown: no price", "لا يظهر: بلا سعر")),
  ].filter(Boolean).join(" · ");

  return <div role="group" aria-label={title} className="grid gap-2 border-b py-3" data-testid={`row-${product.productCode}`} data-help="catalog.product" data-help-item={product.id}>
    <div className="flex items-center gap-3">
      <button type="button" data-help="catalog.product.open" onClick={onOpen} className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-lg text-start", press)}>
        {/* The name has its own line; a lesson reads it from this first child. */}
        <span className="order-2 grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)]">
          <span className="break-words font-semibold">{title}</span>
          {!product.visible && <span className="text-xs font-medium">{text(locale, "Hidden", "مخفي")}</span>}
          {faults && <span className="text-xs text-muted-foreground">{faults}</span>}
        </span>
        <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={product} className="order-1" />
      </button>
      <Input data-help="catalog.product.price" inputMode="decimal" autoComplete="off" value={priceText(product, boxes)} placeholder={text(locale, "Price", "السعر")}
        aria-label={text(locale, `Price of ${title} (${currency})`, `سعر ${title} (${currency})`)} aria-invalid={Boolean(priceError)}
        onChange={(event) => { const typed = plainBox(event.target); onBoxes({ price: typed }); const patch = typedPrice(typed); if (patch) onChange(patch); }}
        // Left as a usable price, the box shows it the usual way again.
        onBlur={() => { if (!priceError && boxes?.price !== undefined) onBoxes({ price: undefined }); }}
        className="h-12 w-[min(7rem,32vw)] shrink-0 text-center text-base tabular-nums" />
    </div>
    {putIn && putIn.length > 0 && <div role="group" aria-label={text(locale, `Put ${title} in a category`, `ضع ${title} في فئة`)} data-help="catalog.product.put-in" className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">{text(locale, "Put it in:", "ضعه في:")}</span>
      {putIn.map((category) => <button key={category.id} type="button" onClick={() => onChange({ categoryIds: [category.id] })}
        className={cn("min-h-11 rounded-lg border px-3 text-sm font-medium hover:bg-muted", press)}>{category.name}</button>)}
    </div>}
    {/* Two to a line on a phone, so each value has room to be read in full. */}
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <button type="button" className={cn(cell, press)} data-help="catalog.product.offer" disabled={!offer} onClick={onOffer}>
        <span className={cellLabel}>{offer?.label ?? text(locale, "Offer", "العرض")}</span>
        <span className={cellValue}>{offer?.value ?? text(locale, "Not available", "غير متاح")}</span>
      </button>
      {typingPrep && room ? <label className={cn(cell, "border-2 border-foreground bg-background")}>
        <span className={cellLabel}>{text(locale, "Ready in (minutes)", "جاهز خلال (دقيقة)")}</span>
        <input data-help="catalog.product.ready.input" autoFocus inputMode="numeric" autoComplete="off" value={prepText(product, boxes)} aria-invalid={Boolean(prepError)}
          onChange={(event) => { const typed = plainBox(event.target); onBoxes({ prep: typed }); const patch = typedPrep(product, typed, locale); if (patch) onChange(patch); }}
          onBlur={() => { setTypingPrep(false); if (!prepError && boxes?.prep !== undefined) onBoxes({ prep: undefined }); }}
          onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
          className="w-full min-w-0 bg-transparent text-base font-semibold tabular-nums outline-none" />
      </label> : <button type="button" className={cn(cell, press, prepError && "ring-2 ring-destructive")} data-help="catalog.product.ready" disabled={!room} onClick={() => setTypingPrep(true)}>
        <span className={cellLabel}>{text(locale, "Ready in", "جاهز خلال")}</span>
        <span className={cellValue}>{room ? prepShown : text(locale, "6 facts, full", "المعلومات ممتلئة")}</span>
      </button>}
      <button type="button" className={cn(cell, press)} data-help="catalog.product.served" data-testid={`served-${product.productCode}`}
        disabled={served.disabled || served.locked !== undefined} onClick={onServed}>
        <span className={cellLabel}>{served.label}</span>
        <span className={cellValue}>{served.value}</span>
        {served.more && <span className={cellLabel}>{served.more}</span>}
        {served.locked !== undefined && <span className={cellLabel}>{text(locale, `Menu times from tier ${served.locked}`, `أوقات القائمة من الباقة ${served.locked}`)}</span>}
      </button>
      <div className="flex min-h-14 items-center justify-between gap-1 rounded-lg bg-muted ps-3 pe-1" aria-busy={soldOut.busy} data-help="catalog.product.sold-out"
        data-help-state={soldOut.soldOut || soldOut.state === "saving" || soldOut.state === "failed" ? soldOut.state : "idle"}
        data-quick-action={quickAction ? "sold-out" : undefined}>
        <span aria-hidden="true" className="w-9 text-xs leading-4 text-muted-foreground">{text(locale, "Sold out", "نفد")}</span>
        <Switch checked={soldOut.soldOut} onCheckedChange={(next) => void soldOut.toggle(next)} label={text(locale, `Sold out today: ${title}`, `نفد اليوم: ${title}`)} />
      </div>
    </div>
    {priceError && <p role="alert" className="text-sm text-destructive">{priceError}</p>}
    {prepError && <p role="alert" className="text-sm text-destructive">{prepError}</p>}
    {soldOut.note && <p role={soldOut.failed ? "alert" : "status"} className={cn("text-sm", soldOut.failed ? "text-destructive" : "text-muted-foreground")}>{soldOut.note}</p>}
  </div>;
}
