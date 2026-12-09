// Owns the list window for a list section: every card with arrow reordering, a sample notice while the section shows examples, and the Add button.
// Excludes card editing (the item editors) and saving; each action is passed up and saved by the screen.
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { pick } from "../copy";
import { itemCount, listKeyFor } from "../model-updates";
import type { ProfileModel } from "../profile-model";
import { imageUrl, type EditorContext } from "./photo-picker";

type Row = { title: string; thumb: string };

function rowsFor(ctx: EditorContext, model: ProfileModel, section: string): Row[] {
  const locale = ctx.locale;
  switch (section) {
    case "services": return model.services.map((item) => ({ title: item.title, thumb: imageUrl(ctx, item.image) }));
    case "top-picks": return model.topPicks.map((item) => ({ title: item.name, thumb: imageUrl(ctx, item.image) }));
    case "reviews": return model.testimonials.map((item) => ({ title: item.author || item.quote, thumb: "" }));
    case "gallery": return model.gallery.map((item, index) => ({ title: pick(locale, `Photo ${index + 1}`, `صورة ${index + 1}`), thumb: imageUrl(ctx, item) }));
    case "social-links": return model.socialLinks.map((item) => ({ title: item.label || item.href, thumb: "" }));
    case "branches": return model.branches.map((item) => ({ title: item.name, thumb: "" }));
    case "faq": return model.faqs.map((item) => ({ title: item.question, thumb: "" }));
    default: return [];
  }
}

export function ListOverview({ ctx, model, section, sample, onPick, onMove, onAdd }: {
  ctx: EditorContext;
  model: ProfileModel;
  section: string;
  /** True while the section shows example cards from the preview; the first added card replaces them. */
  sample: boolean;
  onPick: (index: number) => void;
  onMove: (index: number, step: -1 | 1) => void;
  onAdd: () => void;
}) {
  const { locale } = ctx;
  const rows = rowsFor(ctx, model, section);
  const count = itemCount(model, section);
  if (!listKeyFor(section)) return null;
  return (
    <div className="grid min-w-0 gap-3">
      {sample && (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
          {pick(locale, "These cards are examples. Add your own and they replace the examples.", "هذه البطاقات أمثلة. أضف بطاقاتك وستحل محل الأمثلة.")}
        </p>
      )}
      <Button type="button" className="min-h-12 w-full text-base" onClick={onAdd}>
        <Plus aria-hidden="true" />
        {pick(locale, "Add", "إضافة")}
      </Button>
      <ul className="grid min-w-0 grid-cols-1 gap-2">
        {rows.length === 0 && !sample && (
          <li className="text-sm text-muted-foreground">{pick(locale, "No cards yet. Add the first one.", "لا توجد بطاقات بعد. أضف الأولى.")}</li>
        )}
        {rows.map((row, index) => (
          <li key={index} className="flex items-center gap-2 rounded-xl border p-2">
            <button
              type="button"
              onClick={() => onPick(index)}
              className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
                {row.thumb && <img src={row.thumb} alt="" className="size-full object-cover" />}
              </span>
              <span className="truncate text-sm font-medium">{row.title || pick(locale, "Untitled", "بدون عنوان")}</span>
            </button>
            <Button type="button" variant="ghost" size="touch-icon" aria-label={pick(locale, "Move up", "تحريك لأعلى")} disabled={index === 0} onClick={() => onMove(index, -1)}>
              <ArrowUp aria-hidden="true" />
            </Button>
            <Button type="button" variant="ghost" size="touch-icon" aria-label={pick(locale, "Move down", "تحريك لأسفل")} disabled={index === count - 1} onClick={() => onMove(index, 1)}>
              <ArrowDown aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
