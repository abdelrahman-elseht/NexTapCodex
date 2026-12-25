// Owns reading and writing one word of the guest page's titles, buttons (`labels`) and WhatsApp messages
// (`visitorMessages`) in a given language: the page's own language in the field itself, the other one in its `i18n` block
// (domain/profile-language-bound.ts: the other language shows the owner's text there, else NexTap's). Excludes NexTap's
// words and the screens.
import type { ProfileModel } from "../profile-model";
import { guestLanguageOf, otherLanguage, type PageLanguage } from "../translations/translation-fields";

export type Holder = "labels" | "visitorMessages" | "bookNow";

type Bag = Record<string, unknown>;
const bag = (value: unknown): Bag => (value && typeof value === "object" && !Array.isArray(value) ? value as Bag : {});

/** The language guests see first, and the other one when they can switch to it. */
export function shownLanguages(model: ProfileModel): { main: PageLanguage; second: PageLanguage | null } {
  const main = guestLanguageOf(model);
  return { main, second: model.languageSwitch === true ? otherLanguage(main) : null };
}

/** The owner's own text, or "" while the page shows NexTap's. */
export function readWord(model: ProfileModel, holder: Holder, key: string, language: PageLanguage): string {
  const held = bag((model as unknown as Bag)[holder]);
  const texts = language === model.language ? held : bag(bag(held.i18n)[language]);
  const text = texts[key];
  return typeof text === "string" ? text : "";
}

/** The model with that text; blank takes it out, and empty blocks go with it. */
export function writeWord(model: ProfileModel, holder: Holder, key: string, language: PageLanguage, value: string): ProfileModel {
  const held: Bag = { ...bag((model as unknown as Bag)[holder]) };
  const own = language === model.language;
  const i18n: Bag = { ...bag(held.i18n) };
  const texts: Bag = own ? held : { ...bag(i18n[language]) };
  if (value.trim()) texts[key] = value;
  else delete texts[key];
  if (!own) {
    if (Object.keys(texts).length) i18n[language] = texts;
    else delete i18n[language];
    if (Object.keys(i18n).length) held.i18n = i18n;
    else delete held.i18n;
  }
  const next = { ...model } as unknown as Bag;
  if (Object.keys(held).length) next[holder] = held;
  else delete next[holder];
  return next as unknown as ProfileModel;
}
