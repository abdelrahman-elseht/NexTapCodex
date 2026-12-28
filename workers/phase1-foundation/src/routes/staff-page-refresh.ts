// Owns the staff routes that refresh every live page after a deploy (domain/page-refresh-run.ts). Administrators only: the right that
// changes plans, checked against the staff member's stored role on every request. Nothing here is reachable by an owner or a guest.
import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import {
  continuePageRefresh, listRefreshablePages, readPageRefresh, startPageRefresh, stepPageRefresh, stopPageRefresh, undoPageRefreshRun,
} from "../domain/page-refresh-run";
import { requireCapability } from "../security/identity";
import { input } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const root = "/admin/page-refresh";
const mayRefresh = (context: Context<App>) => requireCapability(context, "entitlement:manage");

router.get(root, async (context) => mayRefresh(context) ?? context.json(await readPageRefresh(context.env)));

router.get(`${root}/pages`, async (context) => mayRefresh(context) ?? context.json({ pages: await listRefreshablePages(context.env.DB) }));

router.post(root, async (context) => {
  const denied = mayRefresh(context);
  if (denied) return denied;
  const body = await input(context, z.object({ firstPageId: z.string().min(1).max(200) }).strict());
  return context.json(await startPageRefresh(context.env, { actorId: context.get("actor").subject, firstPageId: body.firstPageId }), 201);
});

const actions = { continue: continuePageRefresh, stop: stopPageRefresh, undo: undoPageRefreshRun } as const;
for (const [name, act] of Object.entries(actions)) {
  router.post(`${root}/:runId/${name}`, async (context) => mayRefresh(context)
    ?? context.json(await act(context.env, { actorId: context.get("actor").subject, runId: context.req.param("runId") ?? "" })));
}
router.post(`${root}/:runId/step`, async (context) => mayRefresh(context) ?? context.json(await stepPageRefresh(context.env, context.req.param("runId") ?? "")));

export default router;
