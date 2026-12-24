// Owns the FAQ editor: one question and its answer.
// Excludes add and delete (dialog footer) and the field rules (validation.ts).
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
    <div data-help="editor.fields" className="grid gap-5">
      <Field id="faq-question" label={pick(locale, "Question", "السؤال")}>
        <Input id="faq-question" className="h-11 text-base" value={item.question} onChange={(event) => patch({ question: event.target.value })} />
      </Field>
      <Field id="faq-answer" label={pick(locale, "Answer", "الجواب")}>
        <AutoTextarea id="faq-answer" rows={3} value={item.answer} onChange={(event) => patch({ answer: event.target.value })} />
      </Field>
    </div>
  );
}
