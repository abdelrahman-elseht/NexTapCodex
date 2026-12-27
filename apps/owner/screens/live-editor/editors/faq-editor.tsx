// Owns the FAQ editor: one question and its answer.
// Excludes add, move, remove and saving (../lists/) and the field rules (validation.ts).
import { Input } from "@/apps/shared/components/ui/input";
import { pick } from "../copy";
import { replaceItem } from "../model-updates";
import { AutoTextarea, Field } from "./controls";
import type { EditorProps } from "./types";

export function FaqEditor({ ctx, model, index, onChange }: EditorProps) {
  const { locale } = ctx;
  const item = index === null ? undefined : model.faqs[index];
  if (index === null || !item) return null;
  const patch = (next: Partial<typeof item>) => onChange(replaceItem(model, "faq", index, { ...item, ...next }));
  return (
    <div className="grid gap-4">
      <Field id="faq-question" label={pick(locale, "Question", "السؤال")}>
        <Input id="faq-question" dir="auto" className="h-11 text-base" value={item.question} onChange={(event) => patch({ question: event.target.value })} />
      </Field>
      <Field id="faq-answer" label={pick(locale, "Answer", "الجواب")}>
        <AutoTextarea id="faq-answer" dir="auto" rows={3} value={item.answer} onChange={(event) => patch({ answer: event.target.value })} />
      </Field>
    </div>
  );
}
