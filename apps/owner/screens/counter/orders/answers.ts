// The cashier's Confirm and Ignore on their way to the Worker (routes/owner-counter.ts): held for Undo (held-answer.ts),
// sent with a request that survives the page closing, and what the answer changes on this phone. One for the open app, so
// the ringing screen (counter-ring/cashier-ring.tsx) and the orders page share it. A hidden or closing page sends at once.
import { dismissOrders, getCounterState, markOrderAnswered } from "../../../counter-ring/store";
import { answeredState, markKeptOrder } from "../../order-record";
import type { ConfirmReply } from "../../order-stamp";
import type { PagerOrder, StampGuest } from "../../pager-order";
import type { OrderNow } from "../../order-made";
import { counterCall } from "../counter-api";
import { createHolder, type Failed, type Held, type HoldAction, type SendProblem } from "./held-answer";
import { checkCalls } from "./requests";
import { notify, record } from "./session";
import { keyOf } from "./tabs";

export type AnswerPayload = { /** The branch's `.../counter` address. */ base: string; order: PagerOrder; stamp?: StampGuest | undefined; group: number; phone: string };

const problemOf = (status: number, error: string): SendProblem => status === 401 || error === "counter_required" ? "signed_out"
  : error === "offline" ? "unsure" : status === 404 ? "gone" : "failed";

function sent({ id, action, payload }: Held<AnswerPayload>, reply: ConfirmReply): void {
  const { order } = payload, key = keyOf(order), already = reply.already;
  const stamp = reply.stamp;
  const state = answeredState(action, { already, stamp });
  const cancelled = state === "cancelled" || state === "guest-cancelled";
  record(key, order, { group: payload.group, phone: payload.phone, reply,
    marks: { state: state === "guest-cancelled" ? "cancelled" : state, ...(state === "guest-cancelled" ? { byGuest: true } : {}),
      ...(state === "done" || state === "stamped" ? { doneAt: Date.now() } : {}) } });
  markKeptOrder(id, state);
  // off the ring's lists and the phone's notification list
  markOrderAnswered(id);
  const tags = getCounterState().orders.filter((one) => one.tag.endsWith(id)).map((one) => one.tag);
  if (tags.length) dismissOrders(tags);
  if (cancelled) notify({ key, order, kind: state === "cancelled" ? "staff_cancelled" : "guest_cancelled" });
  else if (already) notify({ key, order, kind: "already", by: already.by, ...(action === "ignore" ? { notIgnored: true as const } : {}) });
  else if (stamp && !stamp.ok) notify({ key, order, kind: "no_stamp", error: stamp.error, nextStampAt: stamp.nextStampAt });
  else if (stamp?.ok) notify({ key, order, kind: "stamped", card: stamp.card });
}

export const answers = createHolder<AnswerPayload, ConfirmReply>({
  send: async ({ id, action, payload }) => {
    const answer = await counterCall<ConfirmReply>(`${payload.base}/orders/${encodeURIComponent(id)}`, { action, stamp: payload.stamp }, "POST", true);
    if (answer.ok) return { ok: true, reply: answer.data ?? {} };
    const problem = problemOf(answer.status, answer.error);
    // once it is listed as failed: the connection may be back already, with only the reply lost
    if (problem === "unsure") setTimeout(checkUnsure);
    return { ok: false, problem };
  },
  sent,
});

const asking = new Set<Failed<AnswerPayload>>();

/** Settles an answer that got no reply by what the Worker says of its order. */
function settle(item: Failed<AnswerPayload>, now: OrderNow): void {
  // confirmed here, but another phone ignored it meanwhile: said as any answer from elsewhere
  if (item.action === "done" && now.state === "ignored") {
    const { order } = item.payload, key = keyOf(order);
    record(key, order, { marks: { state: "ignored" } });
    markKeptOrder(item.id, "ignored");
    markOrderAnswered(item.id);
    notify({ key, order, kind: "ignored_elsewhere" });
    answers.drop(item.id);
  } else if (now.state === "waiting") answers.settle(item, { ok: false, problem: "failed" });
  else if (now.state === "ignored") answers.settle(item, { ok: true, reply: {} });
  else answers.settle(item, { ok: true, reply: { already: { by: now.by ?? "", guestCancelled: now.cancelledBy === "guest",
    ...(now.cancelledBy === "staff" ? { staffCancelled: true } : {}) } } });
}

/** Asks about each answer that got no reply. Run when there is reason to think the connection is back (the phone says so, the
 *  app is looked at, an order arrives), never on a timer. */
export function checkUnsure(): void {
  for (const item of answers.get().failed) {
    if (item.problem !== "unsure" || asking.has(item)) continue;
    asking.add(item);
    void checkCalls(item.payload.base).check!(item.id).then((now) => { if (now) settle(item, now); }, () => undefined).finally(() => asking.delete(item));
  }
}

/** Confirm or Ignore, held for Undo. False when this order's answer is already on its way. */
export const answerOrder = (action: HoldAction, payload: AnswerPayload): boolean =>
  payload.order.id ? answers.hold(payload.order.id, action, payload) : false;

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") void answers.flush(); else checkUnsure(); });
  globalThis.window?.addEventListener?.("online", checkUnsure);
  globalThis.window?.addEventListener?.("pagehide", () => void answers.flush());
}
