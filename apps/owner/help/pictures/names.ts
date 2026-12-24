// Names every promised Help picture from the step it shows, so steps that look the same share one. The app, the picture
// script and the tests read the same names.
import { topics } from "../topics";
import type { HelpDoc, ShotSpec, Step } from "../types";

const join = (...parts: ReadonlyArray<string | undefined>) => parts.filter(Boolean).join("_").replace(/\./g, "-");
export const docShotName = (shot: ShotSpec) => join(shot.screen, ...(shot.open ?? []), shot.ring);
export const screenShotName = (screen: string) => `screen-${screen}`;

/** A side-menu tap looks the same from any screen, so it has one picture per menu item, shared with the documents.
 *  A window's Done and Close stand in the same place in every window of a screen: one picture each. Any other control
 *  of a window is told apart by what opened the window. */
export function lessonShotName(steps: readonly Step[], index: number) {
  const step = steps[index]!;
  const ring = step.shot?.ring ?? step.anchor;
  if (ring.startsWith("nav.")) return join("overview", ring);
  const window = ring.startsWith("editor.") && ring !== "editor.done" && ring !== "editor.close"
    ? steps.slice(0, index).reverse().find((one) => one.kind === "see" && !one.opens && /^(page|pages|offers)\./.test(one.anchor))?.anchor
    : undefined;
  return join(step.screen, window, ring);
}

/** One entry per step: the picture it promises, or none. A lesson's document has one per step; other documents only where
 *  a step names a control to ring. Cashier-phone documents have none. */
export const promisedShots = (doc: HelpDoc) => doc.steps.map((step, index) => {
  if (!doc.lesson) return step.shot ? docShotName(step.shot) : undefined;
  const steps = topics[doc.lesson]?.steps;
  return !doc.counter && steps?.[index] ? lessonShotName(steps, index) : undefined;
});
