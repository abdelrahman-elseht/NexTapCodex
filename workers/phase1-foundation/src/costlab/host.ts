// Cost lab only (Worker nextap-costlab, made and deleted by scripts/costlab/run.mjs): the demo's owner Worker with the plan's
// changes switched on, for measuring Cloudflare usage per order. Header x-lab-mode: d1 runs the current code instead.
// /costlab/* needs the run's own secret; /api/visit/:slug is the tap counter (one Analytics Engine point per action).
import demo from "../demo-host";
import type { Env } from "../env";
import type { ExecutionContext } from "@cloudflare/workers-types";
import { lab, labStub } from "./hook";
import type { OrderGuardObject } from "./guard-object";

export { OrderGuardObject } from "./guard-object";

type LabEnv = Env & { DEMO_APP?: string; GUARD: DurableObjectNamespace<OrderGuardObject>; VISITS: AnalyticsEngineDataset; LAB_SECRET: string };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export default {
  async fetch(request: Request, env: LabEnv, context: ExecutionContext): Promise<Response> {
    lab.ns = request.headers.get("x-lab-mode") === "d1" ? null : env.GUARD;
    const url = new URL(request.url);
    const visit = /^\/api\/visit\/([a-z0-9-]{1,64})$/.exec(url.pathname);
    if (visit && request.method === "POST") {
      const body = await request.json().catch(() => null) as { a?: Record<string, number> } | null;
      for (const [action, count] of Object.entries(body?.a ?? {}).slice(0, 40)) {
        if (/^[a-z0-9:_-]{1,60}$/.test(action) && Number.isInteger(count) && count > 0 && count < 100) {
          env.VISITS.writeDataPoint({ indexes: [visit[1]!], blobs: [action], doubles: [count] });
        }
      }
      return new Response(null, { status: 204 });
    }
    if (url.pathname.startsWith("/costlab/")) {
      if (!env.LAB_SECRET || request.headers.get("x-lab-secret") !== env.LAB_SECRET) return json({ error: "forbidden" }, 403);
      const body = await request.json() as { pageId: string; from?: number; to?: number; before?: number };
      if (url.pathname === "/costlab/rollup") {
        const day = await labStub(body.pageId).rollup(body.from!, body.to!);
        await env.DB.prepare("INSERT OR REPLACE INTO lab_order_daily (page_id,day,json) VALUES (?,?,?)")
          .bind(body.pageId, new Date(body.from!).toISOString().slice(0, 10), JSON.stringify(day)).run();
        return json(day);
      }
      if (url.pathname === "/costlab/prune") return json({ deleted: await labStub(body.pageId).prune(body.before!) });
      return json({ error: "not_found" }, 404);
    }
    return demo.fetch(request, env, context as never);
  },
};
