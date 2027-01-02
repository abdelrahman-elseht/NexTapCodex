// The "voice" screen of the new setup (piece D of docs/specs/ui-refactor/ONBOARDING.md): "How should we sound?". The
// voices with a sentence in each language (the reader's when it wrote one, else a ready line), one or two ticked, their
// words changed with the pencil, the owner's own way, more voices, and the language guests see first. The main button
// writes the pick on the page with no request (voice-apply.ts); the pick is kept on this phone (voice-pick.ts).
import { useState, type ReactNode } from "react";
import { Languages, Pencil, PencilLine, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Checkbox } from "@/apps/shared/components/ui/checkbox";
import { cn } from "@/apps/shared/utils";
import { GuestLanguageField } from "@/apps/owner/screens/live-editor/editors/guest-language";
import { WordsBox } from "@/apps/owner/screens/live-editor/question-screen/answers";
import { guestLanguageOf } from "@/apps/owner/screens/live-editor/translations/translation-fields";
import { withBilingualPage } from "../../onboarding/fields";
import type { Locale } from "../../onboarding/types";
import { useReading } from "../reading";
import { useSetup, useStepFrame } from "../step";
import { SetupRow } from "./setup-row";
import { SetupSheet } from "./setup-sheet";
import { aboutOneSided, applyVoice, canPutBack, lineOneSided, putBack, voiceInBoth, type Part } from "./voice-apply";
import { voiceCopy, type VoiceCopy } from "./voice-copy";
import { VOICE_NAMES, VOICES, type Voice } from "./voice-lines";
import { cardText, closestVoice, hasOwn, isFull, listedVoices, OWN_MAX, otherOf, tickedOf, toggled, useVoiceChoice, type Pick, type Texts } from "./voice-pick";

function VoiceCard({ on, name, note, texts, locale, onTick, onPencil, pencilLabel }: {
  on: boolean; name: string; note?: string | undefined; texts: Texts; locale: Locale; onTick: () => void; onPencil: () => void; pencilLabel: string;
}) {
  const line = (language: Locale, main: boolean) => texts[language] ? (
    <span lang={language} dir={language === "ar" ? "rtl" : "ltr"} className={cn("line-clamp-3 text-start break-words", main ? "text-[15px]" : "text-sm text-muted-foreground")}>{texts[language]}</span>
  ) : null;
  return (
    <li data-voice-on={on} className={cn("flex min-w-0 items-start gap-3 rounded-2xl p-3", on ? "border-2 border-foreground" : "m-px border")}>
      <Checkbox checked={on} data-help="tour.setup.voice.tick" onCheckedChange={onTick} aria-label={name} className="mt-0.5 size-7 rounded-lg [&_svg]:size-5!" />
      <button type="button" tabIndex={-1} aria-hidden="true" onClick={onTick} className="grid min-w-0 flex-1 gap-1 text-start">
        <span className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span className="text-sm font-semibold">{name}</span>
          {note && <span className="text-xs text-muted-foreground">{note}</span>}
        </span>
        {line(locale, true)}
        {line(otherOf(locale), !texts[locale])}
      </button>
      <button type="button" data-help="tour.setup.voice.edit" aria-label={pencilLabel} onClick={onPencil} className="flex size-11 shrink-0 items-center justify-center rounded-[10px] border transition-transform active:scale-95 motion-reduce:transition-none">
        <Pencil aria-hidden="true" className="size-4" />
      </button>
    </li>
  );
}

/** The owner's text is in one language only, or was until the press: what it says now, and the one press that changes it. */
function OneLanguage({ kind, text, press, onPress }: { kind: "about" | "line"; text: string; press: string; onPress: () => void }) {
  return (
    <div data-one-language={kind} className="grid gap-1 rounded-2xl bg-muted p-3 text-sm">
      <p role="status">{text}</p>
      <Button type="button" variant="link" className="h-auto min-h-11 justify-self-start px-0 text-start font-semibold whitespace-normal text-foreground underline" onClick={onPress}>{press}</Button>
    </div>
  );
}

/** The two boxes of one voice's words, Arabic and English, the screen's language first. */
function WordsBoxes({ t, locale, texts, onType }: { t: VoiceCopy; locale: Locale; texts: Texts; onType: (language: Locale, text: string) => void }) {
  return [locale, otherOf(locale)].map((language) => (
    <WordsBox key={language} id={`setup-voice-${language}`} label={t.sheet.in[language]} lang={language} dir={language === "ar" ? "rtl" : "ltr"} maxLength={OWN_MAX}
      className="min-h-20" value={texts[language] ?? ""} onChange={(event) => onType(language, event.target.value)} />
  ));
}

export default function Screen() {
  const setup = useSetup();
  const { locale, ctx, pageId, model, update } = setup;
  const { suggestion, socialBusy } = useReading();
  const t = voiceCopy(locale);
  const { choice, change } = useVoiceChoice(pageId);
  // "own-new" is the dashed row's window, whose button ticks the new way; "own" is the pencil's, which ticks nothing
  const [sheet, setSheet] = useState<Voice | "own" | "own-new" | "language" | null>(null);
  /** A third tick was pressed: said above the button until the ticks change. */
  const [full, setFull] = useState(false);
  const context = { model, suggestion, presetId: setup.draft.draft?.businessTypePresetId };
  const ticked = tickedOf(choice, suggestion);
  const voices = listedVoices(choice, suggestion);
  const closest = closestVoice(suggestion);
  const textsOf = (pick: Pick): Texts => ({ en: cardText(pick, "en", choice, context), ar: cardText(pick, "ar", choice, context) });

  const tick = (pick: Pick) => {
    setFull(isFull(ticked, pick));
    change((now) => ({ ...now, ticked: toggled(tickedOf(now, suggestion), pick) }));
  };
  const add = (voice: Voice) => {
    setFull(isFull(ticked, voice));
    change((now) => ({ ...now, added: [...now.added, voice], ticked: toggled(tickedOf(now, suggestion), voice) }));
  };
  const editWords = (voice: Voice, language: Locale, text: string) => change((now) => ({ ...now, edits: { ...now.edits, [voice]: { ...textsOf(voice), ...now.edits[voice], [language]: text } } }));
  const useFirst = (voice: Voice) => change((now) => { const edits = { ...now.edits }; delete edits[voice]; return { ...now, edits }; });
  const useOwn = () => { if (!ticked.includes("own")) tick("own"); setSheet(null); };
  const oneSided = model.languageSwitch === false ? null : aboutOneSided(model, ticked, choice, context);
  const oneLine = model.languageSwitch === false ? null : lineOneSided(model, ticked, choice, context);
  const writeBoth = (part: Part) => {
    let result = voiceInBoth(part, model, ticked, choice, context);
    update((current) => { result = voiceInBoth(part, current, ticked, choice, { ...context, model: current }); return result.model; });
    change((now) => ({ ...now, applied: result.applied, before: result.before }));
  };
  const undoBoth = (part: Part) => {
    update((current) => putBack(part, current, choice));
    change((now) => { const before = { ...now.before }; delete before[part]; return { ...now, before }; });
  };

  useStepFrame({
    primary: t.write,
    disabled: !ticked.length,
    ...(!ticked.length ? { hint: t.none, quietHint: true } : full ? { hint: t.two, quietHint: true } : {}),
    onPrimary: () => {
      let result = applyVoice(model, ticked, choice, context);
      update((current) => { result = applyVoice(current, ticked, choice, { ...context, model: current }); return result.model; });
      change((now) => ({ ...now, ticked, applied: result.applied, writing: result.writing }));
    },
  });

  // a page that never chose a language is written in both, as setup promises
  const languagePage = model.languageSwitch === undefined ? withBilingualPage(model) : model;
  const first = guestLanguageOf(languagePage);
  const both = languagePage.languageSwitch === true;
  const spare = VOICES.filter((voice) => !voices.includes(voice));
  const open = sheet && sheet !== "own" && sheet !== "own-new" && sheet !== "language" ? sheet : null;
  const card = (pick: Pick, name: string, note: string | undefined, onPencil: () => void): ReactNode => (
    <VoiceCard key={pick} on={ticked.includes(pick)} name={name} note={note} texts={textsOf(pick)} locale={locale} onTick={() => tick(pick)} onPencil={onPencil} pencilLabel={t.change(name)} />
  );

  return (
    <div className="grid gap-3" data-voice>
      <div className="grid gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{suggestion?.aboutOptions?.length ? t.sub : t.readySub}</p>
        {socialBusy && <p role="status" className="text-sm text-muted-foreground">{t.reading}</p>}
      </div>
      {oneSided
        ? <OneLanguage kind="about" text={t.oneOnly(t.languages[oneSided], t.languages[otherOf(oneSided)])} press={t.useBoth} onPress={() => writeBoth("about")} />
        : canPutBack("about", model, choice, context) && <OneLanguage kind="about" text={t.bothSet} press={t.undo} onPress={() => undoBoth("about")} />}
      {oneLine
        ? <OneLanguage kind="line" text={t.lineOnly(t.languages[oneLine], t.languages[otherOf(oneLine)])} press={t.useBothLine} onPress={() => writeBoth("line")} />
        : canPutBack("line", model, choice, context) && <OneLanguage kind="line" text={t.bothLineSet} press={t.undo} onPress={() => undoBoth("line")} />}
      <ul className="grid min-w-0 gap-2">
        {voices.map((voice) => card(voice, VOICE_NAMES[voice][locale], voice === closest ? t.closest : undefined, () => setSheet(voice)))}
        {hasOwn(choice.own) && card("own", t.yourWay, undefined, () => setSheet("own"))}
      </ul>
      {!hasOwn(choice.own) && (
        <button type="button" data-own data-help="tour.setup.voice.own" onClick={() => setSheet("own-new")} className="flex min-h-16 items-center gap-3 rounded-2xl border border-dashed border-muted-foreground/50 p-2.5 text-start transition-transform active:scale-[0.98] motion-reduce:transition-none">
          <span aria-hidden="true" className="grid size-11 shrink-0 place-content-center rounded-xl bg-muted"><PencilLine className="size-5" /></span>
          <span className="grid min-w-0 flex-1"><span className="font-semibold">{t.own}</span><span className="text-sm text-muted-foreground">{t.ownSub}</span></span>
          <Plus aria-hidden="true" className="size-5 shrink-0" />
        </button>
      )}
      {spare.length > 0 && (
        <div role="group" data-help="tour.setup.voice.more" aria-label={t.chips} className="flex flex-wrap gap-2">
          {spare.map((voice) => <Button key={voice} type="button" variant="secondary" size="touch" className="rounded-xl px-4" onClick={() => add(voice)}>{VOICE_NAMES[voice][locale]}</Button>)}
        </div>
      )}
      <SetupRow icon={Languages} testId="language" help="tour.setup.voice.language" title={both ? t.language(t.languages[first]) : t.only(t.languages[first])} sub={both ? t.other(t.languages[otherOf(first)]) : t.onlySub}
        onPress={() => setSheet("language")} />

      <SetupSheet open={open !== null} locale={locale} title={open ? VOICE_NAMES[open][locale] : ""} onClose={() => setSheet(null)}>
        {open && (
          <>
            <WordsBoxes t={t} locale={locale} texts={choice.edits[open] ?? textsOf(open)} onType={(language, text) => editWords(open, language, text)} />
            {choice.edits[open] && <Button type="button" variant="link" className="min-h-11 justify-self-start px-0 font-semibold text-foreground underline" onClick={() => useFirst(open)}>{t.sheet.first}</Button>}
            <Button type="button" size="touch-lg" className="w-full text-base font-semibold" onClick={() => setSheet(null)}>{t.sheet.done}</Button>
          </>
        )}
      </SetupSheet>
      <SetupSheet open={sheet === "own" || sheet === "own-new"} locale={locale} title={t.own} onClose={() => setSheet(null)}>
        <p className="text-sm text-muted-foreground">{suggestion ? t.sheet.ownHelpReader : t.sheet.ownHelp} {t.sheet.optional}</p>
        <WordsBoxes t={t} locale={locale} texts={choice.own} onType={(language, text) => change((now) => ({ ...now, own: { ...now.own, [language]: text } }))} />
        <Button type="button" size="touch-lg" className="w-full text-base font-semibold" disabled={!hasOwn(choice.own)} onClick={sheet === "own" ? () => setSheet(null) : useOwn}>{sheet === "own" ? t.sheet.done : t.sheet.use}</Button>
      </SetupSheet>
      <SetupSheet open={sheet === "language"} locale={locale} title={t.languageTitle} onClose={() => setSheet(null)}>
        <GuestLanguageField ctx={ctx} model={languagePage} note={false} onChange={(next) => update(() => next)} />
        <Button type="button" size="touch-lg" className="w-full text-base font-semibold" onClick={() => setSheet(null)}>{t.sheet.done}</Button>
      </SetupSheet>
    </div>
  );
}
