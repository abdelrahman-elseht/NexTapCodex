// A document's steps are its lesson's steps.
import type { DocStep, Topic } from "../types";

export const stepsFrom = (lesson: Topic): DocStep[] => lesson.steps.map((step) => ({
  title: step.say,
  ...(step.line ? { line: step.line } : {}),
  ...(step.careful ? { careful: [step.careful] } : {}),
}));
