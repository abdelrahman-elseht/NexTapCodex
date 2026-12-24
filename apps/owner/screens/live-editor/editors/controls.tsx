// Owns small touch-first controls shared by live editor dialogs: switch, segmented and chip choices, star picker, labelled field, auto-growing text.
// Excludes domain validation and copy decisions; callers pass labels and handle values.
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { Star } from "lucide-react";
import { Textarea } from "@/apps/shared/components/ui/textarea";
import { cn } from "@/apps/shared/utils";
import { pick, type Locale } from "../copy";
import { arCount } from "@/apps/shared/plural";

export function Switch({ checked, onCheckedChange, label }: { checked: boolean; onCheckedChange: (next: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onCheckedChange(!checked)}
      className="flex h-11 w-16 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className={cn("relative block h-7 w-12 rounded-full transition-colors", checked ? "bg-primary" : "bg-input")}>
        <span
          className={cn(
            "absolute top-1 block size-5 rounded-full bg-background shadow transition-transform",
            checked ? "ltr:translate-x-6 rtl:-translate-x-6" : "ltr:translate-x-1 rtl:-translate-x-1",
          )}
        />
      </span>
    </button>
  );
}

/** A switch with its label shown beside it, for settings whose meaning is not already written next to the switch. */
export function SwitchRow({ checked, onCheckedChange, label }: { checked: boolean; onCheckedChange: (next: boolean) => void; label: string }) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-sm font-medium" aria-hidden="true">{label}</span>
      <Switch checked={checked} onCheckedChange={onCheckedChange} label={label} />
    </label>
  );
}

export type ChoiceOption<T extends string> = { value: T; label: string; icon?: string | undefined };

/** One choice at a time, shown as a row of large buttons. */
export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: ChoiceOption<T>[];
  onChange: (next: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-lg border px-4 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              selected ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted",
            )}
          >
            {option.icon && <img src={option.icon} alt="" className="size-5" />}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Several toggles, shown as chips. */
export function Chips<T extends string>({ label, selected, options, onToggle, help }: {
  label: string;
  /** Lesson marker for the whole group. */
  help?: string;
  selected: T[];
  options: ChoiceOption<T>[];
  onToggle: (value: T, next: boolean) => void;
}) {
  return (
    <div role="group" aria-label={label} data-help={help} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const pressed = selected.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={pressed}
            onClick={() => onToggle(option.value, !pressed)}
            className={cn(
              "min-h-11 rounded-full border px-4 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              pressed ? "border-primary bg-primary/10 font-medium text-foreground" : "text-muted-foreground hover:bg-muted",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function StarPicker({ value, onChange, locale }: { value: number; onChange: (next: number) => void; locale: Locale }) {
  return (
    <div role="radiogroup" aria-label={pick(locale, "Rating", "التقييم")} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((stars) => {
        const filled = stars <= value;
        return (
          <button
            key={stars}
            type="button"
            role="radio"
            aria-checked={stars === value}
            aria-label={pick(locale, `${stars} star${stars === 1 ? "" : "s"}`, arCount(stars, ["نجمة واحدة", "نجمتان", "نجوم", "نجمة"]))}
            onClick={() => onChange(stars)}
            className="flex size-11 items-center justify-center rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Star aria-hidden="true" className={cn("size-7", filled ? "fill-amber-400 text-amber-500" : "text-muted-foreground")} />
          </button>
        );
      })}
    </div>
  );
}

/** Counter under a limited field: turns destructive past the limit; the editor's Done stays disabled until it fits. */
export function Field({ id, label, hint, error, counter, children }: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  /** Live "n/max" count for fields with a page-card limit. */
  counter?: { value: string; max: number };
  children: ReactNode;
}) {
  const over = counter ? counter.value.length > counter.max : false;
  return (
    <div className="grid gap-1.5" data-help={`field.${id}`}>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children}
      {(hint || counter) && !error && (
        <div className="flex items-start justify-between gap-3">
          {hint ? <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p> : <span />}
          {counter && (
            <p className={cn("shrink-0 text-xs tabular-nums", over ? "font-medium text-destructive" : "text-muted-foreground")}>
              {counter.value.length}/{counter.max}
            </p>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** Textarea that grows with its content, so long copy never needs a scroll box. */
export function AutoTextarea(props: ComponentProps<typeof Textarea>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const value = props.value;
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);
  return <Textarea {...props} ref={ref} className={cn("min-h-11 resize-none overflow-hidden", props.className)} />;
}

/** Rating with stars for the whole part and chips for the tenth: stored as "4.9", the format the profile model uses. */
export function RatingPicker({ value, onChange, locale }: { value: string; onChange: (next: string) => void; locale: Locale }) {
  const parsed = Math.min(5, Math.max(0, Number(value) || 0));
  const whole = Math.min(5, Math.max(1, Math.floor(parsed)));
  const tenth = whole === 5 ? 0 : Math.round((parsed - Math.floor(parsed)) * 10) % 10;
  const emit = (nextWhole: number, nextTenth: number) => onChange(`${nextWhole}.${nextWhole === 5 ? 0 : nextTenth}`);
  return (
    <div className="grid gap-2">
      <StarPicker locale={locale} value={whole} onChange={(next) => emit(next, tenth)} />
      <div role="radiogroup" aria-label={pick(locale, "Tenths", "الأعشار")} className="flex flex-wrap gap-1">
        {Array.from({ length: 10 }, (_, digit) => (
          <button
            key={digit}
            type="button"
            role="radio"
            aria-checked={digit === tenth}
            disabled={whole === 5 && digit > 0}
            onClick={() => emit(whole, digit)}
            className={cn(
              "min-h-11 min-w-11 rounded-lg border px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40",
              digit === tenth ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted",
            )}
          >
            {`.${digit}`}
          </button>
        ))}
      </div>
    </div>
  );
}
