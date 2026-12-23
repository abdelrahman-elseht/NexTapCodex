// Owns this phone's order history in IndexedDB: listing, Done/Ignored/Stamped/Cancelled and ready marks, and clearing. Orders are written by
// public/pager-sw.js when their push arrives (even with the app closed); the database, store and index names, the
// 60 days and the 5,000 cap are written there too and must match. Nothing here talks to a server.
import { cleanPagerOrder, type PagerOrder } from "../screens/pager-order";

export const KEEP_DAYS = 60;
export const KEEP_MAX = 5000;

const STATES = ["done", "ignored", "stamped", "cancelled"] as const;
export type KeptState = (typeof STATES)[number];
/** doneAt: when this phone confirmed it; readyAt: when it was marked ready (on this phone, or learned from the Worker); gotAt: when
 * this phone learned the guest has it; closedAt: staff closed it on the list of orders being made. */
export type KeptOrder = PagerOrder & { key: string; pageId: string; state?: KeptState; doneAt?: number; readyAt?: number; gotAt?: number; closedAt?: number };
/** How long the list of orders being made keeps an order: from its confirm, and once ready from then, as the guest's card does. */
export const LIST_MS = 2 * 3_600_000;
/** Still on the list with something to happen: confirmed here, in time, and the guest has not said they have it. */
export const awaitsGuest = (order: KeptOrder, now: number): boolean => Boolean(order.id) && (order.state === "done" || order.state === "stamped")
  && !order.gotAt && !order.closedAt && now - (order.readyAt ?? order.doneAt ?? order.receivedAt) < LIST_MS;
const stateOf = (value: unknown) => STATES.find((state) => state === value);
/** Sent on `window` after a mark, so a list on screen reads again. */
export const KEPT_CHANGED = "nextap-kept-orders";
const changed = () => { globalThis.window?.dispatchEvent?.(new Event(KEPT_CHANGED)); };

const keptOrder = (row: Record<string, unknown>, pageId: string): KeptOrder => {
  const state = stateOf(row.state);
  return { ...cleanPagerOrder(row), key: row.k as string, pageId, ...(state ? { state } : {}),
    ...(typeof row.doneAt === "number" ? { doneAt: row.doneAt } : {}), ...(typeof row.readyAt === "number" ? { readyAt: row.readyAt } : {}),
    ...(typeof row.gotAt === "number" ? { gotAt: row.gotAt } : {}), ...(typeof row.closedAt === "number" ? { closedAt: row.closedAt } : {}) };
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
      finish(rows.filter((row) => row && row.p === pageId && typeof row.k === "string").reverse().map((row) => keptOrder(row, pageId)));
    };
  });
}

/** This page's kept orders that arrived after `since` (ms), newest first. Reads only those rows. */
export function listKeptSince(pageId: string, since: number): Promise<KeptOrder[]> {
  return withStore<KeptOrder[]>("readonly", (store, finish) => {
    store.index("at").getAll(IDBKeyRange.lowerBound(since)).onsuccess = (event) => {
      const rows = (event.target as IDBRequest<Array<Record<string, unknown>>>).result ?? [];
      finish(rows.filter((row) => row && row.p === pageId && typeof row.k === "string").reverse().map((row) => keptOrder(row, pageId)));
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
      if ((cursor.value as { p?: unknown }).p === pageId) count += 1;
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

/** This phone marked the order ready. */
export const markKeptReady = (orderId: string): Promise<void> => changeKept(orderId, () => ({ readyAt: Date.now() }));

/** Staff closed it on the list of orders being made. */
export const markKeptClosed = (orderId: string): Promise<void> => changeKept(orderId, () => ({ closedAt: Date.now() }));

/** What the Worker says of this page's recent orders: which were marked ready, and which guests have theirs. Only orders kept on this
 * phone change, and each mark is written once. */
export function markKeptFromWorker(marks: { ready?: string[]; received?: string[] }): Promise<void> {
  const at = Date.now();
  return withStore<void>("readwrite", (store) => {
    const mark = (field: "readyAt" | "gotAt") => (orderId: string) => {
      const read = store.get(orderId);
      read.onsuccess = () => { const row = read.result as Record<string, unknown> | undefined; if (row && !row[field]) store.put({ ...row, [field]: at }); };
    };
    marks.ready?.forEach(mark("readyAt"));
    marks.received?.forEach(mark("gotAt"));
  }).then(changed);
}

/** How long ago, in ms, the oldest order this page's list still waits on came; 0 when it waits on none. */
export function oldestAwaitingAge(pageId: string, now = Date.now()): Promise<number> {
  return listKeptSince(pageId, now - 2 * LIST_MS).then((rows) => Math.max(0, ...rows.filter((row) => awaitsGuest(row, now)).map((row) => now - row.receivedAt)));
}

/** The marks this phone kept for one order (no state when unmarked or not kept). */
export function keptOrderMarks(orderId: string): Promise<{ state?: KeptState; readyAt?: number; gotAt?: number }> {
  return withStore<{ state?: KeptState; readyAt?: number; gotAt?: number }>("readonly", (store, finish) => {
    finish({});
    store.get(orderId).onsuccess = (event) => {
      const row = (event.target as IDBRequest<Record<string, unknown> | undefined>).result ?? {}, state = stateOf(row.state);
      finish({ ...(state ? { state } : {}), ...(typeof row.readyAt === "number" ? { readyAt: row.readyAt } : {}), ...(typeof row.gotAt === "number" ? { gotAt: row.gotAt } : {}) });
    };
  });
}

/** Deletes this page's kept orders on this phone and returns how many went. */
export function clearKeptOrders(pageId: string): Promise<number> {
  return withStore<number>("readwrite", (store, finish) => {
    let removed = 0;
    store.openCursor().onsuccess = (event) => {
      const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
      if (!cursor) { finish(removed); return; }
      if ((cursor.value as { p?: unknown }).p === pageId) { cursor.delete(); removed += 1; }
      cursor.continue();
    };
  });
}
