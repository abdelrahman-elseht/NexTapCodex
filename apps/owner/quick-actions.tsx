// Owner "Quick actions" menu on wider screens: a button in the context bar. A phone has the bottom bar instead
// (bottom-bar.tsx). This file owns the trigger button; the menu and its entries live in quick-actions-menu.tsx and load
// after first paint (apps/shared/deferred-menu.tsx). Routes live in workspace.tsx. It also says when a typing field has
// focus, which the bottom bar hides on.
import { cloneElement } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { deferredMenu } from "@/apps/shared/deferred-menu";

export type QuickActionsProps = {
  businessId: string;
  pageId: string;
  locale: "en" | "ar";
  runsPager: boolean;
  /** A team member's grants; null or absent for the owner. */
  access?: ReadonlySet<string> | null;
};

/** The trigger button (without its content) and its content, shared by the placeholder and the loaded menu. */
export function quickActionsTrigger(locale: "en" | "ar") {
  const en = locale === "en";
  const button = (
    <Button
      type="button"
      size="touch"
      variant="outline"
      data-help="tour.quick"
      aria-label={en ? "Open quick actions" : "فتح الإجراءات السريعة"}
      className="hidden md:inline-flex"
    />
  );
  const content = (
    <>
      <Plus aria-hidden="true" />
      {en ? "Quick actions" : "إجراءات سريعة"}
    </>
  );
  return { button, content };
}

const NON_TEXT_INPUTS = new Set(["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"]);

/** True when the element is one the on-screen keyboard types into (or a select), not a checkbox, button or the page. */
export function isTypingField(target: unknown): boolean {
  const element = target as { tagName?: string; type?: string; isContentEditable?: boolean } | null;
  if (!element || typeof element.tagName !== "string") return false;
  const tag = element.tagName.toUpperCase();
  if (tag === "INPUT") return !NON_TEXT_INPUTS.has(String(element.type ?? "text").toLowerCase());
  return tag === "TEXTAREA" || tag === "SELECT" || element.isContentEditable === true;
}

/** Tells `onChange` whether a typing field has focus: true on focusin into one, false once focus leaves it (or moves to a non-field). Returns the stop function. */
export function watchTyping(target: Pick<Document, "addEventListener" | "removeEventListener">, onChange: (typing: boolean) => void): () => void {
  const focusin = (event: Event) => onChange(isTypingField(event.target));
  const focusout = (event: Event) => onChange(isTypingField((event as FocusEvent).relatedTarget));
  target.addEventListener("focusin", focusin);
  target.addEventListener("focusout", focusout);
  return () => { target.removeEventListener("focusin", focusin); target.removeEventListener("focusout", focusout); };
}

const DeferredQuickActions = deferredMenu<QuickActionsProps>(
  () => import("./quick-actions-menu"),
);

export function QuickActions(props: QuickActionsProps) {
  const trigger = quickActionsTrigger(props.locale);
  return (
    <DeferredQuickActions
      {...props}
      placeholder={cloneElement(trigger.button, undefined, trigger.content)}
    />
  );
}
