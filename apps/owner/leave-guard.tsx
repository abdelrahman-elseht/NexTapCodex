// Asks before a screen with unsaved typing is left: an in-app link, browser back or forward, and, with the browser's own
// question, reload or closing the tab. The app runs on BrowserRouter, which has no useBlocker, so the router's push and
// replace are wrapped and back/forward is caught before the router hears it. Excludes knowing what is unsaved.
import { useContext, useEffect, useRef, useState } from "react";
import { UNSAFE_NavigationContext, type Navigator } from "react-router-dom";
import { hearHistoryFirst } from "./history-first";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/apps/shared/components/ui/alert-dialog";

type Guard = {
  navigator: Pick<Navigator, "push" | "replace">;
  win: Pick<Window, "addEventListener" | "removeEventListener" | "location" | "history">;
  /** Back and forward, heard before the router (history-first.ts). */
  hearHistory: typeof hearHistoryFirst;
  /** `to` is the screen being moved to (screenOf), absent on reload and close. */
  unsaved: (to?: string) => boolean;
  /** Ask the person; `go` carries on with the move they asked for. */
  ask: (go: () => void) => void;
  /** What counts as one screen; the path alone unless a screen also keeps a view in the history's state. */
  screenOf?: ((pathname: string, state: unknown) => string) | undefined;
};

const pathOnly = (pathname: string) => pathname;

/** Starts guarding the screen now shown; returns what undoes it. A move within the same screen (a hash) is not leaving. */
export function guardLeaving({ navigator, win, hearHistory, unsaved, ask, screenOf = pathOnly }: Guard): () => void {
  const entry = () => win.history.state as { idx?: number; usr?: unknown } | null;
  const position = () => entry()?.idx;
  const here = () => screenOf(win.location.pathname, entry()?.usr);
  let screen = here();
  let index = position();
  let leaving = false, returning = false;
  const arrived = () => { screen = here(); index = position(); leaving = false; };

  const push = navigator.push, replace = navigator.replace;
  const guarded = (move: Navigator["push"]): Navigator["push"] => (to, state, options) => {
    const from = win.location.pathname;
    const path = typeof to === "string" ? new URL(to, `https://here${from}`).pathname : to.pathname ?? from;
    const go = () => { move.call(navigator, to, state, options); arrived(); };
    const next = screenOf(path, state);
    if (next !== screen && unsaved(next)) ask(go); else go();
  };
  navigator.push = guarded(push);
  navigator.replace = guarded(replace);

  // Back and forward have already moved the address when they are heard: go straight back, then ask.
  const moved = (event: Event) => {
    if (returning) { returning = false; event.stopImmediatePropagation(); return; }
    const next = here();
    if (leaving || next === screen || !unsaved(next)) return arrived();
    event.stopImmediatePropagation();
    const now = position();
    const back = index !== undefined && now !== undefined && index !== now ? index - now : 1;
    returning = true;
    win.history.go(back);
    ask(() => { leaving = true; win.history.go(-back); });
  };
  const closing = (event: Event) => {
    if (!unsaved()) return;
    event.preventDefault();
    (event as BeforeUnloadEvent).returnValue = "";
  };
  const stopHearing = hearHistory(moved);
  win.addEventListener("beforeunload", closing);
  return () => {
    navigator.push = push;
    navigator.replace = replace;
    stopHearing();
    win.removeEventListener("beforeunload", closing);
  };
}

export function LeaveGuard({ locale, unsaved, screenOf }: { locale: "en" | "ar"; unsaved: Guard["unsaved"]; screenOf?: Guard["screenOf"] }) {
  const navigator = useContext(UNSAFE_NavigationContext)?.navigator;
  const latest = useRef(unsaved);
  latest.current = unsaved;
  const [move, setMove] = useState<{ go: () => void } | null>(null);
  useEffect(() => navigator && guardLeaving({ navigator, win: window, hearHistory: hearHistoryFirst, unsaved: (to) => latest.current(to), ask: (go) => setMove({ go }), screenOf }), [navigator]);
  const text = (en: string, ar: string) => locale === "en" ? en : ar;
  return <AlertDialog open={move !== null} onOpenChange={(open) => { if (!open) setMove(null); }}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{text("Leave without saving?", "المغادرة دون حفظ؟")}</AlertDialogTitle>
        <AlertDialogDescription>{text("What you typed here isn't saved yet. If you leave, it is lost.", "ما كتبته هنا لم يُحفظ بعد. إذا غادرت فستفقده.")}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{text("Stay", "البقاء")}</AlertDialogCancel>
        <AlertDialogAction variant="destructive" onClick={() => { const next = move; setMove(null); next?.go(); }}>{text("Leave", "مغادرة")}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
