// Owns this phone's marks for the guest's pager (owner, Dec 20): when this phone confirmed an order (the start of the
// countdown staff see) and when it was marked ready, kept in localStorage for two days (at most 300 orders). The server
// keeps the truth (domain/order-book.ts); these only let a card or a list on this phone show the countdown and "Ready"
// without asking it. Nothing here talks to a server.
const KEY = "nextap.owner.readyMarks";
const KEEP_MS = 2 * 86_400_000;
const MAX = 300;

export type ReadyMark = { confirmedAt?: number; readyAt?: number };
type Marks = Record<string, ReadyMark & { t: number }>;

function load(): Marks {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value as Marks : {};
  } catch {
    return {};
  }
}

function store(marks: Marks): void {
  const now = Date.now();
  const kept = Object.entries(marks).filter(([, mark]) => now - mark.t < KEEP_MS).sort((a, b) => b[1].t - a[1].t).slice(0, MAX);
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept))); } catch { /* storage is optional */ }
}

/** This phone's mark for an order, if any. */
export function readyMark(orderId: string): ReadyMark {
  const mark = load()[orderId];
  return mark ? { ...(mark.confirmedAt ? { confirmedAt: mark.confirmedAt } : {}), ...(mark.readyAt ? { readyAt: mark.readyAt } : {}) } : {};
}

/** Notes that this phone confirmed the order (the countdown starts here) or marked it ready. */
export function noteReadyMark(orderId: string, mark: ReadyMark): void {
  const marks = load();
  const before = marks[orderId];
  marks[orderId] = { ...before, ...mark, t: Date.now() };
  store(marks);
}

/** The countdown's time left in ms (negative once it ran out), or null with no countdown for this order on this phone. */
export function readyLeft(order: { readyInMinutes?: number }, mark: ReadyMark, now = Date.now()): number | null {
  if (!order.readyInMinutes || !mark.confirmedAt || mark.readyAt) return null;
  return mark.confirmedAt + order.readyInMinutes * 60_000 - now;
}

/** "12:30", or "-1:15" once it ran out. */
export function countdownText(ms: number): string {
  const seconds = Math.round(Math.abs(ms) / 1000);
  return `${ms < 0 ? "-" : ""}${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The WhatsApp words staff send a pickup or delivery guest when the order is ready (they press send themselves). */
export function readyMessage(ar: boolean, order: { mode?: "delivery" | "pickup"; name?: string; orderNo?: number }): string {
  const hello = order.name ? (ar ? `أهلًا ${order.name}، ` : `Hi ${order.name}, `) : (ar ? "أهلًا، " : "Hi, ");
  const number = order.orderNo ? (ar ? ` رقم ${order.orderNo}` : ` #${order.orderNo}`) : "";
  if (order.mode === "delivery") return ar ? `${hello}طلبك${number} خرج مع المندوب وسيصلك قريبًا.` : `${hello}your order${number} is on its way with the driver.`;
  return ar ? `${hello}طلبك${number} جاهز للاستلام.` : `${hello}your order${number} is ready to pick up.`;
}
