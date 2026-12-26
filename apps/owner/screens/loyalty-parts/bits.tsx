// Owns the small pieces the Loyalty screen's parts share: the stamp circles, the dark "Saved" bar with Undo, the head of a
// page opened from a line, and a line that opens one.
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Coffee, Gift, X } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import type { Anchor } from "../../help/anchors";

/** The pages opened inside the screen; the open one is in the browser's history, so Back closes it. */
export type RuleView = "free" | "pick" | "start" | "wait" | "minimum" | "words" | "group" | "limits";
export type LoyaltyView = "move" | "delete" | RuleView | "person" | "add" | "phone";
/** The pages the Stamp card tab opens. */
export const isRule = (view: LoyaltyView | null): view is RuleView => !!view && ["free", "pick", "start", "wait", "minimum", "words", "group", "limits"].includes(view);

/** The card as customers see it: one place for each stamp before the free item, the last place for the item. `fresh`: the
 *  stamp just added, ringed. */
export function StampRow({ filled, needed, fresh, center }: { filled: number; needed: number; fresh?: number | null; center?: boolean }) {
  return (
    // Up to ten in a row, smaller on a narrow phone, so a card never breaks into a row with one circle.
    <div aria-hidden="true" className={cn("grid gap-1.5", center && "justify-center")} style={{ gridTemplateColumns: `repeat(${Math.min(needed, 10)}, minmax(0, 2rem))` }}>
      {Array.from({ length: needed }, (_, index) => {
        const gift = index === needed - 1;
        const on = !gift && index < filled;
        return (
          <span key={index} className={cn("flex aspect-square w-full items-center justify-center rounded-full",
            on ? "bg-primary text-primary-foreground" : cn("border-2 border-dashed", gift ? "border-foreground" : "border-muted-foreground/40 text-muted-foreground/50"),
            index === fresh && "nx-pop ring-2 ring-success ring-offset-2")}>
            {gift ? <Gift className="size-4" /> : <Coffee className="size-4" />}
          </span>
        );
      })}
    </div>
  );
}

export type Saved = {
  title: string;
  line: string;
  /** A way to Your page, when the page changes at the next publish. */
  link?: { to: string; label: string } | undefined;
  /** "Undo", or "Try again" after a failure. */
  action?: { label: string; run: () => void } | undefined;
  failed?: boolean;
};

export function SavedBar({ saved, busy, close, onClose }: { saved: Saved; busy: boolean; close: string; onClose: () => void }) {
  return (
    <div role={saved.failed ? "alert" : "status"} data-testid="loyalty-saved" data-pinned-bar
      className={cn("nx-rise fixed inset-x-3 bottom-[calc(var(--nx-bar,env(safe-area-inset-bottom))+0.75rem)] z-40 mx-auto flex max-w-md items-center gap-2 rounded-xl px-4 py-3 text-sm shadow-lg",
        saved.failed ? "border border-destructive bg-background text-destructive" : "bg-primary text-primary-foreground")}>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{saved.title}</p>
        <p>{saved.line}</p>
        {saved.link && <Link to={saved.link.to} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">{saved.link.label}</Link>}
      </div>
      {saved.action && <button type="button" disabled={busy} onClick={saved.action.run}
        className="min-h-11 shrink-0 px-2 font-semibold underline underline-offset-4 transition-transform active:scale-[0.97] disabled:opacity-50">{saved.action.label}</button>}
      <button type="button" aria-label={close} onClick={onClose} className="flex size-11 shrink-0 items-center justify-center opacity-70"><X aria-hidden="true" className="size-4" /></button>
    </div>
  );
}

export function SubHead({ ar, title, onBack }: { ar: boolean; title: string; onBack: () => void }) {
  const Back = ar ? ChevronRight : ChevronLeft;
  return (
    <div className="flex items-center gap-2">
      <Button type="button" variant="secondary" size="touch-icon" data-help="loyalty.back" aria-label={ar ? "رجوع" : "Back"} onClick={onBack}>
        <Back aria-hidden="true" className="size-5" />
      </Button>
      <h1 className="min-w-0 flex-1 break-words text-lg font-semibold">{title}</h1>
    </div>
  );
}

/** A line that opens something: its name, the current value under it, and an arrow. */
export function Line({ name, value, onClick, tone, disabled, "data-help": mark }: { name: ReactNode; value?: ReactNode; onClick: () => void; tone?: "danger"; disabled?: boolean; "data-help"?: Anchor }) {
  const Next = "size-5 shrink-0 rtl:rotate-180";
  return (
    <button type="button" data-help={mark} disabled={disabled} onClick={onClick}
      className={cn("flex min-h-14 w-full items-center justify-between gap-3 border-b py-2 text-start text-sm transition-transform active:scale-[0.99] disabled:opacity-50", tone === "danger" && "text-destructive")}>
      <span className="min-w-0">
        <span className="block font-medium">{name}</span>
        {value !== undefined && <span className="block break-words text-muted-foreground">{value}</span>}
      </span>
      <ChevronRight aria-hidden="true" className={Next} />
    </button>
  );
}
