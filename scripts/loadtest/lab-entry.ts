// The load test copy's Worker entry: the real hosted front door (app-host.ts) with one lab-only addition. All simulated
// guests come from one runner, so without it every guest of a cafe would share one address and the per-address order
// limit would stop the run. A request that carries this run's secret may name its guest's address. Never deployed
// anywhere but nextap-loadtest*.
export { OrderBookObject } from "../../workers/phase1-foundation/src/app-host";
import host from "../../workers/phase1-foundation/src/app-host";

export default {
  async fetch(request: Request, env: Record<string, unknown>, context: unknown): Promise<Response> {
    const ip = request.headers.get("x-lt-ip");
    if (!ip || !env.LOADTEST_KEY || request.headers.get("x-lt-key") !== env.LOADTEST_KEY) return host.fetch(request, env as never, context as never);
    const headers = new Headers(request.headers);
    headers.set("CF-Connecting-IP", ip);
    headers.delete("x-lt-ip");
    headers.delete("x-lt-key");
    return host.fetch(new Request(request, { headers }), env as never, context as never);
  },
  scheduled: host.scheduled,
};
