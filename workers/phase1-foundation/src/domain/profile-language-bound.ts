// Owns the profile text that belongs to one language: the renamed titles and buttons (`labels`), a service's own button
// text (`actionLabel`) and Book now wording (`cta.subject`, `cta.message`), and the page default's email subject
// (`bookNow.subject`). On the page in the other language such text is never shown in the language it was written in:
// it shows the owner's translation, or else that language's built-in wording, as visitor messages do.
// Used by profile-translations.ts (translatedProfile, rebasedProfile). The About and the services cards are never shown in the other language's text either
// (`dropUntranslatedCopy`, owner decision 2026-12-21). Excludes every other field, which falls back to the page's own text.
import type { PageLanguage } from "./profile-translations";

type Bag = Record<string, unknown>;
const isRecord = (value: unknown): value is Bag => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Each object holding language-bound text, in the source profile and in the profile made from it; null fields: all of them. */
function holders(source: Bag, out: Bag): Array<{ from: Bag; to: Bag; fields: string[] | null }> {
  const list: Array<{ from: Bag; to: Bag; fields: string[] | null }> = [];
  const add = (from: unknown, to: unknown, fields: string[] | null) => {
    if (isRecord(from) && isRecord(to)) list.push({ from, to, fields });
  };
  add(source.labels, out.labels, null);
  add(source.bookNow, out.bookNow, ["subject"]);
  const sourceServices = Array.isArray(source.services) ? source.services : [];
  const outServices = Array.isArray(out.services) ? out.services : [];
  sourceServices.forEach((service, index) => {
    add(service, outServices[index], ["actionLabel"]);
    if (isRecord(service)) add(service.cta, isRecord(outServices[index]) ? (outServices[index] as Bag).cta : undefined, ["subject", "message"]);
  });
  return list;
}

const textsIn = (holder: Bag, language: PageLanguage): Bag => {
  const i18n = holder.i18n;
  return isRecord(i18n) && isRecord(i18n[language]) ? i18n[language] as Bag : {};
};
const filled = (value: unknown): value is string => typeof value === "string" && Boolean(value.trim());
const ownFields = (holder: Bag, fields: string[] | null) => fields ?? Object.keys(holder).filter((key) => key !== "i18n");

/** After translatedProfile: bound text with no translation in `language` is dropped, so the built-in wording shows. */
export function dropUntranslatedBound(source: Bag, out: Bag, language: PageLanguage): void {
  for (const { from, to, fields } of holders(source, out)) {
    const texts = textsIn(from, language);
    for (const field of ownFields(from, fields)) if (!filled(texts[field])) delete to[field];
  }
}

/** After rebasedProfile: bound text with no translation in `to` moves to `i18n[from]` instead of staying as the new page's own text. */
export function rebaseUntranslatedBound(source: Bag, out: Bag, to: PageLanguage, from: PageLanguage): void {
  for (const holder of holders(source, out)) {
    const texts = textsIn(holder.from, to);
    for (const field of ownFields(holder.from, holder.fields)) {
      const own = holder.from[field];
      if (filled(texts[field]) || !filled(own)) continue;
      delete holder.to[field];
      const i18n: Bag = isRecord(holder.to.i18n) ? { ...holder.to.i18n } : {};
      i18n[from] = { ...(isRecord(i18n[from]) ? i18n[from] as Bag : {}), [field]: own };
      holder.to.i18n = i18n;
    }
  }
}

/** The About and services card text that is written per language: one language per page view (owner decision 2026-12-21). */
const ABOUT_FIELDS = ["heading", "body"] as const;
const SERVICE_FIELDS = ["title", "description", "detail", "points"] as const;
const hasText = (value: unknown): boolean => filled(value) || (Array.isArray(value) && value.some(filled));
const blank = (field: string): unknown => (field === "points" ? [] : "");

/**
 * After translatedProfile: an Arabic page is all Arabic and an English page all English. About and services text with no
 * translation in `language` is cleared (an About heading falls back to that language's built-in heading; an About with no
 * body hides), and a services card with no title in `language` is left off this view. All of it stays stored for the
 * page in its own language.
 */
export function dropUntranslatedCopy(source: Bag, out: Bag, language: PageLanguage): void {
  if (isRecord(source.about) && isRecord(out.about)) {
    const texts = textsIn(source.about, language);
    const about: Bag = { ...out.about };
    for (const field of ABOUT_FIELDS) if (!hasText(texts[field])) about[field] = "";
    out.about = about;
  }
  if (!Array.isArray(source.services) || !Array.isArray(out.services)) return;
  const sourceServices = source.services;
  out.services = out.services.flatMap((service, index) => {
    const own = sourceServices[index];
    if (!isRecord(own) || !isRecord(service)) return [];
    const texts = textsIn(own, language);
    if (!filled(texts.title)) return [];
    const kept: Bag = { ...service };
    for (const field of SERVICE_FIELDS) if (field in own && !hasText(texts[field])) kept[field] = blank(field);
    return [kept];
  });
}

/**
 * After rebasedProfile: About and services text with no translation in `to` moves to `i18n[from]`, so the page guests see
 * first holds only `to` text and the page in `from` still shows it. A card left with no title is skipped by withoutBlankServices.
 */
export function rebaseUntranslatedCopy(source: Bag, out: Bag, to: PageLanguage, from: PageLanguage): void {
  const move = (own: Bag, made: Bag, fields: readonly string[]) => {
    const texts = textsIn(own, to);
    for (const field of fields) {
      if (hasText(texts[field]) || !hasText(own[field])) continue;
      made[field] = blank(field);
      const i18n: Bag = isRecord(made.i18n) ? { ...made.i18n } : {};
      i18n[from] = { ...(isRecord(i18n[from]) ? i18n[from] as Bag : {}), [field]: own[field] };
      made.i18n = i18n;
    }
  };
  if (isRecord(source.about) && isRecord(out.about)) move(source.about, out.about, ABOUT_FIELDS);
  const sourceServices = Array.isArray(source.services) ? source.services : [];
  const outServices = Array.isArray(out.services) ? out.services : [];
  sourceServices.forEach((service, index) => {
    const made = outServices[index];
    if (isRecord(service) && isRecord(made)) move(service, made, SERVICE_FIELDS);
  });
}

/** The page guests see: services cards with no title in this language are left off (they are another language's cards). */
export function withoutBlankServices<T>(profile: T): T {
  const bag = profile as unknown as Bag;
  if (!Array.isArray(bag.services)) return profile;
  const services = bag.services.filter((service) => isRecord(service) && filled(service.title));
  return services.length === bag.services.length ? profile : { ...bag, services } as unknown as T;
}
