// Which of the cashier's four tabs an order is in: New (received and unanswered), Making (confirmed, not ready), Ready
// (ready, not picked up) or Later (confirmed, for a time staff have not started on). Pure. It joins everything this phone knows: the ring's lists (counter-ring/store.ts), the order
// history kept by the service worker (order-history/store.ts), what this screen did (session.ts), the held answers
// (held-answer.ts) and an order opened from a notification link. An order is in exactly one tab, or none once it is closed,
// ignored or past its time. Ready has two parts (readyParts): those still waiting, then those the customer says they have.
// Tested in tests/unit/cashier-order-tabs.test.ts.
import { HANDLED_MS, type CounterOrder } from "../../../counter-ring/store";
import { LIST_MS, type KeptOrder, type KeptState } from "../../../order-history/store";
import type { Booked } from "../../../later/store";
import { readPagerOrder, type PagerOrder } from "../../pager-order";
import type { HoldAction, SendProblem } from "./held-answer";

export type Tab = "new" | "making" | "ready" | "later";
/** As order history keeps them (order-history/store.ts KeptOrder). */
export type Marks = { state?: KeptState; byGuest?: boolean; doneAt?: number; /** "Start making" on a booked order. */ startedAt?: number; readyAt?: number; gotAt?: number; closedAt?: number;
  /** Staff pressed "Not picked up" on this phone: `gotAt` no longer counts here. */ notGotAt?: number };
export type Entry = {
  /** The order's server id (orders from older apps and test rings have none). */ id: string | null;
  key: string;
  order: PagerOrder | null;
  /** The notification it rang with, and where that notification leads. */ tag: string | null; url: string | null;
  title: string; body: string; test: boolean;
  /** When the order came. */ at: number;
  answeredAt?: number | undefined;
  /** In the list of orders that rang in this open app. */ ringing: boolean;
  /** In the phone's order history. */ kept: boolean;
  /** Rang no phone, or came while this phone was away, so it may be hours old when it first sees it. */ unrung?: boolean;
  /** An order for a later time. `listed`: the Worker's list has it (`waiting`: not confirmed), or that list is not read yet. */
  booked?: { due: number; start: number; listed: boolean; waiting?: true };
  /** Opened from its notification: it stays on screen until answered or closed, whatever its state. */ linked: boolean;
  marks: Marks;
  hold: "held" | "sending" | "failed" | null; holdAction?: HoldAction; problem?: SendProblem;
};

/** The server holds an order that rang no phone this long, and gives one this phone missed for as long; unanswered, it
 * stays in New as long. */
const UNRUNG_MS = 24 * 3_600_000;
/** A list read this soon after an order came or was answered may not know it yet. */
const SETTLED_MS = 30_000;
/** An order the customer has ("I got it") stays in Ready this long, as on the owner's list (order-history/made-orders.tsx). */
export const RECEIVED_MS = 5 * 60_000;

export const linesOf = (order: Pick<CounterOrder, "url">): PagerOrder | null => {
  const at = order.url?.indexOf("#") ?? -1;
  return order.url && at >= 0 ? readPagerOrder(order.url.slice(at)) : null;
};

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const keyOf = (order: PagerOrder): string => order.id ?? `${order.receivedAt}|${order.mode ?? order.table}|${order.name}`;

export type Known = {
  ring: CounterOrder[]; handled: CounterOrder[]; history: KeptOrder[];
  records: Array<{ key: string; order: PagerOrder; marks: Marks }>;
  held: Array<{ id: string; action: HoldAction; hold: "held" | "sending" | "failed"; problem?: SendProblem; order: PagerOrder }>;
  /** The page's booked orders (../../../later/store.ts). */ booked?: Booked;
  /** The order last opened from its notification, and when. */ linked: { order: PagerOrder; at: number } | null;
};

/** One entry per order, from every source that knows it. */
export function collect({ ring, handled, history, records, held, booked, linked }: Known): Entry[] {
  const found = new Map<string, Entry>();
  const entry = (key: string, order: PagerOrder | null, at: number): Entry => {
    let one = found.get(key);
    if (!one) {
      one = { id: order?.id ?? null, key, order, tag: null, url: null, title: "", body: "", test: false, at, ringing: false, kept: false, linked: false, marks: {}, hold: null };
      found.set(key, one);
    }
    if (!one.order && order) one.order = order;
    return one;
  };
  // history first: it has the order as the push carried it, and when it came
  for (const row of history) {
    const one = entry(keyOf(row), row, row.receivedAt);
    one.kept = true;
    if (row.unrung) one.unrung = true;
    const { state, byGuest, doneAt, readyAt, gotAt, closedAt, notGotAt } = row;
    one.marks = { ...(state ? { state } : {}), ...(byGuest ? { byGuest } : {}), ...(doneAt ? { doneAt } : {}), ...(readyAt ? { readyAt } : {}),
      ...(gotAt ? { gotAt } : {}), ...(closedAt ? { closedAt } : {}), ...(notGotAt ? { notGotAt } : {}) };
  }
  for (const [list, ringing] of [[ring, true], [handled, false]] as const) {
    for (const order of list) {
      const lines = linesOf(order);
      const id = lines?.id ?? (order.test ? null : UUID.exec(order.tag)?.[0] ?? null);
      const one = entry(lines ? keyOf(lines) : id ?? order.tag, lines, lines?.receivedAt || order.at);
      one.id ??= id;
      if (ringing) one.ringing = true;
      one.tag = order.tag; one.url = order.url; one.title = order.title; one.body = order.body; one.test = order.test;
      one.answeredAt ??= order.answeredAt;
    }
  }
  // a booked order may have come days ago, and other phones start on it: the Worker's list says where it stands
  for (const row of booked?.rows ?? []) {
    const one = entry(row.key, row, row.receivedAt);
    const { due, start, waiting, startedAt, state, doneAt, readyAt } = row;
    one.booked = { due, start, listed: true, ...(waiting ? { waiting } : {}) };
    one.marks = { ...(state ? { state } : {}), ...(doneAt ? { doneAt } : {}), ...(readyAt ? { readyAt } : {}), ...one.marks, ...(startedAt ? { startedAt } : {}) };
  }
  // what this screen did counts where the history has nothing (no IndexedDB, or not written yet)
  for (const record of records) {
    const one = entry(record.key, record.order, record.order.receivedAt);
    // a cancel heard here counts even when the history's mark has not caught up
    one.marks = { ...record.marks, ...one.marks, ...(record.marks.state === "cancelled" ? { state: "cancelled" as const } : {}) };
  }
  for (const item of held) {
    const one = entry(item.id, item.order, item.order.receivedAt);
    one.hold = item.hold; one.holdAction = item.action;
    if (item.problem) one.problem = item.problem;
  }
  if (linked) {
    const { order, at } = linked;
    const one = entry(keyOf(order), order, order.receivedAt || at);
    one.linked = true;
    // closed before this opening: it shows again (closing it after removes it)
    if (one.marks.closedAt && one.marks.closedAt < at) { one.marks = { ...one.marks }; delete one.marks.closedAt; }
    // opened from the customer's cancel notification
    if (order.cancelled && !one.marks.state) one.marks = { ...one.marks, state: "cancelled", byGuest: true };
  }
  for (const one of found.values()) {
    const { due, start } = one.order ?? {};
    // not on a list read since it came: started long ago, cancelled or received on another phone
    if (!one.booked && due && start) one.booked = { due, start, listed: !booked?.readAt || booked.readAt < Math.max(one.at, one.marks.doneAt ?? 0) + SETTLED_MS };
    // "Not picked up": the server goes on saying the customer has it, and this phone goes on as if it were only ready
    const { gotAt, notGotAt } = one.marks;
    if (gotAt && notGotAt) {
      one.marks = { ...one.marks, readyAt: one.marks.readyAt ?? gotAt };
      delete one.marks.gotAt;
    }
  }
  return [...found.values()];
}

/** Confirmed before its start, and nobody pressed "Start making": the Worker starts one confirmed later by itself. */
const waitsToStart = ({ booked, marks }: Entry, confirmedAt: number) => Boolean(booked) && !marks.startedAt && !marks.readyAt && confirmedAt < booked!.start;

export function tabOf(entry: Entry, now: number): Tab | null {
  const { marks, linked, booked } = entry;
  if (marks.closedAt) return null;
  if (entry.hold === "held" || entry.hold === "sending") return entry.holdAction !== "done" ? null : waitsToStart(entry, now) ? "later" : "making";
  if (marks.state === "cancelled") return (marks.byGuest && now - entry.at < LIST_MS) || linked ? "new" : null;
  if (marks.state === "ignored") return linked ? "new" : null;
  // leaves by itself, also when opened from its notification
  if (marks.gotAt) return now - marks.gotAt < RECEIVED_MS ? "ready" : null;
  if (marks.readyAt) return now - marks.readyAt < LIST_MS || linked ? "ready" : null;
  if (marks.state && booked && !booked.listed) return linked ? "making" : null;
  if (marks.state && waitsToStart(entry, marks.doneAt ?? 0)) return "later";
  if (marks.state) return now - (marks.startedAt ?? marks.doneAt ?? entry.at) < LIST_MS || linked ? "making" : null;
  // not answered: a failed send keeps it here until it goes through
  if (entry.hold === "failed" || entry.test || linked || booked?.waiting) return "new";
  if (entry.answeredAt !== undefined) return null;
  return entry.ringing || now - entry.at < (entry.unrung ? UNRUNG_MS : HANDLED_MS) ? "new" : null;
}

/** Answered on this phone before the app was opened (`openedAt`), while its history never learned how: it was reloaded between
 * the two. Such an order is on no tab until the Worker says what became of it (use-orders.ts). */
export const lostAnswer = ({ id, order, kept, test, hold, answeredAt, marks }: Entry, openedAt: number): boolean => Boolean(id && order) && kept && !test && !hold
  && answeredAt !== undefined && answeredAt < openedAt && !marks.state && !marks.readyAt && !marks.gotAt && !marks.closedAt;

/** "Show" on a line about an order that is on no tab, which only a cancelled one can be (staff cancelled it): it opens as from
 * its notification, so it can be read and closed. */
export function shownAsLinked(entries: Entry[], key: string, now: number): { order: PagerOrder; at: number } | null {
  const entry = entries.find((one) => one.key === key);
  return entry?.order && entry.marks.state === "cancelled" && !tabOf(entry, now) ? { order: entry.order, at: now } : null;
}

/** When making it began. */
export const madeFrom = ({ marks }: Entry) => marks.startedAt ?? marks.doneAt;
const due = (entry: Entry) => (madeFrom(entry) ?? Number.MAX_SAFE_INTEGER) + (entry.order?.readyInMinutes ?? 0) * 60_000;

const readySortKey = (entry: Entry) => entry.marks.readyAt ?? entry.at;

/** Ready in its two parts: the orders still waiting, then those the customer has. `held`, an order open on screen since before
 * the customer's "I got it", keeps its place while another waits below it, so it never moves away under a finger. */
export function readyParts(ready: Entry[], held?: string): { waiting: Entry[]; picked: Entry[] } {
  const waiting = ready.filter((entry) => !entry.marks.gotAt), picked = ready.filter((entry) => entry.marks.gotAt);
  const index = picked.findIndex((entry) => entry.key === held);
  if (index >= 0) {
    const [one] = picked.splice(index, 1);
    const below = waiting.findIndex((other) => readySortKey(other) > readySortKey(one!));
    if (below >= 0) waiting.splice(below, 0, one!); else picked.unshift(one!);
  }
  return { waiting, picked };
}

/** New: oldest first. Making: due first, those still being sent last. Ready: waiting longest first, then those the customer has,
 * in the order they said so. Later: soonest start first. */
export function buildTabs(entries: Entry[], now: number): Record<Tab, Entry[]> {
  const tabs: Record<Tab, Entry[]> = { new: [], making: [], ready: [], later: [] };
  for (const entry of entries) {
    const tab = tabOf(entry, now);
    if (tab) tabs[tab].push(entry);
  }
  tabs.new.sort((a, b) => a.at - b.at);
  tabs.making.sort((a, b) => due(a) - due(b) || a.at - b.at);
  tabs.ready.sort((a, b) => Number(Boolean(a.marks.gotAt)) - Number(Boolean(b.marks.gotAt))
    || (a.marks.gotAt ?? readySortKey(a)) - (b.marks.gotAt ?? readySortKey(b)));
  tabs.later.sort((a, b) => a.booked!.start - b.booked!.start || a.at - b.at);
  return tabs;
}

/** An order that still waits for an answer (not one the customer cancelled or that was opened again from its link). */
export const answerable = (entry: Entry): boolean => Boolean(entry.id && entry.order) && entry.marks.state !== "cancelled" && !entry.test;

/** Minutes past the customer's countdown (negative: minutes left), or null when the order has none. */
export const overdue = (entry: Entry, now: number): number | null => entry.order?.readyInMinutes && madeFrom(entry)
  ? -Math.ceil((madeFrom(entry)! + entry.order.readyInMinutes * 60_000 - now) / 60_000) : null;
