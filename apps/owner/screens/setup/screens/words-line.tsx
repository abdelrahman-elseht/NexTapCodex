// Owns the window that changes one or two of the page's renamable words or message lines on the "words" screen: the
// page editor's own boxes (look/line-fields.tsx), one per shown language, written to the draft as they are typed so
// nothing is lost. Excludes which words there are (words-data.ts).
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { LineFields, withTyped, wordsProblem, type Languages, type Line, type Typed } from "@/apps/owner/screens/live-editor/look/line-fields";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { Locale } from "../../onboarding/types";

export function LineBoxes({ locale, model, languages, lines, write, onDone, done }: {
  locale: Locale; model: ProfileModel; languages: Languages; lines: Line[];
  write: (change: (page: ProfileModel) => ProfileModel) => void; onDone: () => void; done: string;
}) {
  const [typed, setTyped] = useState<Typed>({});
  const problem = wordsProblem(lines, languages, typed, locale);
  const type = (key: string, text: string) => {
    const next = { ...typed, [key]: text };
    setTyped(next);
    // only words the page can hold are written; the line under the boxes says why the others are not
    if (!wordsProblem(lines, languages, next, locale)) write((page) => withTyped(page, lines, languages, next));
  };
  return (
    <>
      <LineFields locale={locale} model={model} languages={languages} lines={lines} typed={typed} onType={type} onEnter={onDone} problem={problem} className="border-t-0 pt-0" />
      <Button type="button" size="touch-lg" className="w-full text-base font-semibold" onClick={onDone}>{done}</Button>
    </>
  );
}
