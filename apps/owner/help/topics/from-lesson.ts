// A document's steps are its lesson's steps; a document only adds what the lesson has no room for.
import type { DocStep, Topic } from "../types";
import { stepsFrom } from "./steps-from";

/** `extra[n]` is added to the lesson's step n (counted from 1): more "what can go wrong" lines, tips, or per-phone steps. */
export function fromLesson(lesson: Topic, extra: Readonly<Record<number, Partial<DocStep>>> = {}): DocStep[] {
  return stepsFrom(lesson).map((step, index) => {
    const more = extra[index + 1];
    if (!more) return step;
    const careful = [...(step.careful ?? []), ...(more.careful ?? [])];
    return { ...step, ...more, ...(careful.length ? { careful } : {}) };
  });
}
