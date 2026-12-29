// What the cashier did and was told in this open app: a record per order (its marks where the order history has none, the
// guest's number staff typed, the stamp steps, what Ready reached) and the short notices for the bottom bar. In memory only:
// after a reload the order history and the Worker's answer to the opening check say what happened.
import type { StampFields } from "../../order-card-state";
import type { ConfirmReply, GiftReply, OrderStampCard } from "../../order-stamp";
import type { ReadyAnswer } from "../../order-made";
import type { PagerOrder } from "../../pager-order";
import type { Marks } from "./tabs";

export type OrderRecord = { key: string; order: PagerOrder; marks: Marks; /** The group guests stamped with it: everyone with a number, until staff lower it. */ group: number; phone: string;
  /** Confirm's answer, until the order is opened in Making and keeps its own `fields`. */ reply?: ConfirmReply | undefined;
  fields?: StampFields | undefined; ready?: ReadyAnswer | undefined };

export type Notice = { order: PagerOrder; key: string } & (
  /** `notIgnored`: this phone pressed Ignore on an order another had confirmed. */
  | { kind: "already"; by: string; notIgnored?: true } | { kind: "guest_cancelled" | "staff_cancelled" | "ignored_elsewhere" }
  | { kind: "no_stamp"; error: string; nextStampAt?: string | null | undefined; groupStamped?: number | undefined }
  | { kind: "stamped"; card: OrderStampCard; groupStamped?: number | undefined; group: number }
  /** The order's loyalty gift was gone by its Confirm, so the total is another one. */
  | { kind: "gift_lost"; gift: GiftReply }
  | { kind: "ready"; answer: Exclude<ReadyAnswer, { error: string }> } | { kind: "cancelled"; stampsRemoved: number; stampsKept: number });
export type ShownNotice = Notice & { n: number };

/** A notice that needs nothing done leaves by itself. */
export const PASSING_MS = 8000;
const passing = (notice: Notice) => notice.kind === "stamped" || notice.kind === "cancelled" || (notice.kind === "already" && !notice.notIgnored) || (notice.kind === "ready" && (notice.answer.open || notice.answer.told));

/** The signed-in cashier's screen, for the ringing screen: nothing can be confirmed before someone signed in. */
export type Staff = { loyalty: boolean } | null;
type Session = { records: ReadonlyMap<string, OrderRecord>; notices: ShownNotice[]; staff: Staff };
let state: Session = { records: new Map(), notices: [], staff: null };
let count = 0;
const listeners = new Set<() => void>();
const update = (next: Partial<Session>) => { state = { ...state, ...next }; listeners.forEach((listener) => listener()); };

export const sessionState = () => state;
export function subscribeSession(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }

export const setStaff = (staff: Staff) => update({ staff });

/** Adds to an order's record; `marks` are added to the ones it has. */
export function record(key: string, order: PagerOrder, change: Partial<Omit<OrderRecord, "key" | "order">> = {}): void {
  const before = state.records.get(key) ?? { key, order, marks: {}, group: order.groupStamps ?? 0, phone: "" };
  update({ records: new Map(state.records).set(key, { ...before, ...change, marks: { ...before.marks, ...change.marks } }) });
}

/** One notice per order: the newest wins. */
export function notify(notice: Notice): void {
  const shown = { ...notice, n: ++count };
  update({ notices: [...state.notices.filter((one) => one.key !== notice.key), shown] });
  if (passing(notice)) setTimeout(() => closeNotice(shown.n), PASSING_MS);
}

export function closeNotice(n: number): void {
  if (state.notices.some((one) => one.n === n)) update({ notices: state.notices.filter((one) => one.n !== n) });
}
