// Owns "Stop orders" over HTTP: read and set for the owner app (page:edit on an operating page, as the neighbouring order
// routes) and for a cashier phone through its counter session (routes/owner-counter.ts). Stopping is tier 2 and up, as live
// orders are; turning on again is open on every tier, so a move down never leaves a type stuck. A change works at once: the
// page's static copies are synced and purged, with no publish. Each answer is the state (running stops, café time zone, the
// live page's order types, whether it reads stops) plus `canStop` for the tier. Rules and storage: domain/order-stops.ts. Mounted from
// routes/owner-late-orders.ts, behind the same /owner/* cashier gate.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { featureMinimumTier, requireFeature, tierHasFeature } from "../domain/entitlements";
import { orderStopAlertDue } from "../bot/notices";
import { clearOrderStops, ORDER_STOP_TYPES, readOrderStops, STOP_DURATIONS, writeOrderStops, type StopChangeInput } from "../domain/order-stops";
import { queueStaticPageStatement, refreshStaticPage } from "../domain/public-static-host";
import { requireCounter } from "./owner-counter";
import { branchAccess } from "./owner-pager";
import { input, type OwnerContext } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const page = "/owner/businesses/:businessId/pages/:pageId";

const type = z.enum([...ORDER_STOP_TYPES, "all"]);
const change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("stop"), type, duration: z.enum(STOP_DURATIONS) }).strict(),
  z.object({ action: z.literal("resume"), type }).strict(),
]);

/** What both screens read: the state and whether this tier may stop (turning on is open on every tier). */
async function answer(context: OwnerContext, planTier: string | null) {
  context.header("cache-control", "private, no-store");
  const state = await readOrderStops(context.env.DB, context.req.param("businessId") ?? "", context.req.param("pageId") ?? "", new Date());
  return context.json({ ...state, canStop: tierHasFeature(planTier, "cashierRing") });
}

/** Saves the change with the page's queue row (the cron repairs a sync that fails), then syncs the static copies. */
async function apply(context: OwnerContext, body: z.infer<typeof change>, actor: StopChangeInput["actor"], planTier: string | null) {
  const db = context.env.DB, businessId = context.req.param("businessId") ?? "", pageId = context.req.param("pageId") ?? "", now = new Date();
  const state = await readOrderStops(db, businessId, pageId, now);
  const target = { businessId, pageId, type: body.type, now, actor, also: [queueStaticPageStatement(db, pageId, now.toISOString()), orderStopAlertDue(db, businessId, now)] };
  const stops = body.action === "stop"
    ? await writeOrderStops(db, { ...target, duration: body.duration, timezone: state.timezone, offered: state.orderTypes })
    : await clearOrderStops(db, target);
  await refreshStaticPage(context.env, pageId);
  context.header("cache-control", "private, no-store");
  return context.json({ ...state, stops, canStop: tierHasFeature(planTier, "cashierRing") });
}

router.get(page + "/order-stops", async (context) => {
  const access = await branchAccess(context);
  return "denied" in access ? access.denied : answer(context, access.planTier);
});

router.put(page + "/order-stops", async (context) => {
  const access = await branchAccess(context);
  if ("denied" in access) return access.denied;
  const body = await input(context, change);
  if (body.action === "stop") requireFeature(access.planTier, "cashierRing");
  return apply(context, body, { id: context.get("ownerActor")!.identityId, details: { by: "owner_app" } }, access.planTier);
});

router.get(page + "/counter/order-stops", async (context) => {
  const denied = await requireCounter(context, "phone");
  return denied ?? answer(context, context.get("counterPlanTier") ?? null);
});

router.put(page + "/counter/order-stops", async (context) => {
  const denied = await requireCounter(context, "phone");
  if (denied) return denied;
  const lock = context.get("counterLock")!;
  if (!lock.cashierId) return context.json({ error: "cashier_sign_in_required" }, 401);
  const body = await input(context, change);
  if (body.action === "stop" && !tierHasFeature(context.get("counterPlanTier"), "cashierRing")) {
    return context.json({ error: "feature_not_entitled", feature: "cashierRing", requiredTier: featureMinimumTier("cashierRing") }, 403);
  }
  return apply(context, body, { id: lock.cashierId, details: { by: "cashier", cashier: lock.cashierName, phone: lock.label } },
    context.get("counterPlanTier") ?? null);
});

export default router;
