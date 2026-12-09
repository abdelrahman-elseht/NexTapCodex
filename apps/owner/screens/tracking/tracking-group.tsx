// Owns one "What to track" group card: heading with icon, its option rows, and for products a search box and category subheadings.
// Excludes saving and loading; the container passes options, checked state, and the toggle handler.
import { useState, type ReactNode } from "react";
import { CreditCard, LayoutGrid, MapPin, Phone, Search, Share2, ShoppingBag, type LucideIcon } from "lucide-react";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import type { Locale } from "../catalog/catalog-model";
import { groupProducts, labelFor, trackingOptionDisabled, type TrackingGroup, type TrackingOption, type TrackingGroupId } from "./tracking-model";
import { TrackingOptionRow } from "./tracking-option-row";

const GROUP_ICONS: Record<TrackingGroupId, LucideIcon> = {
  contact: Phone, location: MapPin, social: Share2, payments: CreditCard, page: LayoutGrid, products: ShoppingBag,
};
/** Bundled platform icons; other social platforms fall back to the group icon. */
const SOCIAL_ICONS: Record<string, string> = {
  instagram: "/profile-assets/site/assets/icon-instagram.svg",
  facebook: "/profile-assets/site/assets/icon-facebook.svg",
  tiktok: "/profile-assets/site/assets/icon-tiktok.svg",
};

export function TrackingGroupCard({ group, locale, selected, cap, isChecked, thumbnailUrl, onToggle }: {
  group: TrackingGroup;
  locale: Locale;
  selected: number;
  cap: number;
  isChecked: (option: TrackingOption) => boolean;
  thumbnailUrl: (option: TrackingOption) => string | null;
  onToggle: (option: TrackingOption, checked: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const Icon = GROUP_ICONS[group.id];
  const heading = labelFor(group.label, locale);
  const row = (option: TrackingOption, leading?: ReactNode) => {
    const checked = isChecked(option);
    return (
      <TrackingOptionRow
        key={`${option.kind}-${option.id}`}
        label={labelFor(option.kind === "product" ? option.title ?? option.label : option.label, locale)}
        leading={leading}
        checked={checked}
        disabled={trackingOptionDisabled(selected, cap, checked)}
        onCheckedChange={(next) => onToggle(option, next)}
      />
    );
  };
  const renderOption = (option: TrackingOption) => {
    if (group.id === "social") {
      const platform = option.id.replace(/^social:/, "");
      const src = SOCIAL_ICONS[platform];
      return row(option, src
        ? <img src={src} alt="" className="size-8 shrink-0" />
        : <Share2 aria-hidden="true" className="size-8 shrink-0 p-1.5 text-muted-foreground" />);
    }
    if (group.id === "products") {
      const url = thumbnailUrl(option);
      return row(option, url
        ? <img src={url} alt="" loading="lazy" className="size-11 shrink-0 rounded-lg object-cover" />
        : <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted"><ShoppingBag aria-hidden="true" className="size-5 text-muted-foreground" /></span>);
    }
    return row(option);
  };
  const productGroups = group.id === "products" ? groupProducts(group.options, locale, query) : [];
  const uncategorized = locale === "en" ? "Other products" : "منتجات أخرى";
  return (
    <section aria-labelledby={`tracking-${group.id}`} className="grid gap-2 rounded-xl border bg-card p-3">
      <div className="flex items-center gap-2 px-1">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
          <Icon aria-hidden="true" className="size-4" />
        </span>
        <h3 id={`tracking-${group.id}`} className="text-sm font-semibold">{heading}</h3>
      </div>
      {group.id === "products" && (
        <div className="relative px-1">
          <Search aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-4 my-auto size-4 text-muted-foreground" />
          <Input
            type="search"
            aria-label={locale === "en" ? "Search catalog items" : "ابحث في منتجات الكتالوج"}
            placeholder={locale === "en" ? "Search catalog items" : "ابحث في منتجات الكتالوج"}
            className={cn("h-11 ps-9 text-base")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      )}
      {group.id === "products" ? (
        productGroups.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">{locale === "en" ? "No catalog items match your search." : "لا توجد منتجات تطابق البحث."}</p>
        ) : productGroups.map((bucket) => (
          <div key={bucket.category || "other"} className="grid gap-1">
            <h4 className="px-2 pt-2 text-xs font-semibold text-muted-foreground">{bucket.category || uncategorized}</h4>
            {bucket.options.map((option) => renderOption(option))}
          </div>
        ))
      ) : (
        group.options.map((option) => renderOption(option))
      )}
    </section>
  );
}
