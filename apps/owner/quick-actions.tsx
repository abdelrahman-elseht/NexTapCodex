// Owner "Quick actions" menu: a button in the context bar on wider screens, and a floating round button on phones so it
// stays in thumb reach without crowding the bar. This file owns the trigger button; the menu and its entries live in
// quick-actions-menu.tsx and load after first paint (apps/shared/deferred-menu.tsx). Routes live in workspace.tsx.
import { cloneElement } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { deferredMenu } from "@/apps/shared/deferred-menu";

export type QuickActionsProps = {
  businessId: string;
  pageId: string;
  locale: "en" | "ar";
  runsPager: boolean;
  floating?: boolean;
};

/** Room under a screen on a phone for the floating button below (its 3.5rem, its 1rem gap and the safe area). */
export const SCREEN_END_ROOM = "pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0";

/** The trigger button (without its content) and its content, shared by the placeholder and the loaded menu. */
export function quickActionsTrigger(locale: "en" | "ar", floating: boolean) {
  const en = locale === "en";
  const label = en ? "Quick actions" : "إجراءات سريعة";
  const button = floating ? (
    <Button
      type="button"
      size="icon"
      aria-label={en ? "Open quick actions" : "فتح الإجراءات السريعة"}
      className="fixed end-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 size-14 rounded-full shadow-lg md:hidden"
    />
  ) : (
    <Button
      type="button"
      size="touch"
      variant="outline"
      aria-label={en ? "Open quick actions" : "فتح الإجراءات السريعة"}
      className="hidden md:inline-flex"
    />
  );
  const content = (
    <>
      <Plus aria-hidden="true" className={floating ? "size-6" : undefined} />
      {!floating && label}
    </>
  );
  return { button, content };
}

const DeferredQuickActions = deferredMenu<QuickActionsProps>(
  () => import("./quick-actions-menu"),
);

export function QuickActions(props: QuickActionsProps) {
  const trigger = quickActionsTrigger(props.locale, props.floating ?? false);
  return (
    <DeferredQuickActions
      {...props}
      placeholder={cloneElement(trigger.button, undefined, trigger.content)}
    />
  );
}
