// File names of the Help pictures, shared by the app and scripts/help-shots.mjs. A document picture is named after what it
// shows, so steps that show the same control share one file and a moved step keeps its picture.
import type { HelpDoc, ShotSpec } from "../types";

export const lessonShotName = (lessonId: string, index: number) => `${lessonId}-${index + 1}`;
export const docShotName = (shot: ShotSpec) => [shot.screen, ...(shot.open ?? []), shot.ring].join("_").replace(/\./g, "-");
export const screenShotName = (screen: string) => `screen-${screen}`;

/** The picture each step of a document promises; `undefined` for a step that has none. A lesson's document shows the
 *  lesson's steps, so it shows the lesson's pictures. A cashier-phone lesson has none yet. */
export const promisedShots = (doc: HelpDoc) => doc.steps.map((step, index) =>
  doc.lesson ? (doc.counter ? undefined : lessonShotName(doc.lesson, index)) : step.shot ? docShotName(step.shot) : undefined);
