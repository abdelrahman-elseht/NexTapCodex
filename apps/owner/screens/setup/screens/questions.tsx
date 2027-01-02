// The "questions" screen of the new setup (piece E of docs/specs/ui-refactor/ONBOARDING.md): what guests ask, as the
// page's questions part. A tick puts a question on the page, the pencil changes it, and the owner adds their own. The
// rules and words are questions-data.ts, the window question-sheet.tsx.
import { useMemo, useRef, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Checkbox } from "@/apps/shared/components/ui/checkbox";
import { showCard } from "@/apps/owner/screens/live-editor/lists/list-picture";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { useReading } from "../reading";
import { useSetup, useStepFrame } from "../step";
import { PAGE_PARTS } from "@/apps/owner/screens/live-editor/picture/page-parts";
import { isolate, PartPicture, usePageDrawing } from "./part-picture";
import { QuestionSheet, type SheetTarget } from "./question-sheet";
import { ownKey, questionRows, questionsCopy, replacedKey, sameQuestion, suggestedQuestions, type Faq, type QuestionRow } from "./questions-data";
import { useUnticked } from "./ticks";

/** The questions part cut out of the drawn page, its question open. */
function faqPart(doc: Document): HTMLElement | null {
  showCard(doc, { section: "faq", target: PAGE_PARTS.faq, index: 0, turned: false });
  const band = isolate(doc, PAGE_PARTS.faq);
  band?.style.setProperty("height", "auto", "important");
  band?.style.setProperty("min-height", "0", "important");
  return band;
}

export default function Screen() {
  const setup = useSetup();
  const { businessId, pageId, model, update, locale } = setup;
  const { suggestion } = useReading();
  const t = questionsCopy(locale);
  const { off, mark } = useUnticked(pageId, "questions");
  const [stash, setStash] = useState<Record<string, Faq>>({});
  const [target, setTarget] = useState<SheetTarget | null>(null);
  const order = useRef<string[]>([]);
  const faqs = model.faqs as Faq[];
  // what the reader is sure the posts show; the Worker sends it with its suggestion
  const seen = new Set(((suggestion as { detected?: Array<{ id: string; sure: boolean }> } | null)?.detected ?? []).filter((item) => item.sure).map((item) => item.id));
  const suggested = suggestedQuestions(model, seen, setup.draft.draft?.businessTypePresetId);
  const rows = questionRows({ faqs, suggested, stash, off, order: order.current });
  const ticked = rows.filter((row) => row.on);

  const setFaqs = (change: (list: Faq[]) => Faq[]) => update((current) => ({ ...current, faqs: change(current.faqs as Faq[]) }));
  const forget = (key: string) => setStash((current) => { const next = { ...current }; delete next[key]; return next; });
  function toggle(row: QuestionRow) {
    if (row.on) {
      mark(row.key, true);
      setStash((current) => ({ ...current, [row.key]: row.faq }));
      if (!row.pending) setFaqs((list) => list.filter((faq) => !sameQuestion(faq, row.faq)));
      return;
    }
    if (!row.faq.answer.trim()) { setTarget({ row }); return; }
    mark(row.key, false);
    forget(row.key);
    setFaqs((list) => [...list, row.faq]);
  }
  function save(faq: Faq, row: QuestionRow | null) {
    const reworded = Boolean(row?.suggestion) && !sameQuestion(faq, row!.suggestion!.faq);
    const key = row?.suggestion && !reworded ? row.suggestion.id : ownKey(faq);
    if (row) {
      forget(row.key);
      if (reworded) mark(replacedKey(row.suggestion!.id), true);
      const at = order.current.indexOf(row.key);
      if (at >= 0 && key !== row.key) order.current[at] = key;
    }
    mark(key, false);
    setFaqs((list) => (row && list.some((item) => sameQuestion(item, row.faq)) ? list.map((item) => (sameQuestion(item, row.faq) ? faq : item)) : [...list, faq]));
  }
  const taken = (faq: Faq, row: QuestionRow | null) => rows.some((other) => other.key !== row?.key && sameQuestion(other.faq, faq));

  useStepFrame({
    ...(ticked.length ? { primary: t.addThese(ticked.length) } : {}),
    onPrimary: () => {
      const waiting = rows.filter((row) => row.pending).map((row) => row.faq);
      if (waiting.length) setFaqs((list) => [...list, ...waiting]);
    },
  });

  const first = ticked[0]?.faq;
  const previewModel = useMemo<ProfileModel>(() => ({ ...model, faqs: first ? [first] : [], hiddenSections: [] }), [model, first]);
  const { html, failed } = usePageDrawing({ model: previewModel, businessId, pageId, viewer: locale });
  /** A row's words in the screen's language when it holds them. */
  const shown = (faq: Faq, field: "question" | "answer") => (locale !== model.language && faq.i18n?.[locale]?.[field]) || faq[field];

  return (
    <>
      <div className="grid gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{t.sub}</p>
      </div>
      {first && !failed && <PartPicture html={html} prepare={faqPart} ratio={0.5} label={t.picture} />}
      <ul>
        {rows.map((row) => (
          <li key={row.key} data-question={row.key} data-ticked={row.on} className="flex min-h-16 items-center gap-3 border-b py-2">
            <Checkbox data-help="tour.setup.questions.tick" checked={row.on} onCheckedChange={() => toggle(row)} aria-label={shown(row.faq, "question")} className="size-7 rounded-lg [&_svg]:size-5!" />
            <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => toggle(row)} className="grid min-w-0 flex-1 text-start">
              <span dir="auto" className="text-start text-base font-semibold">{shown(row.faq, "question")}</span>
              <span dir="auto" className="line-clamp-2 text-start text-sm text-muted-foreground">{shown(row.faq, "answer") || t.write}</span>
            </button>
            <button type="button" data-help="tour.setup.questions.edit" aria-label={t.edit(shown(row.faq, "question"))} onClick={() => setTarget({ row })} className="flex size-11 shrink-0 items-center justify-center rounded-[10px] border transition-transform active:scale-95 motion-reduce:transition-none">
              <Pencil aria-hidden="true" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="secondary" size="touch" className="h-13 w-full rounded-xl text-base font-semibold" data-help="tour.setup.questions.own" onClick={() => setTarget({ row: null })}><Plus aria-hidden="true" />{t.own}</Button>
      <QuestionSheet target={target} locale={locale} language={model.language} taken={taken} onSave={save} onClose={() => setTarget(null)} />
    </>
  );
}
