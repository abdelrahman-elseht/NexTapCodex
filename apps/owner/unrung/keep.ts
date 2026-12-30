// Hands an order that rang no phone to the app's service worker, which keeps it in this phone's order history by the same
// code as a push (public/pager-sw.js). Tested in tests/unit/owner-unrung.test.ts.
import { OWNER_SW_SCOPE, OWNER_SW_URL } from "../app-update";

export type Kept = { kept: true; cancelled: boolean; order: Record<string, unknown>; b: string; p: string };
const ANSWER_WITHIN_MS = 3_000;

function ask<T>(worker: ServiceWorker, type: string, payload: unknown): Promise<T | null> {
  return new Promise((done) => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => { channel.port1.close(); done(null); }, ANSWER_WITHIN_MS);
    channel.port1.onmessage = (event: MessageEvent) => {
      window.clearTimeout(timer);
      channel.port1.close();
      const reply = event.data as (T & { kept?: unknown }) | null;
      done(reply?.kept === true ? reply : null);
    };
    worker.postMessage({ type, payload }, [channel.port2]);
  });
}

async function keep<T>(type: string, payload: unknown): Promise<T | null> {
  try {
    const registration = await navigator.serviceWorker.register(OWNER_SW_URL, { scope: OWNER_SW_SCOPE });
    // newest first: a worker from before this change does not answer, the one waiting to replace it does
    for (const worker of [registration.waiting, registration.installing, registration.active]) {
      const reply = worker ? await ask<T>(worker, type, payload) : null;
      if (reply) return reply;
    }
  } catch { /* no service worker here, or storage refused */ }
  return null;
}

/** Null when this phone could not save it: the order stays on the server and the next connect tries again. */
export const keepHeldOrder = (payload: unknown): Promise<Kept | null> => keep<Kept>("nextap-held-order", payload);

/** A new order as it comes over the connection, before its push: saved like a pushed one. `ring` is what to ring and list
 * (counter-ring/store.ts readOrderMessage); absent when there is nothing to ring for. Null when it could not be saved. */
export const keepLiveOrder = (payload: unknown): Promise<{ ring?: unknown } | null> => keep<{ ring?: unknown }>("nextap-live-order", payload);
