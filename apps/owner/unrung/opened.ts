// The orders that rang no phone which the owner has opened on this device, so the window does not bring them back. The Worker
// keeps such an order's content for a cashier phone, so only this app remembers. Used by owner.tsx.
const KEY = "nextap.owner.unrung.opened";
/** More than a page keeps waiting in a day; the oldest ids go first. */
export const OPENED_KEPT = 100;

export function openedOrders(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : [];
  } catch { return []; }
}

/** `list` with the order in it, saved for the next time the app opens. The same list when it was there already. */
export function keepOpened(list: string[], id: string): string[] {
  if (list.includes(id)) return list;
  const next = [...list, id].slice(-OPENED_KEPT);
  // storage off: remembered until the app closes
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* nothing to do */ }
  return next;
}
