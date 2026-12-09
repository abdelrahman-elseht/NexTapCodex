// Owns one full-width tracking toggle row: optional leading image or icon, the label in the current locale, and a switch.
// Excludes selection rules (tracking-model.ts) and saving; the group card decides disabled state and handles toggles.
import type { ReactNode } from "react";
import { cn } from "@/apps/shared/utils";

export function TrackingOptionRow({ label, leading, checked, disabled, onCheckedChange }: {
  label: string;
  leading?: ReactNode;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-2 text-start outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
    >
      {leading}
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{label}</span>
      <span aria-hidden="true" className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors", checked ? "bg-primary" : "bg-input")}>
        <span
          className={cn(
            "absolute top-0.5 block size-5 rounded-full bg-background shadow transition-transform",
            checked ? "ltr:translate-x-4 rtl:-translate-x-4" : "ltr:translate-x-0.5 rtl:-translate-x-0.5",
          )}
        />
      </span>
    </button>
  );
}
