// Owns authorized owner routes for pager subscriptions on operating pages (see domain/operating-pages); excludes push sending and UI workflows.
import { Hono } from "hono";
import type { Context } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { counterRingsRemote, deletePagerSubscription, listPagerSubscriptions, pagerTableCount, setCounterRingsRemote, setPagerTableCount, updatePagerSubscription, upsertPagerSubscription } from "../domain/pager-subscriptions";
import { formatTableList, maxTableCount, parseTableList } from "../domain/pager-tables";
import { authorizeOwnerRoute, input } from "./owner-route-helpers";
import { pagerBackground, pagerPublicKeyCacheBust, sendPager } from "../domain/pager-push";
import { operatingPageCondition } from "../domain/operating-pages";
import { orderBook } from "../domain/order-book";
import { requireFeature, tierHasFeature, type PlanFeature } from "../domain/entitlements";
import { confirmAnswer, confirmStampInput } from "./owner-loyalty";
import { cancelAnswer, checkAnswer, laterAnswer, markAnswer, readyAnswer, startAnswer } from "./order-made";

type App = { Bindings: Env; Variables: AppVariables };
const owner = "/owner/businesses/:businessId/pages/:pageId";
const router = new Hono<App>();
export const subscriptionInput = z.object({
  endpoint: z.string().url().max(2048).refine((value) => value.startsWith("https://"), "https_required"),
  keys: z.object({ p256dh: z.string().regex(/^[A-Za-z0-9_-]+$/).max(128), auth: z.string().regex(/^[A-Za-z0-9_-]+$/).max(64) }).strict(),
}).strict();

/** Owner routes for in-store operations (pager, loyalty): page:edit on an operating page, and, when a feature is named,
 *  a business tier that includes it (403 `feature_not_entitled` with the tier it needs; domain/entitlements.ts). The tier
 *  comes in the same query as the page. */
export async function branchAccess(context: Context<App>, feature?: PlanFeature, fences?: (name: string) => string | undefined): Promise<{ denied: Response } | { planTier: string | null }> {
  // both read at once; the refusal comes first, as before
  const [denied, page] = await Promise.all([authorizeOwnerRoute(context, "page:edit", undefined, undefined, fences), context.env.DB.prepare(`SELECT b.plan_tier AS planTier FROM business_pages p JOIN businesses b ON b.id=p.business_id
    WHERE p.id=? AND p.business_id=? AND ${operatingPageCondition("p")} AND p.deleted_at IS NULL AND p.archived_at IS NULL`)
    .bind(context.req.param("pageId") ?? "", context.req.param("businessId") ?? "").first<{ planTier: string | null }>()]);
  if (denied) return { denied };
  if (!page) return { denied: await context.notFound() };
  if (feature) requireFeature(page.planTier, feature);
  return { planTier: page.planTier };
}

export async function authorizeBranch(context: Context<App>, feature?: PlanFeature): Promise<Response | null> {
  const access = await branchAccess(context, feature);
  return "denied" in access ? access.denied : null;
}

router.get(owner + "/pager/subscriptions", async (context) => {
  const access = await branchAccess(context);
  if ("denied" in access) return access.denied;
  const pageId = context.req.param("pageId") ?? "";
  const [subscriptions, tableCount, counterRingRemote] = await Promise.all([listPagerSubscriptions(context.env.DB, pageId, access.planTier), pagerTableCount(context.env.DB, pageId),
    counterRingsRemote(context.env.DB, pageId)]);
  return context.json({ subscriptions, tableCount, counterRingRemote, vapidPublicKey: context.env.VAPID_PUBLIC_KEY ?? null });
});

router.post(owner + "/pager/test-ring", async (context) => {
  const denied = await authorizeBranch(context, "cashierRing");
  if (denied) return denied;
  await input(context, z.object({}).strict());
  if (!context.env.VAPID_PUBLIC_KEY || !context.env.VAPID_PRIVATE_KEY || !context.env.VAPID_SUBJECT) {
    console.error("pager_not_configured"); return context.json({ error: "pager_not_configured" }, 503);
  }
  const result = await sendPager(context.env.DB, context.req.param("pageId") ?? "", { kind: "test", businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" },
    { publicKey: context.env.VAPID_PUBLIC_KEY, privateKey: context.env.VAPID_PRIVATE_KEY, subject: context.env.VAPID_SUBJECT }, fetch, null, pagerBackground(() => context.executionCtx));
  // Owner-facing codes: no device connected yet, or every connected device failed to take the ring.
  if (result.delivered) return context.json({ accepted: true }, 202);
  return context.json({ error: result.failed ? "ring_failed" : "no_devices" }, 503);
});

router.post(owner + "/pager/subscriptions", async (context) => {
  const access = await branchAccess(context, "cashierRing");
  if ("denied" in access) return access.denied;
  const body = await input(context, subscriptionInput);
  // Tier 2 rings one phone; a second phone is a tier 3 staff extra.
  const result = await upsertPagerSubscription(context.env.DB, { pageId: context.req.param("pageId") ?? "",
    endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth, now: new Date().toISOString(), planTier: access.planTier });
  pagerPublicKeyCacheBust(context.req.param("pageId") ?? "");
  return context.json({ id: result.id }, result.created ? 201 : 200);
});

router.delete(owner + "/pager/subscriptions/:subscriptionId", async (context) => {
  // Removing a phone stays open on every tier, so a business that moved down a tier can still clear its phones.
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  await deletePagerSubscription(context.env.DB, context.req.param("pageId") ?? "", context.req.param("subscriptionId") ?? "");
  pagerPublicKeyCacheBust(context.req.param("pageId") ?? "");
  return context.body(null, 204);
});

// The table count: guests can order for tables 1 to this number; null removes the limit. Lowering it trims sections.
router.put(owner + "/pager/settings", async (context) => {
  const denied = await authorizeBranch(context, "cashierRing");
  if (denied) return denied;
  const body = await input(context, z.object({ tableCount: z.number().int().min(1).max(maxTableCount).nullable() }).strict());
  const pageId = context.req.param("pageId") ?? "";
  const result = await setPagerTableCount(context.env.DB, pageId, body.tableCount, new Date().toISOString());
  pagerPublicKeyCacheBust(pageId);
  return context.json({ tableCount: body.tableCount, clipped: result.clipped });
});

// Counter mode on this page: ring on a loop for delivery and pickup orders too (true, the default) or only for table orders.
// Owner app only (page:edit); a cashier-mode phone is locked out of owner routes.
router.put(owner + "/pager/counter-settings", async (context) => {
  const denied = await authorizeBranch(context, "cashierRing");
  if (denied) return denied;
  const body = await input(context, z.object({ ringRemote: z.boolean() }).strict());
  await setCounterRingsRemote(context.env.DB, context.req.param("pageId") ?? "", body.ringRemote, new Date().toISOString());
  return context.json({ counterRingRemote: body.ringRemote });
});

// A phone's name and waiter section; `tables` null means the phone takes every table, left out keeps the saved section
// (below tier 3 the owner app sends the name alone, so a move down loses no section).
router.patch(owner + "/pager/subscriptions/:subscriptionId", async (context) => {
  const access = await branchAccess(context, "cashierRing");
  if ("denied" in access) return access.denied;
  const body = await input(context, z.object({
    label: z.string().trim().max(40).regex(/^[^\p{Cc}]*$/u).nullable(),
    tables: z.string().max(600).nullable().optional(),
  }).strict());
  // A waiter section (tables for one phone) is a tier 3 staff extra; naming the phone is not.
  if (body.tables !== null && body.tables !== undefined) requireFeature(access.planTier, "staffExtras");
  const pageId = context.req.param("pageId") ?? "";
  let tables: string | null | undefined = body.tables === undefined ? undefined : null;
  if (body.tables !== null && body.tables !== undefined) {
    const parsed = parseTableList(body.tables, await pagerTableCount(context.env.DB, pageId));
    if (!parsed.ok) return context.json({ error: parsed.error === "out_of_range" ? "tables_out_of_range" : "tables_invalid" }, 422);
    tables = formatTableList(parsed.tables);
  }
  const updated = await updatePagerSubscription(context.env.DB, pageId, context.req.param("subscriptionId") ?? "",
    { label: body.label ? body.label : null, tables, now: new Date().toISOString() });
  if (!updated) return context.notFound();
  pagerPublicKeyCacheBust(pageId);
  return context.json({ id: context.req.param("subscriptionId"), label: body.label ? body.label : null, ...(tables === undefined ? {} : { tables }) });
});

// Staff confirmed a guest order ("done", which frees its table's place and closes the guest's order) or marked it fake
// ("ignore", which flags the phone's next orders). The first confirm wins: a later one answers 200 with who confirmed it
// (this phone's label, from deviceId, its pager subscription on this page) or that the guest cancelled it.
// "ready" tells the guest that a confirmed order is ready, and "check" only reads the order's state (order-made.ts).
router.post(owner + "/pager/orders/:orderId", async (context) => {
  const access = await branchAccess(context, "cashierRing");
  if ("denied" in access) return access.denied;
  // stamp: Confirm also gives the guest's loyalty stamp when its conditions are met (routes/owner-loyalty.ts confirmAnswer);
  // without it (an older owner app) the order is only confirmed.
  const body = await input(context, z.object({ action: z.enum(["done", "ignore", "start", "ready", "check"]), deviceId: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/).optional(), stamp: confirmStampInput.optional() }).strict());
  const orderId = context.req.param("orderId") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(orderId)) return context.notFound();
  const pageId = context.req.param("pageId") ?? "";
  if (body.action === "ready") return readyAnswer(context, pageId, orderId);
  if (body.action === "check") return checkAnswer(context, pageId, orderId);
  const label = (body.action === "done" || body.action === "start") && body.deviceId ? await context.env.DB.prepare("SELECT label FROM pager_push_subscriptions WHERE page_id=? AND id=?")
    .bind(pageId, body.deviceId).first<{ label: string | null }>() : null;
  if (body.action === "done" && body.stamp) {
    return confirmAnswer(context, orderId, label?.label ?? "", { businessId: context.req.param("businessId") ?? "", pageId, cashierId: null, cashierName: "Owner app" }, body.stamp,
      tierHasFeature(access.planTier, "loyalty") ? null : "feature_not_entitled");
  }
  const actor = { businessId: context.req.param("businessId") ?? "", pageId, cashierId: null, cashierName: "Owner app" };
  if (body.action === "start") return startAnswer(context, actor, orderId, label?.label ?? "Owner app");
  const result = await orderBook(context.env, pageId).mark(orderId, body.action, label?.label ?? "");
  return markAnswer(context, actor, orderId, body.action, result);
});

// The booked orders (order-made.ts laterAnswer), for the owner app's own alerts.
router.get(owner + "/pager/orders/later", async (context) => {
  const denied = await authorizeBranch(context, "cashierRing");
  return denied ?? laterAnswer(context, context.req.param("pageId") ?? "");
});

// Staff cancel an order they confirmed within a day of it coming (not received, or it never happened): its stamps go back.
router.post(owner + "/pager/orders/:orderId/cancel", async (context) => {
  const denied = await authorizeBranch(context, "cashierRing");
  if (denied) return denied;
  await input(context, z.object({}).strict());
  const orderId = context.req.param("orderId") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(orderId)) return context.notFound();
  return cancelAnswer(context, { businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }, orderId, "Owner app");
});

export default router;
