// Owns owner routes for profile-view settings the inline editors save: order types and Wi-Fi network; excludes catalog, schedule, and Wi-Fi lead routes.
// Mounted in routes/domain.ts. Revision fences come from owner-route-helpers; business rules live in domain/order-modes.ts and domain/wifi-network.ts.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { authorizeOwnerRoute, identifier, input, revision } from "./owner-route-helpers";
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
  const body = await input(context, z.object({ expectedRevision: revision, orderModes: z.array(z.string().max(20)).max(3) }).strict());
  return context.json(await saveOwnerOrderModes(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
    actorId: context.get("ownerActor")!.identityId, expectedRevision: body.expectedRevision, orderModes: body.orderModes,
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
    password: z.string().max(200).nullable(), qrMediaAssetId: identifier.nullable() }).strict());
  const network = validateWifiNetwork({ ssid: body.ssid, password: body.password, qrMediaAssetId: body.qrMediaAssetId });
  return context.json(await saveOwnerWifiNetwork(context.env.DB, {
    businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "",
    actorId: context.get("ownerActor")!.identityId, expectedRevision: body.expectedRevision, network,
  }).then((saved) => ({ ...saved, ...network })));
});

export default router;
