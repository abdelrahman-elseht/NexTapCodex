// Owns one row the owner can open in place: a label, the value in one line, a quiet or flagged line under it, and the fields when open.
// Used by the name, area and About rows; the screen decides which one is open. Excludes the fields themselves (field-row.tsx).
import { useEffect, useId, useRef } from "react";
import { ChevronDown } from "lucide-react";

export type RowTone = "quiet" | "unsure" | "empty";
const TONE: Record<RowTone, string> = { quiet: "text-muted-foreground", unsure: "font-semibold text-red-800", empty: "font-semibold text-amber-800" };

type Props = {
  label?: string; summary: React.ReactNode; note?: string; tone?: RowTone; open: boolean; onToggle: () => void; children: React.ReactNode;
  /** The row's name for the screen reader when it has no visible label. */ ariaLabel?: string; data?: Record<`data-${string}`, string>;
};

export function OpenRow({ label, summary, note, tone = "quiet", open, onToggle, children, ariaLabel, data }: Props) {
  const panel = useId();
  const row = useRef<HTMLDivElement>(null);
  // an opened row's fields must be in view (above the footer); "nearest" leaves a row already in view alone
  useEffect(() => {
    if (!open) return;
    const smooth = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const element = row.current;
    if (!element) return;
    // the footer stays over the bottom of the screen, so "in view" ends above it
    element.style.scrollMarginBottom = `${document.querySelector<HTMLElement>("footer[data-footer-bar]")?.offsetHeight ?? 0}px`;
    element.scrollIntoView?.({ block: "nearest", behavior: smooth ? "smooth" : "auto" });
  }, [open]);
  return (
    <div ref={row} className="border-b" {...data}>
      <button type="button" aria-expanded={open} aria-controls={open ? panel : undefined} aria-label={ariaLabel} onClick={onToggle} className="flex min-h-[60px] w-full items-center gap-3 py-2 text-start">
        {label && <span className="w-20 shrink-0 text-[15px] font-semibold">{label}</span>}
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="break-words text-[15px]">{summary}</span>
          {note && <span className={`text-[13px] ${TONE[tone]}`}>{note}</span>}
        </span>
        <ChevronDown aria-hidden="true" className={`size-[18px] shrink-0 text-muted-foreground ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div id={panel} className="grid gap-3 pb-4">{children}</div>}
    </div>
  );
}
