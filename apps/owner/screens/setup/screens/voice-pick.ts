// Owns what the owner did on the "voice" screen, kept on this phone so a reload, Back or "Finish later" loses nothing:
// which voices are ticked (one or two), words they changed, their own lines, the voices added from the chips, and what
// the main button last wrote. Also which cards are listed and what each says. Pure except the store. Excludes writing on
// the page (voice-apply.ts).
import { useCallback, useState } from "react";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { AboutOption } from "../../onboarding/about";
import type { BrandSuggestion, Locale } from "../../onboarding/types";
import { FIRST_VOICES, isVoice, sampleOf, type Place, type Voice } from "./voice-lines";

export type Pick = Voice | "own";
export type Texts = Partial<Record<Locale, string>>;
/** What the wording of service cards is told about the voice (POST …/onboarding/brand/finish). */
export type Writing = { tone: Voice; mix?: Voice; like?: string };

export type VoiceChoice = {
  /** Null until the owner ticks something: the closest voice is then ticked by itself. */
  ticked: Pick[] | null;
  added: Voice[];
  edits: Partial<Record<Pick, Texts>>;
  own: Texts;
  /** Every text the main button has written, so a later pick replaces only those and never the owner's own. */
  applied: string[];
  writing: Writing | null;
  /** The owner's About is in one language only and they chose the voice's words for both, at the next write. */
  both: boolean;
  /** The same choice for the line at the bottom of the page. */
  bothLine: boolean;
};

export const NO_CHOICE: VoiceChoice = { ticked: null, added: [], edits: {}, own: {}, applied: [], writing: null, both: false, bothLine: false };
export const MAX_TICKED = 2;
export const OWN_MAX = 400;

const key = (pageId: string) => `nextap.setup.voice.${pageId}`;

export function readChoice(pageId: string): VoiceChoice {
  try {
    const value = JSON.parse(globalThis.localStorage?.getItem(key(pageId)) ?? "null") as Partial<VoiceChoice> | null;
    return value && typeof value === "object" ? { ...NO_CHOICE, ...value } : NO_CHOICE;
  } catch { return NO_CHOICE; }
}

export function writeChoice(pageId: string, choice: VoiceChoice): void {
  try { globalThis.localStorage?.setItem(key(pageId), JSON.stringify(choice)); } catch { /* a full or private store only loses the memory */ }
}

export function useVoiceChoice(pageId: string) {
  const [choice, setChoice] = useState(() => readChoice(pageId));
  const change = useCallback((edit: (now: VoiceChoice) => VoiceChoice) => setChoice((now) => {
    const next = edit(now);
    writeChoice(pageId, next);
    return next;
  }), [pageId]);
  return { choice, change };
}

export const otherOf = (language: Locale): Locale => (language === "ar" ? "en" : "ar");
export const hasOwn = (own: Texts): boolean => Boolean(own.en?.trim() || own.ar?.trim());
export const closestVoice = (suggestion: BrandSuggestion | null): Voice | null => (isVoice(suggestion?.tone) ? suggestion.tone : null);

export function tickedOf(choice: VoiceChoice, suggestion: BrandSuggestion | null): Pick[] {
  const ticked = (choice.ticked ?? [closestVoice(suggestion) ?? "friendly"]).filter((pick) => (pick === "own" ? hasOwn(choice.own) : isVoice(pick)));
  return ticked.slice(0, MAX_TICKED);
}

/** Two are ticked already, so this one cannot be: the screen says so and the two stay. */
export const isFull = (ticked: readonly Pick[], pick: Pick): boolean => !ticked.includes(pick) && ticked.length >= MAX_TICKED;

/** A tick or an untick; a third tick changes nothing. */
export function toggled(ticked: readonly Pick[], pick: Pick): Pick[] {
  if (ticked.includes(pick)) return ticked.filter((one) => one !== pick);
  return isFull(ticked, pick) ? [...ticked] : [...ticked, pick];
}

/** The voice cards: the closest one first when it is not among the first three, then the three, then the added ones. */
export function listedVoices(choice: VoiceChoice, suggestion: BrandSuggestion | null): Voice[] {
  const closest = closestVoice(suggestion);
  const ticked = (choice.ticked ?? []).filter(isVoice);
  return [...new Set([...(closest && !FIRST_VOICES.includes(closest) ? [closest] : []), ...FIRST_VOICES, ...choice.added.filter(isVoice), ...ticked])];
}

export function placeOf(model: ProfileModel, language: Locale): Place {
  const other = (model.i18n as Record<string, { businessName?: string; location?: string }> | undefined)?.[language];
  const own = language === model.language;
  const name = ((own ? "" : other?.businessName) || model.businessName || "").trim();
  return { name: name || (language === "ar" ? "مكاننا" : "our place"), area: ((own ? "" : other?.location) || model.location || "").trim() };
}

const optionOf = (suggestion: BrandSuggestion | null, voice: Voice): AboutOption | undefined => suggestion?.aboutOptions?.find((option) => option.tone === voice && option.body.trim());
/** The About the reader wrote in this voice, in one language. */
export function readerText(suggestion: BrandSuggestion | null, voice: Voice, language: Locale, pageLanguage: Locale): { body: string; heading?: string | undefined } | null {
  const option = optionOf(suggestion, voice);
  if (!option) return null;
  const primary = suggestion?.languageChoice?.primary ?? pageLanguage;
  const texts = language === primary ? option : option.i18n?.[language];
  return texts?.body?.trim() ? { body: texts.body, heading: texts.heading } : null;
}

export type Context = { model: ProfileModel; suggestion: BrandSuggestion | null; presetId: string | null | undefined };

/** What a card says in `language`: the owner's words, else the reader's, else the ready line. */
export function cardText(pick: Pick, language: Locale, choice: VoiceChoice, { model, suggestion, presetId }: Context): string {
  if (pick === "own") return choice.own[language]?.trim() ?? "";
  // an emptied box means "the first words again"
  const edited = choice.edits[pick]?.[language]?.trim();
  return edited || (readerText(suggestion, pick, language, model.language)?.body ?? sampleOf(pick, language, placeOf(model, language), presetId));
}
