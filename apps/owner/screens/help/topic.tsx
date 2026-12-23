// One topic, one step at a time (spec section 3, Topic). A common question shows its short answer instead.
import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { startLesson } from "../../help/launcher";
import type { DocStep, HelpDoc, Locale } from "../../help/types";
import { BackButton, Contact, ownDevice, Row, Shot } from "./parts";
import { DEVICE_NAMES, helpWords } from "./words";

export interface TopicProps {
  doc: HelpDoc;
  /** The question shown under the topic, when this person sees it. */
  related: HelpDoc | undefined;
  locale: Locale;
  base: string;
  onBack: () => void;
  headingRef: (node: HTMLHeadingElement | null) => void;
  /** Help on the cashier phone: it starts the lesson itself, and offers no way to the owner's things. */
  onShow?: (lessonId: string) => void;
}

export function HelpTopicPage({ doc, related, locale, base, onBack, headingRef, onShow }: TopicProps) {
  const words = helpWords[locale];
  const [at, setAt] = useState(0);
  const step = doc.steps[Math.min(at, doc.steps.length - 1)];
  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  // After Back or Next step the new step is read out, and focus is not lost when its button goes away.
  useEffect(() => { if (moved.current) title.current?.focus(); }, [at]);
  const go = (next: number) => { moved.current = true; setAt(next); };
  const video = doc.video && /^[\w-]{11}$/.test(doc.video) ? doc.video : null;
  return (
    <article className="mx-auto grid w-full max-w-xl gap-4" data-help-topic={doc.id}>
      <BackButton locale={locale} onClick={onBack} />
      <h1 ref={headingRef} tabIndex={-1} className="break-words text-2xl font-bold tracking-tight focus:outline-none">{doc.title[locale]}</h1>
      {video && <HelpVideo id={video} title={doc.title[locale]} label={words.video} />}
      {doc.answer && <div className="grid gap-3 text-base">{doc.answer.map((line) => <p key={line.en}>{line[locale]}</p>)}</div>}
      {step && <>
        {doc.steps.length > 1 && (
          <div className="grid gap-1.5">
            <div aria-hidden="true" className="flex gap-1.5">
              {doc.steps.map((one, index) => <span key={one.title.en} className={`h-1 w-9 min-w-0 shrink rounded-full ${index <= at ? "bg-primary" : "bg-muted-foreground/25"}`} />)}
            </div>
            <p className="text-sm text-muted-foreground">{words.stepOf.replace("{n}", String(at + 1)).replace("{total}", String(doc.steps.length))}</p>
          </div>
        )}
        <div className="grid gap-1">
          <h2 ref={title} tabIndex={-1} className="break-words text-xl font-semibold focus:outline-none">{step.title[locale].replace(/\.$/, "")}</h2>
          {step.line && <p className="text-base">{step.line[locale]}</p>}
        </div>
        <Shot picture={step.picture} locale={locale} frame="rounded-xl bg-muted p-2.5" />
        {doc.steps.length > 1 && (
          <div className="flex justify-between gap-3">
            {at > 0 ? <Button type="button" size="touch" variant="secondary" onClick={() => go(at - 1)}>{words.previous}</Button> : <span />}
            {at < doc.steps.length - 1 && <Button type="button" size="touch" variant="secondary" onClick={() => go(at + 1)}>{words.next}</Button>}
          </div>
        )}
        <StepNotes step={step} locale={locale} />
      </>}
      {related && <ul className="grid border-t"><Row to={`${base}/${related.id}`}>{related.title[locale]}</Row></ul>}
      <div className="mt-4 grid gap-1">
        {doc.lesson && (onShow || !doc.counter) && <Button type="button" size="touch" className="min-h-14 w-full text-base" onClick={() => (onShow ?? startLesson)(doc.lesson!)}>{words.show}</Button>}
        {doc.lesson && !onShow && doc.counter && <p className="text-sm text-muted-foreground">{words.onCounter}</p>}
        {!onShow && <Contact locale={locale} quiet />}
      </div>
    </article>
  );
}

function StepNotes({ step, locale }: { step: DocStep; locale: Locale }) {
  const words = helpWords[locale];
  const mine = ownDevice(navigator.userAgent, navigator.maxTouchPoints);
  const rows = step.platforms && [...step.platforms].sort((a, b) => Number(b.device === mine) - Number(a.device === mine));
  return (
    <>
      {rows && (
        <ul className="grid gap-2 text-sm" aria-label={words.devices}>
          {rows.map((row) => <li key={row.device} className="rounded-lg border p-3"><strong>{DEVICE_NAMES[row.device][locale]}: </strong>{row.how[locale]}</li>)}
        </ul>
      )}
      {Boolean(step.careful?.length || step.tips?.length) && (
        <div className="grid gap-1.5 border-t pt-3 text-sm">
          {Boolean(step.careful?.length) && <h3 className="text-base font-semibold">{words.wrong}</h3>}
          {step.careful?.map((line) => <p key={line.en}>{line[locale]}</p>)}
          {step.tips?.map((line) => <p key={line.en} className="text-muted-foreground"><strong>{words.tip}</strong>{line[locale]}</p>)}
        </div>
      )}
    </>
  );
}

// Nothing from YouTube loads until the tap (no thumbnail, no script), so Help stays light on 3G and private.
function HelpVideo({ id, title, label }: { id: string; title: string; label: string }) {
  const [playing, setPlaying] = useState(false);
  if (!playing) {
    return (
      <Button type="button" size="touch" variant="secondary" className="justify-self-start" onClick={() => setPlaying(true)}>
        <Play aria-hidden="true" />
        {label}
      </Button>
    );
  }
  return (
    <iframe className="aspect-video w-full rounded-lg border-0" title={title} allowFullScreen
      src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen" />
  );
}
