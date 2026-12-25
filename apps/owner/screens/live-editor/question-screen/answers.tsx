// Owns the touch parts the question screens share: a big card that is chosen or not, a closed line that shows its value,
// and a labelled box with a pencil, so what can be changed looks changeable. Excludes what they mean and saving.
import type { ComponentProps, ReactNode } from "react";
import { Check, ChevronDown, ChevronRight, Pencil } from "lucide-react";
import { Input } from "@/apps/shared/components/ui/input";
import { Textarea } from "@/apps/shared/components/ui/textarea";
import { cn } from "@/apps/shared/utils";

export function ChoiceCard({ on, label, icon, note, onPress, role = "button", help, disabled, children }: {
  on: boolean;
  label: ReactNode;
  icon?: ReactNode;
  note?: ReactNode;
  onPress: () => void;
  /** "radio": one of several; "button": on or off by itself. */
  role?: "button" | "radio";
  help?: string;
  /** Not for this person or not ready: greyed, with the reason said beside it. */
  disabled?: boolean;
  /** Sits inside the card under the label (a number box); pressing it does not press the card. */
  children?: ReactNode;
}) {
  return (
    <div className={cn("grid gap-2 rounded-2xl border-2 p-2 transition-colors motion-reduce:transition-none", on ? "border-foreground bg-muted" : "border-border bg-background", disabled && "opacity-50")}>
      <button type="button" data-help={help} disabled={disabled} onClick={onPress} {...(role === "radio" ? { role: "radio", "aria-checked": on } : { "aria-pressed": on })}
        className="flex min-h-12 w-full items-center gap-3 rounded-xl px-1 text-start outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.98] motion-reduce:transition-none">
        {icon && <span aria-hidden="true" className={cn("flex size-12 shrink-0 items-center justify-center rounded-xl [&>svg]:size-6", on ? "bg-foreground text-background" : "bg-muted text-foreground")}>{icon}</span>}
        <span className="grid min-w-0 flex-1">
          <span className="text-base font-semibold">{label}</span>
          {note && <span className="text-sm text-muted-foreground">{note}</span>}
        </span>
        <span aria-hidden="true" className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border-2", on ? "border-green-700 bg-green-700 text-white" : "border-input")}>
          {on && <Check className="size-4" strokeWidth={3} />}
        </span>
      </button>
      {children}
    </div>
  );
}

/** A closed line: what it is, its value, and that a press opens it. */
export function ValueLine({ label, value, onPress, open, help }: { label: string; value?: ReactNode; onPress: () => void; open?: boolean; help?: string }) {
  return (
    <button type="button" data-help={help} onClick={onPress} {...(open === undefined ? {} : { "aria-expanded": open })}
      className="flex min-h-12 w-full items-center gap-2 py-2 text-start text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted">
      <span className="min-w-0 flex-1">{label}{value !== undefined && <>: <bdi className="font-semibold">{value}</bdi></>}</span>
      {open ? <ChevronDown aria-hidden="true" className="size-4 shrink-0" /> : <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:-scale-x-100" />}
    </button>
  );
}

function Boxed({ id, label, error, children, help, quiet }: { id: string; label: string; error?: string | undefined; children: ReactNode; help?: string | undefined; quiet?: boolean | undefined }) {
  return (
    <div className="grid gap-1" data-help={help}>
      <label htmlFor={id} className={quiet ? "sr-only" : "text-sm text-muted-foreground"}>{label}</label>
      <div className={cn("flex items-start gap-2 rounded-xl border-2 bg-background pe-3 focus-within:border-foreground", error ? "border-destructive" : "border-input")}>
        {children}
        <Pencil aria-hidden="true" className="mt-4 size-5 shrink-0" />
      </div>
      {error && <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

const bare = "min-w-0 flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent";

export function TextBox({ id, label, error, help, className, ...props }: ComponentProps<typeof Input> & { id: string; label: string; error?: string | undefined; help?: string }) {
  return (
    <Boxed id={id} label={label} error={error} help={help}>
      <Input id={id} dir="auto" aria-invalid={Boolean(error)} {...(error ? { "aria-describedby": `${id}-error` } : {})} {...props} className={cn(bare, "h-13 text-base font-semibold", className)} />
    </Boxed>
  );
}

export function WordsBox({ id, label, error, help, quiet, className, ...props }: ComponentProps<typeof Textarea> & { id: string; label: string; error?: string | undefined; help?: string; quiet?: boolean }) {
  return (
    <Boxed id={id} label={label} error={error} help={help} quiet={quiet}>
      <Textarea id={id} dir="auto" aria-invalid={Boolean(error)} {...props} className={cn(bare, "min-h-28 py-3 text-base", className)} />
    </Boxed>
  );
}
