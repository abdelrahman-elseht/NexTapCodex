// Owns the owner wizard's own state routes: the owner's display name (the welcome step, `PUT /owner/profile-name`, validators only) and the wizard's progress per page
// (`GET` and `PUT .../onboarding/progress`: the step, the status of each prefilled field, the skipped steps, whether the AI path is available, published, template chosen). Not tier-gated:
// the fill-it-myself path works on every tier. Excludes the AI routes (owner-onboarding.ts) and the storage rules (domain/onboarding-progress.ts, domain/owner-display-name.ts).
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { authenticateOwner } from "../security/identity";
import { setOwnerDisplayName } from "../domain/owner-display-name";
import { getOnboardingProgress, progressRequestSchema, saveOnboardingProgress } from "../domain/onboarding-progress";
import { onboardingModelsConfigured, onboardingModelsFactory } from "../onboarding/models";
import { authorizeOwnerRoute, input } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const progress = "/owner/businesses/:businessId/pages/:pageId/onboarding/progress";

/** Any signed-in owner may set their own name (it belongs to the identity, not to a business). 200 `{ displayName }`; 400 `invalid_display_name`. */
router.put("/owner/profile-name", authenticateOwner, async (context) => {
  context.header("cache-control", "private, no-store");
  const body = await input(context, z.object({ displayName: z.string().max(400) }).strict());
  return context.json({ displayName: await setOwnerDisplayName(context.env.DB, context.get("ownerActor")!.identityId, body.displayName) });
});

const read = (context: Parameters<typeof authorizeOwnerRoute>[0]) => getOnboardingProgress(context.env.DB,
  { businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }, onboardingModelsConfigured(onboardingModelsFactory.make(context.env)));

router.get(progress, async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:read");
  if (denied) return denied;
  return context.json(await read(context));
});

/** Replaces the stored step, field statuses and (when sent) skipped steps, or with `merge: true` changes only the parts sent (the wizard's auto-save); `done` sets `completedAt`, publishing never does. 409 `revision_conflict` when a `seen` body is older than the stored progress. */
router.put(progress, async (context) => {
  const denied = await authorizeOwnerRoute(context, "page:edit");
  if (denied) return denied;
  const saved = await saveOnboardingProgress(context.env.DB, { businessId: context.req.param("businessId") ?? "", pageId: context.req.param("pageId") ?? "" }, await input(context, progressRequestSchema));
  if (!saved) return context.json({ error: "revision_conflict" }, 409);
  return context.json(await read(context));
});

export default router;
