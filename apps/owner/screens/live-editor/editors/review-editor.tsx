// Owns the review editor: quote, author, and a tap-to-rate star picker for one testimonial card.
// Excludes add and delete (dialog footer) and the field rules (validation.ts).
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
    <div className="grid gap-5">
      <Field id="review-quote" label={pick(locale, "What the customer said", "ما قاله العميل")}>
        <AutoTextarea id="review-quote" rows={3} value={item.quote} onChange={(event) => patch({ quote: event.target.value })} />
      </Field>
      <Field id="review-author" label={pick(locale, "Customer name", "اسم العميل")}>
        <Input id="review-author" className="h-11 text-base" value={item.author} onChange={(event) => patch({ author: event.target.value })} />
      </Field>
      <Field id="review-note" label={pick(locale, "Note under name (optional)", "ملاحظة تحت الاسم (اختياري)")} hint={pick(locale, "For example: Regular since 2022.", "مثال: زبون منذ 2022.")} counter={{ value: item.note ?? "", max: TEXT_LIMITS.reviewNote.max }}>
        <Input id="review-note" className="h-11 text-base" value={item.note ?? ""} onChange={(event) => patch({ note: event.target.value })} />
      </Field>
      <div className="grid gap-2">
        <span className="text-sm font-medium">{pick(locale, "Rating", "التقييم")}</span>
        <StarPicker locale={locale} value={stars} onChange={(next) => patch({ rating: String(next) })} />
      </div>
    </div>
  );
}
