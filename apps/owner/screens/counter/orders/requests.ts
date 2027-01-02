// The cashier's requests on one order after Confirm, and what each leaves on this phone and in the bottom bar: the stamp
// steps, Ready, Cancel and the opening check (routes/owner-counter.ts). `followCheck` is what the screen does when the Worker
// says an order was answered somewhere else. The rules are the Worker's; the same routes as the order card's.
import { markAnswered, recordCheck } from "../../order-record";
import { madeCalls, type MadeCalls, type OrderNow } from "../../order-made";
import { forgetAnswer } from "../../../counter-ring/store";
import { markKeptElsewhere, LIST_MS } from "../../../order-history/store";
import type { OrderStampStep, StampPagerOrder } from "../../pager-order";
import { readOrderStamp, type OrderStampAnswer } from "../../guest-card-share";
import { counterCall, type CardView } from "../counter-api";
import { notify, record, sessionState, type OrderRecord } from "./session";
import type { Entry } from "./tabs";

export type Place = { base: string; ar: boolean; pageTitle: string; /** A manager is signed in: a gift needs no customer approval. */ manager?: boolean | undefined; /** The branch's public address, for the WhatsApp words. */ guestPage?: string | null | undefined; loyalty: boolean; onSignedOut: () => void;
  /** A made-up order (../examples/): nothing about it is asked, sent or kept. `kept`: what this screen would know of it. */ example?: { kept?: OrderRecord | undefined } | undefined };

const gone = (status: number, error: string) => status === 401 || error === "counter_required";

const calls = (base: string): MadeCalls => madeCalls(`${base}/orders`, (path, body) =>
  counterCall<unknown>(path, body).then((answer) => answer.ok ? { data: answer.data } : { error: answer.error }));

/** Checks on their way, one for each order: an open card (opening as its answer fails) and answers.ts ask at the same
 *  moment, and share the one request. */
const checking = new Map<string, Promise<OrderNow | null>>();

/** A check asked before this order's answer ended may say less than happened, so the next one is a new request. */
export const forgetCheck = (base: string, orderId: string): void => { checking.delete(`${base} ${orderId}`); };

export function checkCalls(base: string): MadeCalls {
  const made = calls(base);
  return { ...made, check: (orderId) => {
    const key = `${base} ${orderId}`;
    let asked = checking.get(key);
    if (!asked) {
      asked = made.check!(orderId).finally(() => { if (checking.get(key) === asked) checking.delete(key); });
      checking.set(key, asked);
    }
    return asked;
  } };
}

/** An example's requests: its buttons show, and no check is made as it opens. */
const nothing = async () => ({ ok: false as const, error: "example" });
const exampleRequests = (loyalty: boolean) => ({ onStamp: loyalty ? nothing as StampPagerOrder : undefined, onStep: loyalty ? nothing as OrderStampStep : undefined,
  made: { ready: nothing, cancel: nothing } as MadeCalls });

export function orderRequests({ base, ar, pageTitle, loyalty, onSignedOut, example }: Place, entry: Entry) {
  if (example) return exampleRequests(loyalty);
  const at = (orderId: string, step: string) => `${base}/orders/${encodeURIComponent(orderId)}/${step}`;
  const onStamp: StampPagerOrder = async (orderId, idempotencyKey, guest) => {
    const answer = await counterCall<OrderStampAnswer>(at(orderId, "stamp"), { idempotencyKey, ...guest });
    if (answer.ok) return readOrderStamp(answer.data, ar, pageTitle);
    if (gone(answer.status, answer.error)) onSignedOut();
    const card = answer.body.card as CardView | undefined;
    return { ok: false, error: answer.error, nextStampAt: card?.nextStampAt ?? null, ...(typeof answer.body.groupStamped === "number" ? { groupStamped: answer.body.groupStamped } : {}) };
  };
  const onStep: OrderStampStep = async (orderId, step, body) => {
    const answer = await counterCall<{ groupStamped?: number }>(at(orderId, step), body);
    if (answer.ok) return { ok: true, groupStamped: answer.data.groupStamped };
    if (gone(answer.status, answer.error)) onSignedOut();
    return { ok: false, error: answer.error };
  };
  const calls = checkCalls(base);
  const made: MadeCalls = {
    check: calls.check!,
    ready: async (orderId) => {
      const answer = await calls.ready(orderId);
      if ("error" in answer) { if (answer.error === "cashier_sign_in_required") onSignedOut(); return answer; }
      record(entry.key, entry.order!, { ready: answer, marks: answer.received ? { gotAt: Date.now() - (answer.receivedAge ?? 0) } : { readyAt: Date.now() } });
      if (!answer.received) notify({ key: entry.key, order: entry.order!, kind: "ready", answer });
      return answer;
    },
    cancel: async (orderId) => {
      const answer = await calls.cancel(orderId);
      if ("error" in answer) { if (answer.error === "cashier_sign_in_required") onSignedOut(); return answer; }
      record(entry.key, entry.order!, { marks: { state: "cancelled" } });
      notify({ key: entry.key, order: entry.order!, kind: "cancelled", ...answer });
      return answer;
    },
  };
  return { onStamp: loyalty ? onStamp : undefined, onStep: loyalty ? onStep : undefined, made };
}

/** The Worker's word on an order this phone still showed as waiting or being made: the row follows it. `lost`: this phone had
 *  answered it itself and only lost what it became (tabs.ts lostAnswer), so its confirm or ignore is no news from elsewhere. */
export function followCheck(entry: Entry, answer: OrderNow, now = Date.now(), lost = false): void {
  const { id, order, key } = entry;
  if (!id || !order) return;
  if (answer.state === "waiting") { if (lost && !sessionState().records.get(key)?.marks.state) forgetAnswer(id); return; }
  const saved = [recordCheck(id, answer)];
  if (answer.state === "ignored") {
    record(key, order, { marks: { state: "ignored" } });
    // not when the Ignore was this phone's own, whose reply was lost
    const own = lost || entry.hold === "failed" && entry.holdAction === "ignore";
    if (!entry.marks.state && !entry.linked && !own) notify({ key, order, kind: "ignored_elsewhere" });
  } else if (answer.state === "cancelled") {
    record(key, order, { marks: { state: "cancelled", ...(answer.cancelledBy === "guest" ? { byGuest: true } : {}) } });
    if (answer.cancelledBy === "staff" && entry.marks.state !== "cancelled") notify({ key, order, kind: "staff_cancelled" });
  } else if (entry.marks.state) {
    // made or collected somewhere else: it moves to Ready
    if (answer.ready && !entry.marks.readyAt) record(key, order, { marks: { readyAt: now } });
    if (answer.received && !entry.marks.gotAt) record(key, order, { marks: { gotAt: now - (answer.receivedAge ?? 0) } });
  } else {
    // confirmed on another phone: nothing was done here, so the row moves (or leaves, when it is long done)
    const closed = now - entry.at >= LIST_MS && !entry.linked;
    const doneAt = lost ? entry.answeredAt ?? entry.at : entry.at;
    saved.push(markKeptElsewhere(id, doneAt, closed));
    record(key, order, { marks: { state: "done", doneAt, ...(closed ? { closedAt: now } : {}),
      ...(answer.ready ? { readyAt: now } : {}), ...(answer.received ? { gotAt: now - (answer.receivedAge ?? 0) } : {}) } });
    if (!lost) notify({ key, order, kind: "already", by: answer.by ?? "" });
  }
  markAnswered(id, Promise.allSettled(saved));
}
