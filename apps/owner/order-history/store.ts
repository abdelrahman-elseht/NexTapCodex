// Owns this phone's order history in IndexedDB: listing, Done/Ignored/Stamped/Cancelled, guest-cancel and ready marks, and clearing. Orders are written by
// public/pager-sw.js when their push arrives (even with the app closed); the database, store and index names, the
// 60 days and the 5,000 cap are written there too and must match. Nothing here talks to a server.
import { cleanPagerOrder, type PagerOrder } from "../screens/pager-order";
import { KEPT_CHANGED } from "./changed";

export const KEEP_DAYS = 60;
export const KEEP_MAX = 5000;

const STATES = ["done", "ignored", "stamped", "cancelled"] as const;
export type KeptState = (typeof STATES)[number];
/** doneAt: when this phone confirmed it; readyAt: when it was marked ready (on this phone, or learned from the Worker); gotAt: when
 * the guest said they have it, on this phone's clock (when it learned of it, from a Worker that does not say); notGotAt: staff said on this phone that it was not picked up after all; closedAt: staff closed it on the list of orders being made. byGuest: a "cancelled" the guest
 * did, while it waited (staff's own cancel, and rows kept before this field, have none). */
export type KeptOrder = PagerOrder & { key: string; pageId: string; state?: KeptState; byGuest?: true; /** It rang no phone, or this phone was away when it came (unrung/). */ unrung?: true; doneAt?: number; readyAt?: number; gotAt?: number; closedAt?: number; notGotAt?: number };
/** How long the list of orders being made keeps an order: from its confirm, and once ready from then, as the guest's card does. */
export const LIST_MS = 2 * 3_600_000;
/** Still on the list with something to happen: confirmed here, in time, and the guest has not said they have it. A booked order
 * waits for its start (../later/) before it is being made. */
export const awaitsGuest = (order: KeptOrder, now: number): boolean => Boolean(order.id) && (order.state === "done" || order.state === "stamped")
  && !order.gotAt && !order.closedAt && !(order.start && !order.readyAt && now < order.start && (order.doneAt ?? 0) < order.start) && now - (order.readyAt ?? order.doneAt ?? order.receivedAt) < LIST_MS;
/** Not answered on this phone, and recent: its guest may have cancelled it. */
const unanswered = (order: KeptOrder, now: number): boolean => Boolean(order.id) && !order.state && !order.readyAt && !order.gotAt && now - order.receivedAt < LIST_MS;
const stateOf = (value: unknown) => STATES.find((state) => state === value);
export { KEPT_CHANGED };
const changed = () => { globalThis.window?.dispatchEvent?.(new Event(KEPT_CHANGED)); };

const keptOrder = (row: Record<string, unknown>, pageId: string): KeptOrder => {
  const state = stateOf(row.state);
  return { ...cleanPagerOrder(row), key: row.k as string, pageId, ...(state ? { state } : {}), ...(row.byGuest === true ? { byGuest: true as const } : {}), ...(row.unrung === true ? { unrung: true as const } : {}),
    ...(typeof row.doneAt === "number" ? { doneAt: row.doneAt } : {}), ...(typeof row.readyAt === "number" ? { readyAt: row.readyAt } : {}),
    ...(typeof row.gotAt === "number" ? { gotAt: row.gotAt } : {}), ...(typeof row.closedAt === "number" ? { closedAt: row.closedAt } : {}),
    ...(typeof row.notGotAt === "number" ? { notGotAt: row.notGotAt } : {}) };
};

function openHistory(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("no_indexeddb")); return; }
    const open = indexedDB.open("nextap-orders", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("orders", { keyPath: "k" }).createIndex("at", "receivedAt");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new Error("indexeddb_failed"));
  });
}

async function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, finish: (value: T) => void) => void): Promise<T> {
  const db = await openHistory();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("orders", mode);
      let result: T;
      work(tx.objectStore("orders"), (value) => { result = value; });
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("indexeddb_failed"));
    });
  } finally {
    db.close();
  }
}

/** This page's kept orders, newest first. Anything that does not look like an order is skipped. */
export function listKeptOrders(pageId: string): Promise<KeptOrder[]> {
  return withStore<KeptOrder[]>("readonly", (store, finish) => {
    store.index("at").getAll().onsuccess = (event) => {
      const rows = (event.target as IDBRequest<Array<Record<string, unknown>>>).result ?? [];
      finish(rows.filter((row) => row && row.p === pageId && typeof row.k === "string" && !row.stub).reverse().map((row) => keptOrder(row, pageId)));
    };
  });
}

/** Every page's kept orders on this phone, newest first. */
export function listAllKeptOrders(): Promise<KeptOrder[]> {
  return withStore<KeptOrder[]>("readonly", (store, finish) => {
    store.index("at").getAll().onsuccess = (event) => {
      const rows = (event.target as IDBRequest<Array<Record<string, unknown>>>).result ?? [];
      finish(rows.filter((row) => row && typeof row.p === "string" && typeof row.k === "string" && !row.stub).reverse().map((row) => keptOrder(row, row.p as string)));
    };
  });
}

/** While this row is here the phone is signed out and public/pager-sw.js keeps no order (the same name there). */
const SIGNED_OUT_ROW = "signed-out";

/** Signing out: removes the kept orders and leaves the worker its note. `keepBefore`: orders that arrived before it stay,
 * since only this phone has them; null removes all. */
export function forgetOrders(keepBefore: number | null): Promise<void> {
  return withStore<void>("readwrite", (store) => {
    store.openCursor().onsuccess = (event) => {
      const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
      if (!cursor) { store.put({ k: SIGNED_OUT_ROW, stub: true }); return; }
      const row = cursor.value as { receivedAt?: unknown; stub?: unknown };
      if (keepBefore === null || row.stub || !(typeof row.receivedAt === "number" && row.receivedAt < keepBefore)) cursor.delete();
      cursor.continue();
    };
  });
}

/** Signed in again: the worker keeps orders from now on. */
export function keepOrdersAgain(): Promise<void> {
  return withStore<void>("readwrite", (store) => { store.delete(SIGNED_OUT_ROW); });
}

/** This page's kept orders that arrived after `since` (ms), newest first. Reads only those rows. */
export function listKeptSince(pageId: string, since: number): Promise<KeptOrder[]> {
  return withStore<KeptOrder[]>("readonly", (store, finish) => {
    store.index("at").getAll(IDBKeyRange.lowerBound(since)).onsuccess = (event) => {
      const rows = (event.target as IDBRequest<Array<Record<string, unknown>>>).result ?? [];
      finish(rows.filter((row) => row && row.p === pageId && typeof row.k === "string" && !row.stub).reverse().map((row) => keptOrder(row, pageId)));
    };
  });
}

/** For the catch-up over the staff's live connection (../unrung/catch-up.ts): of the orders the Worker names as waiting, those
 * this phone does not hold; and of this page's orders it kept after `since` and still shows as new, those not named, which may
 * have been answered while it was away. */
export function keptSync(pageId: string, waiting: string[], since = Date.now() - 86_400_000): Promise<{ missing: string[]; stale: string[] }> {
  return withStore<{ missing: string[]; stale: string[] }>("readonly", (store, finish) => {
    const missing: string[] = [], stale: string[] = [], named = new Set(waiting);
    finish({ missing, stale });
    for (const orderId of waiting) store.get(orderId).onsuccess = (event) => { if (!(event.target as IDBRequest<unknown>).result) missing.push(orderId); };
    store.index("at").getAll(IDBKeyRange.lowerBound(since)).onsuccess = (event) => {
      for (const row of (event.target as IDBRequest<Array<Record<string, unknown>>>).result ?? []) {
        if (row.p === pageId && !row.stub && typeof row.id === "string" && !named.has(row.id) && !stateOf(row.state) && !row.readyAt && !row.gotAt && !row.closedAt) stale.push(row.id);
      }
    };
  });
}

/** How many of this page's kept orders arrived after `since` (ms). Reads only those rows, for the download reminder. */
export function countKeptSince(pageId: string, since: number): Promise<number> {
  return withStore<number>("readonly", (store, finish) => {
    let count = 0;
    finish(0);
    store.index("at").openCursor(IDBKeyRange.lowerBound(since, true)).onsuccess = (event) => {
      const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
      if (!cursor) { finish(count); return; }
      if ((cursor.value as { p?: unknown }).p === pageId && !(cursor.value as { stub?: unknown }).stub) count += 1;
      cursor.continue();
    };
  });
}

function changeKept(orderId: string, change: (row: Record<string, unknown>) => Record<string, unknown> | null): Promise<void> {
  return withStore<void>("readwrite", (store) => {
    const read = store.get(orderId);
    read.onsuccess = () => {
      const row = read.result as Record<string, unknown> | undefined, next = row && change(row);
      if (next) store.put({ ...row, ...next });
    };
  }).then(changed);
}

/** Marks this phone's copy of an order (kept under its server id). A missing order is left alone. */
export function markKeptOrder(orderId: string, state: KeptState): Promise<void> {
  // Stamped also means done, so a later Done never replaces it; a cancelled order stays cancelled.
  return changeKept(orderId, (row) => row.state === "cancelled" || (row.state === "stamped" && state !== "cancelled") ? null
    : { state, ...(state === "ignored" || row.doneAt ? {} : { doneAt: Date.now() }) });
}

/** Confirmed on another phone, learned as the cashier screen asked: done from `at` (its arrival, so it never counts as
 * freshly confirmed); `closed` when it is too old to show as being made. An order this phone already answered is left alone. */
export const markKeptElsewhere = (orderId: string, at: number, closed: boolean): Promise<void> =>
  changeKept(orderId, (row) => row.state ? null : { state: "done", doneAt: at, ...(closed ? { closedAt: Date.now() } : {}) });

/** This phone marked the order ready. */
export const markKeptReady = (orderId: string): Promise<void> => changeKept(orderId, () => ({ readyAt: Date.now() }));

/** Staff closed it on the list of orders being made. */
export const markKeptClosed = (orderId: string): Promise<void> => changeKept(orderId, () => ({ closedAt: Date.now() }));

/** Staff said "Not picked up" on the cashier's Orders page. `gotAt` stays, as the Worker's answer goes on saying it. */
export const markKeptNotGot = (orderId: string): Promise<void> => changeKept(orderId, () => ({ notGotAt: Date.now() }));

/** What the Worker or a push says of this page's recent orders: which were marked ready, which guests have theirs, and which guests
 * cancelled. Only orders kept on this phone change, each mark is written once, and open screens read again (KEPT_CHANGED). The one
 * place for news that happened elsewhere. An order this phone already answered is never turned into a guest's cancel.
 * `receivedAges`: by id, how long ago in ms the guest said so (an older Worker sends none: now). It is counted back from this
 * phone's own clock, so a wrong clock never gives more than the five minutes left, nor takes an order off early. */
export function markKeptFromWorker(marks: { ready?: string[]; received?: string[]; receivedAges?: Record<string, number>; cancelled?: string[] }): Promise<void> {
  const at = Date.now();
  return withStore<void>("readwrite", (store) => {
    const change = (orderId: string, next: (row: Record<string, unknown>) => Record<string, unknown> | null) => {
      const read = store.get(orderId);
      read.onsuccess = () => { const row = read.result as Record<string, unknown> | undefined, changes = row && next(row); if (changes) store.put({ ...row, ...changes }); };
    };
    const once = (orderId: string, field: "readyAt" | "gotAt", when: number) => change(orderId, (row) => row[field] ? null : { [field]: when });
    marks.ready?.forEach((orderId) => once(orderId, "readyAt", at));
    marks.received?.forEach((orderId) => once(orderId, "gotAt", at - Math.max(0, Number(marks.receivedAges?.[orderId]) || 0)));
    marks.cancelled?.forEach((orderId) => change(orderId, (row) => row.state || row.readyAt || row.gotAt ? null : { state: "cancelled", byGuest: true }));
  }).then(changed);
}

/** Which of these orders their guests cancelled, as this phone knows it. */
export function keptByGuest(orderIds: string[]): Promise<string[]> {
  return withStore<string[]>("readonly", (store, finish) => {
    const found: string[] = [];
    finish(found);
    for (const orderId of orderIds) store.get(orderId).onsuccess = (event) => {
      if ((event.target as IDBRequest<Record<string, unknown> | undefined>).result?.byGuest === true) found.push(orderId);
    };
  });
}

/** How long ago, in ms, the oldest order this page's phone still waits to hear about came (confirmed and not received, or not answered
 * here); 0 when there is none. */
export function oldestAwaitingAge(pageId: string, now = Date.now()): Promise<number> {
  return listKeptSince(pageId, now - 2 * LIST_MS).then((rows) => Math.max(0, ...rows.filter((row) => awaitsGuest(row, now) || unanswered(row, now)).map((row) => now - row.receivedAt)));
}

/** The marks this phone kept for one order (no state when unmarked or not kept). */
export function keptOrderMarks(orderId: string): Promise<KeptMarks> {
  return withStore<KeptMarks>("readonly", (store, finish) => {
    finish({});
    store.get(orderId).onsuccess = (event) => {
      const row = (event.target as IDBRequest<Record<string, unknown> | undefined>).result ?? {}, state = stateOf(row.state);
      finish({ ...(state ? { state } : {}), ...(row.byGuest === true ? { byGuest: true as const } : {}),
        ...(typeof row.doneAt === "number" ? { doneAt: row.doneAt } : {}), ...(typeof row.readyAt === "number" ? { readyAt: row.readyAt } : {}), ...(typeof row.gotAt === "number" ? { gotAt: row.gotAt } : {}) });
    };
  });
}
export type KeptMarks = { state?: KeptState; byGuest?: true; doneAt?: number; readyAt?: number; gotAt?: number };

/** Deletes this page's kept orders on this phone and returns how many went. */
export function clearKeptOrders(pageId: string): Promise<number> {
  return withStore<number>("readwrite", (store, finish) => {
    let removed = 0;
    store.openCursor().onsuccess = (event) => {
      const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
      if (!cursor) { finish(removed); return; }
      const row = cursor.value as { p?: unknown; stub?: unknown };
      if (row.p === pageId) { cursor.delete(); if (!row.stub) removed += 1; }
      cursor.continue();
    };
  });
}
