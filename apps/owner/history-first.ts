// Hears browser back and forward before the router does. On window, popstate listeners run in the order they were added,
// capture or not, so main.tsx imports this file to add its listener before the router mounts. Used by leave-guard.tsx.
type Hear = (event: Event) => void;
let hearing: Hear | null = null;
globalThis.window?.addEventListener("popstate", (event) => hearing?.(event));

/** One screen at a time listens; returns what stops it. */
export function hearHistoryFirst(hear: Hear): () => void {
  hearing = hear;
  return () => { if (hearing === hear) hearing = null; };
}
