// Owns the pure rules of moving and hiding parts on the real page: the order after a move past a neighbour, and telling a
// change of arrangement (which the preview shows without loading again) from a change of what the parts hold.
// Excludes saving and the screen (use-arrange.ts).
import { orderedMovableIds, setSectionHidden } from "../model-updates";
import { isMovableSection, type ProfileModel } from "../profile-model";

export type ArrangeAction = "hide" | "show" | "move-up" | "move-down";
/** The order and what is hidden, as they were before a press. */
export type Arrangement = { sectionOrder?: string[] | undefined; hiddenSections?: string[] | undefined };

/** The model with `section` just before `past` (moving up) or just after it (moving down). Parts between them that the
 *  page does not draw (empty ones) keep their places. */
export function movePast(model: ProfileModel, section: string, past: string, up: boolean): ProfileModel {
  const ids = orderedMovableIds(model);
  if (section === past || !ids.includes(section) || !ids.includes(past)) return model;
  const rest = ids.filter((id) => id !== section);
  rest.splice(rest.indexOf(past) + (up ? 0 : 1), 0, section);
  return { ...model, sectionOrder: rest };
}

/** The model after one press on the bar or a strip; the same model when the press asks for nothing. */
export function arranged(model: ProfileModel, section: string, action: ArrangeAction, past?: string): ProfileModel {
  if (!isMovableSection(section)) return model;
  if (action === "hide" || action === "show") return setSectionHidden(model, section, action === "hide");
  return past ? movePast(model, section, past, action === "move-up") : model;
}

/** The model with its order and hidden parts put back; a list that was not set is taken out again. */
export function restored(model: ProfileModel, was: Arrangement): ProfileModel {
  const next = { ...model };
  if (was.sectionOrder) next.sectionOrder = was.sectionOrder;
  else delete next.sectionOrder;
  if (was.hiddenSections) next.hiddenSections = was.hiddenSections;
  else delete next.hiddenSections;
  return next;
}

/** Everything the preview draws except the order and what is hidden. */
export function contentKey(model: ProfileModel): string {
  return JSON.stringify({ ...model, sectionOrder: undefined, hiddenSections: undefined });
}
