// Owns where someone part way through the setup used before this one carries on: its saved step, read as a position here.
// Screens it covered and the owner did not skip count as done; every other screen before the position is left for later,
// so the list of steps never ticks what was never asked. Pure: no DOM, no network. The saved progress is not rewritten.
import type { PageScreen, Progress, Step } from "../onboarding/types";
import { isCheckpoint, partOf, type SetupPosition, type SetupScreen } from "./flow";
import { SETUP_PARTS, SETUP_SCREENS } from "@/workers/phase1-foundation/src/domain/setup-screens";

/** What each of its steps asked, as screens here, in the order it asked. */
const ASKED: ReadonlyArray<readonly [Step, readonly SetupScreen[]]> = [
  ["welcome", ["send"]],
  ["page", ["cafe", "hours", "look"]],
  ["quick", ["reach"]],
  ["services", ["services"]],
  ["home_check", []],
  ["menu", ["sections", "prices"]],
  ["media", ["photos"]],
  ["catalog_check", []],
  ["options", ["choices", "times"]],
  ["offers", ["offers"]],
  ["cart", ["ways", "bill"]],
  ["final_check", []],
  ["publish", []],
];
/** Where each step carries on; the page step by the screen that was open. */
const AT: Record<Step, SetupScreen> = {
  welcome: "send", page: "cafe", quick: "reach", services: "services", home_check: "page-ready", menu: "sections", media: "photos",
  catalog_check: "menu-ready", options: "choices", offers: "offers", cart: "ways", final_check: "orders-ready", publish: "orders-ready", done: "orders-ready",
};
/** The look comes before the hours here, so someone stopped at the old hours screen chooses it first. */
const PAGE_AT: Record<PageScreen, SetupScreen> = { name: "cafe", hours: "look", style: "look" };

const SKIPPED_AS: Record<PageScreen, SetupScreen> = { name: "cafe", hours: "hours", style: "look" };

/** Whether the earlier setup was begun and not finished, so there is somewhere to carry on from. */
export const begunBefore = (progress: Progress): boolean => progress.step !== "welcome";

export function positionFromOld(progress: Progress): SetupPosition | undefined {
  const finished = progress.completedAt !== null || progress.step === "done";
  if (!finished && !begunBefore(progress)) return undefined;
  if (finished) return { at: "orders-ready", passed: [...SETUP_PARTS], later: [] };
  const screen = progress.resume.screen ?? "name";
  const at = progress.step === "page" ? PAGE_AT[screen] : AT[progress.step];
  const reached = ASKED.findIndex(([step]) => step === progress.step);
  const done = new Set<SetupScreen>(ASKED.slice(0, reached).flatMap(([step, screens]) => (progress.skipped.includes(step) ? [] : screens)));
  // inside the page step, the name was answered once another of its screens was open
  if (progress.step === "page" && screen !== "name") done.add("cafe");
  for (const skipped of progress.resume.unfinished ?? []) done.delete(SKIPPED_AS[skipped]);
  const before = SETUP_SCREENS.slice(0, SETUP_SCREENS.indexOf(at));
  return {
    at,
    passed: SETUP_PARTS.slice(0, SETUP_PARTS.indexOf(partOf(at))),
    later: before.filter((id) => !isCheckpoint(id) && !done.has(id)),
  };
}
