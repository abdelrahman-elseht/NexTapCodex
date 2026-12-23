// What Help draws: the bubble, the lesson bar with its ticks, the full step list, the bottom sheets and the Continue card.
import type { Ref } from "react";
import { Check, ChevronDown, ChevronUp, Eye, EyeOff, X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import type { Locale, Step, Topic } from "../types";
import type { Placement } from "./place";
import { fill, hostWords } from "./words";

/** One circle per step: ticked, the current one, or still to come. */
export function Ticks({ total, current, locale }: { total: number; current: number; locale: Locale }) {
  return <ol className="nx-help-ticks" role="img" aria-label={fill(hostWords[locale].stepOf, { n: Math.min(current + 1, total), total })}>
    {Array.from({ length: total }, (_, index) => {
      const state = index < current ? "past" : index === current ? "now" : "next";
      return <li key={index} data-state={state} aria-hidden="true">{state === "past" ? <Check /> : index + 1}</li>;
    })}
  </ol>;
}

/** The step names, with ticks. `current` = steps.length ticks them all. */
export function StepList({ steps, current, locale }: { steps: readonly Step[]; current: number; locale: Locale }) {
  return <ol className="nx-help-steps">
    {steps.map((step, index) => {
      const state = index < current ? "past" : index === current ? "now" : "next";
      return <li key={index} data-state={state} aria-current={state === "now" ? "step" : undefined}>
        <span aria-hidden="true">{state === "past" ? <Check /> : index + 1}</span>{step.title[locale]}
      </li>;
    })}
  </ol>;
}

export interface BubbleText { say: string; note?: string | undefined; fine?: string | undefined; failed?: boolean; risk?: { lose: string; keep: string } | undefined }

export function Bubble({ text, place, bubbleRef, locale, onGoTo, tour }: {
  text: BubbleText; place: Placement | null; bubbleRef?: Ref<HTMLDivElement>; locale: Locale; onGoTo: () => void;
  /** A page tour's Back and Next (Done on the last part). */
  tour?: { first: boolean; last: boolean; onBack: () => void; onNext: () => void } | undefined;
}) {
  return <div ref={bubbleRef} className="nx-help-bubble" tabIndex={-1} role="group" aria-label={text.say}
    data-arrow={place?.arrow ?? undefined}
    style={place ? { top: place.top, left: place.left } : { visibility: "hidden", top: 0, left: 0 }}
    onClick={place?.offScreen ? onGoTo : undefined}>
    {place?.arrow && <span className="nx-help-arrow" style={{ left: place.arrowLeft }} aria-hidden="true" />}
    <p className="nx-help-say" data-failed={text.failed || undefined}>{text.say}</p>
    {text.risk && <p className="nx-help-note">{text.risk.lose}</p>}
    {text.note && <p className="nx-help-note">{text.risk ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}{text.note}</p>}
    {text.risk && <p className="nx-help-keep">{text.risk.keep}</p>}
    {text.fine && <p className="nx-help-fine">{text.fine}</p>}
    <button type="button" className="nx-help-goto" onClick={onGoTo}>{hostWords[locale].goTo}</button>
    {tour && <div className="nx-help-row">
      <Button type="button" variant="ghost" size="touch" disabled={tour.first} onClick={tour.onBack}>{hostWords[locale].back}</Button>
      <Button type="button" size="touch" onClick={tour.onNext}>{tour.last ? hostWords[locale].done : hostWords[locale].next}</Button>
    </div>}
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

/** Start, done and "nothing to work on". The page is not dimmed behind it. */
export function Sheet({ title, icon, body, steps, current = 0, primary, secondary, locale }: {
  title: string; icon?: boolean; body?: string; steps?: readonly Step[]; current?: number; locale: Locale;
  primary?: { label: string; onClick: () => void } | undefined; secondary?: { label: string; onClick: () => void } | undefined;
}) {
  return <div className="nx-help-sheet" role="dialog" aria-labelledby="nx-help-title">
    <h2 id="nx-help-title">{icon && <Eye aria-hidden="true" />}{title}</h2>
    {body && <p className="nx-help-note">{body}</p>}
    {steps && <StepList steps={steps} current={current} locale={locale} />}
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
