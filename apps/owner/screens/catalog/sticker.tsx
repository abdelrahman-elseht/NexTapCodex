// Owns the small drawing of an offer's sticker, in the shapes the customer page uses (profile-assets/site/catalog.js), so
// the owner sees what goes on the photo, and the two pickers of one: a grid with its words (one product's offer) and a
// row drawn on the photo (the offer card). The colours are the owner app's own; the customer page keeps its theme's.
import { useState, type ReactNode } from "react";
import { ImagePlus } from "lucide-react";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { OFFER_STICKER_TEXT_MAX, offerStickerTextFor } from "@/workers/phase1-foundation/src/domain/offer-stickers";
import type { OfferBadge } from "../live-editor/editors/offers-api";
import type { Locale } from "./catalog-model";

/** The sticker shapes an offer on one product can show, with their names. */
export const STICKERS: ReadonlyArray<{ badge: OfferBadge; en: string; ar: string }> = [
  { badge: "hot", en: "Hot deal", ar: "عرض ساخن" },
  { badge: "new", en: "New", ar: "جديد" },
  { badge: "limited", en: "Limited", ar: "لفترة محدودة" },
  { badge: "family", en: "Family deal", ar: "عرض عائلي" },
  { badge: "combo", en: "Combo", ar: "كومبو" },
  { badge: "discount", en: "Off", ar: "خصم" },
  { badge: "bestseller", en: "Best seller", ar: "الأكثر مبيعًا" },
];

export function Sticker({ badge, words, percent, locale, small }: {
  badge: OfferBadge | null; words?: { en: string; ar: string } | undefined; percent: number | null; locale: Locale; small?: boolean;
}) {
  // An empty word box shows the sticker's own word, as the page will.
  const own = offerStickerTextFor(badge);
  const label = words?.[locale]?.trim() || own[locale];
  const off = percent === null ? "" : `${percent}%`;
  const base = cn("inline-block max-w-full font-semibold uppercase leading-tight [overflow-wrap:anywhere]", small ? "text-[7px]" : "text-[10px]");
  if (badge === "family") return <span className={cn(base, "rounded-md border border-background bg-foreground px-1.5 py-1 text-center text-background")}>{label}{off && <b className="block text-[1.5em]">{off}</b>}</span>;
  if (badge === "combo") return <span className={cn(base, "w-full -rotate-12 bg-primary px-1 py-0.5 text-center text-primary-foreground")}>{label}</span>;
  if (badge === "limited") return <span className={cn(base, "-rotate-6 rounded-sm border-2 border-primary bg-background px-1.5 py-1 text-center text-primary")}>{label}</span>;
  if (badge === "new") return <span className={cn(base, "flex overflow-hidden rounded-sm border border-primary")}>
    <span className="bg-background px-1 py-1 text-primary">{label}</span>{off && <span className="bg-primary px-1 py-1 text-primary-foreground" dir="ltr">−{off}</span>}</span>;
  return <span className={cn(base, "flex aspect-square -rotate-12 flex-col items-center justify-center rounded-full bg-primary text-center text-primary-foreground outline-1 -outline-offset-2 outline-primary-foreground/70 outline-dashed", small ? "min-w-9 p-1" : "min-w-14 p-2")}>
    <span className="max-w-[6em]">{label}</span>{off && <b className="text-[1.6em]" dir="ltr">{off}</b>}
  </span>;
}

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

/** "Sticker on the photo": every shape drawn as it will look, then its words in both languages. */
export function StickerPicker({ locale, badge, words, percent, onBadge, onWords }: {
  locale: Locale; badge: OfferBadge; words: { en: string; ar: string } | undefined; percent: number | null;
  onBadge: (next: OfferBadge) => void; onWords: (next: { en: string; ar: string }) => void;
}) {
  const own = offerStickerTextFor(badge);
  const typed = words ?? { en: "", ar: "" };
  const title = text(locale, "Sticker on the photo", "الملصق على الصورة");
  return <div data-help="catalog.offer.sticker" className="grid gap-2">
    <span className="text-sm font-medium">{title}</span>
    <div role="group" aria-label={title} className="grid grid-cols-3 gap-2 min-[400px]:grid-cols-4">
      {STICKERS.map((entry) => <button key={entry.badge} type="button" data-help={badge === entry.badge ? "tour.offer.sticker" : undefined} aria-pressed={badge === entry.badge} onClick={() => onBadge(entry.badge)}
        className={cn("grid min-h-20 grid-rows-[1fr_auto] justify-items-center gap-1 rounded-xl border-2 p-1.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50", badge === entry.badge ? "border-foreground bg-muted" : "border-transparent bg-muted/60")}>
        <span aria-hidden="true" className="flex items-center justify-center"><Sticker badge={entry.badge} words={words} percent={percent} locale={locale} small /></span>
        <span className="text-center text-xs leading-4">{entry[locale]}</span>
      </button>)}
    </div>
    <div className="grid gap-1.5">
      <span className="text-sm font-medium">{text(locale, `Sticker words (up to ${OFFER_STICKER_TEXT_MAX} letters)`, `كلمات الملصق (حتى ${OFFER_STICKER_TEXT_MAX} حرفًا)`)}</span>
      <div className="grid grid-cols-2 gap-2">
        {(["en", "ar"] as const).map((lang) => <Input key={lang} dir={lang === "ar" ? "rtl" : "ltr"} maxLength={OFFER_STICKER_TEXT_MAX} value={typed[lang]} placeholder={own[lang]} className="h-11 min-w-0"
          aria-label={lang === "en" ? text(locale, "Sticker words in English", "كلمات الملصق بالإنجليزية") : text(locale, "Sticker words in Arabic", "كلمات الملصق بالعربية")}
          onChange={(event) => onWords({ ...typed, [lang]: event.target.value })} />)}
      </div>
    </div>
  </div>;
}

/** The offer card's sticker choice: one row, each shape drawn on the offer's photo, then the owner's own picture. */
export function StickerRow({ locale, badge, words, percent, photo, onBadge }: {
  locale: Locale; badge: OfferBadge; words: { en: string; ar: string } | undefined; percent: number | null; photo: string;
  onBadge: (next: OfferBadge) => void;
}) {
  // The one already chosen is first, and the row does not move under the finger afterwards.
  const [order] = useState(() => [...STICKERS].sort((a, b) => Number(b.badge === badge) - Number(a.badge === badge)));
  const title = text(locale, "Sticker on the photo", "الملصق على الصورة");
  const tile = (value: OfferBadge, name: string, drawn: ReactNode) => <button key={value} type="button" aria-pressed={badge === value} onClick={() => onBadge(value)}
    className="grid w-20 shrink-0 justify-items-center gap-1 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
    <span aria-hidden="true" className={cn("relative flex size-20 items-center justify-center overflow-hidden rounded-xl border-2 bg-muted", badge === value ? "border-foreground" : "border-transparent")}>{drawn}</span>
    <span className={cn("text-center text-xs leading-4", badge === value && "font-semibold")}>{name}</span>
  </button>;
  return <div data-help="catalog.offer.sticker" className="grid min-w-0 gap-2">
    <span className="text-sm font-medium">{title}</span>
    <div role="group" aria-label={title} className="flex gap-2 overflow-x-auto overscroll-x-contain pb-1">
      {order.map((entry) => tile(entry.badge, entry[locale], <>
        {photo && <img src={photo} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />}
        <span className="relative flex max-w-full items-center justify-center p-1"><Sticker badge={entry.badge} words={entry.badge === badge ? words : undefined} percent={percent} locale={locale} small /></span>
      </>))}
      {tile("sticker", text(locale, "Your picture", "صورتك"), <ImagePlus aria-hidden="true" className="size-6 text-muted-foreground" />)}
    </div>
  </div>;
}
