// Hears browser back and forward before the router does. On window, popstate listeners run in the order they were added,
// capture or not, so main.tsx imports this file to add its listener before the router mounts. Used by leave-guard.tsx.
type Hear = (event: Event) => void;
let hearing: Hear | null = null;
let held: Hear | null = null;
globalThis.window?.addEventListener("popstate", (event) => (held ?? hearing)?.(event));

/** While the sign-in covers the page (signed-out-cover.tsx), back and forward are undone before the router hears them, so
 * the screen under it, and what was typed there, stays. Returns what lets go. */
export function holdHistory(win: Window = window): () => void {
  const position = () => (win.history.state as { idx?: number } | null)?.idx;
  const at = position();
  let returning = false;
  held = (event) => {
    event.stopImmediatePropagation();
    if (returning) { returning = false; return; }
    const now = position();
    returning = true;
    win.history.go(at !== undefined && now !== undefined && at !== now ? at - now : 1);
  };
  return () => { held = null; };
}

/** One screen at a time listens; returns what stops it. */
export function hearHistoryFirst(hear: Hear): () => void {
  hearing = hear;
  return () => { if (hearing === hear) hearing = null; };
}
