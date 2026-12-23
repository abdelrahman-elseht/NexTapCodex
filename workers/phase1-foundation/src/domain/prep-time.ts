// Owns the item window's "Ready in" fact: the minutes the wizard offers, the fixed bilingual fact written on an item's details, and reading the minutes back
// from a stored fact. Plain functions with no imports, so the Worker's suggestion route and the owner app share one wording. Excludes suggesting a time (onboarding/prep-times.ts).
export const PREP_MINUTES = [10, 15, 20, 25, 30, 45] as const;
export type PrepMinutes = (typeof PREP_MINUTES)[number];

type Localized = Partial<Record<"en" | "ar", string>>;
export type PrepFact = { label: Localized; value: Localized };

/** The item window's fact, label and value in both languages (each within the catalog's 40 characters). */
export function prepFact(minutes: number): { label: { en: string; ar: string }; value: { en: string; ar: string } } {
  return { label: { en: "Ready in", ar: "جاهز خلال" }, value: { en: `${minutes} min`, ar: `${minutes} دقيقة` } };
}

/** Whether a stored fact is the "Ready in" one (by its label in either language). */
export const isPrepFact = (fact: { label?: Localized }): boolean => fact.label?.en === "Ready in" || fact.label?.ar === "جاهز خلال";

/** The minutes of an item's stored "Ready in" fact, or null when it has none or its value holds no number. */
export function prepMinutesOf(details: { facts?: ReadonlyArray<{ label: Localized; value: Localized }> | undefined } | undefined): number | null {
  const fact = details?.facts?.find(isPrepFact);
  const minutes = Number(/\d+/.exec(`${fact?.value.en ?? ""} ${fact?.value.ar ?? ""}`)?.[0]);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : null;
}

/** The details with the "Ready in" fact set to `minutes` (replacing the item's own, other facts kept in order), or removed when `minutes` is null. */
export function withPrepMinutes<T extends { facts?: Array<{ label: Localized; value: Localized }> | undefined }>(details: T | undefined, minutes: number | null): T | undefined {
  const others = (details?.facts ?? []).filter((fact) => !isPrepFact(fact));
  const facts = minutes === null ? others : [prepFact(minutes), ...others].slice(0, 6);
  const rest = { ...(details ?? {}) } as T;
  if (facts.length) rest.facts = facts; else delete rest.facts;
  return Object.keys(rest).length ? rest : undefined;
}
