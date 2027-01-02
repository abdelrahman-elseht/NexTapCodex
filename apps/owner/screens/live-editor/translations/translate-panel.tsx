// Owns the Translate panel inside a section editor: the section's keywords (tap one to put it in the box you were writing
// in), each text with its box in the other language, Suggest for one box and Fill empty boxes for all. Nothing saves here:
// changes go into the section's working copy, and the owner checks them and saves with the section's own Done.
// Loaded lazily by translate-button.tsx. Excludes which fields exist (translation-fields.ts) and the word lists and
// suggestions (section-dictionaries.ts).
import { useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { pick } from "../copy";
import { AutoTextarea, Field } from "../editors/controls";
import type { EditorProps } from "../editors/types";
import { sectionKeywords, suggestTranslation } from "./section-dictionaries";
import {
  otherLanguage, sourceText, translatableFields, translatedText, withTranslation, type TranslatableField,
} from "./translation-fields";

type Props = EditorProps & { section: string; onDone: () => void };
type Box = HTMLInputElement | HTMLTextAreaElement;

const MAX_TEXT = 2000;

/** Help's marker on the first box. */
const BOX = { help: "tour.translate.box" };

export default function TranslatePanel({ section, ctx, model, index, onChange, onDone }: Props) {
  const { locale } = ctx;
  const from = model.language;
  const target = otherLanguage(from);
  const fields = useMemo(() => translatableFields(model, section, index), [model, section, index]);
  // keywords follow the page's own text, not each letter typed in the boxes
  const sourceKey = fields.map((field) => sourceText(model, field)).join("\n");
  const keywords = useMemo(() => sectionKeywords(section, from, sourceKey.split("\n")), [section, from, sourceKey]);
  const latest = useRef(model);
  latest.current = model;
  const lastBox = useRef<{ id: string; element: Box } | null>(null);
  const [suggested, setSuggested] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  const write = (field: TranslatableField, value: string, fromSuggestion = false) => {
    onChange(withTranslation(latest.current, field, target, value));
    setSuggested((current) => {
      const next = new Set(current);
      if (fromSuggestion) next.add(field.id);
      else next.delete(field.id);
      return next;
    });
  };

  const insert = (word: string) => {
    const box = lastBox.current;
    const field = fields.find((item) => item.id === box?.id)
      ?? fields.find((item) => !translatedText(latest.current, item, target).trim())
      ?? fields[0];
    if (!field) return;
    const current = translatedText(latest.current, field, target);
    const element = box?.id === field.id ? box.element : null;
    const start = element?.selectionStart ?? current.length;
    const end = element?.selectionEnd ?? current.length;
    const before = current.slice(0, start);
    const after = current.slice(end);
    const spaced = `${before && !/\s$/.test(before) ? " " : ""}${word}${after && !/^\s/.test(after) ? " " : ""}`;
    const value = `${before}${spaced}${after}`.slice(0, field.limit ?? MAX_TEXT);
    write(field, value);
    setAdded(word);
    window.setTimeout(() => setAdded((shown) => (shown === word ? null : shown)), 900);
    if (element) {
      const caret = Math.min(before.length + spaced.length, value.length);
      requestAnimationFrame(() => { element.focus(); element.setSelectionRange(caret, caret); });
    }
  };

  const suggestOne = async (field: TranslatableField) => {
    setBusy(field.id);
    setNotice(null);
    const text = await suggestTranslation(section, sourceText(latest.current, field), from);
    setBusy(null);
    if (text) write(field, text.slice(0, field.limit ?? MAX_TEXT), true);
    else setNotice(pick(locale, "No suggestion for this one. The words above can help.", "لا يوجد اقتراح لهذا النص. الكلمات بالأعلى قد تساعدك."));
  };

  const fillEmpty = async () => {
    setBusy("all");
    setNotice(null);
    const empty = fields.filter((field) => sourceText(latest.current, field).trim() && !translatedText(latest.current, field, target).trim());
    let next = latest.current;
    const filled: string[] = [];
    for (const field of empty) {
      const text = await suggestTranslation(section, sourceText(next, field), from);
      if (!text) continue;
      next = withTranslation(next, field, target, text.slice(0, field.limit ?? MAX_TEXT));
      filled.push(field.id);
    }
    setBusy(null);
    if (filled.length) {
      onChange(next);
      setSuggested((current) => new Set([...current, ...filled]));
    }
    const left = empty.length - filled.length;
    setNotice(!empty.length
      ? pick(locale, "Every box already has text.", "كل الخانات مكتوبة بالفعل.")
      : left
        ? pick(locale, `Filled ${filled.length}. ${left} left: the words above can help.`, `تم ملء ${filled.length}. باقي ${left}: الكلمات بالأعلى قد تساعدك.`)
        : pick(locale, `Filled ${filled.length}. Check them, then tap Done.`, `تم ملء ${filled.length}. راجعها ثم اضغط تم.`));
  };

  const targetDir = target === "ar" ? "rtl" : "ltr";
  const sourceDir = from === "ar" ? "rtl" : "ltr";

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <p className="mb-4 text-sm text-muted-foreground">
          {section === "services"
            ? pick(locale, "Write how each line reads in the other language. A card with no name there is not shown to those guests.", "اكتب كل سطر باللغة الأخرى. البطاقة التي بلا اسم فيها لا تظهر لمن يقرأ بها.")
            : target === "ar"
            ? pick(locale, "Write how each line reads in Arabic. Empty boxes show your English text to visitors.", "اكتب كل سطر بالعربية. الخانات الفارغة تعرض للزوار النص الإنجليزي.")
            : pick(locale, "Write how each line reads in English. Empty boxes show your Arabic text to visitors.", "اكتب كل سطر بالإنجليزية. الخانات الفارغة تعرض للزوار النص العربي.")}
        </p>
        {keywords.length > 0 && (
          <section aria-label={pick(locale, "Words for this section", "كلمات لهذا القسم")} className="mb-5 grid gap-2">
            <h3 className="text-sm font-medium">{pick(locale, "Words for this section", "كلمات لهذا القسم")}</h3>
            <p className="text-xs text-muted-foreground">{pick(locale, "Tap a word to add it where you were writing.", "اضغط على كلمة لإضافتها حيث كنت تكتب.")}</p>
            <div className="flex flex-wrap gap-2">
              {keywords.map((keyword, at) => (
                <button
                  key={keyword.term}
                  data-help={at === 0 ? "tour.translate.words" : undefined}
                  type="button"
                  onPointerDown={(event) => event.preventDefault() /* keep the box's caret */}
                  onClick={() => insert(keyword.translation)}
                  className={cn(
                    "flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                    keyword.found ? "border-primary/60 bg-primary/5" : "text-muted-foreground hover:bg-muted",
                  )}
                >
                  <span dir={sourceDir} lang={from}>{keyword.term}</span>
                  <span aria-hidden="true">·</span>
                  <span dir={targetDir} lang={target} className="font-medium text-foreground">{keyword.translation}</span>
                  {added === keyword.translation && <Check aria-label={pick(locale, "Added", "تمت الإضافة")} className="size-4 text-primary" />}
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="grid gap-5">
          {fields.map((field, at) => {
            const mark = at === 0 ? BOX.help : undefined;
            const id = `translate-${field.id.replace(/\W/g, "-")}`;
            const source = sourceText(model, field);
            const value = translatedText(model, field, target);
            const shared = {
              id,
              dir: targetDir,
              lang: target,
              value,
              maxLength: field.limit ?? MAX_TEXT,
              placeholder: source,
              onFocus: (event: { currentTarget: Box }) => { lastBox.current = { id: field.id, element: event.currentTarget }; },
              onChange: (event: { currentTarget: Box }) => write(field, event.currentTarget.value),
            };
            return (
              <Field
                key={field.id}
                id={id}
                label={pick(locale, field.label[0], field.label[1])}
                {...(field.limit ? { counter: { value, max: field.limit } } : {})}
                {...(suggested.has(field.id) ? { hint: pick(locale, "Suggested: check it before Done.", "اقتراح: راجعه قبل تم.") } : {})}
              >
                <p dir={sourceDir} lang={from} className="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">{source || "—"}</p>
                {field.long
                  ? <AutoTextarea rows={2} {...shared} data-help={mark} className={cn(suggested.has(field.id) && "border-primary")} />
                  : <Input {...shared} data-help={mark} className={cn("h-11 text-base", suggested.has(field.id) && "border-primary")} />}
                {source.trim() && (
                  <div className="flex justify-end">
                    <Button type="button" variant="ghost" size="sm" data-help="tour.translate.suggest" disabled={busy !== null} onClick={() => void suggestOne(field)}>
                      {busy === field.id ? pick(locale, "Looking…", "جارٍ البحث…") : pick(locale, "Suggest", "اقتراح")}
                    </Button>
                  </div>
                )}
              </Field>
            );
          })}
        </div>
        {notice && <p role="status" className="mt-4 text-sm text-muted-foreground">{notice}</p>}
      </div>
      <div className="flex shrink-0 gap-2 border-t px-4 py-3">
        <Button type="button" variant="outline" className="h-11 flex-1" data-help="tour.translate.fill" disabled={busy !== null} onClick={() => void fillEmpty()}>
          {busy === "all" ? pick(locale, "Filling…", "جارٍ الملء…") : pick(locale, "Fill empty boxes", "املأ الخانات الفارغة")}
        </Button>
        <Button type="button" className="h-11 flex-1" data-help="tour.translate.done" onClick={onDone}>{pick(locale, "Done", "تم")}</Button>
      </div>
    </>
  );
}
