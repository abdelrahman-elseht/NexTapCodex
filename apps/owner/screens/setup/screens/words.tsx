// The "words" screen of the new setup (piece D of docs/specs/ui-refactor/ONBOARDING.md): "Check your words". Four tabs:
// the buttons and the section titles here, the WhatsApp messages (words-messages.tsx) and the bottom of the page with
// the saved contact (words-bottom.tsx). Every change is written to the draft as it is typed. Excludes what each tab
// lists and its words (words-data.ts).
import type { Anchor } from "@/apps/owner/help/anchors";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { cn } from "@/apps/shared/utils";
import { footerWordDefault, LABEL_NAMES, labelDefault } from "@/apps/owner/screens/live-editor/editors/page-labels";
import type { Languages, Line } from "@/apps/owner/screens/live-editor/look/line-fields";
import { WORDS } from "@/apps/owner/screens/live-editor/look/words-list";
import { WordsPicture } from "@/apps/owner/screens/live-editor/look/words-picture";
import { readWord, shownLanguages } from "@/apps/owner/screens/live-editor/look/words-store";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { PAGE_LABELS, type LabelId } from "@/workers/phase1-foundation/src/domain/profile-labels";
import { withBilingualPage } from "../../onboarding/fields";
import { useSetup, useStepFrame } from "../step";
import { SetupSheet } from "./setup-sheet";
import { readChoice } from "./voice-pick";
import { WordsBottom } from "./words-bottom";
import { buttonRows, cartRows, TABS, titleIds, wordsCopy, type Tab, type WordRow } from "./words-data";
import { LineBoxes } from "./words-line";
import { WordsMessages } from "./words-messages";
import { WordsRow } from "./words-row";

/** NexTap stores the quick buttons' words in capitals; a row writes them as they are normally written. */
const SPOKEN: Record<string, string> = { CALL: "Call", WHATSAPP: "WhatsApp", DIRECTIONS: "Directions", REVIEWS: "Reviews", "WI-FI": "Wi-Fi", "GET OFFER": "Get offer", "Confirm on whatsapp": "Confirm on WhatsApp" };

export default function Screen() {
  const setup = useSetup();
  const { locale, businessId, pageId, model, update, plan } = setup;
  const t = wordsCopy(locale);
  const presetId = setup.draft.draft?.businessTypePresetId;
  const [tab, setTab] = useState<Tab>("buttons");
  const [open, setOpen] = useState<LabelId[] | null>(null);
  const [voiced] = useState(() => readChoice(pageId).writing !== null);

  // a page that never chose a language holds both, as setup promises
  const page = model.languageSwitch === undefined ? withBilingualPage(model) : model;
  const shown = shownLanguages(page);
  const languages: Languages = shown.second === locale ? { main: locale, second: shown.main } : shown;
  const write = (change: (current: ProfileModel) => ProfileModel) => update((current) => change(current.languageSwitch === undefined ? withBilingualPage(current) : current));

  const wordIn = (id: LabelId) => readWord(page, "labels", id, languages.main) || (id === "footerWord" ? footerWordDefault(page) : labelDefault(id, languages.main, presetId));
  const said = (id: LabelId) => SPOKEN[wordIn(id)] ?? wordIn(id);
  const lineOf = (id: LabelId): Line => ({
    holder: "labels", key: id, max: PAGE_LABELS[id].max,
    label: languages.second ? `${LABEL_NAMES[id][locale]} ${t.inLanguage[languages.main]}` : LABEL_NAMES[id][locale],
    first: (language) => (id === "footerWord" ? footerWordDefault(page) : labelDefault(id, language, presetId)),
  });
  const texts = Object.fromEntries(WORDS.map((word) => [word.id, wordIn(word.id)])) as Partial<Record<LabelId, string>>;
  const row = (entry: WordRow, mark: { help?: Anchor } = {}) => {
    const title = entry.ids.map(said).join(" · ");
    return <WordsRow {...mark} key={entry.ids.join()} testId={entry.ids.join("-")} title={title} sub={t.where[entry.where]} label={t.change(title)} onPress={() => setOpen(entry.ids)} />;
  };

  useStepFrame({ primary: t.right });

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3" data-words>
      <div className="grid gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{voiced ? t.sub : t.plainSub}</p>
      </div>
      <div role="tablist" data-help="tour.setup.words.tabs" aria-label={t.tabsName} className="flex gap-1 rounded-2xl bg-muted p-1">
        {TABS.map((one) => (
          <button key={one} type="button" role="tab" aria-selected={tab === one} data-tab={one} onClick={() => setTab(one)}
            className={cn("min-h-11 flex-auto rounded-xl px-1.5 text-[0.8125rem] leading-tight transition-transform active:scale-95 motion-reduce:transition-none", tab === one && "bg-foreground font-semibold text-background")}>
            {t.tabs[one]}
          </button>
        ))}
      </div>

      {tab === "buttons" && (
        <>
          <WordsPicture businessId={businessId} pageId={pageId} locale={locale} model={page} language={languages.main} tab="buttons" word={null} texts={texts} drawnBookNow={texts.bookNow ?? ""} />
          <div>{buttonRows(plan).map((entry) => row(entry, { help: "tour.setup.words.button" }))}</div>
        </>
      )}
      {tab === "titles" && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {titleIds().map((id) => (
              <button key={id} type="button" data-title={id} data-help="tour.setup.words.title" aria-label={t.change(said(id))} onClick={() => setOpen([id])}
                className="flex min-h-12 min-w-0 items-center gap-2 rounded-xl border px-2.5 py-1 text-start transition-transform active:scale-95 motion-reduce:transition-none">
                <span dir="auto" className="line-clamp-2 min-w-0 flex-1 text-start text-sm font-semibold break-words rtl:text-right">{said(id)}</span>
                <Pencil aria-hidden="true" className="size-3.5 shrink-0" />
              </button>
            ))}
          </div>
          {plan.cart && (
            <section className="grid" aria-label={t.cart}>
              <h2 className="text-sm font-semibold text-muted-foreground">{t.cart}</h2>
              <div>{cartRows(plan).map((entry) => row(entry, { help: "tour.setup.words.cart" }))}</div>
            </section>
          )}
        </>
      )}
      {tab === "messages" && <WordsMessages page={page} languages={languages} write={write} />}
      {tab === "bottom" && <WordsBottom page={page} languages={languages} write={write} line={lineOf} />}

      <SetupSheet open={open !== null} locale={locale} title={open ? open.map(said).join(" · ") : ""} onClose={() => setOpen(null)}>
        {open && <LineBoxes key={open.join()} locale={locale} model={page} languages={languages} lines={open.map(lineOf)} write={write} onDone={() => setOpen(null)} done={t.done} />}
      </SetupSheet>
    </div>
  );
}
