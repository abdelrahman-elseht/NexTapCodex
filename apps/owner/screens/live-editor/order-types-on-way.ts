// Owns what keeps the two writers of the page draft from refusing each other when both are unanswered as the page closes:
// the screen's own saves (use-profile-draft.ts) carry the order types asked for and not confirmed, and each side names
// what the other may have left stored (domain/drafts.ts `after`). Excludes sending (saves-on-way.ts, page-closing.ts).
import { contentPrint, orderModesPart } from "@/workers/phase1-foundation/src/domain/content-print";
import type { OrderRemote } from "@/workers/phase1-foundation/src/domain/order-later";
import { parseOrderTimes, type OrderTimes } from "@/workers/phase1-foundation/src/domain/order-times";

export type CarriedOrderTypes = { orderModes: string[]; orderTimes: OrderTimes; orderRemote?: OrderRemote | undefined };

/** The most prints the Worker takes (routes/owner.ts). */
const MOST = 16;

type Held = { orderModes?: unknown; orderTimes?: unknown; orderRemote?: unknown };
const part = (held: Held) => {
  try { return orderModesPart(held.orderModes, parseOrderTimes(held.orderTimes), held.orderRemote); } catch { return orderModesPart(held.orderModes, {}, held.orderRemote); }
};

export const orderTypesOnWay = {
  /** The page save to send, and the print to add when it holds an order type change the server has not confirmed. */
  carried<T>(content: T, waiting: CarriedOrderTypes | null): { sent: T; also: string[] } {
    if (!waiting) return { sent: content, also: [] };
    const print = contentPrint(part(waiting));
    if (print === contentPrint(part(content as Held))) return { sent: content, also: [] };
    return { sent: { ...content, ...waiting }, also: [print] };
  },
  /** The order types each unanswered page save holds. */
  sent: (saves: unknown[]): unknown[] => saves.map((content) => part(content as Held)),
  /** A save's `after` with the other writer's prints added. */
  after: (own: string[] | undefined, other: string[]): string[] | undefined =>
    (other.length ? [...(own ?? []), ...new Set(other)].slice(-MOST) : own),
};
