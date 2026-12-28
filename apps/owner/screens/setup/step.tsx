// Owns what the frame gives each screen (useSetup) and what a screen tells the frame about its header and bottom bar
// (useStepFrame). A screen needs nothing else from the frame. Excludes the frame's drawing (frame.tsx) and state (use-setup.ts).
import { createContext, useContext, useLayoutEffect, useRef } from "react";
import type { SetupState } from "./use-setup";

export type StepFrame = {
  /** The main button's words; "Continue" when left out. */
  primary?: string;
  disabled?: boolean;
  /** The main button's work is running. */
  busy?: boolean;
  /** A red line above the button: why it cannot go on. */
  hint?: string;
  /** The line is only a hint, not a failure: said in the hint grey. */
  quietHint?: boolean;
  /** A second, grey button under the main one (the checkpoints' "Keep going"). */
  secondary?: { label: string; onPress: () => void } | undefined;
  /** The quiet link under the buttons: the part's own words when left out, none with null. */
  skip?: string | null;
  /** The quiet link's work when it is not "leave this screen for later". */
  onSkip?: () => void;
  /** The main button. Return false to stay on the screen (a save that failed); anything else moves on. */
  onPrimary?: () => boolean | void | Promise<boolean | void>;
  /** Writes what is typed here and not written yet. The frame calls it before the screen is left without the main button
   *  (back, the step list, skip) and when the page is hidden or closed, possibly twice: writing again must change nothing.
   *  A box that saves when it is left needs none, the frame leaves it first. */
  keep?: () => void;
  /** Replaces the header's line, for a view inside the screen (one item, choose several). */
  title?: string;
  /** Back closes that inner view instead of leaving the screen. */
  onBack?: () => void;
  /** No header bars (an inner view, the published screen). */
  bare?: boolean;
  /** No back button (the published screen). */
  noBack?: boolean;
};

export const SetupContext = createContext<SetupState | null>(null);
export function useSetup(): SetupState {
  const state = useContext(SetupContext);
  if (!state) throw new Error("useSetup is used outside the setup frame");
  return state;
}

/** The list of every step (the header's line opens it too), and the way out to Home once what is waiting is saved. */
export const StepsContext = createContext<{ openSteps: () => void; leave: () => void }>({ openSteps: () => undefined, leave: () => undefined });

export const StepFrameContext = createContext<(frame: StepFrame | null) => void>(() => undefined);

/** Call on every render of a screen. The bottom bar shows only once a screen has called it. Only one mounted component
 *  may call it at a time: two would take turns setting the bar and never stop. */
export function useStepFrame(frame: StepFrame): void {
  const register = useContext(StepFrameContext);
  const latest = useRef(frame);
  latest.current = frame;
  useLayoutEffect(() => { register(latest.current); });
  useLayoutEffect(() => () => register(null), [register]);
}
