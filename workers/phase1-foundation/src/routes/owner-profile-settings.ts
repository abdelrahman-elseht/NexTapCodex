// Owns owner routes for profile-view settings the inline editors save: order types and Wi-Fi network (with its generated QR SVG); excludes catalog, schedule, and Wi-Fi lead routes.
// Mounted in routes/domain.ts. Revision fences come from owner-route-helpers; business rules live in domain/order-modes.ts and domain/wifi-network.ts.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { afterPrints as after, authorizeOwnerRoute, input, revision } from "./owner-route-helpers";
import { getOwnerOrderModes, saveOwnerOrderModes } from "../domain/order-modes";
import { getOwnerWifiNetwork, saveOwnerWifiNetwork, validateWifiNetwork } from "../domain/wifi-network";

type App = { Bindings: Env; Variables: AppVariables };
const owner = "/owner/businesses/:businessId/pages/:pageId";
const router = new Hono<App>();

router.get(owner + "/order-modes", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:read");
  if (denied) return denied;
  return context.json(await getOwnerOrderModes(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
  }));
});

router.put(owner + "/order-modes", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:edit");
  if (denied) return denied;
  // orderTimes and orderRemote are checked by the domain (parseOrderTimes, parseOrderRemote); an older app version sends none
  const body = await input(context, z.object({ expectedRevision: revision, orderModes: z.array(z.string().max(20)).max(3),
    orderTimes: z.unknown().optional(), orderRemote: z.unknown().optional(), after }).strict());
  return context.json(await saveOwnerOrderModes(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
    actorId: context.get("ownerActor")!.identityId, expectedRevision: body.expectedRevision, orderModes: body.orderModes,
    orderTimes: body.orderTimes, orderRemote: body.orderRemote, after: body.after,
  }));
});

router.get(owner + "/wifi-network", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:read");
  if (denied) return denied;
  context.header("cache-control", "private, no-store");
  return context.json(await getOwnerWifiNetwork(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
  }));
});

router.put(owner + "/wifi-network", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:edit");
  if (denied) return denied;
  context.header("cache-control", "private, no-store");
  const body = await input(context, z.object({ expectedRevision: revision, ssid: z.string().max(200),
    password: z.string().max(200).nullable(), qrSvg: z.string().max(32_000).nullable().optional(), after }).strict());
  const network = validateWifiNetwork(body);
  return context.json(await saveOwnerWifiNetwork(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
    actorId: context.get("ownerActor")!.identityId, expectedRevision: body.expectedRevision, network, after: body.after,
  }).then((saved) => ({ ...saved, ...network })));
});

export default router;
