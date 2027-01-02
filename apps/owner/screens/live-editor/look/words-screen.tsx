// Owns "Words on your page": the picture, the four tabs of words with where each one is, and the box one word opens into.
// All 29 renamable words are here. Excludes the picture (words-picture.tsx) and the list of words (words-list.ts).
import { useState } from "react";
import { PAGE_LABELS } from "@/workers/phase1-foundation/src/domain/profile-labels";
import type { LabelId } from "@/workers/phase1-foundation/src/domain/profile-labels";
import { TourButton } from "@/apps/owner/ui";
import { pick } from "../copy";
import { Segmented } from "../editors/controls";
import { footerWordDefault, LABEL_NAMES, labelDefault } from "../editors/page-labels";
import { ChoiceRow, DoneFooter, Footer, LookFrame, RowList, type LookProps } from "./frame";
import { LineFields, shownWords, type Languages, type Line } from "./line-fields";
import { useLineBox } from "./use-line-box";
import { WORD_TABS, WORDS, type Word, type WordTab } from "./words-list";
import { WordsPicture } from "./words-picture";
import { shownLanguages } from "./words-store";

export function WordsScreen(props: LookProps & { onSee: () => void }) {
  const [tab, setTab] = useState<WordTab>("buttons");
  const [open, setOpen] = useState<LabelId | null>(null);
  const word = WORDS.find((one) => one.id === open);
  return word
    ? <WordBox key={word.id} {...props} word={word} tab={tab} onClose={() => setOpen(null)} />
    : <WordRows {...props} tab={tab} onTab={setTab} onOpen={setOpen} />;
}

/** NexTap stores the quick buttons' words in capitals; a row writes them as they are normally written. The owner's own words show as typed. */
const SPOKEN: Record<string, string> = { CALL: "Call", WHATSAPP: "WhatsApp", DIRECTIONS: "Directions", REVIEWS: "Reviews", "WI-FI": "Wi-Fi" };

const HEADINGS: Record<Word["kind"], [string, string]> = {
  button: ["Words on this button", "الكلمات على هذا الزر"],
  title: ["This title", "هذا العنوان"],
  footer: ["The big word", "الكلمة الكبيرة"],
};

function lineOf({ ctx, model, word }: { ctx: LookProps["ctx"]; model: LookProps["model"]; word: Word }): Line {
  return {
    holder: "labels", key: word.id, max: PAGE_LABELS[word.id].max, label: pick(ctx.locale, ...HEADINGS[word.kind]),
    first: (language) => (word.id === "footerWord" ? footerWordDefault(model) : labelDefault(word.id, language, ctx.presetId)),
  };
}

/** The words' two languages, the app's own first when guests can read it; a page with one language has only that one. */
function wordLanguages(ctx: LookProps["ctx"], model: LookProps["model"]): Languages {
  const { main, second } = shownLanguages(model);
  return second === ctx.locale ? { main: second, second: main } : { main, second };
}

/** Every word as the page reads with what is stored and what is being typed. */
function textsOf(ctx: LookProps["ctx"], model: LookProps["model"], typed: Record<string, string> = {}, language = wordLanguages(ctx, model).main) {
  return Object.fromEntries(WORDS.map((word) => {
    const line = lineOf({ ctx, model, word });
    return [word.id, shownWords(model, line, language, typed).trim() || line.first(language)];
  })) as Partial<Record<LabelId, string>>;
}

function Picture({ ctx, model, tab, word, typed }: Pick<LookProps, "ctx" | "model"> & { tab: WordTab; word: LabelId | null; typed?: Record<string, string> }) {
  const { main } = wordLanguages(ctx, model);
  return (
    <WordsPicture businessId={ctx.businessId} pageId={ctx.pageId} locale={ctx.locale} model={model} language={main} tab={tab} word={word}
      texts={textsOf(ctx, model, typed)} drawnBookNow={textsOf(ctx, model).bookNow ?? ""} />
  );
}

function WordRows(props: LookProps & { tab: WordTab; onTab: (tab: WordTab) => void; onOpen: (word: LabelId) => void; onSee: () => void }) {
  const { ctx, model, tab } = props;
  const locale = ctx.locale;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const { main, second } = wordLanguages(ctx, model);
  const texts = textsOf(ctx, model);
  const others = second && textsOf(ctx, model, {}, second);
  const spoken = (words: Partial<Record<LabelId, string>>, id: LabelId) => SPOKEN[words[id] ?? ""] ?? words[id];
  return (
    <LookFrame locale={locale} title={t("Words on your page", "الكلمات على صفحتك")} testId="page-words" tour={<TourButton sub="page-words" />} help="look.words" onBack={props.onBack}
      footer={<Footer props={props} label={t("See my page", "عرض صفحتي")} onPress={props.onSee} help="tour.look.see" />}>
      <Picture ctx={ctx} model={model} tab={tab} word={null} />
      <div data-help="look.tabs" className="justify-self-center [&_button]:px-3">
        <Segmented label={t("Which words", "أي كلمات")} value={tab} options={WORD_TABS.map((one) => ({ value: one.value, label: t(one.en, one.ar) }))} onChange={props.onTab} />
      </div>
      <RowList help="editor.fields">
        {WORDS.filter((word) => word.tab === tab).map((word) => (
          <ChoiceRow key={word.id} help="tour.words.row" onPress={() => props.onOpen(word.id)} valueDir="auto"
            title={<>
              <span dir="auto" lang={main} className="block truncate text-start rtl:text-right">{spoken(texts, word.id)}</span>
              {second && others && (
                <span className="block truncate text-sm font-normal text-muted-foreground">
                  {second === "ar" ? t("Arabic", "بالعربية") : t("English", "بالإنجليزية")}: <bdi lang={second}>{spoken(others, word.id)}</bdi>
                </span>
              )}
            </>}
            value={<span aria-label={t(LABEL_NAMES[word.id].en, LABEL_NAMES[word.id].ar)}>{t(...word.where)}</span>} />
        ))}
      </RowList>
      <p className="text-center text-xs text-muted-foreground">{t("Safety and order status lines stay as they are.", "رسائل السلامة وحالة الطلب تبقى كما هي.")}</p>
    </LookFrame>
  );
}

function WordBox(props: LookProps & { word: Word; tab: WordTab; onClose: () => void }) {
  const { ctx, model, word } = props;
  const locale = ctx.locale;
  const languages = wordLanguages(ctx, model);
  const line = lineOf({ ctx, model, word });
  // With two languages the first box says which one it is, as the second one does.
  const named = languages.main === "ar" ? pick(locale, "in Arabic", "بالعربية") : pick(locale, "in English", "بالإنجليزية");
  const lines = [languages.second ? { ...line, label: `${line.label} ${named}` } : line];
  const box = useLineBox({ model, languages, lines, saved: props.saved, what: "page-labels", locale });
  const close = () => { if (box.finish()) props.onClose(); };
  return (
    <LookFrame locale={locale} title={pick(locale, LABEL_NAMES[word.id].en, LABEL_NAMES[word.id].ar)} testId="page-word" tour={<TourButton sub="page-word" />} help="look.words" onBack={close} stillId={word.id}
      footer={<DoneFooter props={props} onDone={close} disabled={Boolean(box.problem)} label={pick(locale, "Done", "تم")} />}>
      <Picture ctx={ctx} model={model} tab={props.tab} word={word.id} typed={box.typed} />
      <LineFields locale={locale} model={model} languages={languages} lines={lines} typed={box.typed} onType={box.type} onEnter={close} problem={box.problem} />
    </LookFrame>
  );
}
