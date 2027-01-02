// Owns how the new café setup is walked: which screens a plan has, forward, back, skip, the checkpoints, and what is left.
// The names and their order are the Worker's (domain/setup-screens.ts). Pure: no DOM, no network.
import { PART_SCREENS, SETUP_PARTS, type SetupPart, type SetupScreen } from "@/workers/phase1-foundation/src/domain/setup-screens";
import type { SetupPosition } from "../onboarding/types";

export type { SetupPart, SetupScreen, SetupPosition };

/** What the plan includes, as far as setup cares. */
export type SetupPlan = { catalog: boolean; cart: boolean; offers: boolean; loyalty: boolean; ringing: boolean; staffExtras: boolean; waiterScan: boolean;
  /** Menu times and special menus can be made, not only read. */ menuTimes: boolean };

export const START: SetupPosition = { at: "send", passed: [], later: [] };

export const partOf = (screen: SetupScreen): SetupPart => SETUP_PARTS.find((part) => (PART_SCREENS[part] as readonly SetupScreen[]).includes(screen))!;
/** Each part ends at a checkpoint: the real result, then publish or keep going. */
export const isCheckpoint = (screen: SetupScreen): boolean => screen === "page-ready" || screen === "menu-ready" || screen === "orders-ready";

export function partsFor(plan: SetupPlan): SetupPart[] {
  return SETUP_PARTS.filter((part) => part === "page" || (plan.catalog && (part === "menu" || plan.cart)));
}

/** A part's screens on this plan, its checkpoint last. A screen for something the plan lacks is left out; `arrive` and `ready-time` stay, and say less. */
export function partScreens(part: SetupPart, plan: SetupPlan): SetupScreen[] {
  return (PART_SCREENS[part] as readonly SetupScreen[]).filter((screen) => (screen !== "offers" || plan.offers) && (screen !== "stamps" || plan.loyalty));
}

export const screensFor = (plan: SetupPlan): SetupScreen[] => partsFor(plan).flatMap((part) => partScreens(part, plan));

/** The screens the header counts: not the opening one and not the checkpoint. */
const counted = (part: SetupPart, plan: SetupPlan) => partScreens(part, plan).filter((screen) => screen !== "send" && !isCheckpoint(screen));

/** The header's "n of N" and its bars. `index` is 0 on the opening screen and N on a checkpoint. */
export function headerCount(screen: SetupScreen, plan: SetupPlan): { part: SetupPart; partNumber: number; parts: number; index: number; total: number } {
  const part = partOf(screen);
  const parts = partsFor(plan);
  const list = counted(part, plan);
  const index = isCheckpoint(screen) ? list.length : list.indexOf(screen) + 1;
  return { part, partNumber: parts.indexOf(part) + 1, parts: parts.length, index, total: list.length };
}

/** The screen after this one, or null at the very end. */
export function nextScreen(screen: SetupScreen, plan: SetupPlan): SetupScreen | null {
  const list = screensFor(plan);
  return list[list.indexOf(screen) + 1] ?? null;
}

export function previousScreen(screen: SetupScreen, plan: SetupPlan): SetupScreen | null {
  const list = screensFor(plan);
  return list[list.indexOf(screen) - 1] ?? null;
}

const unique = <T>(list: readonly T[]) => [...new Set(list)];
/** Leaving a checkpoint forward means its part is passed. */
const passing = (position: SetupPosition): SetupPart[] => (isCheckpoint(position.at) ? unique([...position.passed, partOf(position.at)]) : position.passed);

/** Continue: the screen is done. */
export function advance(position: SetupPosition, plan: SetupPlan): SetupPosition {
  return { ...position, at: nextScreen(position.at, plan) ?? position.at, passed: passing(position), later: position.later.filter((screen) => screen !== position.at) };
}

/** "Skip for now" or "Do it later": the screen is left for later. */
export function skip(position: SetupPosition, plan: SetupPlan): SetupPosition {
  return { ...position, at: nextScreen(position.at, plan) ?? position.at, passed: passing(position), later: unique([...position.later, position.at]) };
}

export const markPassed = (position: SetupPosition, part: SetupPart): SetupPosition => ({ ...position, passed: unique([...position.passed, part]) });
export const moveTo = (position: SetupPosition, screen: SetupScreen): SetupPosition => ({ ...position, at: screen });

/** After a save was refused because another page saved first: the other's screen is the newer one, so this page goes there. A part passed on either stays passed. */
export const rebased = (here: SetupPosition, saved: SetupPosition): SetupPosition => ({ ...saved, passed: unique([...saved.passed, ...here.passed]) });

/** A part may be opened from the list once every part before it is passed, or when it was passed itself. */
export function reachable(part: SetupPart, position: SetupPosition, plan: SetupPlan): boolean {
  const parts = partsFor(plan);
  const index = parts.indexOf(part);
  return index >= 0 && (position.passed.includes(part) || parts.slice(0, index).every((earlier) => position.passed.includes(earlier)) || parts.indexOf(partOf(position.at)) >= index);
}

/** The first part not passed yet; null when only finishing is left. */
export const nextPart = (position: SetupPosition, plan: SetupPlan): SetupPart | null => partsFor(plan).find((part) => !position.passed.includes(part)) ?? null;

/** Where a saved position opens: a screen the plan no longer has gives the next one it does have, and a passed checkpoint the part after it. */
export function openAt(saved: SetupPosition | undefined, plan: SetupPlan): SetupPosition {
  if (!saved) return START;
  const list = screensFor(plan);
  let at = saved.at;
  if (!list.includes(at)) {
    const all = SETUP_PARTS.flatMap((part) => PART_SCREENS[part] as readonly SetupScreen[]);
    at = all.slice(all.indexOf(at)).find((screen) => list.includes(screen)) ?? list.at(-1)!;
  }
  if (isCheckpoint(at) && saved.passed.includes(partOf(at))) at = nextScreen(at, plan) ?? at;
  return { ...saved, at };
}
