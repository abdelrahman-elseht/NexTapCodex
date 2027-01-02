// Owns one item's row on the "prices" screen (photo, name, the line under it, the price in a box) and the section tabs
// above the rows. Excludes what is saved (prices-typed.ts) and the screen (prices.tsx).
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/apps/shared/utils";
import { plainBox } from "@/apps/owner/number-text";
import type { CatalogProduct } from "@/apps/owner/screens/catalog/catalog-model";
import { ProductThumb } from "@/apps/owner/screens/catalog/product-row";
import { currencyLabel, pageCurrency } from "@/apps/owner/screens/live-editor/editors/currency";
import { useSetup } from "../step";
import { priceText } from "./menu-fields";
import { say, type Lang } from "./menu-model";
import { highestPrice, subLine, tooHigh, zeroWords } from "./prices-model";

export type Tab = { id: string; name: string; count: number; doubted: boolean };

export function Tabs({ label, tabs, chosen, onChoose }: { label: string; tabs: Tab[]; chosen: string; onChoose: (id: string) => void }) {
  const { locale } = useSetup();
  return (
    <div role="group" aria-label={label} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-0.5">
      {tabs.map((tab) => (
        <button key={tab.id} type="button" aria-pressed={tab.id === chosen} data-tab={tab.id}
          // the chosen tab is kept in view, also when it was chosen for the owner
          ref={tab.id === chosen ? (node) => node?.scrollIntoView?.({ block: "nearest", inline: "nearest" }) : undefined}
          onClick={() => onChoose(tab.id)}
          className={cn("relative min-h-11 shrink-0 rounded-xl px-4 text-sm font-medium whitespace-nowrap outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset active:scale-[0.97]",
            tab.id === chosen ? "bg-foreground text-background" : "bg-muted")}>
          <bdi>{tab.name}</bdi> {tab.count}
          {tab.doubted && tab.id !== chosen && <span role="img" aria-label={locale === "en" ? "has something to check" : "فيه ما يحتاج إلى مراجعة"} className="absolute end-1.5 top-1.5 size-2 rounded-full bg-orange-600" />}
        </button>
      ))}
    </div>
  );
}

type RowProps = {
  product: CatalogProduct; currency: string; typed: string | undefined; bad: boolean; priceDoubt: boolean; nameDoubt: boolean;
  /** Pointed out as having no price, after "Prices are right" was pressed. */
  missing: boolean;
  onPrice: (typed: string) => void; onLeave: () => void; onOpen: () => void;
};

export function PriceRow({ product, currency, typed, bad, priceDoubt, nameDoubt, missing, onPrice, onLeave, onOpen }: RowProps) {
  const { businessId, pageId, locale, model } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const [focused, setFocused] = useState(false);
  // typed since the box was entered: the box is not selected again after that, so no digit replaces another
  const typing = useRef(false);
  const language: Lang = model.language === "ar" ? "ar" : "en";
  const name = say(product.title, locale) || say(product.title, language);
  const line = subLine(product, locale);
  const value = typed ?? priceText(product.priceMinor);
  // a doubted price is shown with a question mark until the owner is in the box
  const asked = priceDoubt && !focused && value !== "";
  const input = useRef<HTMLInputElement>(null);
  // the question mark leaving the box drops its selection, so it is made again before the first key
  useLayoutEffect(() => { if (focused && !typing.current && document.activeElement === input.current) input.current?.select(); }, [focused]);
  return (
    <li data-item={product.id} className="flex min-h-[52px] items-center gap-3 border-b py-1">
      <button type="button" data-open data-help="tour.setup.prices.open" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <ProductThumb businessId={businessId} pageId={pageId} locale={locale} product={product} className="size-10 rounded-xl" />
        <span className="grid min-w-0 flex-1">
          <span className="font-semibold break-words"><bdi>{name}</bdi></span>
          {line && <span className="truncate text-sm text-muted-foreground"><bdi>{line}</bdi></span>}
          {nameDoubt && <span className="text-xs font-medium text-orange-800">{t("Check the name", "راجع الاسم")}</span>}
          {!product.visible && <span className="text-xs font-medium">{t("Hidden from guests", "مخفي عن العملاء")}</span>}
          {bad && typed !== undefined && tooHigh(typed) && <span role="alert" className="text-xs font-medium text-destructive">{t("Not saved.", "لم يُحفظ.")} {highestPrice(locale)}</span>}
          {typed === undefined && product.priceMinor === 0 && product.visible && <span data-zero className="text-xs font-medium">{zeroWords(locale, currencyLabel(pageCurrency(model), locale))}</span>}
        </span>
      </button>
      <input ref={input} inputMode="decimal" autoComplete="off" enterKeyHint="done" maxLength={12} data-price data-help="tour.setup.prices.price"
        aria-label={`${t(`Price of ${name} (${currency})`, `سعر ${name} (${currency})`)}${priceDoubt ? t(", hard to read", "، لم يظهر بوضوح") : ""}`}
        aria-invalid={bad} dir={asked && locale === "ar" ? "rtl" : "ltr"} placeholder={focused ? "" : "+"}
        value={asked ? `${value}${t("?", "؟")}` : value}
        // selected at once, and once more after the finger lifts (a phone puts the cursor where it was pressed)
        onFocus={(event) => { setFocused(true); typing.current = false; const box = event.currentTarget; box.select(); requestAnimationFrame(() => { if (document.activeElement === box && !typing.current) box.select(); }); }}
        onBlur={() => { setFocused(false); onLeave(); }}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
        onChange={(event) => { typing.current = true; onPrice(plainBox(event.target)); }}
        className={cn("h-11 w-[5.25rem] shrink-0 rounded-xl border border-input bg-background text-center text-base font-semibold tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          (priceDoubt || (missing && value === "")) && "border-2 border-orange-700 bg-orange-50", bad && "border-2 border-destructive")} />
    </li>
  );
}
