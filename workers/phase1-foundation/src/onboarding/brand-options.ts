// Owns step 1 of the brand assistant's quick choices (owner decision 2026-12-20): instead of one guessed tone the owner is shown three
// About options in clearly different voices, up to three main-button options that are each ready to save (where it sends the guest plus
// its wording) and the services as a tick list. Everything here is built from decisions and the writer's answer by the page's own
// validators (brand-patch.ts); nothing is saved. Step 2 (brand-finish.ts) turns the owner's picks into the final patch.
import type { PageLanguage } from "../domain/profile-translations";
import { aboutPatch, CTA_IDS, labelsAndBookNow, type CtaId, type ProfilePatch } from "./brand-patch";
import type { BrandCopy } from "./models";

/** The voices offered for the About, from the decision model's likeliest tones first, filled with these (all in the page's TONES list). */
export const FILL_TONES = ["friendly", "premium", "traditional"] as const;

/** Three different tones: the decided one, the next likeliest, then the fill, never the same twice. */
export function offeredTones(decided: string | null, likely: readonly string[]): string[] {
  return [...new Set([...(decided ? [decided] : []), ...likely, ...FILL_TONES])].slice(0, 3);
}

export type AboutOption = NonNullable<ProfilePatch["about"]> & { tone: string };

/** One About per offered tone that the writer gave usable text for, shaped as the page stores it (heading, body, the second language in `i18n`). */
export function aboutOptions(copy: BrandCopy | null, tones: readonly string[], primary: PageLanguage, second: PageLanguage | null): AboutOption[] {
  return tones.flatMap((tone) => {
    const about = aboutPatch(copy?.options.find((option) => option.tone === tone) ?? null, primary, second);
    return about ? [{ tone, ...about }] : [];
  });
}

export interface CtaOption { id: CtaId; labels?: ProfilePatch["labels"]; bookNow?: ProfilePatch["bookNow"] }

/** Up to three main-button choices, the decided one first, then how guests reach the café, then the plain ones; each is dropped if neither wording nor target passes the validators. */
export function ctaOptions(likely: ReadonlyArray<string | null>, context: { lively: boolean; primary: PageLanguage; second: PageLanguage | null; contact: "whatsapp" | "call" | null }): CtaOption[] {
  const ids = [...likely, context.contact, "view_menu", "directions", "order_now"].filter((id): id is CtaId => (CTA_IDS as readonly string[]).includes(id ?? ""));
  return [...new Set(ids)].flatMap((id) => {
    const { labels, bookNow } = labelsAndBookNow({ ...context, cta: id });
    return labels || bookNow ? [{ id, ...(labels ? { labels } : {}), ...(bookNow ? { bookNow } : {}) }] : [];
  }).slice(0, 3);
}

/** A service the owner can tick. `detected` ones were stated in their inputs; `suggested` ones were not and are shown as such: they come only from this fixed list and carry no facts. */
export interface ServiceOption { id: string; en: string; ar: string; source: "detected" | "suggested" }
