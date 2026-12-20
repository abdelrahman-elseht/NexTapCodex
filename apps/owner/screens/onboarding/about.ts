// Owns the About section of the wizard's page step in the profile-view draft: its short label (`about.heading`, the band's heading; the page
// writes "About <name>" when it is empty) and its text (`about.body`, shown as paragraphs), and the AI-written options the brand route
// (POST .../onboarding/brand, `aboutOptions`) offers for it. Excludes the screen (steps/page.tsx) and the request (api.ts). Pure: no DOM, no network.
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";

/** The Worker's limits for the About the brand assistant writes (onboarding/brand-patch.ts BRAND_TEXT_LIMITS). */
export const ABOUT_LIMITS = { heading: 40, body: 500 } as const;

/** One About the brand route wrote, in a tone, shaped as the page stores it; the second language, when asked for, sits in `i18n`. */
export type AboutOption = { tone: string; heading?: string; body: string; i18n?: Partial<Record<"ar" | "en", { heading?: string; body?: string }>> };

export type AboutText = { heading: string; body: string };

export const readAbout = (model: ProfileModel): AboutText => ({ heading: model.about?.heading ?? "", body: model.about?.body ?? "" });

/** The About as written; an empty label is left off so the page uses "About <name>". */
export function writeAbout(model: ProfileModel, patch: Partial<AboutText>): ProfileModel {
  const about = { ...model.about, ...patch } as ProfileModel["about"];
  if (!about.heading?.trim()) delete about.heading;
  return { ...model, about };
}

/** The option in the tone the brand route decided, else the first. */
export const pickAboutOption = (options: readonly AboutOption[] | undefined, tone: string | null | undefined): AboutOption | null =>
  options?.find((option) => option.tone === tone && option.body.trim()) ?? options?.find((option) => option.body.trim()) ?? null;

/** Puts an option on the page, only where the owner has written no About text yet. */
export function withAboutOption(model: ProfileModel, option: AboutOption | null): ProfileModel {
  if (!option || model.about?.body?.trim()) return model;
  const about: Record<string, unknown> = { body: option.body };
  const heading = model.about?.heading?.trim() || option.heading?.trim();
  if (heading) about.heading = heading;
  if (option.i18n && Object.keys(option.i18n).length) about.i18n = option.i18n;
  return { ...model, about: about as ProfileModel["about"] };
}
