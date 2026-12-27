// The two ways a screen reaches "Stop orders" (workers/phase1-foundation/src/routes/owner-order-stops.ts): the owner app
// with the owner's session, and a cashier phone through its counter session. Each answers with the state or why not.
import { ownerPath, ownerRequest, ownerRequestErrorCode, OwnerAccessError, OwnerConflictError } from "../api";
import { counterCall, type Answer } from "../screens/counter/counter-api";
import type { OrderStopsAnswer, StopChange, StopsProblem } from "./texts";
import { keepCafeZone } from "../order-history/safety";

export type StopsReply = { data: OrderStopsAnswer } | { problem: StopsProblem };
/** Every answer names the café's time zone, which this phone keeps for the times it shows (order-history/safety.ts). */
function kept(pageId: string, data: OrderStopsAnswer): StopsReply {
  if (data?.timezone) keepCafeZone(pageId, data.timezone);
  return { data };
}

/** `key` names the place: the card reads again when it changes. */
export type OrderStopsSource = { key: string; read(): Promise<StopsReply>; change(change: StopChange): Promise<StopsReply> };

function ownerProblem(error: unknown): StopsProblem {
  if (error instanceof OwnerConflictError) return "conflict";
  if (error instanceof OwnerAccessError) return error.status === 403 ? (error.code === "feature_not_entitled" ? "refused" : "gone") : "failed";
  const code = ownerRequestErrorCode(error);
  return code === "offline" ? "offline" : code === "not_found" || code === "page_not_found" ? "gone" : "failed";
}

export function ownerStopsSource(businessId: string, pageId: string): OrderStopsSource {
  const path = ownerPath(businessId, pageId, "/order-stops");
  const send = (init?: RequestInit): Promise<StopsReply> => ownerRequest<OrderStopsAnswer>(path, init)
    .then((data) => kept(pageId, data), (error: unknown) => ({ problem: ownerProblem(error) }));
  return { key: path, read: () => send(),
    change: (change) => send({ method: "PUT", body: JSON.stringify(change), headers: { "content-type": "application/json" } }) };
}

/** `base` is the cashier phone's counter address; `onSignedOut` returns it to the sign-in when its session is gone. */
export function counterStopsSource(base: string, onSignedOut: () => void): OrderStopsSource {
  const path = `${base}/order-stops`;
  const pageId = decodeURIComponent(/\/pages\/([^/]+)/.exec(base)?.[1] ?? "");
  const reply = (answer: Answer<OrderStopsAnswer>): StopsReply => {
    if (answer.ok) return kept(pageId, answer.data);
    if (answer.status === 401 || answer.error === "counter_required") { onSignedOut(); return { problem: "failed" }; }
    if (answer.error === "offline") return { problem: "offline" };
    if (answer.status === 409) return { problem: "conflict" };
    if (answer.error === "feature_not_entitled") return { problem: "refused" };
    return { problem: answer.status === 403 || answer.status === 404 ? "gone" : "failed" };
  };
  return { key: path, read: () => counterCall<OrderStopsAnswer>(path).then(reply),
    change: (change) => counterCall<OrderStopsAnswer>(path, change, "PUT").then(reply) };
}
