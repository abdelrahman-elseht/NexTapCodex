// The shape of a Help topic. One topic's steps are the single source for its document, live lesson and pictures.
import type { PlanFeature } from "../plan-features";
import type { Anchor } from "./anchors";

export interface Words { en: string; ar: string }
export type Locale = keyof Words;

/** `tap`: the control was pressed. `fill`: its value changed and the field was left. `see`: another marker appeared.
 *  `done`: the control's `data-help-state` became saved, published or sent. `read`: Next (page tours, and a look in a lesson).
 *  Examples to copy, with the words left out (tour/INDEX.md says more):
 *  `{ kind: "see", anchor: "page.profile-hero", appears: "field.hero-name" }` a part of the Pages preview opens its window.
 *  `{ kind: "done", anchor: "editor.done" }` the window's Done saved, whether the window stayed or closed.
 *  `{ kind: "see", anchor: "catalog.add-product", appears: "catalog.product", fresh: true }` a new one, however many there were.
 *  `{ kind: "see", anchor: "editor.close", gone: true }` the window is closed, by any button.
 *  `{ kind: "tap", anchor: "share.share", next: {…} }` the result cannot be seen: the tap, then the owner's Next. */
export type StepKind = "tap" | "fill" | "see" | "done" | "read";

export interface Step {
  kind: StepKind;
  /** The control that is lit. */
  anchor: Anchor;
  /** Help pictures only (scripts/help-shots.mjs): the control to ring when it is not `anchor` (one row of a lit list),
   *  and what is typed into a `fill` step before its picture (`Words`: each language's pictures type their own). */
  shot?: { ring?: Anchor; value?: string | Words };
  /** Lit instead of `anchor`, which stays the control the step follows: the whole list, so any row's button can be used.
   *  With `data-help-item` on those buttons the one tapped is followed. */
  light?: Anchor;
  /** The lit area is a whole screen: while the bubble shows, the screen ends above it, so it covers no button. */
  room?: true;
  /** `tap`: the control that counts, when it differs from the lit one (any item of a lit list). */
  on?: Anchor;
  /** `see`: the marker whose arrival completes the step. A step whose marker is already there is skipped. */
  appears?: Anchor;
  /** The step also ends, as saved and not published, when this is on screen: what the app says to someone who may not
   *  publish, where the button would be. */
  or?: Anchor;
  /** `see`: only a NEW `appears` counts (a new product, category, cashier or offer). `appears` is one of ITEM_ANCHORS. */
  fresh?: true;
  /** Stays on this step while its control is away, with `via` saying what to do: never sent back to an earlier one (a
   *  Save that shows only after a change, a Publish that waits for a delete's Undo). On a `fill` step the value also
   *  counts when its box closed as it was left. */
  holds?: true;
  /** `see`, without `appears`: done when the lit control is gone (the owner closed its window). */
  gone?: true;
  /** `tap`: what happens next cannot be seen (a share sheet, print, a download, a photo picker, the browser's own
   *  question), or the owner picks several in the lit part. The tap counts, then these words and a Next button. No step
   *  or ending may claim it was finished. */
  next?: Words;
  /** `tap` with `next`: the Next button and its words wait for this marker too (a date still to be chosen). */
  until?: Anchor;
  /** Lit instead while `anchor` is not on screen (the closed side menu, a window not opened yet). `over`: lit while the
   *  via itself is on screen, for a window that covers `anchor` (its X, before the Publish button behind it). */
  via?: { anchor: Anchor; say: Words; over?: true };
  /** Lit while it is on screen: a question the app puts up before the control does its work, answered inside it. */
  ask?: { anchor: Anchor; say: Words };
  /** Nothing to work on, seen only at this step: the lesson ends on its sheet, as `Topic.missing` does at any step. */
  lack?: Lack;
  /** The screen (route segment) this step happens on; leaving it pauses the lesson. */
  screen?: string;
  /** The screen this step leads to; while it loads nothing is lit. */
  opens?: string;
  /** Name in the step list, and the shorter one in the bar. */
  title: Words;
  short: Words;
  /** The only instruction, at most about 12 words. `{value}` is what was typed in a `fill` step. */
  say: Words;
  /** Who sees it or when it works. Used with `{value}`; `noteNoValue` when nothing was typed (resumed). */
  note?: Words;
  /** The note says it is not seen yet: it gets the crossed-out eye instead of the plain icon. */
  unseen?: true;
  noteNoValue?: Words;
  /** A small extra line. */
  fine?: Words;
  /** Topic page only: the line under this step, and what can go wrong on it. */
  line?: Words;
  careful?: Words;
  /** `done`: while the app is saving or publishing. */
  busy?: { say: Words; note: Words; short: Words; unseen?: true };
  /** `done`: after a failure, instead of `say`; the app shows its own error. */
  failed?: Words;
  /** `done`, a publish step: the owner may answer "Not yet" once something is saved; the Done sheet then shows this line. */
  later?: Words;
  /** A done step whose success replaces the whole app (cashier mode): there is nothing to continue afterwards. */
  leaves?: boolean;
  /** The step cannot be undone: the bubble names `{item}` and what is lost, and the owner decides. */
  risky?: { title: Words; lose: Words; keep: Words };
}

/** `plain` is used when no value is known (the lesson was resumed after a reload). */
export interface Ending { title: Words; plain: Words }

export interface Topic {
  id: string;
  title: Words;
  /** Runs on the cashier phone only (help/counter.ts); every other lesson runs in the owner app only. */
  counter?: true;
  /** A page tour: look only, Back and Next; nothing on the page can be tapped. */
  tour?: boolean;
  /** A page tour: the Help screen that holds this page's written steps ("Read the steps instead"). */
  help?: HelpScreen;
  /** The tour of a full-screen page inside a route (topics/sub-tours.ts): the route segment that page is in. */
  within?: string;
  /** A page tour of the cashier phone: its last bubble also opens the example orders. */
  examples?: true;
  /** The tour of one example order (topics/example-tours.ts): it has no written steps, and its Done goes back to the list. */
  example?: true;
  steps: readonly Step[];
  /** Done sheet. `published` only after the app confirmed it; `sent` is accepted but not yet live. */
  done?: { published: Ending; sent: Ending; saved: Ending;
    /** After "Not yet", when the host's "Only you see it" is not true: part of what was saved already works. */
    later?: Ending };
  /** Nothing to work on, or something in the way: when `when` is on screen, say so (`Lack`). The first that is there. */
  missing?: Lack | readonly Lack[];
}

/** `offer`: the lesson that adds what is missing, then returns here. `doc`: the document that says what to do on the
 *  phone itself; the lesson ends when it is opened. `action` names that button. */
export interface Lack { when: Anchor; title: Words; body: Words; offer?: string; doc?: string; action?: Words }

// Below: a topic as a document (Help home, topic page, search). A topic with a live lesson takes its steps from it.

/** The screen a topic belongs to on Help home. */
export type HelpScreen = "catalog" | "overview" | "share" | "loyalty" | "pages" | "wifi" | "orders" | "schedules" | "collaborators" | "requests";

/** What a topic or one line needs (help/visible.ts). `store`: the page takes orders in the store. `owner`: the business
 *  owner only. `setting`: stamps are on, or the page offers delivery. */
export interface Need { feature?: PlanFeature; store?: true; owner?: true; setting?: "loyalty" | "delivery" }
export type Line = Words & { need?: Need };

export type Device = "iphone" | "android" | "samsung" | "computer" | "mac";

/** A screenshot with its real size, so nothing moves when it arrives (help/pictures, made by scripts/help-shots.mjs). */
export interface Picture { width: number; height: number; src: Words }

/** Where a document step's picture is taken. A step without one has no picture (a phone's own settings, a page guests see). */
export interface ShotSpec {
  /** The screen (route segment). */
  screen: string;
  /** The control that gets the ring and the arrow. A `nav.*` marker opens the side menu first. */
  ring: Anchor;
  /** Tapped first, in order, to bring the control on screen. */
  open?: readonly Anchor[];
}

export interface DocStep {
  title: Words;
  /** Under the title; also says who sees the change. */
  line?: Words;
  need?: Need;
  /** "What can go wrong" on this step, and short tips. */
  careful?: readonly Line[];
  tips?: readonly Line[];
  /** How to do this step on each phone or computer. */
  platforms?: ReadonlyArray<{ device: Device; how: Words }>;
  /** The picture this step promises; help/topics/docs.ts attaches it as `picture`. */
  shot?: ShotSpec;
  picture?: Picture;
}

export interface HelpDoc {
  id: string;
  screen: HelpScreen;
  title: Words;
  /** The "I want to..." phrase, when it differs from the title. */
  job?: Words;
  /** Everyday words people type, both languages (help/search.ts). */
  words: Words;
  need?: Need;
  /** Listed under its screen, but does not by itself put that screen forward on Help home. */
  aside?: true;
  /** Shown in Help on the cashier phone too, to whoever can do it there; its `lesson`, if any, runs only there.
   *  `stamps`: stamps are on. `manager`: the signed-in person is a manager. `camera`: the phone can scan codes. */
  counter?: { stamps?: true; manager?: true; camera?: true };
  steps: readonly DocStep[];
  /** A common question: its answer, shown instead of steps. */
  answer?: readonly Line[];
  /** Id of the live lesson in help/topics (`startLesson`). */
  lesson?: string;
  /** A question shown under the topic. */
  related?: string;
  /** Optional unlisted YouTube video id (the 11 characters after "v="). */
  video?: string;
}
