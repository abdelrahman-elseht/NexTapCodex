// Owns the profile text that belongs to one language: the renamed titles and buttons (`labels`), a service's own button
// text (`actionLabel`) and Book now wording (`cta.subject`, `cta.message`), and the page default's email subject
// (`bookNow.subject`). On the page in the other language such text is never shown in the language it was written in:
// it shows the owner's translation, or else that language's built-in wording, as visitor messages do.
// Used by profile-translations.ts (translatedProfile, rebasedProfile). Excludes every other field, which falls back to the
// page's own text.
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
