// Owns the owner app's Share route: one branch page's profile QR details (canonical /b/{slug} address, live state, the
// business's QR style and brand logo file). Mounted in routes/domain.ts after the owner router, whose middleware signs the
// owner in. The QR is drawn in the browser; this route never renders it. Rules live in domain/qr-share.ts.
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";
import { getBusinessQrShare } from "../domain/qr-share";
import { authorizeOwnerRoute } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const owner = "/owner/businesses/:businessId/pages/:pageId";
const router = new Hono<App>();

router.get(owner + "/share", async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:read");
  if (denied) return denied;
  const share = await getBusinessQrShare(context.env, context.req.param("businessId") ?? "", context.req.param("pageId") ?? "");
  const page = share.pages[0];
  if (!page) return context.json({ error: "not_found" }, 404);
  // The style is staff's; owners only read it. The logo comes from the existing preview media route.
  return context.json({ businessName: share.businessName, style: share.style, logoFile: share.logoFile, page });
});

export default router;
