// Owns one line of the "words" screen's lists: what it says now, where it shows, and what a press does (a pencil to
// change it, an arrow to open it). Excludes the lists.
import { ChevronRight, Pencil } from "lucide-react";
import type { Anchor } from "@/apps/owner/help/anchors";

export function WordsRow({ title, sub, label, onPress, opens = false, testId, help }: { title: string; sub: string; label: string; onPress: () => void; opens?: boolean; testId?: string; help?: Anchor | undefined }) {
  return (
    <button type="button" data-words-row={testId} data-help={help} aria-label={label} onClick={onPress} className="flex min-h-14 w-full items-center gap-3 border-b py-1.5 text-start outline-none last:border-b-0 focus-visible:ring-3 focus-visible:ring-ring/50">
      <span className="grid min-w-0 flex-1">
        <span className="truncate text-[15px] font-semibold"><bdi>{title}</bdi></span>
        <span className="truncate text-sm text-muted-foreground"><bdi>{sub}</bdi></span>
      </span>
      {opens ? <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground rtl:-scale-x-100" />
        : <span aria-hidden="true" className="grid size-11 shrink-0 place-content-center rounded-[10px] border"><Pencil className="size-4" /></span>}
    </button>
  );
}
