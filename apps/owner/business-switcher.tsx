// The business and page switcher in the owner context bar. This file owns the trigger button; the menu loads after
// first paint (apps/shared/deferred-menu.tsx, menu in business-switcher-menu.tsx).
import { cloneElement } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { deferredMenu } from "@/apps/shared/deferred-menu";
import type { DiscoveryBusiness } from "./types";

export type BusinessSwitcherProps = {
  discovery: DiscoveryBusiness[];
  businessId: string;
  activeName: string | undefined;
  locale: "en" | "ar";
  showRetry: boolean;
  onRetry: () => void;
  /** The phone's top bar: the business name as the screen's heading, with the page under it when there is more than one. */
  heading?: boolean;
  pageName?: string | undefined;
};

export function businessSwitcherButton(locale: "en" | "ar", heading = false) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={heading ? "h-auto min-h-11 max-w-full min-w-0 shrink justify-start px-1.5 text-start text-lg font-semibold" : "min-w-0 shrink"}
      aria-label={locale === "en" ? "Switch business" : "تغيير النشاط التجاري"}
    />
  );
}

export function businessSwitcherLabel(
  activeName: string | undefined,
  locale: "en" | "ar",
  pageName?: string,
) {
  const name = activeName ?? (locale === "en" ? "Business" : "النشاط التجاري");
  if (!pageName) return <span className="truncate">{name}</span>;
  return (
    <span className="grid min-w-0 leading-tight">
      <span className="truncate">{name}</span>
      <span className="truncate text-xs font-normal text-muted-foreground">{pageName}</span>
    </span>
  );
}

/** The trigger as shown before the menu has loaded. */
export function businessSwitcherTrigger(
  activeName: string | undefined,
  locale: "en" | "ar",
  heading = false,
  pageName?: string,
) {
  return cloneElement(
    businessSwitcherButton(locale, heading),
    undefined,
    businessSwitcherLabel(activeName, locale, pageName),
  );
}

export const BusinessSwitcher = deferredMenu<BusinessSwitcherProps>(
  () => import("./business-switcher-menu"),
);
