// Owns what the chat keeps of a special menu being made or changed (session.ts holds it): the answers so far, and the ticked items as short prints of
// their ids, so that a menu of 300 items fits the 8 KB of a saved chat and a change made in the app meanwhile moves no tick to another item.
// Excludes the questions (special-menu.ts) and the menu itself, which nothing here writes.
import type { MenuTime } from "../domain/menu-times";
import type { HijriOccasion } from "../domain/occasion-dates";

export type Occasion = HijriOccasion | "christmas" | "days" | "dates";
export type SpecialStep = "occasion" | "eid" | "christmas" | "days" | "repeat" | "propose" | "dates" | "mode" | "items" | "hours" | "name" | "clash" | "confirm";

/** The menu there is that the answers change, or (`again`) use another time; absent: they make a new one. */
export interface SpecialBase {
  id: string;
  name: MenuTime["name"];
  again?: true | undefined;
  /** It has several pairs of hours, made in the app: they stay until the owner gives others. */
  moreHours?: true | undefined;
  /** The owner said the whole day. */
  allDay?: true | undefined;
}

/** When it runs: week days, dates, or both; `weekly` false is the next time only, absent is not said. */
export interface SpecialWhen {
  occasion?: Occasion | "eid" | undefined;
  days?: number[] | undefined;
  weekly?: boolean | undefined;
  from?: string | undefined;
  to?: string | undefined;
}
export interface SpecialDraft extends Omit<SpecialWhen, "occasion"> {
  occasion?: Occasion | undefined;
  step: SpecialStep;
  base?: SpecialBase | undefined;
  /** Typed by the owner; absent: the occasion's own name. */
  name?: string | undefined;
  /** Typed hours, minutes after midnight; absent: the whole day. */
  hours?: [number, number] | undefined;
  /** Only this menu, or added to the usual one. */
  mode?: "only" | "added" | undefined;
  picks?: string | undefined;
  section?: number | undefined;
  page?: number | undefined;
  /** One answer is being changed from the confirmation: it goes back there. */
  edit?: boolean | undefined;
  /** Who runs where this menu and another of its rank meet. */
  winner?: "new" | "old" | undefined;
  /** A print of the confirmation the owner saw, so a yes never saves another one. */
  shown?: string | undefined;
}

const SIZE = 7;
/** FNV-1a, 32 bits: two of 300 items share one about once in 100,000 menus, and would then be ticked together in plain sight. */
export function shortPrint(text: string): string {
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at += 1) hash = Math.imul(hash ^ text.charCodeAt(at), 0x01000193) >>> 0;
  return hash.toString(36).padStart(SIZE, "0");
}
export const picked = (draft: SpecialDraft): Set<string> => new Set(draft.picks?.match(new RegExp(`.{${SIZE}}`, "g")) ?? []);
export const withPicks = (draft: SpecialDraft, picks: ReadonlySet<string>): SpecialDraft => ({ ...draft, picks: [...picks].join("") });
