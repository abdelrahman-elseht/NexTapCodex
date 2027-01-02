// The lesson and page-tour state machine: events in, next state out. No React and no DOM, so it is tested without a
// browser. It never taps, types or saves anything; it only follows what the owner does, as reported by the host.
import { PAGE_SECTIONS, type Anchor, type PageSection, type PreviewPanel } from "../anchors";
import type { Lack, Step, Topic } from "../types";
import { detourWords, wrongBoxWords } from "./words";

export type Topics = Readonly<Record<string, Topic>>;

/** What the host sees on the page. */
export interface World {
  /** Route segment: overview, catalog, … */
  screen: string;
  /** The full-screen page open inside that route, when it has a tour of its own (topics/sub-tours.ts). */
  sub?: string;
  /** Markers that are on screen now. */
  present: readonly string[];
  /** `data-help-state` of the markers that carry one. */
  states: Readonly<Record<string, string>>;
  /** Markers on controls the app has switched off now. */
  off?: readonly string[];
  /** The product (or other listed thing) the owner opened last. */
  item: string | null;
  /** The `data-help-item` ids under each marker that lists things. */
  items?: Readonly<Record<string, readonly string[]>>;
  /** The Pages preview: still loading, ready to read, or Customer view is on screen. Absent away from Pages. */
  preview?: "loading" | "ready" | "customer";
  /** The tab the preview shows. */
  panel?: PreviewPanel;
  /** The page marks a box wrong (`aria-invalid`), and whether it takes a number. */
  wrong?: { number: boolean };
  /** What a button reads while the save it reports has failed. */
  labels?: Readonly<Record<string, string>>;
}

/** Stands for that box where a step names a marker: it has none of its own (dom.ts `locate`). */
export const WRONG_BOX = "[wrong]";

export type Status = "idle" | "ready" | "running" | "paused" | "missing" | "done";

export interface State {
  status: Status;
  topicId: string | null;
  step: number;
  /** Steps up to here are safe on the server: a reload or a resume starts no earlier. */
  checkpoint: number;
  /** Where to go once the screen for it is open again (after Continue). */
  jump: number | null;
  /** The typed value of a `fill` step, not saved yet. Never stored on the phone. */
  filled: { step: number; item: string | null; value: string } | null;
  value: string | null;
  /** The last seen `data-help-state` of a `done` step's control; only a change to a success state counts. */
  seen: string | null;
  /** The ids a `fresh` step found when its control came on screen. */
  before: readonly string[] | null;
  /** A `tap` step with `next` was tapped and waits for the owner's Next. */
  waiting: boolean;
  /** A page tour: the owner pressed Next or Back, so the tour no longer starts again from the first part there is. */
  moved?: boolean;
  /** A save failed on a marked box and the lesson went to it: once fixed it asks for the save again, not for the reason. */
  fixing?: boolean;
  /** `offline`: published, but the page itself never was, so guests see nothing yet. `later`: the owner said "Not yet".
   *  `other`: saved by someone who may not publish. */
  outcome: "saved" | "published" | "sent" | "offline" | "later" | "other" | null;
  /** Lessons to return to after one offered for a missing thing. */
  stack: readonly string[];
  world: World;
  /** While `missing`: which of the topic's lacks is on screen. */
  lack?: Lack;
}

export type Event =
  | { type: "open"; topicId: string }
  | { type: "restore"; topicId: string; step: number; checkpoint: number }
  | { type: "start" }
  | { type: "world"; world: World }
  | { type: "tap"; anchor: string }
  | { type: "fill"; anchor: string; value: string }
  | { type: "next" } | { type: "back" } | { type: "later" }
  | { type: "continue" } | { type: "stop" }
  | { type: "accept" } | { type: "finish" };

const SUCCESS = new Set(["saved", "published", "sent", "offline"]);
const BUSY = new Set(["saving", "publishing"]);

export const initialState: State = {
  status: "idle", topicId: null, step: 0, checkpoint: 0, jump: null, filled: null, value: null, seen: null,
  before: null, waiting: false, outcome: null, stack: [], world: { screen: "", present: [], states: {}, item: null },
};

const has = (world: World, anchor: Anchor | undefined) => anchor !== undefined && world.present.includes(anchor);
const inPreview = (anchor: Anchor | undefined) => anchor?.startsWith("page.") === true;

/** The list on Pages each row is in; a row not named here is on the first screen. */
export const ROW_LIST: Partial<Record<Anchor, "part.more" | "part.contact" | "part.look">> = {
  "part.contact-actions": "part.contact", "part.social-links": "part.contact",
  "part.profile-hero": "part.more", "part.add-contact": "part.more", "part.about": "part.more", "part.services": "part.more",
  "part.reviews": "part.more", "part.branches": "part.more", "part.faq": "part.more", "part.payment-options": "part.more",
  "part.profile-footer": "part.more", "part.wifi": "part.more", "part.catalog-products": "part.more",
  "part.catalog-offers": "part.more", "part.catalog-import": "part.more", "part.order-modes": "part.more",
  "part.look": "part.more", "part.move": "part.more",
  "part.style": "part.look", "part.timezone": "part.look", "pages.labels": "part.look", "pages.messages": "part.look",
};
const isRow = (anchor: Anchor) => anchor.startsWith("part.") || anchor === "pages.labels" || anchor === "pages.messages";

/** The way to a part that is out of sight: to the list its row is in (or back to the first screen), back from Customer
 *  view, or to the preview's tab it is on. */
function detour(world: World, anchor: Anchor): { anchor: Anchor; say: Step["say"] } | null {
  if (has(world, anchor)) return null;
  if (isRow(anchor) && world.screen === "pages") {
    // a list inside a list: the nearest one on screen is the next tap
    for (let list = ROW_LIST[anchor]; list; list = ROW_LIST[list]) if (has(world, list)) return { anchor: list, say: detourWords[list] };
    return anchor !== "part.back" && has(world, "part.back") ? { anchor: "part.back", say: detourWords.back } : null;
  }
  if (!inPreview(anchor)) return null;
  if (world.preview === "customer") return { anchor: "part.back", say: detourWords.back };
  const panel: PreviewPanel | undefined = PAGE_SECTIONS[anchor.split(".")[1] as PageSection];
  return panel && world.panel && panel !== world.panel ? { anchor: `page.tab.${panel}`, say: detourWords.tab } : null;
}

/** What a step lights: its `light`, else its own control. The Products list opens an item's own page, where the list is
 *  gone and the step's control may still be: the control is lit there, and the lesson stays on its step. */
const litOf = (world: World, step: Step): Anchor =>
  step.light === "catalog.list" && !has(world, step.light) && has(world, step.anchor) ? step.anchor : step.light ?? step.anchor;

/** A step's control or goal the preview cannot answer for yet, or one the owner only has to be led back to. */
const unknown = (world: World, anchor: Anchor | undefined) =>
  anchor !== undefined && ((inPreview(anchor) && world.preview === "loading") || detour(world, anchor) !== null);
const stateOf = (world: World, step: Step | undefined) => (step?.kind === "done" ? world.states[step.anchor] ?? "idle" : null);
/** The `done` control is saving, or has said something new since the lesson came to it. */
const answers = (now: string | null, seen: string | null) => now !== null && (BUSY.has(now) || (SUCCESS.has(now) && now !== seen));
/** The screen this step opens is here and still loading: nothing to light yet, and nothing is lost. An item's own page is
 *  Products too, but its list is not coming: the menu button stays lit there, and it opens the list. */
const arriving = (world: World, step: Step) => step.opens === world.screen && !has(world, step.appears) && !has(world, "catalog.back");
/** The next step's Done is switched off (the window says why), so what this step asked for is not finished. */
function unfinished(state: State, topic: Topic) {
  const next = topic.steps[state.step + 1];
  return next?.kind === "done" && state.world.off?.includes(next.anchor) === true;
}

/** Tapped, but what the step asked for is not there yet (`Step.until`). */
const held = (state: State, step: Step | undefined) => step?.until !== undefined && !has(state.world, step.until);

/** A publish step can wait: only after this lesson saved something, and not while it publishes or shows why it failed. */
function canWait(state: State, step: Step | undefined) {
  const now = stateOf(state.world, step);
  return Boolean(step?.later) && state.checkpoint > 0 && now !== null && !BUSY.has(now) && now !== "failed";
}

/** The save that failed and left a box marked wrong, whichever step the lesson is on. */
const stoppedSave = (world: World, topic: Topic) =>
  world.wrong ? topic.steps.findIndex((step) => stateOf(world, step) === "failed") : -1;

/** Moves to a step, remembering what its control said on arrival. */
function at(state: State, topic: Topic, step: number): State {
  return { ...state, step, seen: stateOf(state.world, topic.steps[step]), before: null, waiting: false };
}

function advance(state: State, topic: Topic): State {
  const next = state.step + 1;
  if (next < topic.steps.length) return at(state, topic, next);
  return { ...state, status: "done", filled: null, jump: null };
}

/** A tour's parts this owner has now: the steps whose marker is on screen. Plan, permission, an empty list or a
 *  setting leave theirs out, and the count shows only these. */
export const partsOf = (topic: Topic, world: World) => topic.steps.flatMap((step, index) => (has(world, step.anchor) ? [index] : []));

/** The page a tour is about: the one open inside the route, or the route's own. */
const tourPage = (world: World) => world.sub ?? world.screen;

/** A tour stands on the first part there is until the owner moves, and leaves a part that went away. */
function settleTour(state: State, topic: Topic): State {
  const screen = topic.steps[state.step]!.screen;
  const parts = screen && tourPage(state.world) !== screen ? [] : partsOf(topic, state.world);
  if (!parts.length || (state.moved && parts.includes(state.step))) return state;
  const step = state.moved ? parts.find((index) => index > state.step) ?? parts[parts.length - 1]! : parts[0]!;
  return step === state.step ? state : at(state, topic, step);
}

/** Applies everything the page already answers: skips satisfied steps, goes back when the needed thing is gone, pauses
 *  when the owner left the screen. */
function settle(start: State, topics: Topics): State {
  let state = start;
  const topic = state.topicId ? topics[state.topicId] : undefined;
  if (!topic || state.status !== "running") return state;
  if (topic.tour) return settleTour(state, topic);
  const world = state.world;
  // A box stopped the save: the lesson waits on that save, showing the box, whichever step it was on.
  const stopped = stoppedSave(world, topic);
  if (stopped >= 0) return { ...(stopped === state.step ? state : at(state, topic, stopped)), seen: "failed", jump: null, fixing: true };
  if (state.fixing && stateOf(world, topic.steps[state.step]) !== "failed") state = { ...state, fixing: false };
  // A job that removed the last thing (the last counter phone, the last waiting invitation) is done, not missing.
  const lack = [topic.missing ?? []].flat().find((one) => has(world, one.when));
  if (lack && !answers(stateOf(world, topic.steps[state.step]), state.seen)) return { ...state, status: "missing", lack };
  for (let guard = 0; guard <= topic.steps.length * 2 && state.status === "running"; guard++) {
    const jump = state.jump === null ? undefined : topic.steps[state.jump];
    if (jump && world.screen === jump.screen && has(world, jump.anchor)) { state = { ...at(state, topic, state.jump!), jump: null }; continue; }
    const step = topic.steps[state.step]!;
    // Someone who may not publish has no button to press: what they changed is saved, and someone else publishes it.
    if (step.or && has(world, step.or) && (!step.screen || world.screen === step.screen)) {
      return { ...state, status: "done", outcome: "other", filled: null, jump: null };
    }
    // The typed value is lost with the screen, so it has to be typed again after coming back.
    if (step.screen && world.screen !== step.screen) return { ...state, status: "paused", filled: null };
    if (step.lack && has(world, step.lack.when) && !answers(stateOf(world, step), state.seen)) return { ...state, status: "missing", lack: step.lack };
    // A preview that is reloading says nothing yet about what is on it.
    if (world.preview === "loading" && (inPreview(step.anchor) || inPreview(step.appears))) return state;
    if (step.gone) {
      if (has(world, step.anchor)) return state;
      state = advance(state, topic); continue;
    }
    const listed = step.kind === "see" && step.appears ? world.items?.[step.appears] ?? [] : [];
    // What a step waits for may replace its control (a form in place of its button): that is done, not lost.
    if (step.kind === "see" && (step.fresh ? state.before !== null && listed.some((id) => !state.before!.includes(id)) : has(world, step.appears))) {
      state = advance(state, topic); continue;
    }
    const now = stateOf(world, step);
    // Done closes its window while it saves, or after it: the answer still counts.
    // A step that leads to a screen is never sent back: its menu is on every screen, so no earlier step opens it. Nor
    // is one that holds.
    const lit = litOf(world, step);
    if (!step.opens && !step.holds && !has(world, lit) && !answers(now, state.seen) && !state.waiting && !unknown(world, lit)) {
      // Back to the earliest step that opens what this one needs (the product was closed, the list reloaded).
      const earlier = topic.steps.findIndex((one, index) => index < state.step && one.kind === "see" && one.appears !== undefined
        && !has(world, one.appears) && !unknown(world, one.appears));
      if (earlier >= 0) { state = at(state, topic, earlier); continue; }
    }
    // Counted only once the control that makes a new one is on screen, so a list still loading is not "new".
    if (step.fresh && state.before === null && has(world, step.anchor)) state = { ...state, before: listed };
    if (step.kind === "fill" && state.filled?.step === state.step && state.filled.item === world.item && (has(world, step.anchor) || step.holds)) { state = advance(state, topic); continue; }
    if (now !== null) {
      if (SUCCESS.has(now) && now !== state.seen) {
        state = advance({ ...state, checkpoint: state.step + 1, filled: null, outcome: now as State["outcome"] }, topic);
        continue;
      }
      if (state.seen !== now) state = { ...state, seen: now };
    }
    return state;
  }
  return state;
}

export function reduce(state: State, event: Event, topics: Topics): State {
  const topic = state.topicId ? topics[state.topicId] : undefined;
  const step = topic?.steps[state.step];
  const running = state.status === "running";
  switch (event.type) {
    case "world":
      // Leaving its screen ends a tour: it has nothing to keep.
      if (topic?.tour && step?.screen && tourPage(event.world) !== step.screen) return { ...initialState, world: event.world };
      return settle({ ...state, world: event.world }, topics);
    case "open":
      return topics[event.topicId] ? { ...initialState, world: state.world, status: "ready", topicId: event.topicId } : state;
    case "restore": {
      const saved = topics[event.topicId];
      if (!saved || saved.tour || event.step >= saved.steps.length || event.checkpoint >= saved.steps.length) return state;
      return { ...initialState, world: state.world, status: "paused", topicId: event.topicId, step: event.step, checkpoint: event.checkpoint };
    }
    case "start":
      return state.status === "ready" && topic ? settle(at({ ...state, status: "running" }, topic, 0), topics) : state;
    case "continue": {
      if (state.status !== "paused" || !topic) return state;
      const target = topic.steps[state.checkpoint]!;
      const there = !target.screen || (target.screen === state.world.screen && has(state.world, target.anchor));
      const resumed = { ...state, status: "running" as const, jump: there || !state.checkpoint ? null : state.checkpoint };
      return settle(at(resumed, topic, there ? state.checkpoint : 0), topics);
    }
    case "tap":
      if (!running || !topic || step?.kind !== "tap" || state.waiting || (step.on ?? step.anchor) !== event.anchor) return state;
      return step.next ? { ...state, waiting: true } : settle(advance(state, topic), topics);
    case "fill":
      if (!running || !topic || step?.kind !== "fill" || step.anchor !== event.anchor) return state;
      return settle({ ...state, value: event.value, filled: { step: state.step, item: state.world.item, value: event.value } }, topics);
    case "next":
      if (running && topic?.tour) {
        const after = partsOf(topic, state.world).find((index) => index > state.step);
        return after === undefined ? { ...initialState, world: state.world } : { ...at(state, topic, after), moved: true };
      }
      if (!running || !topic || (step?.kind !== "read" && !state.waiting) || held(state, step) || unfinished(state, topic)) return state;
      return settle(advance(state, topic), topics);
    case "later":
      // The step stays where it is, unticked.
      return running && canWait(state, step) ? { ...state, status: "done", outcome: "later", filled: null, jump: null } : state;
    case "back": {
      const before = running && topic?.tour ? partsOf(topic, state.world).filter((index) => index < state.step).pop() : undefined;
      return before === undefined ? state : { ...at(state, topic!, before), moved: true };
    }
    case "accept": {
      const offer = state.status === "missing" ? state.lack?.offer : undefined;
      if (!offer || !topics[offer]) return state;
      const next = { ...initialState, world: state.world, status: "running" as const, topicId: offer, stack: [...state.stack, state.topicId!] };
      return settle(at(next, topics[offer]!, 0), topics);
    }
    case "finish": {
      if (state.status !== "done") return state;
      const back = state.stack[state.stack.length - 1];
      if (!back || !topics[back]) return { ...initialState, world: state.world };
      const next = { ...initialState, world: state.world, status: "running" as const, topicId: back, stack: state.stack.slice(0, -1) };
      return settle(at(next, topics[back]!, 0), topics);
    }
    case "stop":
      return { ...initialState, world: state.world };
  }
}

/** What the bubble shows now: the lit marker and the step's words for the control's present state. */
export function view(state: State, topics: Topics) {
  const topic = state.topicId ? topics[state.topicId] : undefined;
  const step = topic?.steps[state.step];
  if (!topic || !step) return null;
  const { world } = state;
  const after = state.waiting && !held(state, step) ? step.next : undefined;
  const via = step.via && (step.via.over ? has(world, step.via.anchor) : !has(world, step.anchor)) ? step.via : undefined;
  // A via that is a part of the preview can be on another tab or behind Customer view, so it has a way of its own.
  const lit = litOf(world, step);
  const asked = step.ask && has(world, step.ask.anchor) ? step.ask : undefined;
  const hidden = asked ?? detour(world, lit) ?? (via && ((via.over ? null : detour(world, via.anchor)) ?? via));
  const loading = arriving(world, step)
    // The preview's own box too: lit after the preview loaded, it is scrolled to where it ends up.
    || (world.preview === "loading" && (inPreview(step.anchor) || step.anchor === "pages.preview"));
  const now = stateOf(world, step);
  const busy = now !== null && BUSY.has(now) ? step.busy : undefined;
  const wrong = now === "failed" && !topic.tour ? world.wrong : undefined;
  // Once the box is fixed the step asks for the save again, in its own words.
  const failed = wrong ? wrongBoxWords(wrong.number, world.labels?.[step.anchor]).say : now === "failed" && !state.fixing ? step.failed : undefined;
  return {
    topic, step,
    wrong: Boolean(wrong),
    parts: topic.tour ? partsOf(topic, world) : [],
    anchor: wrong ? WRONG_BOX : loading ? null : hidden ? hidden.anchor : lit,
    say: after ?? failed ?? (busy ? busy.say : hidden ? hidden.say : step.say),
    note: after || failed ? undefined : busy ? busy.note : step.note && (state.value === null && step.noteNoValue ? step.noteNoValue : step.note),
    unseen: Boolean(busy ? busy.unseen : step.unseen),
    // The small line belongs to the step's own control, not to the way there.
    fine: after || busy || failed || hidden ? undefined : step.fine,
    short: wrong ? wrongBoxWords(wrong.number).short : busy ? busy.short : step.short,
    busy: Boolean(busy),
    failed: Boolean(failed),
    // Not beside a question of the app's own: a tap outside it would close it.
    later: !asked && canWait(state, step),
    /** The bubble carries a Next button: the tap counted, or there is only something to look at, and the owner says when
     *  to go on. Not while the Done that follows is switched off. */
    next: (state.waiting || (step.kind === "read" && !topic.tour)) && !held(state, step) && !unfinished(state, topic),
  };
}
