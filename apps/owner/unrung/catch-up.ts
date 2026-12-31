// Catches this phone up on the orders that came while it was not connected (docs/specs/ui-refactor/UNRUNG_ORDERS.md): of those
// the server names as waiting it asks for the ones it does not hold, a few at a time so a long list never freezes the phone,
// and it asks how the ones it still shows as new now stand. The messages are state.ts; use-unrung.ts joins it to the
// connection. Tested with the Worker in tests/integration/phase1-order-vanish.test.ts.
import type { Missed } from "./state";

/** Orders one "want" asks for, and ids one "check" asks about (the Worker's limits, order-book-unrung.ts). */
const WANT_AT_ONCE = 10;
const CHECK_AT_ONCE = 100;
/** A missed order sent longer ago than this is listed and does not ring, so a phone opened in the morning, a new one or a
 * reset one does not ring for yesterday's orders. */
const RINGS_FOR_MS = 60 * 60_000;

export function createCatchUp({ send, look, keep, show }: {
  send: (message: string) => unknown;
  /** Of the orders named as waiting, those this phone does not hold; and those it shows as new that were not named. */
  look: (waiting: string[]) => Promise<{ missing: string[]; stale: string[] }>;
  /** Keeps one order on this phone; `ring`: what to ring and list for it, when there is something (keep.ts keepLiveOrder). */
  keep: (order: Record<string, unknown>) => Promise<{ ring?: unknown } | null>;
  /** One part is kept: these ring (none, when all are old), oldest first, and the lists are read again. */
  show: (rings: unknown[]) => void;
}) {
  /** A later connection's list replaces the one being worked through. */
  let round = 0;
  let queue: string[] = [];
  const answered = new Set<string>();
  const ask = () => { if (queue.length) send(`want ${queue.splice(0, WANT_AT_ONCE).join(" ")}`); };
  return {
    async hello(waiting: string[]): Promise<void> {
      const mine = ++round;
      queue = [];
      answered.clear();
      const found = await look(waiting).catch(() => null);
      if (!found || mine !== round) return;
      for (let at = 0; at < found.stale.length; at += CHECK_AT_ONCE) send(`check ${found.stale.slice(at, at + CHECK_AT_ONCE).join(" ")}`);
      queue = found.missing;
      ask();
    },
    async missed(orders: Missed[], now = Date.now()): Promise<void> {
      const mine = round, rings: Array<{ id: string; ring: unknown }> = [];
      for (const { id, age, order } of orders) {
        // when it was sent, on this phone's clock; `missed`: New keeps it its 24 hours (public/pager-sw.js)
        const kept = await keep({ ...order, at: now - age, missed: 1 });
        if (kept?.ring && age <= RINGS_FOR_MS) rings.push({ id, ring: kept.ring });
      }
      // one answered while it was being saved is kept, and never rung
      show(rings.filter(({ id }) => !answered.has(id)).map(({ ring }) => ring));
      if (mine === round) ask();
    },
    answered(ids: string[]): void { ids.forEach((id) => answered.add(id)); },
  };
}
