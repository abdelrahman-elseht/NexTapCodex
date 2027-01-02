// Owns the one-line row of the "hours" and "reach" screens: an icon, its name, what it holds now, and either a control
// at its end or what opens under it. Excludes what the rows open.
import { useEffect, useRef, type ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/apps/shared/utils";
import type { Anchor } from "@/apps/owner/help/anchors";

export function SetupRow({ icon: Icon, title, sub, warn, end, open, onPress, testId, wrap, help, children }: {
  icon: LucideIcon; title: string; sub?: string; end?: ReactNode;
  /** A long name goes onto a second line instead of being cut. */
  wrap?: boolean;
  /** What is missing, said under the row. */
  warn?: string | undefined;
  /** Set for a row that opens: it then shows the arrow (or `end`) and draws `children` under itself while open. */
  open?: boolean; onPress?: () => void; testId?: string;
  /** Marks the row, not what opens under it, for the screen's tour (help/topics/setup-tours.ts). */
  help?: Anchor; children?: ReactNode;
}) {
  // what opens comes into view, clear of the bottom bar
  const under = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) under.current?.scrollIntoView?.({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [open]);
  const body = (
    <>
      <span aria-hidden="true" className="grid size-11 shrink-0 place-content-center rounded-xl bg-muted"><Icon className="size-5" /></span>
      <span className="grid min-w-0 flex-1 text-start">
        <span className={cn("font-semibold", wrap ? "break-words" : "truncate")}><bdi>{title}</bdi></span>
        {sub && <span className="text-sm break-words text-muted-foreground"><bdi>{sub}</bdi></span>}
        {warn && <span role="status" className="text-sm break-words text-destructive">{warn}</span>}
      </span>
    </>
  );
  return (
    <div className="border-b last:border-b-0" data-row={testId}>
      {onPress ? (
        <button type="button" data-help={help} aria-expanded={open ?? false} onClick={onPress} className="flex min-h-14 w-full items-center gap-3 py-1.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          {body}
          {end ?? <ChevronRight aria-hidden="true" className={cn("size-[18px] shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open ? "rotate-90" : "rtl:-scale-x-100")} />}
        </button>
      ) : (
        <div data-help={help} className="flex min-h-14 items-center gap-3 py-1.5">{body}{end}</div>
      )}
      {open && children && <div ref={under} className="grid scroll-mb-44 gap-3 pb-3">{children}</div>}
    </div>
  );
}
