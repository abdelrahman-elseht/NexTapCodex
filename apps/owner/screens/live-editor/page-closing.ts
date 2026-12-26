// Owns what the editor's saves do as the page is closed or hidden: saying that it is, one write at a time until then, and
// sending at once what still waits its turn, since that turn may never come. Excludes which saves are on the way
// (saves-on-way.ts), what is sent, and what a box still holds (use-save-on-page-leave.ts).
import { useCallback, useEffect, useRef } from "react";
import { OwnerConflictError } from "@/apps/owner/api";
import type { createSavesOnWay } from "./saves-on-way";

/** Runs `push` as the page is closed or hidden, before the screens' own page-leave saves hear of it (capture), so what they
 *  send then leaves at once too. Returns whether the page is closing or hidden now. */
export function usePageClosing(push: () => void): () => boolean {
  const latest = useRef(push);
  latest.current = push;
  const gone = useRef(false);
  useEffect(() => {
    const closing = () => { gone.current = true; latest.current(); };
    const hidden = () => { if (document.visibilityState === "hidden") latest.current(); };
    const shown = () => { gone.current = false; };
    window.addEventListener("pagehide", closing, true);
    window.addEventListener("pageshow", shown);
    document.addEventListener("visibilitychange", hidden, true);
    return () => {
      window.removeEventListener("pagehide", closing, true);
      window.removeEventListener("pageshow", shown);
      document.removeEventListener("visibilitychange", hidden, true);
    };
  }, []);
  return useCallback(() => gone.current || globalThis.document?.visibilityState === "hidden", []);
}

type Entry = { run: () => Promise<boolean>; outcome?: Promise<boolean> };

/** One write at a time, in the order asked. Each kind of write sends the whole of what it holds, so only the newest one
 *  still waiting is sent. */
export function createLeavingQueue() {
  let chain: Promise<boolean> = Promise.resolve(true);
  let out = 0;
  const newest = new Map<string, Entry>();
  let release = () => {};
  const start = (entry: Entry) => {
    if (!entry.outcome) {
      out += 1;
      entry.outcome = entry.run().finally(() => { out -= 1; });
    }
    return entry.outcome;
  };
  return {
    /** `now`: the page is closing or hidden, so a write behind an unanswered one does not wait. */
    add(kind: string, run: () => Promise<boolean>, now: boolean): Promise<boolean> {
      const entry: Entry = { run };
      newest.set(kind, entry);
      if (now && out > 0) {
        const outcome = start(entry);
        chain = chain.then(() => outcome);
        return outcome;
      }
      chain = chain.then(() => start(newest.get(kind) ?? entry));
      return chain;
    },
    /** A write's wait for the screen's other saves, given up when the page closes: they may never answer. */
    unlessLeaving: (others: Promise<unknown>) => Promise.race([others, new Promise<void>((resolve) => { release = resolve; })]),
    /** Sends what still waits its turn, or waits inside a write already started. */
    push() { release(); newest.forEach((entry) => { void start(entry); }); },
    /** How the writes asked so far ended: the last one's answer. */
    settled: () => chain,
    /** Drops what waits: the screen starts again from the server's version. */
    reset() { newest.clear(); chain = Promise.resolve(true); },
  };
}

/** Sends one save, naming the earlier ones still on the way, and notes what became of it. Null: a newer save left after
 *  this one and carries its change, so its answer is the one that counts. */
export async function sendNoted<T>(onWay: ReturnType<typeof createSavesOnWay>, content: unknown, revision: number,
  put: (fence: { expectedRevision: number; after?: string[] }) => Promise<T>): Promise<T | null> {
  const sending = onWay.start(content, revision);
  try {
    const result = await put({ expectedRevision: sending.expectedRevision, ...(sending.after ? { after: sending.after } : {}) });
    const newer = sending.newer();
    sending.settled();
    return newer ? null : result;
  } catch (error) {
    const newer = sending.newer();
    if (error instanceof OwnerConflictError) sending.settled();
    if (newer) return null;
    throw error;
  }
}
