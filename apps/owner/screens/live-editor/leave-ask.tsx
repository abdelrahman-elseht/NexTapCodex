// Owns "Leave without saving?" for the editor windows: closing one by X, the dimmed edge or Escape, or leaving the screen
// (browser Back, reload), asks first when something typed there is not saved. The question is a native dialog, so it sits
// above the window, which is one too. Excludes the windows themselves and their Cancel button, which says it discards.
import { useContext, useEffect, useRef, useState } from "react";
import { UNSAFE_NavigationContext } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { hearHistoryFirst } from "../../history-first";
import { guardLeaving } from "../../leave-guard";
import { pick, type Locale } from "./copy";
import type { ProfileModel } from "./profile-model";

export type OpenWindow = { open: boolean; visit: number; working: ProfileModel };

/** For a screen that is only a view in the address (`?view=`): the phone's own Back to another view is leaving it too. */
export const viewToo = (pathname: string) => pathname + window.location.search;

/** `shown` is the open editor window, `saved` the page as saved. A window that keeps its own state (products, offers,
 *  Wi-Fi) calls `typed` on input and `stored` once that is saved. `request` is what the window's ways out call. */
export function useLeaveAsk(shown: OpenWindow | null, saved: ProfileModel | null, locale: Locale, close: () => void, screenOf?: (pathname: string) => string) {
  const opened = useRef({ visit: -1, text: "" });
  if (shown && opened.current.visit !== shown.visit) opened.current = { visit: shown.visit, text: JSON.stringify(shown.working) };
  const typedIn = useRef(-1);
  const [ask, setAsk] = useState<{ go: () => void } | null>(null);

  function unsaved(): boolean {
    if (!shown?.open) return false;
    if (typedIn.current === shown.visit) return true;
    // A new empty card differs from the saved page before anything is typed, so it must also differ from how it opened.
    const now = JSON.stringify(shown.working);
    return now !== opened.current.text && now !== JSON.stringify(saved);
  }
  const latest = useRef(unsaved);
  latest.current = unsaved;

  const navigator = useContext(UNSAFE_NavigationContext)?.navigator;
  useEffect(() => navigator && guardLeaving({ navigator, win: window, hearHistory: hearHistoryFirst,
    unsaved: () => latest.current(), ask: (go) => setAsk({ go }), screenOf }), [navigator]);

  return {
    typed: () => { if (shown) typedIn.current = shown.visit; },
    stored: () => { typedIn.current = -1; },
    request: () => { if (latest.current()) setAsk({ go: close }); else close(); },
    question: ask && <LeaveQuestion locale={locale} onStay={() => setAsk(null)} onLeave={() => { setAsk(null); typedIn.current = -1; ask.go(); }} />,
  };
}

export function LeaveQuestion({ locale, onStay, onLeave }: { locale: Locale; onStay: () => void; onLeave: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal?.(); }, []);
  return (
    <dialog ref={dialog} role="alertdialog" aria-labelledby="leave-ask-title" data-testid="leave-ask"
      className="m-auto w-[calc(100%-2rem)] max-w-sm gap-3 rounded-xl bg-background p-4 text-foreground shadow-xl backdrop:bg-black/70 open:grid"
      onCancel={(event) => { event.preventDefault(); onStay(); }}>
      <h2 id="leave-ask-title" className="text-lg font-semibold">{pick(locale, "Leave without saving?", "المغادرة دون حفظ؟")}</h2>
      <p className="text-sm text-muted-foreground">{pick(locale, "What you typed here isn't saved yet. If you leave, it is lost.", "ما كتبته هنا لم يُحفظ بعد. إذا غادرت فستفقده.")}</p>
      <div className="mt-2 flex justify-end gap-2">
        <Button type="button" variant="destructive" className="min-h-11" onClick={onLeave}>{pick(locale, "Leave", "مغادرة")}</Button>
        <Button type="button" className="min-h-11" autoFocus onClick={onStay}>{pick(locale, "Stay", "البقاء")}</Button>
      </div>
    </dialog>
  );
}

/** Reload and closing the tab get the browser's own question while `unsaved` says something would be lost. */
export function useCloseWarning(unsaved: () => boolean) {
  const latest = useRef(unsaved);
  latest.current = unsaved;
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!latest.current()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
}
