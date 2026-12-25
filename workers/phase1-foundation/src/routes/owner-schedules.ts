// Owns owner schedule draft, publication, and cancellation routes; excludes scheduler execution.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { cancelSchedule, listSchedules, publishSchedule, saveScheduleDraft } from "../domain/schedules";
import { isScheduleLive, republishAfterScheduleCancel, showPublishedSchedule } from "../domain/schedule-republish";
import { authorizeOwnerRoute, identifier, input, revision } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const owner = "/owner/businesses/:businessId/pages/:pageId";
const router = new Hono<App>();

router.get(owner + "/schedules", async (context) => {
  const denied = await authorizeOwnerRoute(context, "schedule:manage");
  if (denied) return denied;
  const pageId = context.req.param("pageId") ?? "";
  const schedules = await listSchedules(context.env.DB, { businessId: context.req.param("businessId") ?? "", pageId });
  // the café's clock: the screen shows and takes every dated time on it
  const page = await context.env.DB.prepare("SELECT timezone FROM business_pages WHERE id = ?").bind(pageId).first<{ timezone: string | null }>();
  return context.json({ schedules, timezone: page?.timezone || "Africa/Cairo" });
});

router.put(owner + "/schedules/:scheduleId", async (context) => {
  const denied = await authorizeOwnerRoute(context, "schedule:manage");
  if (denied) return denied;
  const body = await input(context, z.object({ kind: z.enum(["weekly_hours", "availability_override", "announcement", "offer"]),
    expectedRevision: z.number().int().nonnegative(), expectedGeneration: z.number().int().nonnegative(),
    timezone: z.string().min(1).max(200), allDay: z.boolean(), localStart: z.string().nullable().optional(),
    localEnd: z.string().nullable().optional(), selectedUtcOffset: z.string().nullable().optional(),
    startsAtUtc: z.string().datetime({ offset: true }).nullable().optional(), endsAtUtc: z.string().datetime({ offset: true }).nullable().optional(),
    draft: z.unknown(), idempotencyKey: identifier }).strict());
  const { localStart, localEnd, selectedUtcOffset, startsAtUtc, endsAtUtc, ...schedule } = body;
  return context.json(await saveScheduleDraft(context.env.DB, { ...schedule,
    ...(localStart !== undefined ? { localStart } : {}), ...(localEnd !== undefined ? { localEnd } : {}),
    ...(selectedUtcOffset !== undefined ? { selectedUtcOffset } : {}), ...(startsAtUtc !== undefined ? { startsAtUtc } : {}),
    ...(endsAtUtc !== undefined ? { endsAtUtc } : {}), businessId: context.req.param("businessId") ?? "",
    pageId: context.req.param("pageId") ?? "", actorId: context.get("ownerActor")!.identityId,
    id: context.req.param("scheduleId") ?? "", updatedAt: new Date().toISOString() }));
});

router.post(owner + "/schedules/:scheduleId/publish", async (context) => {
  const denied = await authorizeOwnerRoute(context, "schedule:manage");
  if (denied) return denied;
  const pagePublishDenied = await authorizeOwnerRoute(context, "page:publish", "schedule-page-publish");
  if (pagePublishDenied) return pagePublishDenied;
  const body = await input(context, z.object({ expectedRevision: revision, expectedGeneration: z.number().int().nonnegative(),
    operationId: identifier, idempotencyKey: identifier,
    // The page editor's offers: they reach guests with the page's next Publish, not at once (Help spec, publish once).
    withPagePublish: z.boolean().optional() }).strict());
  const { withPagePublish, ...request } = body;
  const businessId = context.req.param("businessId") ?? "";
  const actorId = context.get("ownerActor")!.identityId;
  const schedule = await publishSchedule(context.env.DB, { ...request, businessId, actorId,
    pageId: context.req.param("pageId") ?? "", id: context.req.param("scheduleId") ?? "", publishedAt: new Date().toISOString() });
  return context.json(await showPublishedSchedule(context.env, schedule, { businessId, actorId, withPagePublish,
    operationId: body.operationId, idempotencyKey: body.idempotencyKey }));
});

router.post(owner + "/schedules/:scheduleId/cancel", async (context) => {
  const denied = await authorizeOwnerRoute(context, "schedule:manage");
  if (denied) return denied;
  const body = await input(context, z.object({ expectedRevision: revision, expectedGeneration: z.number().int().positive(),
    idempotencyKey: identifier }).strict());
  const businessId = context.req.param("businessId") ?? "";
  const pageId = context.req.param("pageId") ?? "";
  const id = context.req.param("scheduleId") ?? "";
  const actorId = context.get("ownerActor")!.identityId;
  // A live schedule leaves the page when cancelled, which republishes it: that needs publish rights too.
  const live = await isScheduleLive(context.env.DB, { pageId, id });
  if (live) {
    const pagePublishDenied = await authorizeOwnerRoute(context, "page:publish", "schedule-page-publish");
    if (pagePublishDenied) return pagePublishDenied;
  }
  const schedule = await cancelSchedule(context.env.DB, { ...body, businessId, pageId, actorId, id, cancelledAt: new Date().toISOString() });
  if (!live) return context.json(schedule);
  const publication = await republishAfterScheduleCancel(context.env, { businessId, pageId, actorId, idempotencyKey: body.idempotencyKey });
  return context.json({ ...schedule, publication });
});

export default router;
