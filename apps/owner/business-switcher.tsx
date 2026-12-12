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
};

export function businessSwitcherButton(locale: "en" | "ar") {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="min-w-0 shrink"
      aria-label={locale === "en" ? "Switch business" : "تغيير النشاط التجاري"}
    />
  );
}

export function businessSwitcherLabel(
  activeName: string | undefined,
  locale: "en" | "ar",
) {
  return (
    <span className="truncate">
      {activeName ?? (locale === "en" ? "Business" : "النشاط التجاري")}
    </span>
  );
}

/** The trigger as shown before the menu has loaded. */
export function businessSwitcherTrigger(
  activeName: string | undefined,
  locale: "en" | "ar",
) {
  return cloneElement(
    businessSwitcherButton(locale),
    undefined,
    businessSwitcherLabel(activeName, locale),
  );
}

export const BusinessSwitcher = deferredMenu<BusinessSwitcherProps>(
  () => import("./business-switcher-menu"),
);
