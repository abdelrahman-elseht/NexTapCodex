// Owns the setup wizard's copy in the browser: since the wizard saves to the Worker only on a step change and when the page is
// left (owner decision 2026-12-21, far fewer requests), the latest page draft and progress are kept in localStorage in between,
// so a crash or a lost connection loses nothing. A copy is used on the next load only when it was made from the draft revision
// the server still holds and the server's progress is the one it started from; otherwise the server's version wins and the copy
// is dropped. The write waits until the owner pauses, so typing never pays for it. Excludes the saves themselves (setup/use-setup.ts).
import { stableJson } from "@/apps/owner/autosave";
import { clearedAs } from "@/apps/owner/sign-out/device-data";

/** How long after the last change the copy is written. */
export const LOCAL_COPY_DELAY_MS = 1200;

export type LocalCopy<Model, Snapshot> = {
  /** The draft revision the model was edited from. */
  baseRevision: number;
  /** The progress as the server held it when this copy's edits began (stable JSON), so a newer server progress wins. */
  baseProgress: string;
  model: Model;
  progress: Snapshot;
  name: string;
  savedAt: string;
};

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const keyOf = (businessId: string, pageId: string) => `nextap.setup.${businessId}.${pageId}`;

export function readLocalCopy<Model, Snapshot>(store: Store | null, businessId: string, pageId: string): LocalCopy<Model, Snapshot> | null {
  if (!store) return null;
  try {
    const text = store.getItem(keyOf(businessId, pageId));
    if (!text) return null;
    const copy = JSON.parse(text) as LocalCopy<Model, Snapshot>;
    return typeof copy?.baseRevision === "number" && typeof copy.baseProgress === "string" && copy.model ? copy : null;
  } catch { return null; }
}

export function dropLocalCopy(store: Store | null, businessId: string, pageId: string): void {
  try { store?.removeItem(keyOf(businessId, pageId)); } catch { /* a full or blocked store keeps nothing anyway */ }
}

/** The copy to bring back on load, or null: only one made from the server's current draft revision and progress, and holding something the server lacks. */
export function usableLocalCopy<Model, Snapshot>(copy: LocalCopy<Model, Snapshot> | null, server: { revision: number; model: Model; progress: Snapshot; name: string }): LocalCopy<Model, Snapshot> | null {
  if (!copy || copy.baseRevision !== server.revision || copy.baseProgress !== stableJson(server.progress)) return null;
  const differs = stableJson(copy.model) !== stableJson(server.model) || stableJson(copy.progress) !== stableJson(server.progress) || copy.name !== server.name;
  return differs ? copy : null;
}

/** A writer that keeps the latest state in the store a moment after the owner pauses (one write per pause, never per key press). */
export function createLocalCopyWriter<Model, Snapshot>(store: Store | null, businessId: string, pageId: string, delayMs = LOCAL_COPY_DELAY_MS) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let latest: LocalCopy<Model, Snapshot> | null = null;
  const write = () => {
    timer = undefined;
    if (!store || !latest || clearedAs() === "all") return;
    try { store.setItem(keyOf(businessId, pageId), JSON.stringify(latest)); } catch { /* storage full or blocked: the step-change save still covers it */ }
  };
  return {
    change(copy: Omit<LocalCopy<Model, Snapshot>, "savedAt">) {
      latest = { ...copy, savedAt: new Date().toISOString() };
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(write, delayMs);
    },
    /** Writes what is waiting now (the page is being left). */
    flush() { if (timer !== undefined) { clearTimeout(timer); write(); } },
    /** Everything is saved on the server: nothing to keep. */
    clear() { if (timer !== undefined) clearTimeout(timer); timer = undefined; latest = null; dropLocalCopy(store, businessId, pageId); },
  };
}
