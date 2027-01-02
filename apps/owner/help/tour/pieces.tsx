// What Help draws: the bubble, the lesson bar with its ticks, the full step list, the bottom sheets and the Continue card.
import { useLayoutEffect, useRef, useState, type Ref } from "react";
import { Check, ChevronDown, ChevronUp, Eye, EyeOff, Info, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import type { Locale, Step, Topic } from "../types";
import type { Placement } from "./place";
import { fill, hostWords } from "./words";

/** Whether all the circles fit on the bar's one line, beside the step's name and the two buttons. */
function circlesFit(bar: Element, list: Element, total: number): boolean {
  const circle = list.querySelector<HTMLElement>('li[data-state="now"]');
  // The space between circles, read from one that looks the same with all circles shown or not.
  const second = list.querySelector('li:nth-child(n+2):not([data-state="now"], .nx-help-count)');
  if (!circle?.offsetWidth || !second) return true;
  const px = (value: string) => parseFloat(value) || 0;
  const style = getComputedStyle(bar);
  const buttons = Array.from(bar.querySelectorAll<HTMLElement>(":scope > button"));
  // The name keeps at least what tour.css gives it (4.5rem).
  const name = 4.5 * px(getComputedStyle(document.documentElement).fontSize);
  const circles = total * circle.offsetWidth + (total - 1) * px(getComputedStyle(second).marginInlineStart);
  const rest = buttons.reduce((sum, button) => sum + button.offsetWidth, 0) + name + (buttons.length + 1) * px(style.columnGap);
  return circles + rest <= bar.clientWidth - px(style.paddingLeft) - px(style.paddingRight);
}

/** One circle per step: ticked, the current one, or still to come. On the bar, when they do not fit on one line (many
 *  steps, a narrow phone, large text): the current circle and "3 of 8". */
export function Ticks({ total, current, locale }: { total: number; current: number; locale: Locale }) {
  const list = useRef<HTMLOListElement>(null);
  const [short, setShort] = useState(false);
  useLayoutEffect(() => {
    const bar = list.current?.parentElement;
    if (!bar?.classList.contains("nx-help-bar")) return;
    const check = () => setShort(!circlesFit(bar, list.current!, total));
    check();
    if (typeof ResizeObserver === "undefined") return;
    const sizes = new ResizeObserver(check);
    sizes.observe(bar);
    return () => sizes.disconnect();
  });
  const n = Math.min(current + 1, total);
  return <ol ref={list} className="nx-help-ticks" data-short={short || undefined} role="img" aria-label={fill(hostWords[locale].stepOf, { n, total })}>
    {Array.from({ length: total }, (_, index) => {
      const state = index < current ? "past" : index === current ? "now" : "next";
      return <li key={index} data-state={state} aria-hidden="true">{state === "past" ? <Check /> : index + 1}</li>;
    })}
    {short && <li className="nx-help-count" aria-hidden="true">{fill(hostWords[locale].count, { n, total })}</li>}
  </ol>;
}

/** The step names, with ticks. `current` = steps.length ticks them all; `unticked` leaves the current one plain. */
export function StepList({ steps, current, unticked, locale }: { steps: readonly Step[]; current: number; unticked?: boolean | undefined; locale: Locale }) {
  return <ol className="nx-help-steps">
    {steps.map((step, index) => {
      const state = index < current ? "past" : index === current && !unticked ? "now" : "next";
      return <li key={index} data-state={state} aria-current={state === "now" ? "step" : undefined}>
        <span aria-hidden="true">{state === "past" ? <Check /> : index + 1}</span>{step.title[locale]}
      </li>;
    })}
  </ol>;
}

export interface BubbleText { say: string; note?: string | undefined; fine?: string | undefined; unseen?: boolean; failed?: boolean; risk?: { lose: string; keep: string } | undefined }

export function Bubble({ text, place, bubbleRef, locale, onGoTo, onNext, onLater, tour }: {
  text: BubbleText; place: Placement | null; bubbleRef?: Ref<HTMLDivElement>; locale: Locale; onGoTo: () => void;
  /** After a tap whose result cannot be seen. */
  onNext?: (() => void) | undefined;
  /** "Not yet" on a publish step. */
  onLater?: (() => void) | undefined;
  /** A page tour's Back and Next (Done on the last part). */
  tour?: { first: boolean; last: boolean; onBack: () => void; onNext: () => void; /** "Read the steps instead", on a page that has them. */ onSteps?: (() => void) | undefined; /** "See example orders", on the cashier's Orders. */ onExamples?: (() => void) | undefined } | undefined;
}) {
  return <div ref={bubbleRef} className="nx-help-bubble" tabIndex={-1} role="group" aria-label={text.say}
    data-arrow={place?.arrow ?? undefined}
    style={place ? { top: place.top, left: place.left } : { visibility: "hidden", top: 0, left: 0 }}
    onClick={place?.offScreen ? onGoTo : undefined}>
    {place?.arrow && <span className="nx-help-arrow" style={{ left: place.arrowLeft }} aria-hidden="true" />}
    <div className="nx-help-words">
      <p className="nx-help-say" data-failed={text.failed || undefined}>{text.say}</p>
      {text.risk && <p className="nx-help-note">{text.risk.lose}</p>}
      {text.note && <p className="nx-help-note">{text.risk ? <Eye aria-hidden="true" /> : text.unseen ? <EyeOff aria-hidden="true" /> : <Info aria-hidden="true" />}{text.note}</p>}
      {text.risk && <p className="nx-help-keep">{text.risk.keep}</p>}
      {text.fine && <p className="nx-help-fine">{text.fine}</p>}
    </div>
    <button type="button" className="nx-help-goto" onClick={onGoTo}>{hostWords[locale].goTo}</button>
    {onNext && <Button type="button" size="touch" className="nx-help-wide" onClick={onNext}>{hostWords[locale].next}</Button>}
    {onLater && <Button type="button" variant="outline" size="touch" className="nx-help-wide nx-help-later" onClick={onLater}>{hostWords[locale].later}</Button>}
    {tour && <div className="nx-help-row">
      <Button type="button" variant="ghost" size="touch" disabled={tour.first} onClick={tour.onBack}>{hostWords[locale].back}</Button>
      <Button type="button" size="touch" onClick={tour.onNext}>{tour.last ? hostWords[locale].done : hostWords[locale].next}</Button>
    </div>}
    {tour?.onExamples && <Button type="button" variant="outline" size="touch" className="nx-help-wide" data-testid="see-examples" onClick={tour.onExamples}>{hostWords[locale].examples}</Button>}
    {tour?.onSteps && <Button type="button" variant="ghost" size="touch" className="nx-help-wide nx-help-instead" onClick={tour.onSteps}>{hostWords[locale].steps}</Button>}
  </div>;
}

export function Bar({ topic, current, short, locale, thin, lift = 0, barRef, onExpand, onClose }: {
  topic: Topic; current: number; short: string; locale: Locale; thin: boolean;
  /** Height of the phone's keyboard, so the bar sits on top of it. */
  lift?: number; barRef?: Ref<HTMLDivElement>; onExpand: () => void; onClose: () => void;
}) {
  const words = hostWords[locale];
  return <div ref={barRef} className="nx-help-bar" style={lift ? { bottom: lift } : undefined} data-thin={thin || undefined} role="region" aria-label={topic.title[locale]}>
    <Ticks total={topic.steps.length} current={current} locale={locale} />
    <span className="nx-help-short">{short}</span>
    <Button type="button" variant="ghost" size="touch-icon" aria-label={words.showAll} aria-expanded={false} onClick={onExpand}><ChevronUp aria-hidden="true" /></Button>
    <Button type="button" variant="ghost" size="touch-icon" aria-label={topic.tour ? words.closeTour : words.close} onClick={onClose}><X aria-hidden="true" /></Button>
  </div>;
}

export function FullList({ topic, current, locale, barRef, onCollapse, onClose }: {
  topic: Topic; current: number; locale: Locale; barRef?: Ref<HTMLDivElement>; onCollapse: () => void; onClose: () => void;
}) {
  const words = hostWords[locale];
  return <div ref={barRef} className="nx-help-sheet" role="region" aria-label={topic.title[locale]}>
    <div className="nx-help-head">
      <h2>{topic.title[locale]}</h2>
      <Button type="button" variant="ghost" size="touch-icon" aria-label={words.hideAll} aria-expanded={true} onClick={onCollapse}><ChevronDown aria-hidden="true" /></Button>
      <Button type="button" variant="ghost" size="touch-icon" aria-label={topic.tour ? words.closeTour : words.close} onClick={onClose}><X aria-hidden="true" /></Button>
    </div>
    <StepList steps={topic.steps} current={current} locale={locale} />
  </div>;
}

/** Start, done and "nothing to work on". The page is not dimmed behind it. The words and steps scroll; the buttons stay
 *  in view with any text size. */
export function Sheet({ title, icon, unticked, body, steps, current = 0, line, primary, secondary, locale }: {
  title: string; icon?: "seen" | "unseen"; body?: string; steps?: readonly Step[]; current?: number; unticked?: boolean; line?: string | undefined; locale: Locale;
  primary?: { label: string; onClick: () => void } | undefined; secondary?: { label: string; onClick: () => void } | undefined;
}) {
  return <div className="nx-help-sheet" role="dialog" aria-labelledby="nx-help-title">
    <h2 id="nx-help-title">{icon === "seen" && <Eye aria-hidden="true" />}{icon === "unseen" && <EyeOff aria-hidden="true" />}{title}</h2>
    <div className="nx-help-scroll">
      {body && <p className="nx-help-note">{body}</p>}
      {steps && <StepList steps={steps} current={current} unticked={unticked} locale={locale} />}
      {line && <p className="nx-help-fine">{line}</p>}
    </div>
    {primary && <Button type="button" size="touch-lg" className="nx-help-wide" data-help-primary onClick={primary.onClick}>{primary.label}</Button>}
    {secondary && <Button type="button" variant="ghost" size="touch" className="nx-help-wide" onClick={secondary.onClick}>{secondary.label}</Button>}
  </div>;
}

export function ContinueCard({ topic, current, locale, onContinue, onStop }: {
  topic: Topic; current: number; locale: Locale; onContinue: () => void; onStop: () => void;
}) {
  const words = hostWords[locale];
  const title = fill(words.resumeTitle, { title: topic.title[locale] });
  return <div className="nx-help-sheet" role="region" aria-label={title}>
    <Ticks total={topic.steps.length} current={current} locale={locale} />
    <p className="nx-help-say">{title}</p>
    <div className="nx-help-row">
      <Button type="button" size="touch" className="nx-help-grow" onClick={onContinue}>{words.resume}</Button>
      <Button type="button" variant="ghost" size="touch" onClick={onStop}>{words.stop}</Button>
    </div>
  </div>;
}
