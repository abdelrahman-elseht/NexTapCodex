// Owns the page's second language: the owner's language-switch setting, the second-language text kept beside each field
// (`i18n`), its validation, and turning a profile into the other language's profile for rendering. Missing text falls back
// to the page's own language, as catalog text does (localized-text.ts). Excludes rendering the switch
// (profile-ui/site/site-language-switch.ts) and writing the second page (publication.ts, public-static-host.ts).
//
// Shape: any object in the profile draft may carry `i18n: { en?: { field: text }, ar?: { field: text } }`, holding text for
// its own string fields in that language. Keeping it on the object (not in one map by path) means reordering or deleting a
// service, FAQ or branch takes its translation with it.
//
// Which language guests see: the owner picks Arabic, English or both (`languageSwitch`), and with both which shows first
// (`guestLanguage`, unset = the page's own language). The page's own text stays in the language it was written in; a page
// shown first in the other language is rebased on it (rebasedProfile), so every later step reads one language.
//
// Map: PageLanguage, otherLanguage, languageSwitchOn, guestLanguageOf, validateProfileTranslations, translatedProfile,
// rebasedProfile, withoutTranslations.
import { DomainError } from "./errors";
import { VISITOR_MESSAGE_KEYS } from "./profile-visitor-settings";
import { dropUntranslatedBound, dropUntranslatedCopy, rebaseUntranslatedBound, rebaseUntranslatedCopy } from "./profile-language-bound";

export type PageLanguage = "en" | "ar";

export const otherLanguage = (language: PageLanguage): PageLanguage => language === "ar" ? "en" : "ar";

/** Same cap as a product description in one language. */
export const MAX_TRANSLATED_TEXT_LENGTH = 2000;
/** Generous for a full page (every service, FAQ, review, branch and message); stops a runaway draft. */
export const MAX_TRANSLATED_FIELDS = 1500;
/** The most entries a translated list (a services card's points) may hold. */
const MAX_TRANSLATED_LIST_ITEMS = 20;
const MAX_DEPTH = 12;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** True when the owner turned on the language switch. Off when unset, so every existing page stays one language. */
export function languageSwitchOn(profile: unknown): boolean {
  return isRecord(profile) && profile.languageSwitch === true;
}

/** The language guests see (first, when both are on): the owner's `guestLanguage`, else the page's own language. */
export function guestLanguageOf(profile: { language: PageLanguage; guestLanguage?: unknown }): PageLanguage {
  return profile.guestLanguage === "en" || profile.guestLanguage === "ar" ? profile.guestLanguage : profile.language;
}

/**
 * Checks `languageSwitch`, `guestLanguage` and every `i18n` block: only en and ar, only text for the object's own string fields (or fields it
 * has not filled yet), each at most 2,000 characters. 422 `invalid_profile_translation` otherwise.
 */
export function validateProfileTranslations(content: unknown): void {
  const fail = (): never => { throw new DomainError("invalid_profile_translation", 422); };
  if (!isRecord(content)) return;
  if (content.languageSwitch !== undefined && typeof content.languageSwitch !== "boolean") fail();
  if (content.guestLanguage !== undefined && content.guestLanguage !== "en" && content.guestLanguage !== "ar") fail();
  let fields = 0;
  const walk = (value: unknown, depth: number): void => {
    if (depth > MAX_DEPTH) return;
    if (Array.isArray(value)) { value.forEach((item) => walk(item, depth + 1)); return; }
    if (!isRecord(value)) return;
    for (const [key, item] of Object.entries(value)) {
      if (key !== "i18n") { walk(item, depth + 1); continue; }
      if (!isRecord(item)) fail();
      for (const [language, texts] of Object.entries(item as Record<string, unknown>)) {
        if ((language !== "en" && language !== "ar") || !isRecord(texts)) fail();
        for (const [field, text] of Object.entries(texts as Record<string, unknown>)) {
          const own = value[field];
          if (field === "i18n") fail();
          // a services card's points are a list, so their text in the other language is one too
          if (Array.isArray(own) || Array.isArray(text)) {
            if (!Array.isArray(text) || (own !== undefined && !Array.isArray(own)) || text.length > MAX_TRANSLATED_LIST_ITEMS
              || text.some((entry) => typeof entry !== "string" || entry.length > MAX_TRANSLATED_TEXT_LENGTH)) fail();
          } else if ((own !== undefined && typeof own !== "string") || typeof text !== "string" || text.length > MAX_TRANSLATED_TEXT_LENGTH) fail();
          fields += 1;
          if (fields > MAX_TRANSLATED_FIELDS) fail();
        }
      }
    }
  };
  walk(content, 0);
}

/** A copy of the profile with every `i18n` block removed, so a rendered page carries only its own language's text. */
export function withoutTranslations<T>(profile: T): T {
  return translate(profile, null, 0) as T;
}

/**
 * The profile as the page in `language` shows it: each field with text in that language takes it, the rest keep the
 * page's own text, and `language` and `direction` follow. The `i18n` blocks are left out.
 */
export function translatedProfile<T extends { language: PageLanguage; direction: "ltr" | "rtl" }>(profile: T, language: PageLanguage): T {
  if (profile.language === language) return withoutTranslations(profile);
  const out = translate(profile, language, 0) as T & { brandName?: string; businessName?: string };
  const source = profile as T & { brandName?: string; businessName?: string };
  // the brand bar repeats the business name unless the owner set a separate one, so it follows the translated name
  const brandName = source.brandName === source.businessName ? out.businessName : out.brandName;
  dropUntranslatedBound(source as unknown as Record<string, unknown>, out as unknown as Record<string, unknown>, language);
  dropUntranslatedCopy(source as unknown as Record<string, unknown>, out as unknown as Record<string, unknown>, language);
  return {
    ...out, ...(brandName !== undefined ? { brandName } : {}), ...visitorMessagesIn(profile, language),
    language, direction: language === "ar" ? "rtl" : "ltr",
  };
}

/**
 * The profile with `language` as its own language, for a page guests see first in the language it was not written in:
 * each field takes its text in `language` where the owner wrote one (else keeps its own text), and the text it had moves
 * to `i18n[<old language>]`, so the other page still shows it. Visitor messages follow translatedProfile's rule.
 */
export function rebasedProfile<T extends { language: PageLanguage; direction: "ltr" | "rtl" }>(profile: T, language: PageLanguage): T {
  if (profile.language === language) return profile;
  const from = profile.language;
  const out = rebase(profile, language, from, 0) as T & { brandName?: string; businessName?: string; visitorMessages?: unknown };
  const source = profile as T & { brandName?: string; businessName?: string; visitorMessages?: unknown };
  const brandName = source.brandName === source.businessName ? out.businessName : out.brandName;
  rebaseUntranslatedBound(source as unknown as Record<string, unknown>, out as unknown as Record<string, unknown>, language, from);
  rebaseUntranslatedCopy(source as unknown as Record<string, unknown>, out as unknown as Record<string, unknown>, language, from);
  const messages = isRecord(source.visitorMessages) ? source.visitorMessages : null;
  const own = messages ? Object.fromEntries(Object.entries(messages).filter((entry): entry is [string, string] =>
    (VISITOR_MESSAGE_KEYS as readonly string[]).includes(entry[0]) && typeof entry[1] === "string" && Boolean(entry[1].trim()))) : {};
  const visitorMessages = messages
    ? { ...visitorMessagesIn(profile, language).visitorMessages, ...(Object.keys(own).length ? { i18n: { [from]: own } } : {}) }
    : undefined;
  return {
    ...out, ...(brandName !== undefined ? { brandName } : {}), ...(visitorMessages ? { visitorMessages } : {}),
    language, direction: language === "ar" ? "rtl" : "ltr",
  };
}

function rebase(value: unknown, to: PageLanguage, from: PageLanguage, depth: number): unknown {
  if (depth > MAX_DEPTH) return value;
  if (Array.isArray(value)) return value.map((item) => rebase(item, to, from, depth + 1));
  if (!isRecord(value)) return value;
  const i18n = isRecord(value.i18n) ? value.i18n : {};
  const texts = isRecord(i18n[to]) ? i18n[to] as Record<string, unknown> : {};
  const moved: Record<string, unknown> = isRecord(i18n[from]) ? { ...i18n[from] as Record<string, unknown> } : {};
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === "i18n") continue;
    const text = texts[key];
    if (typeof text === "string" && text.trim()) {
      out[key] = text.trim();
      if (typeof item === "string" && item.trim()) moved[key] = item;
    } else if (Array.isArray(item) && textList(text)) {
      out[key] = text;
      if (textList(item)) moved[key] = item;
    } else out[key] = rebase(item, to, from, depth + 1);
  }
  for (const [key, text] of Object.entries(texts)) {
    if (out[key] === undefined && typeof text === "string" && text.trim()) out[key] = text.trim();
  }
  const rest: Record<string, unknown> = { ...i18n };
  delete rest[to];
  delete rest[from];
  const nextI18n = { ...rest, ...(Object.keys(moved).length ? { [from]: moved } : {}) };
  if (Object.keys(nextI18n).length) out.i18n = nextI18n;
  return out;
}

/**
 * The owner's own visitor messages are written in the page's language, so the other page keeps only the ones the owner
 * wrote in that language too; the rest fall back to that language's built-in wording (site-messages.ts).
 */
function visitorMessagesIn(profile: unknown, language: PageLanguage): { visitorMessages?: Record<string, string> } {
  const messages = isRecord(profile) ? profile.visitorMessages : undefined;
  if (!isRecord(messages)) return {};
  const texts = isRecord(messages.i18n) && isRecord(messages.i18n[language]) ? messages.i18n[language] as Record<string, unknown> : {};
  const kept = Object.fromEntries(Object.entries(texts).filter((entry): entry is [string, string] =>
    (VISITOR_MESSAGE_KEYS as readonly string[]).includes(entry[0]) && typeof entry[1] === "string" && Boolean(entry[1].trim())).map(([key, text]) => [key, text.trim()]));
  return { visitorMessages: kept };
}

function translate(value: unknown, language: PageLanguage | null, depth: number): unknown {
  if (depth > MAX_DEPTH) return value;
  if (Array.isArray(value)) return value.map((item) => translate(item, language, depth + 1));
  if (!isRecord(value)) return value;
  const texts = language && isRecord(value.i18n) && isRecord(value.i18n[language]) ? value.i18n[language] as Record<string, unknown> : null;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === "i18n") continue;
    const text = texts?.[key];
    if (typeof item === "string" && typeof text === "string" && text.trim()) out[key] = text.trim();
    else if (Array.isArray(item) && textList(text)) out[key] = text;
    else out[key] = translate(item, language, depth + 1);
  }
  // a field the page's own language left empty can still have text in this language
  if (texts) {
    for (const [key, text] of Object.entries(texts)) {
      if (out[key] === undefined && typeof text === "string" && text.trim()) out[key] = text.trim();
      else if (textList(text) && (out[key] === undefined || (Array.isArray(out[key]) && !(out[key] as unknown[]).length))) out[key] = text;
    }
  }
  return out;
}

/** A list of strings with some text (a services card's points), as an `i18n` entry may hold. */
function textList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === "string") && value.some((item) => Boolean(item.trim()));
}
