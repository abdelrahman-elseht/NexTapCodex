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
  unsaved: () => boolean;
  /** Ask the person; `go` carries on with the move they asked for. */
  ask: (go: () => void) => void;
};

/** Starts guarding the screen now shown; returns what undoes it. A move within the same path (a hash) is not leaving. */
export function guardLeaving({ navigator, win, hearHistory, unsaved, ask }: Guard): () => void {
  const position = () => (win.history.state as { idx?: number } | null)?.idx;
  let screen = win.location.pathname;
  let index = position();
  let leaving = false, returning = false;
  const arrived = () => { screen = win.location.pathname; index = position(); leaving = false; };

  const push = navigator.push, replace = navigator.replace;
  const guarded = (move: Navigator["push"]): Navigator["push"] => (to, state, options) => {
    const path = typeof to === "string" ? new URL(to, `https://here${screen}`).pathname : to.pathname ?? screen;
    const go = () => { move.call(navigator, to, state, options); arrived(); };
    if (path !== screen && unsaved()) ask(go); else go();
  };
  navigator.push = guarded(push);
  navigator.replace = guarded(replace);

  // Back and forward have already moved the address when they are heard: go straight back, then ask.
  const moved = (event: Event) => {
    if (returning) { returning = false; event.stopImmediatePropagation(); return; }
    if (leaving || win.location.pathname === screen || !unsaved()) return arrived();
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

export function LeaveGuard({ locale, unsaved }: { locale: "en" | "ar"; unsaved: () => boolean }) {
  const navigator = useContext(UNSAFE_NavigationContext)?.navigator;
  const latest = useRef(unsaved);
  latest.current = unsaved;
  const [move, setMove] = useState<{ go: () => void } | null>(null);
  useEffect(() => navigator && guardLeaving({ navigator, win: window, hearHistory: hearHistoryFirst, unsaved: () => latest.current(), ask: (go) => setMove({ go }) }), [navigator]);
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
