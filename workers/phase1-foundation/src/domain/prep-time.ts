// Owns the item window's "Ready in" fact: the minutes the wizard offers, the fixed bilingual fact written on an item's details, and reading the minutes back
// from a stored fact. Plain functions with no imports, so the Worker's suggestion route and the owner app share one wording. Excludes suggesting a time (onboarding/prep-times.ts).
export const PREP_MINUTES = [10, 15, 20, 25, 30, 45] as const;
export type PrepMinutes = (typeof PREP_MINUTES)[number];

type Localized = Partial<Record<"en" | "ar", string>>;
export type PrepFact = { label: Localized; value: Localized };
/** The longest time the owner can type for an item or a bundle (offers-editor.tsx allows the same). */
export const PREP_MINUTES_MAX = 999;
/** An item holds at most 6 facts, the "Ready in" one included (catalog-validation.ts validateDetails). */
const FACT_LIMIT = 6;

/** The item window's fact, label and value in both languages (each within the catalog's 40 characters). */
export function prepFact(minutes: number): { label: { en: string; ar: string }; value: { en: string; ar: string } } {
  return { label: { en: "Ready in", ar: "جاهز خلال" }, value: { en: `${minutes} min`, ar: `${minutes} دقيقة` } };
}

/** Whether a stored fact is the "Ready in" one (by its label in either language). */
export const isPrepFact = (fact: { label?: Localized }): boolean => fact.label?.en === "Ready in" || fact.label?.ar === "جاهز خلال";

/** Arabic-Indic and Persian digits as plain ones, so a hand-typed "١٠ دقائق" reads as 10. */
const westernDigits = (value: string): string => value.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) & 15));

/** The minutes of an item's stored "Ready in" fact, or null when it has none or its value holds no number. */
export function prepMinutesOf(details: { facts?: ReadonlyArray<{ label: Localized; value: Localized }> | undefined } | undefined): number | null {
  const fact = details?.facts?.find(isPrepFact);
  const minutes = Number(/\d+/.exec(westernDigits(`${fact?.value.en ?? ""} ${fact?.value.ar ?? ""}`))?.[0]);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : null;
}

/** The stored fact's own words when they say more than a number of minutes ("10 - 15 min", "ten minutes"), else null: the
 * owner's field shows only the number, so these are shown beside it until the owner replaces them. */
export function prepWordsOf(details: { facts?: ReadonlyArray<{ label: Localized; value: Localized }> | undefined } | undefined, locale: "en" | "ar"): string | null {
  const value = details?.facts?.find(isPrepFact)?.value;
  const texts = [value?.[locale], value?.[locale === "en" ? "ar" : "en"]].filter((text): text is string => Boolean(text?.trim()));
  const plain = (text: string) => /^\s*[1-9]\d{0,2}\s*(m|min|mins|minutes?|دقيقة|دقيقه|دقايق|دقائق)?\s*$/i.test(westernDigits(text));
  const minutes = prepMinutesOf(details);
  return texts.every((text) => plain(text) && Number(/\d+/.exec(westernDigits(text))![0]) === minutes) ? null : texts[0]!;
}

/** Whether the item can take a "Ready in": it has one already, or fewer than 6 other facts. */
export const hasPrepRoom = (details: { facts?: ReadonlyArray<{ label: Localized }> | undefined } | undefined): boolean =>
  (details?.facts?.length ?? 0) < FACT_LIMIT || details!.facts!.some(isPrepFact);

/** The details with the "Ready in" fact set to `minutes` (replacing the item's own, other facts kept in order), or removed when `minutes` is null.
 * An item whose 6 facts are all its own is returned as it is: a time never pushes one of them out. */
export function withPrepMinutes<T extends { facts?: Array<{ label: Localized; value: Localized }> | undefined }>(details: T | undefined, minutes: number | null): T | undefined {
  const others = (details?.facts ?? []).filter((fact) => !isPrepFact(fact));
  if (minutes !== null && others.length >= FACT_LIMIT) return details;
  const facts = minutes === null ? others : [prepFact(minutes), ...others];
  const rest = { ...(details ?? {}) } as T;
  if (facts.length) rest.facts = facts; else delete rest.facts;
  return Object.keys(rest).length ? rest : undefined;
}
