// Owns the "Button and title text" editor: the owner's own words for the guest page's section titles and buttons, in the
// page's language, grouped as the page shows them, each box showing the built-in text it replaces. Safety, privacy and
// order status lines are not here on purpose (workers/.../domain/profile-labels.ts). Excludes saving (the screen commits on
// Done), the rules and names (page-labels.ts) and the other language (the Translate button above it).
import { Input } from "@/apps/shared/components/ui/input";
import { PAGE_LABELS, type LabelId } from "@/workers/phase1-foundation/src/domain/profile-labels";
import { pick } from "../copy";
import { Field } from "./controls";
import { LABEL_GROUPS, LABEL_NAMES, footerWordDefault, labelDefault, labelsIn, mayLookDifferent, withLabel } from "./page-labels";
import type { EditorProps } from "./types";

export function PageLabelsEditor({ ctx, model, onChange }: EditorProps) {
  const { locale } = ctx;
  const language = model.language;
  const dir = language === "ar" ? "rtl" : "ltr";
  const labels = (model.labels ?? {}) as Partial<Record<LabelId, string>>;

  const field = (id: LabelId) => {
    const inputId = `page-label-${id}`;
    const value = labels[id] ?? "";
    const warn = language === "en" && mayLookDifferent(value);
    return (
      <Field key={id} id={inputId} label={pick(locale, LABEL_NAMES[id].en, LABEL_NAMES[id].ar)}
        counter={{ value, max: PAGE_LABELS[id].max }}
        {...(warn ? { hint: pick(locale, "Letters outside A to Z may look different on your English page.", "الحروف غير الإنجليزية قد تظهر بشكل مختلف في صفحتك الإنجليزية.") } : {})}>
        <Input id={inputId} dir={dir} lang={language} autoComplete="off" className="h-11 text-base"
          value={value} placeholder={id === "footerWord" ? footerWordDefault(model) : labelDefault(id, language, ctx.presetId)}
          onChange={(event) => onChange(withLabel(model, id, event.target.value))} />
      </Field>
    );
  };

  return (
    <div data-help="editor.fields" className="grid gap-6">
      <p className="text-sm text-muted-foreground">
        {pick(locale,
          "Rename any title or button. Leave a box empty to keep the wording shown in it. Safety and order status lines stay as they are.",
          "غيّر اسم أي عنوان أو زر. اترك الخانة فارغة للإبقاء على النص الظاهر فيها. سطور الأمان وحالة الطلب تبقى كما هي.")}
      </p>
      {LABEL_GROUPS.map((group) => (
        <section key={group.id} className="grid gap-4" aria-labelledby={`page-labels-${group.id}`}>
          <h3 id={`page-labels-${group.id}`} className="text-sm font-semibold">{pick(locale, group.en, group.ar)}</h3>
          {labelsIn(group.id).map(field)}
        </section>
      ))}
    </div>
  );
}
