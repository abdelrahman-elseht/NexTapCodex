// Cost lab only: when the lab Worker (costlab/host.ts) sets `lab.ns`, the order guard and the order's loyalty claim live in
// a Durable Object per page (guard-object.ts) instead of D1. The app's own Workers never set it, so they are unchanged.
import type { OrderGuardObject } from "./guard-object";

export const lab: { ns: DurableObjectNamespace<OrderGuardObject> | null; summaries: boolean } = { ns: null, summaries: true };
export const labStub = (pageId: string) => lab.ns!.get(lab.ns!.idFromName(pageId));

/** A time-ordered id (UUIDv7), so new loyalty_events rows land at the end of the table's primary key. */
export function uuidv7(now = Date.now()): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let t = now;
  for (let i = 5; i >= 0; i--) { bytes[i] = t % 256; t = Math.floor(t / 256); }
  bytes[6] = (bytes[6]! & 0x0f) | 0x70; bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const h = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
