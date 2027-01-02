// Owns the list of the menu's sections on the "sections" screen: each with its picture, both names, how many items it has,
// a pencil, and a grip that drags it up or down (the arrow keys move it too). Excludes the section's window and saving.
import { useRef, useState } from "react";
import { GripVertical, Pencil } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { arCount, enCount } from "@/apps/shared/plural";
import { cn } from "@/apps/shared/utils";
import type { CatalogCategory, CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import { sectionPhoto, Thumb } from "./menu-fields";
import { itemsIn, move, other, say } from "./menu-model";

export function SectionList({ ctx, menu, onEdit, onMove }: { ctx: EditorContext; menu: CatalogDraft; onEdit: (section: CatalogCategory) => void; onMove: (from: number, to: number) => void }) {
  const { locale } = ctx;
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const list = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const shown = drag ? move(menu.categories, drag.from, drag.to) : menu.categories;

  function over(clientY: number): number {
    const rows = Array.from(list.current?.children ?? []);
    const at = rows.findIndex((row) => clientY < row.getBoundingClientRect().bottom);
    return at < 0 ? rows.length - 1 : at;
  }
  const end = (keep: boolean) => {
    if (drag && keep && drag.from !== drag.to) onMove(drag.from, drag.to);
    setDrag(null);
  };

  return (
    <ul ref={list} className="grid" data-sections>
      {shown.map((section, index) => {
        const name = say(section.title, locale);
        const second = section.title[other(locale)];
        const count = itemsIn(menu.products, section.id).length;
        const dragging = drag !== null && index === drag.to;
        return (
          <li key={section.id} data-section={section.id} className={cn("flex min-h-[58px] items-center gap-2 border-b bg-background", dragging && "relative z-10 rounded-xl shadow-md")}>
            <button type="button" aria-label={t(`Move ${name}. Use the up and down arrows.`, `حرّك ${name}. استخدم سهمي الأعلى والأسفل.`)} data-grip data-help="tour.setup.sections.move"
              className="grid min-h-11 w-6 shrink-0 cursor-grab touch-none place-content-center text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              onKeyDown={(event) => {
                const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
                if (!step) return;
                event.preventDefault();
                onMove(index, index + step);
              }}
              onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setDrag({ from: index, to: index }); }}
              onPointerMove={(event) => { if (drag) { const to = over(event.clientY); if (to !== drag.to) setDrag({ ...drag, to }); } }}
              onPointerUp={() => end(true)} onPointerCancel={() => end(false)}>
              <GripVertical aria-hidden="true" className="size-[18px]" />
            </button>
            <Thumb src={sectionPhoto(ctx, section, menu.products)} letter={[...name][0] ?? ""} />
            <span className="grid min-w-0 flex-1">
              <span className="truncate font-semibold"><bdi>{name}</bdi></span>
              <span className="truncate text-sm text-muted-foreground">
                {second && second !== name && <><bdi>{second}</bdi> · </>}{locale === "en" ? enCount(count, "item") : arCount(count, ["صنف واحد", "صنفان", "أصناف", "صنفًا"])}
              </span>
            </span>
            <Button type="button" variant="outline" size="touch-icon" aria-label={t(`Edit ${name}`, `عدّل ${name}`)} data-edit data-help="tour.setup.sections.edit" onClick={() => onEdit(section)}><Pencil aria-hidden="true" /></Button>
          </li>
        );
      })}
    </ul>
  );
}
