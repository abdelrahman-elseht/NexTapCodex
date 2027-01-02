// The on-screen side of lessons and page tours, in its own lazy chunk: runs the engine, draws the dimmed page, the
// bubble and the bar, moves focus and remembers a lesson left midway. It never presses, types or saves anything.
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import type { Access } from "../../destinations";
import { pathFor } from "../../ui";
import { mayFollow } from "../access";
import type { Locale, Topic } from "../types";
import { topics as all } from "../topics";
import { findAnchor, floorFor, focusControl, HELP_ROOT, readWorld, reveal, subPage, topDialog } from "./dom";
import { initialState, partsOf, reduce, view, type Event as EngineEvent, type State } from "./engine";
import { swallowTaps, useOwnerActions } from "./listen";
import { blockers, GAP, holeFor, place, type Area } from "./place";
import { tappedPart } from "./preview";
import { Bar, Bubble, ContinueCard, FullList, Sheet } from "./pieces";
import { readResume, saveResume, takeTour } from "./storage";
import { usePageWatch } from "./watch";
import { endingTitle, fill, hostWords, shownValue } from "./words";
import "./tour.css";

export interface HelpRequest {
  id: string;
  tour?: boolean;
  /** Pressed on the page's own help control: with fewer than two parts to light, its written steps open instead. */
  pressed?: boolean;
}
export interface HostProps {
  businessId: string;
  pageId: string;
  /** Route segment of the screen on view. */
  screen: string;
  locale: Locale;
  request: HelpRequest | null;
  onHandled: () => void;
  /** The cashier phone: its own lessons, and none of the owner's. */
  counter?: boolean;
  /** The new café setup: page tours opened by its "?" and nothing else. A lesson left midway stays as it is, and no press leads out of setup. */
  toursOnly?: boolean;
  /** Something more urgent has the screen (an order): nothing of Help is drawn, and the lesson waits where it is. */
  aside?: boolean;
  /** The same for a page tour only, which blocks every tap: something on the page waits for a press (an Undo, an order to
   *  start on). */
  tourAside?: boolean;
  /** The cashier phone: opens the example orders, and what Done on the last part of one does. */
  onExamples?: (() => void) | undefined;
  onExampleDone?: ((topicId: string) => void) | undefined;
  /** A team member's grants on this page: their lessons and tours only (../access.ts). Null or absent: all. */
  access?: Access;
}

const lessonsFor = (counter: boolean) => Object.fromEntries(Object.entries(all).filter(([, topic]) => Boolean(topic.counter) === counter));
const registries = { owner: lessonsFor(false), counter: lessonsFor(true) };

export default function HelpHost({ businessId, pageId, screen, locale, request, onHandled, counter = false, toursOnly = false, aside: pageAside = false, tourAside = false, onExamples, onExampleDone, access = null }: HostProps) {
  // A lesson that is not theirs is not there: an address, a lesson left midway or another lesson's offer cannot open it.
  const topics = useMemo(() => counter ? registries.counter
    : Object.fromEntries(Object.entries(registries.owner).filter(([, topic]) => mayFollow(topic, access))), [counter, access]);
  const step = (state: State, event: EngineEvent) => reduce(state, event, topics);
  const [state, dispatch] = useReducer(step, null, () => {
    const resume = toursOnly ? null : readResume(businessId, pageId);
    return resume ? step(initialState, { type: "restore", ...resume }) : initialState;
  });
  const words = hostWords[locale];
  const now = view(state, topics);
  const topic = now?.topic;
  const running = state.status === "running";
  const aside = pageAside || (tourAside && Boolean(topic?.tour));
  const item = useRef<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [size, setSize] = useState({ bubble: 0, bar: 0, width: 0 });
  const bubble = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  // Help's one element, moved inside the page's modal window while a step is in it: nothing outside it can be tapped.
  const [root] = useState(() => {
    const element = document.createElement("div");
    element.setAttribute(HELP_ROOT, "");
    return element;
  });
  const onKey = useRef<(event: KeyboardEvent) => void>(() => undefined);
  const { measure, element, frameOf, modal, remeasure } = usePageWatch({
    // On the cashier phone a hidden tour does not follow the page: the order that hid it also took the lit part away (an
    // empty list), and the tour comes back to that part.
    active: state.status !== "idle" && !(counter && aside && topic?.tour), screen, anchor: running ? now?.anchor ?? null : null, item,
    onWorld: (world) => dispatch({ type: "world", world }),
    onFrameTap: (target) => {
      const wanted = now && running && now.step.kind === "tap" ? now.step.on ?? now.step.anchor : null;
      if (wanted?.startsWith("page.") && tappedPart(target.ownerDocument, wanted, target)) dispatch({ type: "tap", anchor: wanted });
    },
    onFrameKey: (event) => onKey.current(event),
  });

  // Where the lesson was when the owner said "Not yet", so Done can put the focus back there.
  const leftAt = useRef<HTMLElement | null>(null);
  const later = () => { leftAt.current = element.current; dispatch({ type: "later" }); };
  const finish = () => {
    dispatch({ type: "finish" });
    leftAt.current?.focus({ preventScroll: true });
    leftAt.current = null;
  };
  const stop = () => {
    const back = element.current;
    dispatch({ type: "stop" });
    setExpanded(false);
    back?.focus({ preventScroll: true });
  };
  // Escape belongs to the page's own dialog or menu while one is open.
  const escape = (event: KeyboardEvent) => {
    // A page tour inside a window ends alone: the window stays open, with what is typed in it.
    if (running && topic?.tour && !aside && measure.dialog && !measure.aside) {
      event.preventDefault();
      event.stopPropagation();
      stop();
      return;
    }
    if (aside || state.status === "paused" || topDialog(document, window.innerWidth)) return;
    if (expanded) setExpanded(false);
    else if (state.status === "done") finish();
    else stop();
  };
  onKey.current = (event) => { if (event.key === "Escape" && !event.defaultPrevented) escape(event); };
  const finishField = useOwnerActions({ active: state.status !== "idle", item, dispatch, remeasure, onEscape: escape });

  // The cashier phone's hidden tour does not see the page change. Before the request below, which may open another one.
  useEffect(() => { if (counter && topic?.tour && now?.step.screen !== screen) dispatch({ type: "stop" }); }, [screen]);

  const navigate = useNavigate();
  /** A page's written steps: its jobs in Help, or Help home for a page without any. */
  const openSteps = (of?: Topic) => navigate(counter ? "/owner/help" : `${pathFor(businessId, pageId, "help")}${of?.help ? `?screen=${of.help}` : ""}`);
  /** Leaves the tour for another page, where a quick second tap must press nothing. */
  const leaveFor = (open: () => void) => { swallowTaps(); stop(); open(); };
  const sent = useRef<{ request: HelpRequest; from: string } | null>(null);
  useEffect(() => {
    if (!request) return;
    const asked = request.id || `tour-${screen}`;
    const inside = request.tour ? all[asked]?.within : undefined;
    // A page inside a route has no address of its own: asked for while it is closed, its route's tour runs.
    const id = inside && asked !== `tour-${subPage(document, window.innerWidth)}` ? `tour-${inside}` : asked;
    // A tour of another screen goes there first; if the app lands somewhere else, the request is dropped.
    const wanted = request.tour ? topics[id]?.within ?? topics[id]?.steps[0]?.screen : undefined;
    // The cashier phone: a tour only starts where and when it was asked for, never later by surprise.
    if (counter && request.tour && (pageAside || tourAside || (wanted ?? screen) !== screen)) { onHandled(); return; }
    if (wanted && wanted !== screen) {
      if (sent.current?.request !== request) { sent.current = { request, from: screen }; navigate(pathFor(businessId, pageId, wanted)); }
      else if (sent.current.from !== screen) onHandled();
      return;
    }
    if (request.pressed) {
      const parts = topics[id] ? partsOf(topics[id], readWorld(document, screen, null, window.innerWidth)).length : 0;
      // One part is still shown on a page that has no written steps.
      if (parts < 2 && (!parts || all[id]?.help)) { onHandled(); if (!toursOnly) openSteps(all[id]); return; }
    }
    dispatch({ type: "open", topicId: id });
    if (request.tour) {
      dispatch({ type: "start" });
      if (topics[id] && !counter && !inside) takeTour(screen);
    }
    onHandled();
  }, [request, screen]);

  useEffect(() => {
    if (toursOnly || state.status === "ready" || topic?.tour) return;
    const gone = state.status === "idle" || state.status === "done" || (state.seen === "saving" && topic?.steps[state.step]?.leaves);
    saveResume(businessId, pageId, gone || !state.topicId ? null : { topicId: state.topicId, step: state.step, checkpoint: state.checkpoint });
  }, [state.status, state.topicId, state.step, state.checkpoint, state.seen]);

  // The phone's keyboard can close without leaving the field (Android's back key).
  const hadKeyboard = useRef(false);
  useEffect(() => {
    if (hadKeyboard.current && !measure.keyboard) finishField();
    hadKeyboard.current = measure.keyboard;
  }, [measure.keyboard]);

  // Before anything is measured or focused: Help inside the modal window, or back on the page. The window then keeps
  // room under it for the lesson bar.
  // Under a screen lit whole, room is kept for the bubble too (not over the keyboard, which leaves too little).
  const roomy = Boolean(now?.step.room) && !measure.keyboard;
  const under = roomy && size.bubble ? size.bar + size.bubble + 2 * GAP : size.bar;
  const inside = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const dialog = modal.current;
    const home = dialog?.isConnected && !aside && ((running && !measure.aside) || state.status === "done" || state.status === "missing") ? dialog : null;
    if (inside.current && inside.current !== home) {
      inside.current.removeAttribute("data-help-inside");
      inside.current.style.removeProperty("--nx-help-bar");
    }
    inside.current = home;
    if (root.parentNode !== (home ?? document.body)) (home ?? document.body).appendChild(root);
    if (home) {
      home.setAttribute("data-help-inside", "");
      home.style.setProperty("--nx-help-bar", `${under}px`);
    }
  });
  useEffect(() => () => {
    inside.current?.removeAttribute("data-help-inside");
    root.remove();
  }, []);
  // The Pages screen fills the whole screen, so while the lesson bar is up it has to end above it (tour.css).
  useLayoutEffect(() => {
    const page = document.documentElement;
    if (running && size.bar && !aside) {
      page.setAttribute("data-help-bar", "");
      page.style.setProperty("--nx-help-bar", `${under}px`);
    } else page.removeAttribute("data-help-bar");
  });
  useEffect(() => () => { document.documentElement.removeAttribute("data-help-bar"); }, []);

  useLayoutEffect(() => {
    const next = { bubble: bubble.current?.offsetHeight ?? 0, bar: bar.current?.offsetHeight ?? 0, width: bubble.current?.offsetWidth ?? 0 };
    if (next.bubble !== size.bubble || next.bar !== size.bar || next.width !== size.width) setSize(next);
  });

  const target = running && !aside && !measure.aside ? measure.target : null;
  const failed = Boolean(now?.failed);
  // After a failure the app's own error is under the control, so the bubble goes above it. A wrong box is lit with its
  // error line, so the bubble goes under it as usual.
  const above = failed && !now?.wrong;
  const lift = Math.max(measure.height - measure.viewBottom, 0);
  // The cashier phone's header scrolls away with the page, so it can be above the screen.
  const headerHeight = measure.within === "page" ? Math.max(document.querySelector("header")?.getBoundingClientRect().bottom ?? 0, 0) : 0;
  const end = measure.viewBottom - size.bar;
  const behindBars = topic?.tour && !counter && measure.within === "page" && element.current;
  // the label of an example order stays in sight, above the dimmed page
  const label = measure.within === "page" ? Math.max(document.querySelector("[data-help-top]")?.getBoundingClientRect().bottom ?? 0, 0) : 0;
  const area: Area = { top: Math.max(measure.viewTop + headerHeight, label), ceiling: label || undefined, bottom: behindBars ? floorFor(behindBars, end) : end, width: measure.width };
  // Beside a bar of buttons the bubble clears the whole bar, without an arrow: it would point at the button in between.
  const keep = target ? measure.keep : undefined;
  const beside = target && size.bubble ? place(keep ?? target, { width: size.width, height: size.bubble }, area, above) : null;
  const spot = beside && (keep || roomy) ? { ...beside, arrow: null } : beside;
  // Waiting for Next with nothing left to light (a button that became a spinner): the bubble stays, above the bar.
  const loose = running && !measure.aside && !target && now?.next
    ? { top: area.bottom - size.bubble - GAP, left: Math.max((area.width - size.width) / 2, 0), arrow: null, arrowLeft: 0, offScreen: false } : null;

  const bringIntoView = () => { if (element.current) reveal(element.current, frameOf.current, size.bubble, area, above); };
  // Once for each new control (and after a failure, or when the keyboard opens or closes), so the owner's own scrolling
  // is left alone.
  const broughtFor = useRef<{ control: Element | null; keyboard: boolean; failed: boolean }>({ control: null, keyboard: false, failed: false });
  useEffect(() => {
    if (!target || !size.bubble || !size.bar || expanded) return;
    const seen = broughtFor.current;
    if (seen.control === element.current && seen.keyboard === measure.keyboard && seen.failed === failed) return;
    broughtFor.current = { control: element.current, keyboard: measure.keyboard, failed };
    bringIntoView();
  }, [target, size.bubble, size.bar, measure.keyboard, failed]);

  // Inside a window the app's own message can sit out of sight in its list, which the lesson keeps from being scrolled.
  useEffect(() => { if (failed && !now?.wrong) modal.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: "center" }); }, [failed]);

  const itemName = () => findAnchor(document, "catalog.product.open", item.current, window.innerWidth)?.firstElementChild?.textContent ?? "";
  const value = state.value === null ? "" : shownValue(state.value);
  // While it runs or after it failed, the step's own words say so, not the warning.
  const risk = now && !now.busy && !now.failed ? now.step.risky : undefined;
  const text = now && {
    say: fill(risk ? risk.title[locale] : now.say[locale], { value, item: risk ? itemName() : "" }),
    note: now.note ? fill(now.note[locale], { value }) : undefined,
    unseen: now.unseen,
    fine: now.fine?.[locale],
    failed,
    risk: risk ? { lose: risk.lose[locale], keep: risk.keep[locale] } : undefined,
  };

  // Focus goes to the new instruction, unless the owner is typing; the live region says it. Again once the bubble is
  // placed (a hidden one cannot take focus) and after the page's menu closed and took focus back.
  const spoken = running && target && !expanded && !aside && text ? [text.say, text.note].filter(Boolean).join(" ") : "";
  useEffect(() => {
    if (!spoken || !bubble.current) return;
    const held = document.activeElement?.tagName;
    if (held !== "INPUT" && held !== "TEXTAREA") bubble.current.focus({ preventScroll: true });
  }, [spoken, Boolean(spot), measure.dialog, measure.modal]);
  useEffect(() => {
    if (state.status === "ready" || state.status === "done" || state.status === "missing") {
      document.querySelector<HTMLElement>(`[${HELP_ROOT}] [data-help-primary]`)?.focus({ preventScroll: true });
    }
  }, [state.status, aside]);

  // A tour counts and lists only the parts on the screen; until one is there, nothing is drawn.
  const shown = topic?.tour && now ? { ...topic, steps: now.parts.map((index) => topic.steps[index]!) } : topic;
  const current = topic?.tour && now ? now.parts.indexOf(state.step) : state.step;
  if (aside || state.status === "idle" || !topic || !shown || !now || !text || current < 0) return null;
  const hole = target ? holeFor(target, area) : null;
  const total = shown.steps.length;
  const bubbleOf = (at: typeof spot) => <Bubble key={`${state.step}-${now.anchor}`} text={text} place={at} bubbleRef={bubble} locale={locale}
    onGoTo={() => { bringIntoView(); if (element.current) focusControl(element.current, frameOf.current); }}
    onNext={now.next ? () => dispatch({ type: "next" }) : undefined}
    onLater={now.later ? later : undefined}
    tour={topic.tour ? { first: current === 0, last: current === total - 1, onBack: () => dispatch({ type: "back" }), onNext: () => topic.example && current === total - 1 ? leaveFor(() => onExampleDone?.(topic.id)) : dispatch({ type: "next" }),
      onExamples: topic.examples && onExamples && current === total - 1 ? () => leaveFor(onExamples) : undefined,
      onSteps: (counter ? !topic.example : topic.help) && (current === 0 || current === total - 1) ? () => leaveFor(() => openSteps(topic)) : undefined } : undefined} />;
  const { lack } = state;
  const offered = lack?.offer ? topics[lack.offer] : undefined;
  const further = offered ? () => dispatch({ type: "accept" })
    : lack?.doc ? () => { stop(); navigate(`${counter ? "/owner/help" : pathFor(businessId, pageId, "help")}/${lack.doc}`); } : undefined;

  return createPortal(
    // aria-live="off": the page's modal sheets hide everything else from screen readers, except live regions.
    <div className="nx-help" data-help-root aria-live="off" data-aside={measure.aside || undefined}>
      <p className="nx-help-live" aria-live="polite">{spoken}</p>
      {target && hole && <>
        <div className="nx-help-ring" style={hole} data-light={failed || undefined} aria-hidden="true" />
        {/* After a failure nothing is blocked: the owner may have to fix a field that is not the lit one. */}
        {!failed && blockers(measure.width, measure.height, topic.tour ? null : hole).map((box, index) => <div key={index} className="nx-help-block" style={box} aria-hidden="true"
          onPointerDown={(event) => event.preventDefault()} onClick={finishField} />)}
        {!expanded && bubbleOf(spot)}
      </>}
      {loose && !expanded && bubbleOf(loose)}
      {running && (expanded
        ? <FullList topic={shown} current={current} locale={locale} barRef={bar} onCollapse={() => setExpanded(false)} onClose={stop} />
        : <Bar topic={shown} current={current} short={now.short[locale]} locale={locale} thin={measure.keyboard} lift={lift} barRef={bar} onExpand={() => setExpanded(true)} onClose={stop} />)}
      {state.status === "ready" && <Sheet title={topic.title[locale]} steps={topic.steps} current={-1} locale={locale}
        primary={{ label: words.start, onClick: () => dispatch({ type: "start" }) }} secondary={{ label: words.notNow, onClick: stop }} />}
      {state.status === "done" && <Sheet icon={state.outcome === "later" || state.outcome === "other" ? "unseen" : "seen"} title={endingTitle(topic, state.outcome, state.value, locale)}
        steps={topic.steps} {...(state.outcome === "later" || state.outcome === "other"
          ? { current: state.step, unticked: true, line: state.outcome === "later" ? now.step.later?.[locale] : undefined } : { current: total })}
        locale={locale} primary={{ label: words.done, onClick: finish }} />}
      {state.status === "missing" && lack && (!measure.aside || measure.modal) && <Sheet title={lack.title[locale]} body={lack.body[locale]} locale={locale}
        primary={further ? { label: lack.action![locale], onClick: further } : { label: words.done, onClick: stop }}
        secondary={further ? { label: words.notNow, onClick: stop } : undefined} />}
      {state.status === "paused" && !measure.aside && <ContinueCard topic={topic} current={state.step} locale={locale}
        onContinue={() => dispatch({ type: "continue" })} onStop={stop} />}
    </div>,
    root,
  );
}
