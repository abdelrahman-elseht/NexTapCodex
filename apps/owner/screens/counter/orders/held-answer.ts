// The cashier's "hold, then send" for Confirm and Ignore (docs/specs/ui-refactor/CASHIER.md): an answer waits a few seconds
// for Undo and is then sent. Pure: the caller passes the request and reads the state; no React, DOM or storage, so an unsent
// answer lives only here and a reload leaves its order unanswered. One answer is held at a time (the next one sends it
// first), and an order's answer is never sent twice. Tested in tests/unit/cashier-held-answer.test.ts.

export const HOLD_MS = 5000;
export type HoldAction = "done" | "ignore";
/** Why an answer is not known to be taken: no reply came (the server may or may not have it, so it is asked), the sign-in
 *  ended, the order is gone, or anything else. `lost`: no reply, and the asking has stopped. */
export type SendProblem = "unsure" | "lost" | "signed_out" | "gone" | "failed";
export type Held<P> = { id: string; action: HoldAction; payload: P };
export type Failed<P> = Held<P> & { problem: SendProblem };
export type SendResult<R> = { ok: true; reply: R } | { ok: false; problem: SendProblem };
export type Holding<P> = { held: Held<P> | null; sending: Held<P>[]; failed: Failed<P>[] };

export function createHolder<P, R>({ send, sent, delay = HOLD_MS }: {
  /** Must start its request at once: it is also called as the page is hidden. */
  send: (item: Held<P>) => Promise<SendResult<R>>;
  /** The server took the answer. Runs before the order leaves `sending`, so its row never jumps back. */
  sent: (item: Held<P>, reply: R) => void;
  delay?: number;
}) {
  let state: Holding<P> = { held: null, sending: [], failed: [] };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const running = new Set<Promise<void>>();
  const accepted = new Set<string>();
  const update = (next: Partial<Holding<P>>) => { state = { ...state, ...next }; listeners.forEach((listener) => listener()); };

  function deliver(item: Held<P>): void {
    update({ sending: [...state.sending, item] });
    const lost = (): SendResult<R> => ({ ok: false, problem: "unsure" });
    let request: Promise<SendResult<R>>;
    try { request = send(item); } catch { request = Promise.resolve(lost()); }
    const done: Promise<void> = request.catch(lost).then((result) => {
      if (result.ok) { accepted.add(`${item.id}:${item.action}`); sent(item, result.reply); }
      running.delete(done);
      update({ sending: state.sending.filter((one) => one !== item),
        ...(result.ok ? {} : { failed: [...state.failed, { ...item, problem: result.problem }] }) });
    });
    running.add(done);
  }

  /** Sends the held answer now; resolves once every request on its way has ended. */
  function flush(): Promise<void> {
    clearTimeout(timer);
    const item = state.held;
    if (item) { update({ held: null }); deliver(item); }
    return Promise.all([...running]).then(() => undefined);
  }

  return {
    flush,
    get: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    /** False when this order already has this answer held, on its way or taken. */
    hold(id: string, action: HoldAction, payload: P): boolean {
      if (state.held?.id === id || state.sending.some((one) => one.id === id) || accepted.has(`${id}:${action}`)) return false;
      void flush();
      update({ held: { id, action, payload }, failed: state.failed.filter((one) => one.id !== id) });
      timer = setTimeout(() => void flush(), delay);
      return true;
    },
    /** Takes the held answer back; nothing was sent. Null when it already left. */
    undo(): Held<P> | null {
      const item = state.held;
      if (!item) return null;
      clearTimeout(timer);
      update({ held: null });
      return item;
    },
    /** Sends a failed answer again, at once. */
    retry(id: string): void {
      const item = state.failed.find((one) => one.id === id);
      if (!item) return;
      update({ failed: state.failed.filter((one) => one !== item) });
      deliver({ id: item.id, action: item.action, payload: item.payload });
    },
    /** What the server said of an answer that got no reply: it was taken, or why the order still waits. Ignored when that
     *  answer was sent again or forgotten since it was asked about. */
    settle(item: Failed<P>, result: SendResult<R>): void {
      if (!state.failed.includes(item)) return;
      if (result.ok) { accepted.add(`${item.id}:${item.action}`); sent(item, result.reply); }
      update({ failed: state.failed.flatMap((one) => one !== item ? [one] : result.ok ? [] : [{ ...one, problem: result.problem }]) });
    },
    /** Forgets a failure (the order was answered elsewhere, or removed). */
    drop(id: string): void {
      if (state.failed.some((one) => one.id === id)) update({ failed: state.failed.filter((one) => one.id !== id) });
    },
  };
}
