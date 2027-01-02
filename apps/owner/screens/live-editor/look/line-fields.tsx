// Owns the box for one line of words: it starts filled with the words the page shows now, "Use the first words again" puts
// NexTap's back, and a second box holds the other language's words where guests can switch to it. Excludes what each line
// is and saving it.
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { isPlainLabel } from "@/workers/phase1-foundation/src/domain/profile-labels";
import { pick, type Locale } from "../copy";
import { AutoTextarea, Field } from "../editors/controls";
import { mayLookDifferent } from "../editors/page-labels";
import type { ProfileModel } from "../profile-model";
import type { PageLanguage } from "../translations/translation-fields";
import { readWord, writeWord, type Holder } from "./words-store";

export type Line = {
  holder: Holder;
  key: string;
  /** Said over the box. */
  label: string;
  max: number;
  long?: boolean | undefined;
  /** NexTap's words in each shown language. */
  first: (language: PageLanguage) => string;
};

export type Languages = { main: PageLanguage; second: PageLanguage | null };

/** What is typed, by `typedKey`; a line not typed in has no entry. */
export type Typed = Record<string, string>;
export const typedKey = (line: Line, language: PageLanguage) => `${line.holder}-${line.key}-${language}`;

const inLanguages = (languages: Languages) => (languages.second ? [languages.main, languages.second] : [languages.main]);

/** The words in the box: what was typed, else the owner's, else NexTap's. */
export const shownWords = (model: ProfileModel, line: Line, language: PageLanguage, typed: Typed): string =>
  typed[typedKey(line, language)] ?? (readWord(model, line.holder, line.key, language) || line.first(language));

/** The page with what was typed: NexTap's own words and an empty box store nothing, so the page keeps following them. */
export function withTyped(model: ProfileModel, lines: Line[], languages: Languages, typed: Typed): ProfileModel {
  return lines.reduce((page, line) => inLanguages(languages).reduce((next, language) => {
    const text = typed[typedKey(line, language)];
    if (text === undefined) return next;
    return writeWord(next, line.holder, line.key, language, !text.trim() || text === line.first(language) ? "" : text);
  }, page), model);
}

/** Why the typed words cannot be saved, or null. */
export function wordsProblem(lines: Line[], languages: Languages, typed: Typed, locale: Locale): string | null {
  for (const line of lines) {
    for (const language of inLanguages(languages)) {
      const text = typed[typedKey(line, language)];
      if (text === undefined) continue;
      if (text.length > line.max) return pick(locale, `Keep it to ${line.max} characters.`, `بحد أقصى ${line.max} حرفًا.`);
      if (line.holder === "labels" && !isPlainLabel(text)) return pick(locale, "Remove < > \" ` and \\.", "احذف الرموز < > \" ` و\\.");
    }
  }
  return null;
}

export function LineFields({ locale, model, languages, lines, typed, onType, onEnter, problem, className }: {
  locale: Locale; model: ProfileModel; languages: Languages; lines: Line[]; typed: Typed;
  onType: (key: string, text: string) => void; onEnter: () => void; problem: string | null; className?: string;
}) {
  const secondName = languages.second === "ar" ? pick(locale, "In Arabic", "بالعربية") : pick(locale, "In English", "بالإنجليزية");
  const box = (line: Line, language: PageLanguage, label: string, focus: boolean) => {
    const key = typedKey(line, language);
    const value = shownWords(model, line, language, typed);
    const id = `line-${key}`;
    const shared = { id, dir: language === "ar" ? "rtl" : "ltr", lang: language, value, maxLength: line.max, autoFocus: focus, autoComplete: "off", "aria-invalid": Boolean(problem) };
    const short = line.max < 100;
    return (
      <Field key={key} id={id} label={label} {...(short ? { counter: { value, max: line.max } } : {})}
        {...(language === "en" && line.holder === "labels" && mayLookDifferent(value) ? { hint: pick(locale, "Letters outside A to Z may look different.", "الحروف غير الإنجليزية قد تظهر بشكل مختلف.") } : {})}>
        {line.long
          ? <AutoTextarea {...shared} rows={2} className="text-base" onChange={(event) => onType(key, event.target.value)} />
          : <Input {...shared} enterKeyHint="done" className="h-14 text-lg" onChange={(event) => onType(key, event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); onEnter(); } }} />}
      </Field>
    );
  };
  return (
    <div className={cn("grid gap-4 border-t-2 border-foreground pt-3", className)} data-help="editor.fields">
      {lines.map((line, index) => {
        const changed = inLanguages(languages).some((language) => shownWords(model, line, language, typed) !== line.first(language));
        return (
          <div key={line.key} className="grid gap-2">
            <div data-help="tour.line.box" className="grid min-w-0">{box(line, languages.main, line.label, index === 0)}</div>
            {languages.second && <div data-help="tour.line.second" className="grid min-w-0">{box(line, languages.second, secondName, false)}</div>}
            {changed && (
              <Button type="button" variant="link" data-help="tour.line.reset" className="min-h-11 justify-self-start px-0 font-semibold text-foreground underline"
                onClick={() => { for (const language of inLanguages(languages)) onType(typedKey(line, language), line.first(language)); }}>
                {pick(locale, "Use the first words again", "استخدم الكلمات الأولى")}
              </Button>
            )}
          </div>
        );
      })}
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
    </div>
  );
}
