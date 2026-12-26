// Owns writing the picked voice on the page: the About, the section titles, the line at the bottom and the words of the
// guests' WhatsApp messages, in Arabic and English, with no request. A text is written only where the page has none or
// has one a voice wrote before, so the owner's own words stay. Pure. Excludes the screen and the ready lines.
import { writeWord } from "@/apps/owner/screens/live-editor/look/words-store";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { businessTypeLabels } from "@/workers/phase1-foundation/src/domain/business-type-wording";
import type { LabelId } from "@/workers/phase1-foundation/src/domain/profile-labels";
import type { VisitorMessageKey } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import { withBilingualPage } from "../../onboarding/fields";
import type { Locale } from "../../onboarding/types";
import { sampleOf, VOICE_WORDS, VOICES, type Voice } from "./voice-lines";
import { cardText, closestVoice, otherOf, placeOf, readerText, type Context, type Pick, type VoiceChoice, type Writing } from "./voice-pick";

const LANGUAGES: readonly Locale[] = ["en", "ar"];
const TITLES = [...new Set(VOICES.flatMap((voice) => Object.keys(VOICE_WORDS[voice].en.labels)))] as LabelId[];
const MESSAGES: readonly VisitorMessageKey[] = ["bookNow", "hello"];

type Bag = Record<string, unknown>;
type About = { body?: string; heading?: string; i18n?: Partial<Record<Locale, { body?: string; heading?: string }>> };

/** Every text a voice could have written here: what is replaced without asking. */
function voiceTexts(choice: VoiceChoice, context: Context): Set<string> {
  const { model, suggestion, presetId } = context;
  const texts = new Set<string>(choice.applied);
  for (const language of LANGUAGES) {
    const place = placeOf(model, language);
    for (const voice of VOICES) {
      const words = VOICE_WORDS[voice][language];
      texts.add(sampleOf(voice, language, place, presetId));
      texts.add(words.footer(place.area));
      texts.add(words.footer(""));
      for (const text of [...Object.values(words.labels), ...Object.values(words.messages)]) texts.add(text);
      const read = readerText(suggestion, voice, language, model.language);
      if (read) { texts.add(read.body); if (read.heading) texts.add(read.heading); }
    }
    for (const edit of Object.values(choice.edits)) if (edit?.[language]) texts.add(edit[language]!);
    if (choice.own[language]) texts.add(choice.own[language]!);
  }
  return new Set([...texts].map((text) => text.trim()));
}

/**
 * The page with the picked voices: the first ticked one writes the About and the words, a second one writes the line at
 * the bottom. The owner's own lines are the About as typed; the other language takes the second voice's sentence when
 * they typed only one.
 */
export function applyVoice(page: ProfileModel, ticked: readonly Pick[], choice: VoiceChoice, context: Context): { model: ProfileModel; applied: string[]; writing: Writing | null } {
  if (!ticked.length) return { model: page, applied: choice.applied, writing: choice.writing };
  const model = page.languageSwitch === undefined ? withBilingualPage(page) : page;
  const ready = ticked.filter((pick): pick is Voice => pick !== "own");
  const main = ticked[0]!;
  const words: Voice = ready[0] ?? closestVoice(context.suggestion) ?? "friendly";
  const second = ready.length > 1 ? ready[1] : undefined;
  const ours = voiceTexts(choice, context);
  const replaceable = (text: string | undefined) => !text?.trim() || ours.has(text.trim());
  const written: string[] = [];
  const note = (text: string) => { written.push(text); return text; };
  const own = model.language, other = otherOf(own);
  const inContext = { ...context, model };

  // the About
  const about = { ...(model.about as About) };
  const textIn = (language: Locale) => cardText(main, language, choice, inContext) || cardText(words, language, choice, inContext);
  const headingIn = (language: Locale) => (main === "own" || choice.edits[main]?.[language] !== undefined ? undefined : readerText(context.suggestion, main, language, own)?.heading);
  const i18n = { ...about.i18n };
  for (const language of [own, other]) {
    const held = language === own ? about : { ...i18n[language] };
    if (replaceable(held.body)) {
      held.body = note(textIn(language));
      if (replaceable(held.heading)) {
        const heading = headingIn(language);
        if (heading) held.heading = note(heading);
        else delete held.heading;
      }
    }
    if (language === other) i18n[other] = held;
  }
  about.i18n = i18n;
  let next: ProfileModel = { ...model, about: about as ProfileModel["about"] };

  // the titles and the message words
  for (const language of [own, other]) {
    const preset = businessTypeLabels(context.presetId, language);
    const texts = VOICE_WORDS[words][language];
    const held = (holder: "labels" | "visitorMessages", key: string) => {
      const bag = ((next as unknown as Bag)[holder] ?? {}) as Bag;
      const inside = language === own ? bag : ((bag.i18n as Record<string, Bag> | undefined)?.[language] ?? {});
      return typeof inside[key] === "string" ? inside[key] as string : "";
    };
    for (const id of TITLES) {
      if (preset[id] || !replaceable(held("labels", id))) continue;
      next = writeWord(next, "labels", id, language, note(texts.labels[id] ?? ""));
    }
    for (const id of MESSAGES) {
      if (!replaceable(held("visitorMessages", id))) continue;
      next = writeWord(next, "visitorMessages", id, language, note(texts.messages[id] ?? ""));
    }
  }

  // the line at the bottom of the page
  const bottom = second ?? words;
  if (replaceable(next.footerText)) next = { ...next, footerText: note(VOICE_WORDS[bottom][own].footer(placeOf(model, own).area)) };
  const translated = { ...(next.i18n as Record<string, Bag> | undefined) };
  const mine = { ...translated[other] };
  if (replaceable(typeof mine.footerText === "string" ? mine.footerText : "")) {
    mine.footerText = note(VOICE_WORDS[bottom][other].footer(placeOf(model, other).area));
    next = { ...next, i18n: { ...translated, [other]: mine } } as ProfileModel;
  }

  const lines = main === "own" || ticked.includes("own") ? LANGUAGES.flatMap((language) => choice.own[language]?.trim() || []).join("\n") : "";
  const writing: Writing = { tone: words, ...(second ? { mix: second } : {}), ...(lines ? { like: lines } : {}) };
  return { model: next, applied: [...new Set([...choice.applied, ...written.filter(Boolean)])].slice(-200), writing };
}
