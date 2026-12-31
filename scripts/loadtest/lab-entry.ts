// The load test copy's Worker entry: the real hosted front door (app-host.ts) with three lab-only additions, all only for a
// request that carries this run's secret. All simulated guests come from one runner, so without the first every guest of
// a cafe would share one address and the per-address order limit would stop the run: the request may name its guest's
// address. The second says why a 5xx happened (lab-why.ts): in the x-lt-error header, and for a staff tap over the live
// connection, which runs inside the order book object, in the answer's `lt` field. The third says what each D1 statement
// cost (lab-cost.ts): in the x-lt-cost header, and in a tap's `ltc` field when its message carried the secret. Never
// deployed anywhere but nextap-loadtest*.
import { AsyncLocalStorage } from "node:async_hooks";
import host, { OrderBookObject as Book } from "../../workers/phase1-foundation/src/app-host";
import app from "../../workers/phase1-foundation/src/index";
import { nothingSpent, operationOf, spentText } from "./lab-cost";
import { causeOf, caught, seeing, watchEnv } from "./lab-why";

const handled = (app as unknown as { errorHandler: (error: unknown, context: unknown) => Response }).errorHandler;
app.onError(((error: unknown, context: unknown) => { caught(error); return handled(error, context); }) as never);

/** Set while a message that carried the run's secret is handled: its tap's answer may say what it cost. */
const ofRun = new AsyncLocalStorage<true>();

/** The order book object with its own D1 and objects watched, for the taps it runs itself. */
class LabOrderBook extends Book {
  readonly #key: string | undefined;
  constructor(ctx: DurableObjectState, env: never) {
    super(ctx, watchEnv(env as object) as never);
    this.#key = (env as { LOADTEST_KEY?: string }).LOADTEST_KEY;
  }
  override webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const run = () => super.webSocketMessage(socket, message);
    return this.#key && typeof message === "string" && message.startsWith("call ") && message.includes(this.#key) ? ofRun.run(true, run) : run();
  }
}
export { LabOrderBook as OrderBookObject };

// set by index.ts, imported above. A tap has no header of its own: the connection it came over was opened by the run.
const inObject = Book.app!;
Book.app = async (request, env, context) => {
  const mine = ofRun.getStore() === true, operation = mine ? await operationOf(request) : "";
  const seen = { prefix: "object: ", notes: [], spent: nothingSpent() };
  const response = await seeing.run(seen, async () => inObject(request, env, context));
  const failed = response.status >= 500, cost = mine ? spentText(operation, seen.spent) : "";
  if (!failed && !cost) return response;
  const body = await response.clone().json().catch(() => null) as object | null;
  if (!failed && (typeof body !== "object" || body === null)) return response;
  return new Response(JSON.stringify({ ...body, ...(failed ? { lt: causeOf(seen, response.status) } : {}), ...(cost ? { ltc: cost } : {}) }),
    { status: response.status, headers: response.headers });
};

export default {
  async fetch(request: Request, env: Record<string, unknown>, context: unknown): Promise<Response> {
    if (!env.LOADTEST_KEY || request.headers.get("x-lt-key") !== env.LOADTEST_KEY) return host.fetch(request, env as never, context as never);
    const ip = request.headers.get("x-lt-ip");
    let forwarded = request;
    if (ip) {
      const headers = new Headers(request.headers);
      headers.set("CF-Connecting-IP", ip);
      headers.delete("x-lt-ip");
      headers.delete("x-lt-key");
      forwarded = new Request(request, { headers });
    }
    const operation = await operationOf(forwarded);
    const seen = { prefix: "", notes: [], spent: nothingSpent() };
    const response = await seeing.run(seen, () => host.fetch(forwarded, watchEnv(env) as never, context as never));
    // what runs after this (waitUntil) is not in it
    const cost = spentText(operation, seen.spent);
    if (response.status < 500 && !cost) return response;
    const headers = new Headers(response.headers);
    if (response.status >= 500) headers.set("x-lt-error", causeOf(seen, response.status));
    if (cost) headers.set("x-lt-cost", cost);
    return new Response(response.body, { status: response.status, headers, webSocket: (response as { webSocket?: WebSocket | null }).webSocket ?? null });
  },
  scheduled: host.scheduled,
};
