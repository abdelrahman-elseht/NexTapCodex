// Owns owner schedule draft, publication, and cancellation routes; excludes scheduler execution.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { hiddenFromGuests, movesEndForGuests, offerNeedsPublish, savedSchedule, type PublishNeed } from "../domain/offer-waiting";
import { cancelSchedule, listSchedules, publishSchedule, saveScheduleDraft } from "../domain/schedules";
import { isScheduleLive, republishAfterScheduleCancel, showPublishedSchedule } from "../domain/schedule-republish";
import { authorizeOwnerRoute, identifier, input, revision, type OwnerContext } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const owner = "/owner/businesses/:businessId/pages/:pageId";
const router = new Hono<App>();
/** A device clock a little ahead of ours still means "now" for someone who cannot set a later start. */
const CLOCK_SLACK_MS = 5 * 60_000;

const mayOffers = (context: OwnerContext) => authorizeOwnerRoute(context, "catalog:offers_edit", "offers");
const mayPublishPage = (context: OwnerContext) => authorizeOwnerRoute(context, "page:publish", "schedule-page-publish");
const needsPublish = (context: OwnerContext, need: PublishNeed) => context.json({ error: need }, 403);
const isStale = async (denied: Response) => (await denied.clone().json() as { error?: string }).error === "stale_revision";

/** Planned changes (`schedule:manage`) covers every schedule; the Offers switch (`catalog:offers_edit`) covers offers only. */
async function authorizeSchedules(context: OwnerContext): Promise<{ denied: Response } | { offersOnly: boolean }> {
  const planned = await authorizeOwnerRoute(context, "schedule:manage");
  if (!planned) return { offersOnly: false };
  const offers = await mayOffers(context);
  if (!offers) return { offersOnly: true };
  return { denied: await isStale(offers) ? offers : planned };
}

async function kindOf(context: OwnerContext): Promise<string | undefined> {
  const row = await context.env.DB.prepare("SELECT schedule_kind AS kind FROM page_schedules WHERE id = ? AND page_id = ?")
    .bind(context.req.param("scheduleId") ?? "", context.req.param("pageId") ?? "").first<{ kind: string }>();
  return row?.kind;
}

/** For someone refused `page:publish`: whether this is an offer they may still handle under the Offers switch. The answer
 *  is the refusal to send when it is not. */
async function offerWithoutPublish(context: OwnerContext, offersOnly: boolean, denied: Response): Promise<Response | null> {
  if (await isStale(denied) || await kindOf(context) !== "offer") return denied;
  return !offersOnly && await mayOffers(context) ? denied : null;
}

router.get(owner + "/schedules", async (context) => {
  const access = await authorizeSchedules(context);
  if ("denied" in access) return access.denied;
  const pageId = context.req.param("pageId") ?? "";
  const schedules = await listSchedules(context.env.DB, { businessId: context.req.param("businessId") ?? "", pageId });
  // the café's clock: the screen shows and takes every dated time on it
  const page = await context.env.DB.prepare("SELECT timezone FROM business_pages WHERE id = ?").bind(pageId).first<{ timezone: string | null }>();
  return context.json({ schedules: access.offersOnly ? schedules.filter((schedule) => schedule.kind === "offer") : schedules,
    timezone: page?.timezone || "Africa/Cairo" });
});

router.put(owner + "/schedules/:scheduleId", async (context) => {
  const access = await authorizeSchedules(context);
  if ("denied" in access) return access.denied;
  const body = await input(context, z.object({ kind: z.enum(["weekly_hours", "availability_override", "announcement", "offer"]),
    expectedRevision: z.number().int().nonnegative(), expectedGeneration: z.number().int().nonnegative(),
    timezone: z.string().min(1).max(200), allDay: z.boolean(), localStart: z.string().nullable().optional(),
    localEnd: z.string().nullable().optional(), selectedUtcOffset: z.string().nullable().optional(),
    startsAtUtc: z.string().datetime({ offset: true }).nullable().optional(), endsAtUtc: z.string().datetime({ offset: true }).nullable().optional(),
    draft: z.unknown(), idempotencyKey: identifier }).strict());
  const { localStart, localEnd, selectedUtcOffset, startsAtUtc: sentStart, endsAtUtc, ...schedule } = body;
  let startsAtUtc = sentStart;
  if (access.offersOnly && schedule.kind !== "offer") return context.json({ error: "forbidden" }, 403);
  const scope = { pageId: context.req.param("pageId") ?? "", id: context.req.param("scheduleId") ?? "" };
  const isOffer = schedule.kind === "offer";
  const saved = await savedSchedule(context.env.DB, scope);
  const movesEnd = await movesEndForGuests(context.env.DB, scope, saved, { endsAtUtc, timezone: schedule.timezone });
  const ahead = startsAtUtc ? Date.parse(startsAtUtc) - Date.now() : 0;
  const clockAhead = isOffer && ahead > 0 && ahead <= CLOCK_SLACK_MS;
  // Only a save that could reach guests, or one made under the Offers switch, asks for the Publish right.
  if (access.offersOnly || movesEnd || clockAhead || (isOffer && saved?.published)) {
    const denied = await mayPublishPage(context);
    if (denied) {
      // Anything but a plain "no" (a stale or missing fence) goes back as it is, so it is not read as a missing right.
      if (denied.status !== 403 || await isStale(denied)) return denied;
      if (movesEnd) return needsPublish(context, "needs_publish_end");
      if (clockAhead && (access.offersOnly || !await mayOffers(context))) startsAtUtc = new Date().toISOString();
      if (isOffer && (access.offersOnly || saved?.published)) {
        const need = localStart || localEnd ? "needs_publish_later"
          : await offerNeedsPublish(context.env.DB, { ...scope, startsAtUtc, endsAtUtc, now: Date.now() });
        if (need) return needsPublish(context, need);
      }
    }
  }
  return context.json(await saveScheduleDraft(context.env.DB, { ...schedule,
    ...(localStart !== undefined ? { localStart } : {}), ...(localEnd !== undefined ? { localEnd } : {}),
    ...(selectedUtcOffset !== undefined ? { selectedUtcOffset } : {}), ...(startsAtUtc !== undefined ? { startsAtUtc } : {}),
    ...(endsAtUtc !== undefined ? { endsAtUtc } : {}), businessId: context.req.param("businessId") ?? "",
    pageId: context.req.param("pageId") ?? "", actorId: context.get("ownerActor")!.identityId,
    id: context.req.param("scheduleId") ?? "", updatedAt: new Date().toISOString() }));
});

router.post(owner + "/schedules/:scheduleId/publish", async (context) => {
  const access = await authorizeSchedules(context);
  if ("denied" in access) return access.denied;
  if (access.offersOnly && await kindOf(context) !== "offer") return context.json({ error: "forbidden" }, 403);
  const pagePublishDenied = await mayPublishPage(context);
  if (pagePublishDenied) {
    const refused = await offerWithoutPublish(context, access.offersOnly, pagePublishDenied);
    if (refused) return refused;
  }
  const body = await input(context, z.object({ expectedRevision: revision, expectedGeneration: z.number().int().nonnegative(),
    operationId: identifier, idempotencyKey: identifier,
    // The page editor's offers: they reach guests with the page's next Publish, not at once (Help spec, publish once).
    withPagePublish: z.boolean().optional() }).strict());
  const { withPagePublish, ...request } = body;
  if (pagePublishDenied) {
    const scope = { pageId: context.req.param("pageId") ?? "", id: context.req.param("scheduleId") ?? "" };
    const times = await context.env.DB.prepare("SELECT starts_at_utc AS startsAtUtc, ends_at_utc AS endsAtUtc FROM page_schedules WHERE id = ? AND page_id = ?")
      .bind(scope.id, scope.pageId).first<{ startsAtUtc: string | null; endsAtUtc: string | null }>();
    const need = await offerNeedsPublish(context.env.DB, { ...scope, startsAtUtc: times?.startsAtUtc, endsAtUtc: times?.endsAtUtc, now: Date.now() })
      ?? (withPagePublish ? null : "needs_publish_now");
    if (need) return needsPublish(context, need);
  }
  const businessId = context.req.param("businessId") ?? "";
  const actorId = context.get("ownerActor")!.identityId;
  const schedule = await publishSchedule(context.env.DB, { ...request, businessId, actorId,
    pageId: context.req.param("pageId") ?? "", id: context.req.param("scheduleId") ?? "", publishedAt: new Date().toISOString() });
  return context.json(await showPublishedSchedule(context.env, schedule, { businessId, actorId, withPagePublish,
    operationId: body.operationId, idempotencyKey: body.idempotencyKey }));
});

router.post(owner + "/schedules/:scheduleId/cancel", async (context) => {
  const access = await authorizeSchedules(context);
  if ("denied" in access) return access.denied;
  if (access.offersOnly && await kindOf(context) !== "offer") return context.json({ error: "forbidden" }, 403);
  const body = await input(context, z.object({ expectedRevision: revision, expectedGeneration: z.number().int().positive(),
    idempotencyKey: identifier }).strict());
  const businessId = context.req.param("businessId") ?? "";
  const pageId = context.req.param("pageId") ?? "";
  const id = context.req.param("scheduleId") ?? "";
  const actorId = context.get("ownerActor")!.identityId;
  // A live schedule leaves the page when cancelled, which republishes it: that needs publish rights too.
  let live = await isScheduleLive(context.env.DB, { pageId, id });
  if (live) {
    const pagePublishDenied = await mayPublishPage(context);
    if (pagePublishDenied) {
      const refused = await offerWithoutPublish(context, access.offersOnly, pagePublishDenied);
      if (refused) return refused;
      if (!await hiddenFromGuests(context.env.DB, { pageId, id })) return needsPublish(context, "needs_publish_cancel");
      // Guests never saw it, so ending it changes nothing on the live page: no republish.
      live = false;
    }
  }
  const schedule = await cancelSchedule(context.env.DB, { ...body, businessId, pageId, actorId, id, cancelledAt: new Date().toISOString() });
  if (!live) return context.json(schedule);
  const publication = await republishAfterScheduleCancel(context.env, { businessId, pageId, actorId, idempotencyKey: body.idempotencyKey });
  return context.json({ ...schedule, publication });
});

export default router;
