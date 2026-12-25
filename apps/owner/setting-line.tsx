// One quiet line per setting: its name and value, opening in place (docs/specs/ui-refactor/PHONES_SCREEN.md). The body
// stays mounted while closed, so nothing is read again and typed text is kept.
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/apps/shared/utils";
import type { Anchor } from "./help/anchors";

export type LineState = { open: boolean; onToggle: () => void };

export function SettingLine({ id, name, value, open, onToggle, "data-help": mark, note, children }: LineState & {
  id: string; name: string; value: ReactNode; "data-help"?: Anchor; children: ReactNode;
  /** Said under the line while it is closed. */
  note?: ReactNode;
}) {
  return (
    <div className="border-b" data-setting={id}>
      <button type="button" id={`setting-${id}`} aria-expanded={open} aria-controls={`setting-${id}-body`} data-help={mark} onClick={onToggle}
        className="flex min-h-14 w-full items-center justify-between gap-3 rounded-md py-2 text-start text-sm transition-transform active:scale-[0.99]">
        <span className="font-medium">{name}</span>
        <span className="flex min-w-0 items-center gap-2 text-end text-muted-foreground">
          {value}
          <ChevronRight aria-hidden="true" className={cn("size-4 shrink-0 transition-transform motion-reduce:transition-none", open ? "rotate-90" : "rtl:rotate-180")} />
        </span>
      </button>
      {!open && note && <div className="pb-3">{note}</div>}
      <div id={`setting-${id}-body`} role="group" aria-labelledby={`setting-${id}`} hidden={!open} className="pb-4">{children}</div>
    </div>
  );
}
