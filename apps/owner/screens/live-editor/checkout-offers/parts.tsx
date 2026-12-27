// Owns the pieces the offer screens share: the screen frame, the guest's example bill, number and pick boxes, closed lines,
// choice cards and check marks. Excludes what each screen asks (offer-card.tsx, pickers.tsx, make-your-own.tsx) and the
// rules behind the words (offer-model.ts).
import { useEffect, useRef, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, Pencil } from "lucide-react";
import { plainBox } from "@/apps/owner/number-text";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { pick, type Locale } from "../copy";
import type { Bill } from "./offer-model";

export function Screen({ locale, title, note, onBack, footer, children, testId, help }: {
  locale: Locale;
  title: string;
  /** A small line above the title, such as "1 of 2". */
  note?: string | undefined;
  onBack: () => void;
  footer?: ReactNode;
  children: ReactNode;
  testId: string;
  /** The marker lessons light the whole screen by. */
  help?: string | undefined;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [testId]);
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid={`offers-${testId}`} data-help={help}>
      <header className="shrink-0 px-4 pt-2">
        <div className="mx-auto w-full max-w-[398px]">
          <Button type="button" variant="secondary" size="touch-icon" data-help="part.back" aria-label={pick(locale, "Back", "رجوع")} onClick={onBack}>
            <ChevronLeft aria-hidden="true" className="size-5 rtl:-scale-x-100" />
          </Button>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-[430px] flex-col gap-3 px-4 py-3">
          <div>
            {note && <p className="text-xs font-semibold text-muted-foreground">{note}</p>}
            <h1 ref={heading} tabIndex={-1} className="text-2xl leading-tight font-bold tracking-tight text-balance outline-none">{title}</h1>
          </div>
          {children}
        </div>
      </div>
      {footer && (
        <div className="shrink-0 px-4 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto grid w-full max-w-[398px] gap-2">{footer}</div>
        </div>
      )}
    </div>
  );
}

export function MainButton({ children, onClick, disabled, busy, quiet, help }: {
  children: ReactNode; onClick: () => void; disabled?: boolean; busy?: boolean; quiet?: boolean; help?: string | undefined;
}) {
  return (
    <Button type="button" size="touch-lg" variant={quiet ? "secondary" : "default"} className="w-full text-base font-semibold" data-help={help}
      disabled={disabled || busy} aria-busy={busy} onClick={onClick}>
      {children}
    </Button>
  );
}

/** The guest's bill for one example order, the offer's line lit. */
export function ExampleBill({ bill }: { bill: Bill }) {
  const row = (label: string, amount: string, className = "") => (
    <div className={cn("flex items-baseline justify-between gap-3 px-2 py-1", className)}>
      <span className="min-w-0">{label}</span>
      <bdi dir="auto" className="shrink-0 tabular-nums">{amount}</bdi>
    </div>
  );
  return (
    <div className="rounded-2xl border p-2 text-sm shadow-sm" aria-live="polite">
      <p className="border-b border-dashed px-2 pb-1.5 text-xs font-semibold text-muted-foreground">{bill.caption}</p>
      {bill.rows.map(([label, amount], index) => <div key={index}>{row(label, amount)}</div>)}
      {row(bill.off[0], bill.off[1], "rounded-lg bg-amber-100 font-semibold text-amber-950 dark:bg-amber-400/20 dark:text-amber-100")}
      <div className="mt-1 border-t border-dashed pt-1">{row(bill.total[0], bill.total[1], "font-bold")}</div>
    </div>
  );
}

/** A number the owner types, in a box with a pencil. Arabic digits become 0-9 as they are typed. */
export function NumberBox({ id, label, value, onChange, suffix, big, error, hint, empty }: {
  id: string; label: string; value: string; onChange: (next: string) => void; suffix?: string | undefined; big?: boolean;
  error?: string | undefined; hint?: string | undefined; empty?: string | undefined;
}) {
  return (
    <div className="grid min-w-0 grid-cols-1 content-start gap-1">
      <label htmlFor={id} className={cn("text-sm font-semibold", !label && "sr-only")}>{label || id}</label>
      <div className={cn("flex min-h-13 items-center gap-2 rounded-xl border-2 px-3 focus-within:border-foreground", error && "border-destructive")}>
        <input id={id} size={1} inputMode="decimal" autoComplete="off" value={value} placeholder={empty} aria-invalid={Boolean(error)}
          aria-describedby={error || hint ? `${id}-note` : undefined}
          onChange={(event) => onChange(plainBox(event.currentTarget))}
          style={suffix && value ? { width: `${Math.max(value.length, 1) + 0.5}ch` } : undefined}
          className={cn("min-w-0 bg-transparent font-bold outline-none placeholder:text-base placeholder:font-normal", big ? "py-2 text-3xl" : "py-2 text-base",
            suffix && value ? "max-w-[70%]" : "flex-1")} />
        {suffix && value ? <span className={cn("font-bold", big ? "text-2xl" : "text-base")}>{suffix}</span> : null}
        <Pencil aria-hidden="true" className="ms-auto size-5 shrink-0" />
      </div>
      {(error || hint) && <p id={`${id}-note`} role={error ? "alert" : undefined} className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>{error || hint}</p>}
    </div>
  );
}

/** A box that opens a screen: the label above, the value inside. */
export function OpenBox({ label, value, onPress, help }: { label: string; value: string; onPress: () => void; help?: string }) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-1">
      <span aria-hidden="true" className="text-sm font-semibold">{label}</span>
      <button type="button" data-help={help} aria-label={`${label}: ${value}`} onClick={onPress}
        className="flex min-h-13 items-center justify-between gap-2 rounded-xl border-2 px-3 text-start font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted">
        <span dir="auto" className="min-w-0 truncate">{value}</span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:-scale-x-100" />
      </button>
    </div>
  );
}

/** A rare setting: one closed line that shows its value. */
export function ClosedLine({ label, value, onPress, help }: { label: string; value: string; onPress: () => void; help?: string }) {
  return (
    <button type="button" data-help={help} onClick={onPress}
      className="flex min-h-12 w-full items-center justify-between gap-3 border-t py-2 text-start text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted">
      <span className="min-w-0">{label}: <b dir="auto" className="font-semibold">{value}</b></span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:-scale-x-100" />
    </button>
  );
}

export function Mark({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className={cn("grid size-7 shrink-0 place-content-center rounded-full border-2", on ? "border-primary bg-primary text-primary-foreground" : "border-input")}>
      {on && <Check className="size-4" strokeWidth={3} />}
    </span>
  );
}

/** One of several answers; `children` are the boxes the chosen answer needs, shown inside its card. */
export function ChoiceCard({ on, title, line, onPress, children }: { on: boolean; title: string; line?: string | undefined; onPress: () => void; children?: ReactNode }) {
  return (
    <div className={cn("grid gap-2 rounded-2xl border-2 px-3 py-2", on && "border-foreground")}>
      <button type="button" role="radio" aria-checked={on} onClick={onPress} className="flex min-h-12 items-center gap-3 rounded-lg text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <Mark on={on} />
        <span className="grid min-w-0">
          <span className="font-semibold">{title}</span>
          {line && <span className="text-sm text-muted-foreground">{line}</span>}
        </span>
      </button>
      {on && children}
    </div>
  );
}

/** A card that goes somewhere, with a one-line example. */
export function GoCard({ icon, title, line, onPress, dashed, help }: { icon?: ReactNode; title: string; line: string; onPress: () => void; dashed?: boolean; help?: string }) {
  return (
    <button type="button" data-help={help} onClick={onPress}
      className={cn("flex min-h-17 w-full items-center gap-3 rounded-2xl border-2 px-3 py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted", dashed && "border-dashed")}>
      {icon && <span aria-hidden="true" className="grid size-13 shrink-0 place-content-center rounded-xl bg-muted">{icon}</span>}
      <span className="grid min-w-0 flex-1">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted-foreground">{line}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:-scale-x-100" />
    </button>
  );
}

/** Percent or an amount of money, the chosen one dark. */
export function PercentOrAmount({ value, unit, label, onChange }: { value: "pct" | "amount"; unit: string; label: string; onChange: (next: "pct" | "amount") => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid w-24 shrink-0 gap-1">
      {(["pct", "amount"] as const).map((option) => (
        <button key={option} type="button" role="radio" aria-checked={value === option} onClick={() => onChange(option)}
          className={cn("min-h-8 rounded-full text-sm font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50", value === option ? "bg-primary text-primary-foreground" : "bg-muted")}>
          {option === "pct" ? "%" : unit}
        </button>
      ))}
    </div>
  );
}
