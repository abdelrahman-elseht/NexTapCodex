// The lesson and page-tour state machine: events in, next state out. No React and no DOM, so it is tested without a
// browser. It never taps, types or saves anything; it only follows what the owner does, as reported by the host.
import type { Anchor } from "../anchors";
import type { Step, Topic } from "../types";

export type Topics = Readonly<Record<string, Topic>>;

/** What the host sees on the page. */
export interface World {
  /** Route segment: overview, catalog, … */
  screen: string;
  /** Markers that are on screen now. */
  present: readonly string[];
  /** `data-help-state` of the markers that carry one. */
  states: Readonly<Record<string, string>>;
  /** The product the owner opened last. */
  item: string | null;
}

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
  /** `offline`: published, but the page itself never was, so guests see nothing yet. `later`: the owner said "Not yet". */
  outcome: "saved" | "published" | "sent" | "offline" | "later" | null;
  /** Lessons to return to after one offered for a missing thing. */
  stack: readonly string[];
  world: World;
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
  outcome: null, stack: [], world: { screen: "", present: [], states: {}, item: null },
};

const has = (world: World, anchor: Anchor | undefined) => anchor !== undefined && world.present.includes(anchor);
const stateOf = (world: World, step: Step | undefined) => (step?.kind === "done" ? world.states[step.anchor] ?? "idle" : null);

/** A publish step can wait: only after this lesson saved something, and not while it publishes or shows why it failed. */
function canWait(state: State, step: Step | undefined) {
  const now = stateOf(state.world, step);
  return Boolean(step?.later) && state.checkpoint > 0 && now !== null && !BUSY.has(now) && now !== "failed";
}

/** Moves to a step, remembering what its control said on arrival. */
function at(state: State, topic: Topic, step: number): State {
  return { ...state, step, seen: stateOf(state.world, topic.steps[step]) };
}

function advance(state: State, topic: Topic): State {
  const next = state.step + 1;
  if (next < topic.steps.length) return at(state, topic, next);
  return topic.tour ? { ...initialState, world: state.world } : { ...state, status: "done", filled: null, jump: null };
}

/** Applies everything the page already answers: skips satisfied steps, goes back when the needed thing is gone, pauses
 *  when the owner left the screen. */
function settle(start: State, topics: Topics): State {
  let state = start;
  const topic = state.topicId ? topics[state.topicId] : undefined;
  if (!topic || state.status !== "running" || topic.tour) return state;
  const world = state.world;
  if (topic.missing && has(world, topic.missing.when)) return { ...state, status: "missing" };
  for (let guard = 0; guard <= topic.steps.length * 2 && state.status === "running"; guard++) {
    const jump = state.jump === null ? undefined : topic.steps[state.jump];
    if (jump && world.screen === jump.screen && has(world, jump.anchor)) { state = { ...at(state, topic, state.jump!), jump: null }; continue; }
    const step = topic.steps[state.step]!;
    // The typed value is lost with the screen, so it has to be typed again after coming back.
    if (step.screen && world.screen !== step.screen) return { ...state, status: "paused", filled: null };
    if (!has(world, step.anchor)) {
      // Back to the earliest step that opens what this one needs (the product was closed, the list reloaded).
      const earlier = topic.steps.findIndex((one, index) => index < state.step && one.kind === "see" && !has(world, one.appears));
      if (earlier >= 0) { state = at(state, topic, earlier); continue; }
    }
    if (step.kind === "see" && has(world, step.appears)) { state = advance(state, topic); continue; }
    if (step.kind === "fill" && state.filled?.step === state.step && state.filled.item === world.item && has(world, step.anchor)) { state = advance(state, topic); continue; }
    if (step.kind === "done") {
      const now = world.states[step.anchor] ?? "idle";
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
      return running && topic && step?.kind === "tap" && (step.on ?? step.anchor) === event.anchor ? settle(advance(state, topic), topics) : state;
    case "fill":
      if (!running || !topic || step?.kind !== "fill" || step.anchor !== event.anchor) return state;
      return settle({ ...state, value: event.value, filled: { step: state.step, item: state.world.item, value: event.value } }, topics);
    case "next":
      return running && topic && step?.kind === "read" ? advance(state, topic) : state;
    case "later":
      // The step stays where it is, unticked.
      return running && canWait(state, step) ? { ...state, status: "done", outcome: "later", filled: null, jump: null } : state;
    case "back":
      return running && topic?.tour && state.step > 0 ? at(state, topic, state.step - 1) : state;
    case "accept": {
      const offer = state.status === "missing" ? topic?.missing?.offer : undefined;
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
  const hidden = !has(world, step.anchor) && step.via;
  const loading = Boolean(step.opens && step.opens === world.screen && !has(world, step.appears));
  const now = step.kind === "done" ? world.states[step.anchor] ?? "idle" : null;
  const busy = now !== null && BUSY.has(now) ? step.busy : undefined;
  const failed = now === "failed" ? step.failed : undefined;
  return {
    topic, step,
    anchor: loading ? null : hidden ? hidden.anchor : step.anchor,
    say: failed ?? (busy ? busy.say : hidden ? hidden.say : step.say),
    note: failed ? undefined : busy ? busy.note : step.note && (state.value === null && step.noteNoValue ? step.noteNoValue : step.note),
    fine: busy || failed ? undefined : step.fine,
    short: busy ? busy.short : step.short,
    busy: Boolean(busy),
    failed: Boolean(failed),
    later: canWait(state, step),
  };
}
