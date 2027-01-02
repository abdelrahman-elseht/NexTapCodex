// Owns the frame every "Page style and words" screen is drawn in: Back and the title, the scrolling middle, what sits at
// the bottom, and the one-line row the screens list things in. Excludes what each screen holds.
import { useEffect, useRef, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import type { EditorContext } from "../editors/photo-picker";
import { pick, type Locale } from "../copy";
import type { ProfileModel } from "../profile-model";
import type { Saved } from "./use-saved-change";

export type BarOptions = { onUndo?: (() => void) | undefined; extra?: ReactNode; problemOnly?: boolean };

/** What every screen here is given. */
export type LookProps = {
  ctx: EditorContext;
  model: ProfileModel;
  saved: Saved;
  onBack: () => void;
  /** Something waits to be published, so the bar has the main button. */
  publishShown: boolean;
  /** The last save failed or clashed. */
  troubled: boolean;
  bar: (options: BarOptions) => ReactNode;
};

export function LookFrame({ locale, title, testId, onBack, children, footer, stillId = "", help, tour }: {
  locale: Locale; title: ReactNode; testId: string; onBack: () => void; children: ReactNode; footer: ReactNode;
  /** Lesson marker of the whole screen, for the screens a lesson fills in. */
  help?: "look.words" | "look.messages";
  /** Its "?" (TourButton in ui.tsx). */
  tour?: ReactNode;
  /** Changes when the screen shows something else: the title is read out and the middle starts at its top. */
  stillId?: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [stillId]);
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid={testId} data-help={help}>
      <header className="flex shrink-0 items-center gap-1 px-3 pt-2">
        <Button type="button" variant="ghost" size="touch-icon" data-help="part.back" aria-label={pick(locale, "Back", "رجوع")} onClick={onBack}>
          <ChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
        <h1 ref={heading} tabIndex={-1} className="min-w-0 flex-1 text-lg font-semibold tracking-tight outline-none">{title}</h1>
        {tour}
      </header>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid w-full max-w-[430px] grid-cols-1 content-start gap-3 px-4 py-3">{children}</div>
      </div>
      {footer}
    </div>
  );
}

/** The bottom of a screen: its one main button, or the Publish bar with that button above it while something waits. */
export function Footer({ props, label, onPress, help }: { props: Pick<LookProps, "publishShown" | "troubled" | "bar" | "saved">; label: string; onPress: () => void; help?: string }) {
  const { publishShown, bar, saved } = props;
  const main = (quiet: boolean) => (
    <Button type="button" size="touch-lg" variant={quiet ? "secondary" : "default"} className="w-full text-base font-semibold" data-help={help} onClick={onPress}>{label}</Button>
  );
  return (
    <>
      {!publishShown && <div className="shrink-0 px-4 py-3"><div className="mx-auto w-full max-w-[430px]">{main(false)}</div></div>}
      {bar({ onUndo: saved.undo, ...(publishShown ? { extra: main(true) } : {}) })}
    </>
  );
}

/** The bottom of an open box: Done, and why the last save did not happen. */
export function DoneFooter({ props, onDone, disabled = false, label }: { props: Pick<LookProps, "troubled" | "bar">; onDone: () => void; disabled?: boolean; label: string }) {
  return (
    <div className="shrink-0 border-t bg-background px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      <div className="mx-auto grid w-full max-w-[430px] gap-2">
        {props.troubled && props.bar({ problemOnly: true })}
        <Button type="button" size="touch-lg" className="w-full text-base font-semibold" data-help="editor.done" disabled={disabled} onClick={onDone}>{label}</Button>
      </div>
    </div>
  );
}

/** One row: what it is, what it holds now, and the arrow. */
export function ChoiceRow({ title, value, onPress, help, mark, valueDir }: {
  title: ReactNode; value?: ReactNode; onPress: () => void; help?: string; mark?: ReactNode; valueDir?: "auto";
}) {
  return (
    <li className="grid grid-cols-1">
      <button type="button" data-help={help} onClick={onPress} className="flex min-h-16 w-full items-center gap-3 py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted">
        <span className="grid min-w-0 flex-1">
          <span className="font-semibold">{title}</span>
          {value && <span dir={valueDir} className="truncate text-start text-sm text-muted-foreground rtl:text-right">{value}</span>}
        </span>
        {mark}
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:-scale-x-100" />
      </button>
    </li>
  );
}

export const RowList = ({ children, help }: { children: ReactNode; help?: string }) => <ul data-help={help} className="grid grid-cols-1 divide-y border-t">{children}</ul>;
