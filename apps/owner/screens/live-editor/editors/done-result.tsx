// Owns what became of the editor window's last Done (saving, saved or failed), told to lessons (help/) through a hidden
// marker that outlives the window: several windows close before the server answers.
// Excludes saving itself (the editors and use-profile-draft.ts).
import { useSyncExternalStore } from "react";

export type DoneState = "idle" | "saving" | "saved" | "failed";

let state: DoneState = "idle";
let latest = 0;
/** The control the answer is told under: the window's Done, or another that saves and closes the window. */
let told = "editor.done";
const listeners = new Set<() => void>();

export function reportDone(next: DoneState) {
  state = next;
  listeners.forEach((listener) => listener());
}
export const doneState = () => state;
export function subscribeDone(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Says saving, then what the save answered. Only the newest Done is told. */
export function followDone(answer: Promise<boolean>, control = "editor.done") {
  const mine = (latest += 1);
  told = control;
  reportDone("saving");
  void answer.catch(() => false).then((saved) => { if (mine === latest) reportDone(saved ? "saved" : "failed"); });
}

/** A card or window opened: an earlier answer is not about it. A save still on its way keeps its place. */
export function clearDone() {
  if (state !== "saving") { told = "editor.done"; reportDone("idle"); }
}

export function DoneReport() {
  const name = useSyncExternalStore(subscribeDone, () => told, () => "editor.done");
  return <span hidden data-help-report={name} data-help-state={useSyncExternalStore(subscribeDone, doneState, () => "idle")} />;
}
