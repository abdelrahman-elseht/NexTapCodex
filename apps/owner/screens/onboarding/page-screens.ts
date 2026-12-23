// Owns the three screens inside the saved `page` step (name and area, opening hours, style). They are screens, not saved steps, because
// onboarding_progress.step has a fixed CHECK list (migration 0053): the open screen and the screens the owner skipped are kept in the
// progress's view state (resume.ts). Which one opens, what Continue and Skip leave behind, and the top bar's segments. Excludes the
// screens' layout (steps/page.tsx) and the state (use-onboarding.ts). Pure: no DOM, no network.
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { hasHours } from "./hours-week";
import { PAGE_SCREENS, type FieldStatuses, type PageScreen, type Step, type StepperStep } from "./types";

/** The text fields each screen holds: a red one of them holds Continue on that screen only. */
export const SCREEN_FIELDS = { name: ["nameAr", "nameEn", "area"], hours: ["hours"], style: [] } as const;

export const nextScreen = (screen: PageScreen): PageScreen | null => PAGE_SCREENS[PAGE_SCREENS.indexOf(screen) + 1] ?? null;
export const previousScreen = (screen: PageScreen): PageScreen | null => PAGE_SCREENS[PAGE_SCREENS.indexOf(screen) - 1] ?? null;

/** The screen a jump to the page step opens (from the publish step, the top bar): a red field first, then a skipped screen that is still
 *  undone, then any undone one, then a skipped one, else the first. */
export function screenToOpen(input: { model: ProfileModel; fields: FieldStatuses; unfinished: readonly PageScreen[]; templateChosen: boolean }): PageScreen {
  const { model, fields, unfinished, templateChosen } = input;
  const red = PAGE_SCREENS.find((screen) => SCREEN_FIELDS[screen].some((key) => fields[key] === "unsure"));
  if (red) return red;
  const undone: Record<PageScreen, boolean> = { name: !model.businessName.trim(), hours: !hasHours(model), style: !templateChosen };
  const skipped = PAGE_SCREENS.filter((screen) => unfinished.includes(screen));
  return skipped.find((screen) => undone[screen]) ?? PAGE_SCREENS.find((screen) => undone[screen]) ?? skipped[0] ?? "name";
}

/** Continue on a screen: it is no longer unfinished. The page step leaves the skipped list only when no screen of it is still skipped,
 *  and either this was the last skipped one or the owner reached the end of the step. */
export function completeScreen(unfinished: readonly PageScreen[], screen: PageScreen): { unfinished: PageScreen[]; pageDone: boolean } {
  const rest = unfinished.filter((item) => item !== screen);
  return { unfinished: rest, pageDone: rest.length === 0 && (unfinished.includes(screen) || screen === "style") };
}

/** Skip on a screen: it stays unfinished (the page step goes on the skipped list, as before). */
export const skipScreen = (unfinished: readonly PageScreen[], screen: PageScreen): PageScreen[] => PAGE_SCREENS.filter((item) => item === screen || unfinished.includes(item));

export type BarSegment = PageScreen | Exclude<StepperStep, "page">;
/** The top bar's segments: the page step counts as its three screens. */
export const barSegments = (stepper: readonly StepperStep[]): BarSegment[] => stepper.flatMap((step): BarSegment[] => (step === "page" ? [...PAGE_SCREENS] : [step]));
/** The segment on screen. */
export const currentSegment = (step: Step, screen: PageScreen): Step | PageScreen => (step === "page" ? screen : step);
