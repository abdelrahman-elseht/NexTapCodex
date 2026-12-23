// The shape of a Help topic. One topic's steps are the single source for its document, live lesson and pictures.
import type { Anchor } from "./anchors";

export interface Words { en: string; ar: string }
export type Locale = keyof Words;

/** `tap`: the control was pressed. `fill`: its value changed and the field was left. `see`: another marker appeared.
 *  `done`: the control's `data-help-state` became saved, published or sent. `read`: Next (page tours). */
export type StepKind = "tap" | "fill" | "see" | "done" | "read";

export interface Step {
  kind: StepKind;
  /** The control that is lit. */
  anchor: Anchor;
  /** `tap`: the control that counts, when it differs from the lit one (any item of a lit list). */
  on?: Anchor;
  /** `see`: the marker whose arrival completes the step. A step whose marker is already there is skipped. */
  appears?: Anchor;
  /** Lit instead while `anchor` is not on screen (the closed side menu). */
  via?: { anchor: Anchor; say: Words };
  /** The screen (route segment) this step happens on; leaving it pauses the lesson. */
  screen?: string;
  /** The screen this step leads to; while it loads nothing is lit. */
  opens?: string;
  /** Name in the step list, and the shorter one in the bar. */
  title: Words;
  short: Words;
  /** The only instruction, at most about 12 words. `{value}` is what was typed in a `fill` step. */
  say: Words;
  /** Who sees it, after an eye-off icon. Used with `{value}`; `noteNoValue` when nothing was typed (resumed). */
  note?: Words;
  noteNoValue?: Words;
  /** A small extra line. */
  fine?: Words;
  /** `done`: while the app is saving or publishing. */
  busy?: { say: Words; note: Words; short: Words };
  /** `done`: after a failure, instead of `say`; the app shows its own error. */
  failed?: Words;
  /** The step cannot be undone: the bubble names `{item}` and what is lost, and the owner decides. */
  risky?: { title: Words; lose: Words; keep: Words };
}

/** `plain` is used when no value is known (the lesson was resumed after a reload). */
export interface Ending { title: Words; plain: Words }

export interface Topic {
  id: string;
  title: Words;
  /** A page tour: look only, Back and Next; nothing on the page can be tapped. */
  tour?: boolean;
  steps: readonly Step[];
  /** Done sheet. `published` only after the app confirmed it; `sent` is accepted but not yet live. */
  done?: { published: Ending; sent: Ending; saved: Ending };
  /** Nothing to work on: when `when` is on screen, say so and offer the lesson that adds it, then return here. */
  missing?: { when: Anchor; title: Words; body: Words; offer: string; action: Words };
}
