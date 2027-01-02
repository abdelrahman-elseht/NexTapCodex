// Owns the two buttons at the bottom of the Menu times page that make something new, side by side: New time (time-sheet.tsx) and Special menu
// (menu-sheet.tsx). Only on a plan that may change menu times. Outside the lazy page, because the Products bar draws them.
import { Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { lockedTier, type PlanFeatureState } from "@/apps/owner/plan-features";
import type { Locale } from "../catalog-model";
import { addButton } from "../sheet-parts";
import { say } from "./words";

/** What the address holds while a new special menu is being made; "new" is a new time. */
export const NEW_MENU = "menu";

export const mayMake = (plan: PlanFeatureState | null | undefined): boolean => Boolean(plan) && lockedTier(plan, "menuTimes") === null && lockedTier(plan, "menuTimesEdit") === null;

export function NewButtons({ locale, onOpen }: { locale: Locale; onOpen: (id: string) => void }) {
  return <div className="grid grid-cols-2 gap-2">
    <Button type="button" variant="outline" data-testid="new-time" data-help="tour.times.new" className={addButton} onClick={() => onOpen("new")}><Plus aria-hidden="true" />{say(locale, "New time", "وقت جديد")}</Button>
    <Button type="button" variant="outline" data-testid="new-menu" data-help="tour.times.special" className={addButton} onClick={() => onOpen(NEW_MENU)}><Plus aria-hidden="true" />{say(locale, "Special menu", "قائمة خاصة")}</Button>
  </div>;
}
