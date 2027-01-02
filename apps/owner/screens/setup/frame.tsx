// Owns the new setup's frame on screen: the header (back, "Your page · 3 of 9", the language, the bars), the open screen,
// the bottom bar (the one button, a second grey one on checkpoints, the quiet "skip" or "do it later") and the list of
// all steps, which is also the way out. Excludes each screen (screens/), the walking rules (flow.ts) and the saving (use-setup.ts).
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { LoadingState } from "@/apps/shared/data-state";
import { ErrorBoundary } from "@/apps/shared/screen-error";
import { cn } from "@/apps/shared/utils";
import { HelpLauncher } from "../../help/launcher";
import { TourButton } from "../../ui";
import type { Locale } from "../onboarding/types";
import { setupCopy, type SetupCopy } from "./copy";
import { headerCount, isCheckpoint, partOf, partScreens, partsFor, reachable, type SetupPart, type SetupScreen } from "./flow";
import { ReadingProvider } from "./reading";
import { ReadingNotice } from "./reading-notice";
import { screens } from "./screens";
import { SetupContext, StepFrameContext, StepsContext, type StepFrame } from "./step";
import type { SetupState } from "./use-setup";

/** What of a screen's frame changes how the frame looks: the presses themselves are read when they happen. */
const looks = (frame: StepFrame | null) => frame
  ? JSON.stringify([frame.primary, frame.disabled, frame.busy, frame.hint, frame.quietHint, frame.secondary?.label, frame.skip, frame.title, Boolean(frame.onBack), frame.bare, frame.noBack])
  : "";

export function SetupFrame({ setup, onLocale, onLeave }: { setup: SetupState; onLocale: (value: Locale) => void; onLeave: () => void }) {
  const { locale, position, plan } = setup;
  const t = setupCopy(locale);
  const [store] = useState(() => ({ frame: null as StepFrame | null, shown: "" }));
  const [, redraw] = useState(0);
  const register = useCallback((next: StepFrame | null) => {
    store.frame = next;
    const shown = looks(next);
    if (shown !== store.shown) { store.shown = shown; redraw((value) => value + 1); }
  }, [store]);
  const [listed, setListed] = useState(false);
  // Nothing typed is lost: the box in use saves as it is left, then the screen writes what it still holds.
  const keep = useCallback(() => { (document.activeElement as HTMLElement | null)?.blur(); store.frame?.keep?.(); }, [store]);
  // Capture, so this runs before the listeners that send what is waiting (use-setup.ts).
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === "hidden") keep(); };
    document.addEventListener("visibilitychange", hidden, true);
    window.addEventListener("pagehide", keep, true);
    // the phone's own back, once something in the app links here: the page is not hidden then
    window.addEventListener("popstate", keep, true);
    return () => { document.removeEventListener("visibilitychange", hidden, true); window.removeEventListener("pagehide", keep, true); window.removeEventListener("popstate", keep, true); };
  }, [keep]);
  const openSteps = useCallback(() => { keep(); setListed(true); }, [keep]);
  const leaving = useRef(onLeave);
  leaving.current = onLeave;
  const steps = useMemo(() => ({ openSteps, leave: () => leaving.current() }), [openSteps]);
  const [working, setWorking] = useState(false);

  const frame = store.frame;
  const Screen = screens[position.at];
  const count = headerCount(position.at, plan);
  const partName = t.parts[count.part];
  const line = frame?.title ?? (position.at === "send" ? t.newCafe : isCheckpoint(position.at) ? t.partOf(partName, count.partNumber, count.parts) : t.stepOf(partName, count.index, count.total));
  const back = frame?.noBack ? undefined : frame?.onBack ?? (position.at === "send" ? undefined : setup.back);
  const skipLabel = frame?.skip === undefined ? (count.part === "orders" ? t.later : t.skip) : frame.skip;

  async function primary() {
    if (working) return;
    const from = position.at;
    setWorking(true);
    try {
      if ((await store.frame?.onPrimary?.()) !== false) setup.next(from);
    } finally { setWorking(false); }
  }
  function onSkip() {
    keep();
    if (store.frame?.onSkip) store.frame.onSkip(); else setup.skip();
  }

  return (
    <SetupContext.Provider value={setup}>
      <ReadingProvider>
      <StepFrameContext.Provider value={register}>
        <StepsContext.Provider value={steps}>
          <div dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto flex min-h-svh w-full max-w-xl flex-col bg-background" data-page="owner-setup" data-screen={position.at}>
            <header className="grid gap-3 px-4 pt-3">
              <div className="grid grid-cols-[2.75rem_1fr_auto] items-center gap-2 max-[359px]:gap-1">
                {back ? (
                  <button type="button" aria-label={t.back} onClick={() => { keep(); back(); }} className="flex size-11 items-center justify-center rounded-[10px] border transition-transform active:scale-95">
                    <ChevronRight aria-hidden="true" className="size-[18px] ltr:rotate-180" />
                  </button>
                ) : <span />}
                <button type="button" onClick={openSteps} aria-haspopup="dialog" aria-label={`${line}. ${t.whereYouAre}`} data-steps data-help="tour.setup.steps" className="flex min-h-11 min-w-0 items-center justify-center gap-1 text-sm text-muted-foreground max-[359px]:gap-0 max-[359px]:text-[13px]">
                  <span className="min-w-0 text-center leading-tight" aria-live="polite">{line}</span>
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
                </button>
                <div className="flex gap-1.5 max-[359px]:gap-1">
                <button type="button" lang={locale === "ar" ? "en" : "ar"} onClick={() => onLocale(locale === "ar" ? "en" : "ar")} className="min-h-11 rounded-[10px] border px-3 text-sm font-medium max-[359px]:px-2">
                  {locale === "ar" ? "English" : "العربية"}
                </button>
                {/* Once the screen is there: until then there is nothing to show. */}
                {frame && <TourButton sub={`setup-${position.at}`} />}
                </div>
              </div>
              {!frame?.bare && position.at !== "send" && (
                <div aria-hidden="true" className="flex gap-1.5">
                  {Array.from({ length: count.total }, (_, index) => <span key={index} data-bar={index < count.index ? "on" : "off"} className={cn("h-1 flex-1 rounded", index < count.index ? "bg-foreground" : "bg-border")} />)}
                </div>
              )}
              {setup.elsewhere && <p role="status" data-elsewhere className="rounded-xl bg-muted px-3 py-2 text-center text-sm">{t.elsewhere}</p>}
              <ReadingNotice />
            </header>
            <main key={`${position.at}.${setup.reloads}`} className="flex flex-1 flex-col gap-3 px-4 pb-4 pt-4">
              <Suspense fallback={<LoadingState />}><Screen /></Suspense>
            </main>
            {frame && (
              <footer data-footer-bar className="sticky bottom-0 grid gap-1.5 border-t bg-background px-4 pb-4 pt-2.5">
                {frame.hint && <p role="status" className={cn("text-center text-sm", frame.quietHint ? "text-muted-foreground" : "text-red-800")}>{frame.hint}</p>}
                <Button type="button" size="touch" data-footer="primary" data-help={frame.noBack ? "tour.setup.live.next" : frame.bare ? "tour.setup.done" : "tour.setup.next"} className="h-[52px] rounded-xl text-base font-semibold transition-transform active:scale-[0.99]"
                  disabled={frame.disabled || frame.busy || working} aria-busy={frame.busy || working} onClick={() => void primary()}>
                  {(frame.busy || working) && <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />}
                  {frame.primary ?? t.continue}
                </Button>
                {frame.secondary && (
                  <Button type="button" variant="secondary" size="touch" data-footer="secondary" data-help="tour.setup.keep-going" className="h-[52px] rounded-xl text-base font-semibold" disabled={frame.busy || working} onClick={frame.secondary.onPress}>{frame.secondary.label}</Button>
                )}
                {skipLabel && <button type="button" data-footer="skip" data-help={frame.noBack ? undefined : "tour.setup.skip"} onClick={onSkip} className="min-h-12 text-sm text-muted-foreground underline-offset-4 hover:underline">{skipLabel}</button>}
              </footer>
            )}
            {/* The tour of the "?" in the header; without it the screen stays as it is. */}
            <ErrorBoundary resetKey={position.at} fallback={null}><HelpLauncher businessId={setup.businessId} pageId={setup.pageId} screen="setup" locale={locale} toursOnly /></ErrorBoundary>
            <StepList setup={setup} t={t} open={listed} onClose={() => setListed(false)} onLeave={() => { setListed(false); onLeave(); }} />
          </div>
        </StepsContext.Provider>
      </StepFrameContext.Provider>
      </ReadingProvider>
    </SetupContext.Provider>
  );
}

/** Every step, part by part: what is done, what was left for later, and the way out. */
function StepList({ setup, t, open, onClose, onLeave }: { setup: SetupState; t: SetupCopy; open: boolean; onClose: () => void; onLeave: () => void }) {
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} dir={setup.locale === "ar" ? "rtl" : "ltr"} lang={setup.locale} className="mx-auto max-h-[85svh] w-full max-w-xl gap-0 rounded-t-2xl p-0">
        <StepListBody setup={setup} t={t} onClose={onClose} onLeave={onLeave} />
      </SheetContent>
    </Sheet>
  );
}

function StepListBody({ setup, t, onClose, onLeave }: { setup: SetupState; t: SetupCopy; onClose: () => void; onLeave: () => void }) {
  const { position, plan } = setup;
  const [shown, setShown] = useState<SetupPart>(partOf(position.at));
  const parts = useMemo(() => partsFor(plan), [plan]);
  const list = partScreens(shown, plan);
  const here = list.indexOf(position.at);
  const finished = (screen: SetupScreen, index: number) => !position.later.includes(screen) && !isCheckpoint(screen) && (position.passed.includes(shown) || index < here);
  return (
    <div className="grid gap-3 overflow-y-auto p-4" data-step-list>
      <div className="flex items-center justify-between gap-2">
        <SheetTitle className="text-lg font-semibold">{t.whereYouAre}</SheetTitle>
        <Button type="button" variant="ghost" size="touch" onClick={onClose}>{t.close}</Button>
      </div>
      {parts.length > 1 && (
        <div className="grid auto-cols-fr grid-flow-col gap-1.5">
          {parts.map((part) => (
            <button key={part} type="button" aria-pressed={part === shown} disabled={!reachable(part, position, plan)} onClick={() => setShown(part)}
              className={cn("min-h-11 rounded-[10px] px-2 text-sm font-medium disabled:opacity-40", part === shown ? "bg-foreground text-background" : "bg-muted")}>{t.parts[part]}</button>
          ))}
        </div>
      )}
      <ul className="grid">
        {list.map((screen, index) => (
          <li key={screen}>
            <button type="button" data-step={screen} aria-current={screen === position.at ? "step" : undefined} onClick={() => { setup.go(screen); onClose(); }}
              className="flex min-h-12 w-full items-center justify-between gap-3 border-b text-start text-sm">
              <span className={screen === position.at ? "font-semibold" : ""}>{t.screens[screen]}</span>
              {finished(screen, index) ? <Check aria-label={t.done} className="size-4 shrink-0" />
                : position.later.includes(screen) ? <span className="shrink-0 text-xs text-muted-foreground">{t.leftForLater}</span> : null}
            </button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="secondary" size="touch" className="h-12 text-base" data-leave onClick={onLeave}>{t.leave}</Button>
    </div>
  );
}
