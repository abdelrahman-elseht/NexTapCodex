// A document's steps are its lesson's steps; a document only adds what the lesson has no room for.
import type { DocStep, HelpDoc, HelpScreen, Need, Topic, Words } from "../types";

/** `extra[n]` is added to the lesson's step n (counted from 1): more "what can go wrong" lines, tips, or per-phone steps. */
export function fromLesson(lesson: Topic, extra: Readonly<Record<number, Partial<DocStep>>> = {}): DocStep[] {
  return lesson.steps.map((step, index) => {
    const more = extra[index + 1];
    const careful = [...(step.careful ? [step.careful] : []), ...(more?.careful ?? [])];
    return { title: step.say, ...(step.line ? { line: step.line } : {}), ...more, ...(careful.length ? { careful } : {}) };
  });
}

/** The document with tips under its last step. */
export const tipped = (doc: HelpDoc, tips: NonNullable<DocStep["tips"]>): HelpDoc =>
  ({ ...doc, steps: doc.steps.map((step, index) => (index === doc.steps.length - 1 ? { ...step, tips } : step)) });

/** The document of a lesson under the lesson's own name, with only its search words written beside it. */
export const lessonDoc = (lesson: Topic, screen: HelpScreen, words: Words, need?: Need, more: Partial<HelpDoc> = {}): HelpDoc => ({
  id: lesson.id, screen, ...(need ? { need } : {}), lesson: lesson.id, title: lesson.title, words, steps: fromLesson(lesson), ...more,
});
