// Owns the conversation that stops taking orders while the page stays open, and takes them again: which orders, for how long (what the owner app
// offers and no more), when they come back by themselves, then a yes. Excludes closing the café (hours.ts) and the write and Undo (hours-write.ts).
import { weekdayOf } from "../domain/cafe-day";
import { tierHasFeature } from "../domain/entitlements";
import { localDay } from "../domain/loyalty";
import { operatingPagePlan } from "../domain/operating-pages";
import { ORDER_STOP_TYPES, readOrderStops, stopsAfterResume, stopsAfterStop, type OrderStopsState, type OrderStopType, type StopDuration } from "../domain/order-stops";
import { ask, cleared, reply, type ActionContext } from "./chat";
import { stateWith, type HoursPage } from "./hours-page";
import { minutesFromToday } from "./hours-preview";
import { hoursText as words } from "./hours-texts";
import { saveStops } from "./hours-write";
import type { HoursDraft, SessionState } from "./session";
import { botText } from "./texts";

const withHours = (state: SessionState, hours: HoursDraft): SessionState => ({ ...state, draft: { ...state.draft, intent: "hours", hours } });
const say = async (ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> => { await reply(ctx, text); return cleared(state); };
const DURATIONS: readonly StopDuration[] = ["30_minutes", "today", "until_on"];

export const readStops = (ctx: ActionContext): Promise<OrderStopsState> => readOrderStops(ctx.db, ctx.person.businessId, ctx.person.pageId, ctx.now);

/** When a stop ends, in words; null for one with no end. */
export const untilWords = (until: number | null | undefined, page: HoursPage, now: Date): string | null =>
  until === null || until === undefined ? null : words.when(minutesFromToday(until, page, now), weekdayOf(localDay(now, page.timeZone)));

/** The yes question, or the write when this is the yes to the very same one. `stops`: those the words were made from. */
async function confirm(ctx: ActionContext, state: SessionState, wish: HoursDraft, text: string, stops: OrderStopsState["stops"], save: () => Promise<void>): Promise<SessionState> {
  const shown = `${text}\n${JSON.stringify(stops)}`, confirming = state.awaiting === "confirm";
  if (confirming && wish.shown === shown) { await save(); return cleared(state); }
  return { ...(await ask(ctx, withHours(state, { ...wish, shown }), confirming ? `${words.stopsChanged}\n${text}` : text,
    [{ label: botText.buttons.yes, value: "yes" }, { label: botText.buttons.no, value: "no" }])), awaiting: "confirm" };
}

export async function advanceStop(ctx: ActionContext, state: SessionState, wish: HoursDraft, page: HoursPage): Promise<SessionState> {
  const [stops, plan] = await Promise.all([readStops(ctx), operatingPagePlan(ctx.db, ctx.person)]);
  if (!plan) return say(ctx, state, words.notOperating);
  if (!tierHasFeature(plan.planTier, "cashierRing")) return say(ctx, state, words.notInPlan);
  if (!stops.pageFollowsTimes) return say(ctx, state, words.publishFirst);
  const offered = stops.orderTypes, type = wish.type ?? (offered.length === 1 ? "all" : undefined);
  if (!offered.length || (type && type !== "all" && !offered.includes(type))) return say(ctx, state, words.noOrders);
  if (!type) return { ...(await ask(ctx, withHours(state, wish), words.whichType, (["all", ...offered] as const).map((each) => ({ label: words.typeName(each, stops.booking), value: `hours:type:${each}` })))), awaiting: "choice" };
  const { duration } = wish;
  if (!duration) return { ...(await ask(ctx, withHours(state, { ...wish, type }), wish.cannot === "duration" ? words.onlyThese : words.howLong,
    DURATIONS.map((each) => ({ label: words.durations[each], value: `hours:for:${each}` })), 1)), awaiting: "choice" };
  const after = stopsAfterStop(stops.stops, type, duration, ctx.now, stops.timezone, offered), until = untilWords(after[type === "all" ? offered[0]! : type]!.until, page, ctx.now), name = words.typeName(type, stops.booking);
  const text = [words.confirmStop(name), words.stopBack(duration, until ?? ""), words.earlier, ...(type === "dine_in" ? [] : [words.arriving]), words.askStop].join("\n");
  return confirm(ctx, state, { ...wish, type }, text, stops.stops, () => saveStops(ctx, stops, type, duration, after, words.stoppedNow(name, until)));
}

/** `stops` has at least one running stop. */
export async function advanceResume(ctx: ActionContext, state: SessionState, wish: HoursDraft, page: HoursPage, stops: OrderStopsState): Promise<SessionState> {
  const type: OrderStopType | "all" = wish.type ?? "all", running = ORDER_STOP_TYPES.filter((each) => stops.stops[each] && (type === "all" || type === each));
  if (!running.length) return say(ctx, state, words.notClosed);
  const names = running.map((each) => words.typeName(each, stops.booking)).join(" و");
  const open = page.override?.open ?? stateWith(page, page.shown, ctx.now)?.open ?? true;
  return confirm(ctx, state, wish, words.confirmResume(names), stops.stops, () => saveStops(ctx, stops, type, null, stopsAfterResume(stops.stops, type), [words.resumed(names), ...(open ? [] : [words.stillClosed])].join(" ")));
}
