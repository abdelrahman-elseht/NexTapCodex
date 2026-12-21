// Owns the owner app's low-cost auto-save pieces that carry no React: the stable text two values are compared by, the debounced saver that sends a section
// only when it changed (and one at a time), the keepalive size rule, and the page-leave flush (hidden tab, pagehide, screen unmount).
// Excludes what is sent and where (the callers pass `save`): the setup wizard's progress (screens/onboarding/progress-save.ts) and the profile draft (screens/live-editor/use-profile-draft.ts).

/** JSON with every object's keys sorted, so two equal values read the same however their keys were added. Two sections are the same exactly when this text is. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : item);
}

/** A page-leave request may carry at most 64 KB in flight (browsers refuse more); stay under it with room for the headers. */
export const KEEPALIVE_LIMIT_BYTES = 60_000;
/** Whether a JSON body may be sent with `keepalive: true`. */
export const keepaliveFits = (body: string): boolean => new TextEncoder().encode(body).length < KEEPALIVE_LIMIT_BYTES;

export const AUTOSAVE_DELAY_MS = 2000;
/** The setup wizard saves on a step change and when the page is left, not on a timer (owner decision 2026-12-21: far fewer Worker
 *  requests); between those moments the browser keeps a local copy (screens/onboarding/local-copy.ts). */
export const SAVE_ON_STEP_CHANGE = null;

export type Autosaver<T> = {
  /** The value the server holds now (after a load or a reload). Nothing is sent for it, and edits are compared with it. */
  baseline(value: T): void;
  /** Drops what is waiting and takes the server's value as the one on screen (after a 409 reload). */
  reset(value: T): void;
  /** The owner's latest value: it is sent `delayMs` after the last change (never on a timer when `delayMs` is null: only on flush), unless it equals what was last saved (then nothing is sent and any wait ends). */
  change(value: T): void;
  /** Sends the latest value now when it differs from the saved one, after any save in flight; resolves when the queue is empty. `keepalive` (a page leave) starts the request at once when none is in flight. */
  flush(keepalive?: boolean): Promise<void>;
  /** Resolves when the saves started so far have finished. */
  settled(): Promise<void>;
};

/**
 * A debounced, serial, change-only saver for one section. `save(value, saved, { keepalive })` resolves true when the server took it (the value then becomes the saved one)
 * and false when not (it stays unsaved, so the next change or flush tries again); it must not throw. Before `baseline` is called nothing is sent.
 */
export function createAutosaver<T>(options: { delayMs: number | null; save: (value: T, saved: T, mode: { keepalive: boolean }) => Promise<boolean> }): Autosaver<T> {
  let saved: { value: T; text: string } | null = null;
  let latest: T | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<void> = Promise.resolve();
  let inFlight = 0;

  const stop = () => { if (timer !== undefined) { clearTimeout(timer); timer = undefined; } };
  const send = async (keepalive: boolean) => {
    if (!saved || latest === null) return;
    const value = latest;
    const text = stableJson(value);
    if (text === saved.text) return;
    inFlight += 1;
    try {
      if (await options.save(value, saved.value, { keepalive })) saved = { value, text };
    } catch { /* the caller's `save` reports its own failures; this one stays unsaved */ } finally { inFlight -= 1; }
  };

  const saver: Autosaver<T> = {
    baseline(value) { saved = { value, text: stableJson(value) }; if (latest === null) latest = value; },
    reset(value) { stop(); saved = { value, text: stableJson(value) }; latest = value; },
    change(value) {
      if (!saved) return;
      latest = value;
      stop();
      const delayMs = options.delayMs;
      if (delayMs !== null && stableJson(value) !== saved.text) timer = setTimeout(() => { timer = undefined; void saver.flush(false); }, delayMs);
    },
    flush(keepalive = false) {
      stop();
      if (!saved || latest === null || stableJson(latest) === saved.text) return queue;
      // A page leave cannot wait for an earlier save: with none in flight the request starts in this very call.
      const run = keepalive && inFlight === 0 ? send(true) : queue.then(() => send(keepalive));
      queue = queue.then(() => run);
      return queue;
    },
    settled: () => queue,
  };
  return saver;
}

/** The two things a page-leave flush listens to; `document` and `window` satisfy them. */
type Listening = { addEventListener(type: string, listener: () => void): void; removeEventListener(type: string, listener: () => void): void };

/**
 * Calls `flush` when the tab turns hidden (`visibilitychange`), on `pagehide`, and once when unbound (the screen is leaving). Returns the unbind.
 * The caller sends those requests with `keepalive: true`.
 */
export function bindFlushOnLeave(targets: { document: Listening & { visibilityState: string }; window: Listening }, flush: () => void): () => void {
  const onVisibility = () => { if (targets.document.visibilityState === "hidden") flush(); };
  targets.document.addEventListener("visibilitychange", onVisibility);
  targets.window.addEventListener("pagehide", flush);
  return () => {
    targets.document.removeEventListener("visibilitychange", onVisibility);
    targets.window.removeEventListener("pagehide", flush);
    flush();
  };
}
