// The load test copy's Worker entry: the real hosted front door (app-host.ts) with two lab-only additions, both only for a
// request that carries this run's secret. All simulated guests come from one runner, so without the first every guest of
// a cafe would share one address and the per-address order limit would stop the run: the request may name its guest's
// address. The second says why a 5xx happened (lab-why.ts): in the x-lt-error header, and for a staff tap over the live
// connection, which runs inside the order book object, in the answer's `lt` field. Never deployed anywhere but
// nextap-loadtest*.
import host, { OrderBookObject as Book } from "../../workers/phase1-foundation/src/app-host";
import app from "../../workers/phase1-foundation/src/index";
import { causeOf, caught, seeing, watchEnv } from "./lab-why";

const handled = (app as unknown as { errorHandler: (error: unknown, context: unknown) => Response }).errorHandler;
app.onError(((error: unknown, context: unknown) => { caught(error); return handled(error, context); }) as never);

/** The order book object with its own D1 and objects watched, for the taps it runs itself. */
class LabOrderBook extends Book {
  constructor(ctx: DurableObjectState, env: never) { super(ctx, watchEnv(env as object) as never); }
}
export { LabOrderBook as OrderBookObject };

// set by index.ts, imported above. A tap has no header of its own: the connection it came over was opened by the run.
const inObject = Book.app!;
Book.app = async (request, env, context) => {
  const seen = { prefix: "object: ", notes: [] };
  const response = await seeing.run(seen, async () => inObject(request, env, context));
  if (response.status < 500) return response;
  const body = await response.json().catch(() => ({})) as object;
  return new Response(JSON.stringify({ ...body, lt: causeOf(seen, response.status) }), { status: response.status, headers: response.headers });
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
    const seen = { prefix: "", notes: [] };
    const response = await seeing.run(seen, () => host.fetch(forwarded, watchEnv(env) as never, context as never));
    if (response.status < 500) return response;
    const headers = new Headers(response.headers);
    headers.set("x-lt-error", causeOf(seen, response.status));
    return new Response(response.body, { status: response.status, headers });
  },
  scheduled: host.scheduled,
};
