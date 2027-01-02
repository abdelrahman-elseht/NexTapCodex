// Owns the confirmed writes of the opening hours and of stopping or resuming orders, and their Undo, through confirmed-change.ts. Hours go to
// the draft and the live copy and are published once (domain/opening-hours-edit.ts); stops are read live, so nothing is published, and keep
// the one audit row the owner app's own write makes (domain/order-stops.ts). Excludes what was asked and how it is said before a yes.
import { requireFeature } from "../domain/entitlements";
import { DomainError } from "../domain/errors";
import { changeHours, undoHoursChange, type HoursChange, type HoursUndo } from "../domain/opening-hours-edit";
import { operatingPagePlan } from "../domain/operating-pages";
import { clearOrderStops, restoreOrderStops, RESUMED, STOPPED, writeOrderStops, type OrderStops, type OrderStopsState, type OrderStopType, type StopDuration } from "../domain/order-stops";
import { queueStaticPageStatement } from "../domain/public-static-host";
import type { ActionContext } from "./chat";
import { runLiveChange, undoLiveChange } from "./confirmed-change";
import type { HoursPage } from "./hours-page";
import { hoursRefusals } from "./hours-preview";
import { hoursText } from "./hours-texts";
import { orderStopAlertDue } from "./notices";

export const HOURS_CHANGED = "telegram.hours.change", ORDERS_STOPPED = STOPPED, ORDERS_RESUMED = RESUMED;
/** What the owner app's stop route asks for. */
const STOP_CAPABILITIES = ["page:edit"] as const;

const pageActor = ({ person }: ActionContext) => ({ businessId: person.businessId, pageId: person.pageId, actorId: person.actor.identityId });

export const saveHours = (ctx: ActionContext, page: HoursPage, change: HoursChange, done: string) => runLiveChange(ctx, {
  operation: HOURS_CHANGED, entityType: "page", done, refusals: hoursRefusals,
  write: async () => ({ entityId: ctx.person.pageId, recorded: { undo: await changeHours(ctx.db, pageActor(ctx), page.contents, change, page) } }),
});

export async function undoHours(ctx: ActionContext, row: { id: string; metadata_json: string }): Promise<void> {
  const { undo } = JSON.parse(row.metadata_json) as { undo: HoursUndo };
  await undoLiveChange(ctx, row.id, { done: hoursText.undone, refusals: { hours_changed: hoursText.changedSince, revision_conflict: hoursText.changedSince }, write: () => undoHoursChange(ctx.db, pageActor(ctx), undo) });
}

/** Stopping is the plan's; resuming is open on every plan, so a stop never outlives one. */
async function mayStop(ctx: ActionContext, stopping: boolean): Promise<void> {
  const plan = await operatingPagePlan(ctx.db, ctx.person);
  if (!plan) throw new DomainError("page_not_operating", 404);
  if (stopping) requireFeature(plan.planTier, "cashierRing");
}
const stopRefusals = { feature_not_entitled: hoursText.notInPlan, page_not_operating: hoursText.notOperating };
const stopInput = (ctx: ActionContext, details: Record<string, string | null>) => ({ businessId: ctx.person.businessId, pageId: ctx.person.pageId, now: ctx.now,
  actor: { id: ctx.person.actor.identityId, details: { by: "telegram", ...details } }, also: [queueStaticPageStatement(ctx.db, ctx.person.pageId, ctx.now.toISOString()), orderStopAlertDue(ctx.db, ctx.person.businessId, ctx.now)] });

/** `after` is what the owner was shown: the stops must still be `state.stops`, or nothing is written. */
export const saveStops = (ctx: ActionContext, state: OrderStopsState, type: OrderStopType | "all", duration: StopDuration | null, after: OrderStops, done: string) => runLiveChange(ctx, {
  operation: duration ? ORDERS_STOPPED : ORDERS_RESUMED, entityType: "page", capabilities: STOP_CAPABILITIES, stopsOnly: true, done, refusals: stopRefusals,
  write: async () => {
    await mayStop(ctx, duration !== null);
    const auditId = crypto.randomUUID(), input = { ...stopInput(ctx, { source: "bot", before: JSON.stringify(state.stops), after: JSON.stringify(after) }), auditId, type };
    await (duration ? writeOrderStops(ctx.db, { ...input, duration, timezone: state.timezone, offered: state.orderTypes }) : clearOrderStops(ctx.db, input));
    return { entityId: ctx.person.pageId, recorded: {}, auditId };
  },
});

export async function undoStops(ctx: ActionContext, row: { id: string; operation: string; metadata_json: string }): Promise<void> {
  const { before, after } = JSON.parse(row.metadata_json) as { before: string; after: string }, undone = row.operation === ORDERS_STOPPED ? "stop" as const : "resume" as const;
  await undoLiveChange(ctx, row.id, { capabilities: STOP_CAPABILITIES, stopsOnly: true, done: hoursText.stopUndone, refusals: { ...stopRefusals, order_stops_changed: hoursText.stopsChangedSince },
    write: async () => { await mayStop(ctx, undone === "resume"); await restoreOrderStops(ctx.db, { ...stopInput(ctx, {}), before, after, undone }); } });
}
