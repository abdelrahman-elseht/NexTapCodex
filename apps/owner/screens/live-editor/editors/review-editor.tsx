// Owns the fields of one review card: a tap-to-rate star picker, what the customer said, their name and the note under it.
// Excludes add, move, remove and saving (../lists/) and the field rules (validation.ts).
import { Input } from "@/apps/shared/components/ui/input";
import { pick } from "../copy";
import { replaceItem } from "../model-updates";
import { TEXT_LIMITS } from "../text-limits";
import { AutoTextarea, Field, StarPicker } from "./controls";
import type { EditorProps } from "./types";

export function ReviewEditor({ ctx, model, index, onChange }: EditorProps) {
  const { locale } = ctx;
  const item = index === null ? undefined : model.testimonials[index];
  if (index === null || !item) return null;
  const patch = (next: Partial<typeof item>) => onChange(replaceItem(model, "reviews", index, { ...item, ...next }));
  const stars = Math.min(5, Math.max(1, Math.round(Number(item.rating) || 5)));
  return (
    <div className="grid gap-4">
      <div data-help="tour.review.stars" className="grid gap-1">
        <span className="text-sm font-medium">{pick(locale, "Stars (press one)", "النجوم (اضغط على واحدة)")}</span>
        <StarPicker locale={locale} value={stars} onChange={(next) => patch({ rating: String(next) })} />
      </div>
      <Field id="review-quote" label={pick(locale, "What the customer said", "ما قاله العميل")}>
        <AutoTextarea id="review-quote" dir="auto" rows={3} value={item.quote} onChange={(event) => patch({ quote: event.target.value })} />
      </Field>
      <Field id="review-author" label={pick(locale, "Customer name", "اسم العميل")}>
        <Input id="review-author" dir="auto" className="h-11 text-base" value={item.author} onChange={(event) => patch({ author: event.target.value })} />
      </Field>
      <Field id="review-note" label={pick(locale, "Note under the name (optional)", "ملاحظة تحت الاسم (اختياري)")} hint={pick(locale, "For example: Regular since 2022.", "مثال: عميل منذ 2022.")} counter={{ value: item.note ?? "", max: TEXT_LIMITS.reviewNote.max }}>
        <Input id="review-note" dir="auto" className="h-11 text-base" value={item.note ?? ""} onChange={(event) => patch({ note: event.target.value })} />
      </Field>
    </div>
  );
}
