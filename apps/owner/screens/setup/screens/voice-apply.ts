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
import { footerLineIn, withFooterLine } from "./bottom-line";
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

/** Whose words the About takes: the owner's own lines whenever they are ticked, else the first ticked voice. */
const leading = (ticked: readonly Pick[]): Pick => (ticked.includes("own") ? "own" : ticked[0]!);

export type Part = "about" | "line";

const bilingual = (page: ProfileModel) => (page.languageSwitch === undefined ? withBilingualPage(page) : page);

/**
 * The one language that holds the owner's own About (their typed lines while "your way" is ticked, or text on the page that
 * no voice wrote), or null when both or neither do. The other language is then left empty, so the two never say
 * different things, unless the owner asks for the voice's words in both.
 */
export function aboutOneSided(page: ProfileModel, ticked: readonly Pick[], choice: VoiceChoice, context: Context): Locale | null {
  if (!ticked.length) return null;
  const model = bilingual(page);
  const ours = voiceTexts(choice, { ...context, model });
  const about = model.about as About;
  const owners = LANGUAGES.filter((language) => {
    const body = (language === model.language ? about.body : about.i18n?.[language]?.body)?.trim();
    return (leading(ticked) === "own" && Boolean(choice.own[language]?.trim())) || Boolean(body && !ours.has(body));
  });
  return owners.length === 1 ? owners[0]! : null;
}

/** The same for the line at the bottom: the one language that holds a line no voice wrote, or null. */
export function lineOneSided(page: ProfileModel, ticked: readonly Pick[], choice: VoiceChoice, context: Context): Locale | null {
  if (!ticked.length) return null;
  const model = bilingual(page);
  const ours = voiceTexts(choice, { ...context, model });
  const owners = LANGUAGES.filter((language) => {
    const line = footerLineIn(model, language).trim();
    return Boolean(line && !ours.has(line));
  });
  return owners.length === 1 ? owners[0]! : null;
}

/**
 * The page with the picked voices: the first ticked one writes the About and the words, a second one writes the line at
 * the bottom. The owner's own lines, when ticked, are the About as typed, in the languages they typed; the other ticked
 * voice then writes the words.
 */
export function applyVoice(page: ProfileModel, ticked: readonly Pick[], choice: VoiceChoice, context: Context, both: Partial<Record<Part, boolean>> = {}): { model: ProfileModel; applied: string[]; writing: Writing | null } {
  if (!ticked.length) return { model: page, applied: choice.applied, writing: choice.writing };
  const model = bilingual(page);
  const ready = ticked.filter((pick): pick is Voice => pick !== "own");
  const main = leading(ticked);
  const words: Voice = ready[0] ?? closestVoice(context.suggestion) ?? "friendly";
  const second = ready.length > 1 ? ready[1] : undefined;
  const ours = voiceTexts(choice, context);
  const replaceable = (text: string | undefined) => !text?.trim() || ours.has(text.trim());
  const written: string[] = [];
  const note = (text: string) => { written.push(text); return text; };
  const own = model.language, other = otherOf(own);
  const inContext = { ...context, model };

  // the About
  const kept = aboutOneSided(model, ticked, choice, context);
  const force = Boolean(both.about) && kept !== null;
  const about = { ...(model.about as About) };
  const textIn = (language: Locale) => (force ? "" : cardText(main, language, choice, inContext)) || cardText(words, language, choice, inContext);
  const headingIn = (language: Locale) => {
    const voice = force ? words : main;
    return voice === "own" || choice.edits[voice]?.[language] !== undefined ? undefined : readerText(context.suggestion, voice, language, own)?.heading;
  };
  const i18n = { ...about.i18n };
  for (const language of [own, other]) {
    const held = language === own ? about : { ...i18n[language] };
    const empty = !force && kept !== null && language !== kept;
    if (empty || force || replaceable(held.body)) {
      held.body = empty ? "" : note(textIn(language));
      if (force || replaceable(held.heading)) {
        const heading = empty ? undefined : headingIn(language);
        if (heading) held.heading = note(heading);
        else delete held.heading;
      }
    }
    if (language !== other) continue;
    if (!held.body) delete held.body;
    if (held.body || held.heading) i18n[other] = held;
    else delete i18n[other];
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

  // the line at the bottom of the page, by the same rule as the About
  const bottom = second ?? words;
  const keptLine = lineOneSided(model, ticked, choice, context);
  const forceLine = Boolean(both.line) && keptLine !== null;
  for (const language of [own, other]) {
    const empty = !forceLine && keptLine !== null && language !== keptLine;
    if (!empty && !forceLine && !replaceable(footerLineIn(next, language))) continue;
    next = withFooterLine(next, language, empty ? "" : note(VOICE_WORDS[bottom][language].footer(placeOf(model, language).area)));
  }

  const lines = main === "own" ? LANGUAGES.flatMap((language) => choice.own[language]?.trim() || []).join("\n") : "";
  const writing: Writing = { tone: words, ...(second ? { mix: second } : {}), ...(lines ? { like: lines } : {}) };
  return { model: next, applied: [...new Set([...choice.applied, ...written.filter(Boolean)])].slice(-200), writing };
}

/** The one press under "in one language only": the voice's words for that part in both languages, at once, and what was there. */
export function voiceInBoth(part: Part, page: ProfileModel, ticked: readonly Pick[], choice: VoiceChoice, context: Context): { model: ProfileModel; applied: string[]; before: VoiceChoice["before"] } {
  const base = bilingual(page);
  const written = applyVoice(base, ticked, choice, context, { [part]: true });
  const before = { ...choice.before };
  let model = base;
  if (part === "about") {
    before.about = base.about;
    model = { ...base, about: written.model.about };
  } else {
    before.line = { en: footerLineIn(base, "en"), ar: footerLineIn(base, "ar") };
    for (const language of LANGUAGES) model = withFooterLine(model, language, footerLineIn(written.model, language));
  }
  return { model, applied: written.applied, before };
}

/** Undo is offered while the page still holds what a voice wrote there, never over words the owner typed since. */
export function canPutBack(part: Part, page: ProfileModel, choice: VoiceChoice, context: Context): boolean {
  if (!choice.before[part]) return false;
  const model = bilingual(page);
  const ours = voiceTexts(choice, { ...context, model });
  const about = model.about as About;
  return LANGUAGES.every((language) => {
    const text = part === "line" ? footerLineIn(model, language) : (language === model.language ? about.body : about.i18n?.[language]?.body) ?? "";
    return !text.trim() || ours.has(text.trim());
  });
}

export function putBack(part: Part, page: ProfileModel, choice: VoiceChoice): ProfileModel {
  if (part === "about") return choice.before.about ? { ...page, about: choice.before.about } : page;
  const line = choice.before.line;
  return line ? LANGUAGES.reduce((model, language) => withFooterLine(model, language, line[language] ?? ""), page) : page;
}
