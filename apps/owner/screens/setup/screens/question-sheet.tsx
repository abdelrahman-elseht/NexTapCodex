// The window for one question of the questions screen: the question and its answer in the page's language, the other
// language on a closed line, and one button. Excludes what saving changes (questions.tsx).
import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { TextBox, ValueLine, WordsBox } from "@/apps/owner/screens/live-editor/question-screen/answers";
import type { Locale } from "../../onboarding/types";
import { faqWith, questionsCopy, type Faq, type QuestionRow } from "./questions-data";
import { otherOf } from "./services-data";

export type SheetTarget = { row: QuestionRow | null };

export function QuestionSheet({ target, locale, language, taken, onSave, onClose }: {
  /** The row being changed, null for a new one; no target keeps the window closed. */
  target: SheetTarget | null; locale: Locale; language: Locale; /** Whether another row already asks this. */ taken: (faq: Faq, row: QuestionRow | null) => boolean;
  onSave: (faq: Faq, row: QuestionRow | null) => void; onClose: () => void;
}) {
  return (
    <Sheet open={target !== null} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto max-h-[92svh] w-full max-w-xl gap-0 rounded-t-2xl p-0">
        {target && <Body key={target.row?.key ?? "new"} row={target.row} locale={locale} language={language} taken={taken} onSave={onSave} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  );
}

function Body({ row, locale, language, taken, onSave, onClose }: { row: QuestionRow | null; locale: Locale; language: Locale; taken: (faq: Faq, row: QuestionRow | null) => boolean; onSave: (faq: Faq, row: QuestionRow | null) => void; onClose: () => void }) {
  const t = questionsCopy(locale).sheet;
  const other = otherOf(language);
  const [question, setQuestion] = useState(row?.faq.question ?? "");
  const [answer, setAnswer] = useState(row?.faq.answer ?? "");
  const [second, setSecond] = useState({ question: row?.faq.i18n?.[other]?.question ?? "", answer: row?.faq.i18n?.[other]?.answer ?? "" });
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState(false);
  const faq: Faq = { ...row?.faq, question: question.trim(), answer: answer.trim() };
  const problem = !faq.question ? t.needQuestion : !faq.answer ? t.needAnswer : taken(faq, row) ? t.twice : "";
  const dir = language === "ar" ? "rtl" : "ltr";
  const otherDir = other === "ar" ? "rtl" : "ltr";
  function save() {
    if (problem) { setAsked(true); return; }
    onSave(faqWith(faq, row?.suggestion, language, second), row);
    onClose();
  }
  return (
    <div className="grid gap-3 overflow-y-auto p-4" data-question-sheet>
      <div className="flex items-center justify-between gap-2">
        <SheetTitle className="text-lg font-semibold">{row ? t.change : t.new}</SheetTitle>
        <Button type="button" variant="secondary" size="touch-icon" aria-label={t.close} onClick={onClose}><X aria-hidden="true" /></Button>
      </div>
      <TextBox id="setup-question" label={t.question} dir={dir} lang={language} value={question} autoComplete="off" onChange={(event) => setQuestion(event.target.value)} />
      <WordsBox id="setup-answer" label={t.answer} dir={dir} lang={language} value={answer} className="min-h-20" onChange={(event) => setAnswer(event.target.value)} />
      <div className="border-y">
        <ValueLine label={t.other(other)} value={second.answer || second.question || t.otherNone} open={open} onPress={() => setOpen((value) => !value)} />
        {open && (
          <div className="grid gap-2 pb-3">
            <TextBox id="setup-question-other" label={t.question} dir={otherDir} lang={other} value={second.question} autoComplete="off" onChange={(event) => setSecond({ ...second, question: event.target.value })} />
            <WordsBox id="setup-answer-other" label={t.answer} dir={otherDir} lang={other} value={second.answer} className="min-h-20" onChange={(event) => setSecond({ ...second, answer: event.target.value })} />
          </div>
        )}
        {!(second.question.trim() && second.answer.trim()) && <p className="pb-3 text-xs text-muted-foreground">{t.otherHelp(other)}</p>}
      </div>
      {asked && problem && <p role="alert" className="text-center text-sm text-red-800">{problem}</p>}
      <Button type="button" size="touch" className="h-13 w-full rounded-xl text-base font-semibold" onClick={save}>{row ? t.save : t.add}</Button>
    </div>
  );
}
