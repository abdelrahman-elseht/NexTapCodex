// Owns this phone's order history in IndexedDB: listing, Done/Ignored/Stamped/Cancelled marks and clearing. Orders are written by
// public/pager-sw.js when their push arrives (even with the app closed); the database, store and index names, the
// 60 days and the 5,000 cap are written there too and must match. Nothing here talks to a server.
import { cleanPagerOrder, type PagerOrder } from "../screens/pager-order";

export const KEEP_DAYS = 60;
export const KEEP_MAX = 5000;

/** cancelled: staff cancelled the order after confirming it (owner, Dec 20). */
export type KeptState = "done" | "ignored" | "stamped" | "cancelled";
const keptStates: readonly unknown[] = ["done", "ignored", "stamped", "cancelled"];
export type KeptOrder = PagerOrder & { key: string; pageId: string; state?: KeptState };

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
      finish(rows.filter((row) => row && row.p === pageId && typeof row.k === "string").reverse().map((row) => ({
        ...cleanPagerOrder(row), key: row.k as string, pageId,
        ...(keptStates.includes(row.state) ? { state: row.state as KeptState } : {}),
      })));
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

/** Marks this phone's copy of an order (kept under its server id). A missing order is left alone. */
export function markKeptOrder(orderId: string, state: KeptState): Promise<void> {
  return withStore<void>("readwrite", (store) => {
    const read = store.get(orderId);
    read.onsuccess = () => {
      const row = read.result as Record<string, unknown> | undefined;
      // Stamped also means done, so a later Done never replaces it; only a cancel does. Cancelled is the last word.
      if (row && row.state !== "cancelled" && (row.state !== "stamped" || state === "cancelled")) store.put({ ...row, state });
    };
  });
}

/** The Done / Ignored / Stamped mark this phone kept for one order (undefined when unmarked or not kept). */
export function keptOrderState(orderId: string): Promise<KeptState | undefined> {
  return withStore<KeptState | undefined>("readonly", (store, finish) => {
    finish(undefined);
    store.get(orderId).onsuccess = (event) => {
      const state = ((event.target as IDBRequest<Record<string, unknown> | undefined>).result ?? {}).state;
      finish(keptStates.includes(state) ? state as KeptState : undefined);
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
