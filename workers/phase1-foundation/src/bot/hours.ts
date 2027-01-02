// Owns the conversation that shows or changes the opening hours, closes the café for today and opens it again: understanding with patterns
// (hours-read.ts), asking with buttons for what was not said (which days, the times, morning or evening), and the whole change before a yes.
// No model reads the values. Excludes reading and wording the change (hours-page.ts, hours-preview.ts), the write and Undo (hours-write.ts),
// stopping orders (order-stop-chat.ts), and what is done in the app: a range of special dates, timed schedules, and one order type's own times.
import { shiftDay, weekdayOf } from "../domain/cafe-day";
import { localDay } from "../domain/loyalty";
import { hoursOn } from "../domain/opening-hours-edit";
import { ORDER_STOP_TYPES, type OrderStopType } from "../domain/order-stops";
import { ask, cleared, dropPending, reply, type ActionContext, type Choice } from "./chat";
import { readHoursPage, type HoursPage } from "./hours-page";
import { hoursList, hoursRefusal, planHours, type HoursPlan } from "./hours-preview";
import { mayBeHours, readHoursWish } from "./hours-read";
import { hoursText as words } from "./hours-texts";
import { saveHours } from "./hours-write";
import { botMay } from "./links";
import { advanceResume, advanceStop, readStops } from "./order-stop-chat";
import type { HoursDraft, SessionState } from "./session";
import { specialText } from "./special-menu-texts";
import { botText, clock } from "./texts";

const withHours = (state: SessionState, hours: HoursDraft): SessionState => ({ ...state, draft: { ...state.draft, intent: "hours", hours } });
const say = async (ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> => { await reply(ctx, text); return cleared(state); };
const question = async (ctx: ActionContext, state: SessionState, wish: HoursDraft, text: string, choices: Choice[], perRow?: number): Promise<SessionState> =>
  ({ ...(await ask(ctx, withHours(state, wish), text, choices, perRow)), awaiting: "hours" });
const ACTS = ["show", "week", "date", "today", "stop", "open"] as const;
const acts = (which: ReadonlyArray<(typeof ACTS)[number]>): Choice[] => which.map((act) => ({ label: words.acts[act], value: `hours:act:${act}` }));
/** A page with no published hours yet still has a date. */
const todayOf = (ctx: ActionContext, page: HoursPage | null) => page?.today ?? localDay(ctx.now, "Africa/Cairo");

/** A whole message about the hours or about taking orders, with no model. Null for any other message. */
export async function startHours(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  if (!mayBeHours(text)) return null;
  const page = await readHoursPage(ctx), { wish, strict } = readHoursWish(text, todayOf(ctx, page));
  return strict ? step(ctx, { ...state, draft: { intent: "hours", text, hours: wish } }, wish, page) : null;
}

/** The button under "orders are still stopped" (alerts.ts): what it opens again. */
export const openOrdersData = (type: OrderStopType | "all"): string => `o:open:${type}`;
export const openOrdersFromData = (data: string) => (["all", ...ORDER_STOP_TYPES] as const).find((type) => data === openOrdersData(type)) ?? null;
/** As if the person wrote it: a yes is asked first. The same one pressed twice asks once. */
export async function pressOpenOrders(ctx: ActionContext, state: SessionState, type: OrderStopType | "all"): Promise<SessionState> {
  const open = state.draft?.hours;
  if (state.awaiting === "confirm" && open?.act === "open" && open.what === "orders" && open.type === type) return state;
  return advanceHours(ctx, { ...await dropPending(ctx, state), draft: { intent: "hours", hours: { act: "open", what: "orders", type } } });
}

/** The next step of a request: one that came from the model or an intent button is read from its words first. */
export async function advanceHours(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const page = await readHoursPage(ctx), draft = state.draft!;
  if (draft.hours) return step(ctx, state, draft.hours, page);
  const { wish, negated } = readHoursWish(draft.text ?? "", todayOf(ctx, page));
  return step(ctx, state, negated ? {} : wish, page);
}

/** What a button means, added to the wish. */
export function chooseHours(wish: HoursDraft = {}, choice: string): HoursDraft {
  const [, field, value = "", half] = choice.split(":") as [string, string, string?, string?];
  const act = ACTS.find((each) => each === value);
  if (field === "act" && act) return { ...wish, act, shown: undefined, ...(act === "today" || act === "stop" ? { closed: undefined } : {}) };
  if (field === "days") return { ...wish, days: [...value].map(Number) };
  if (field === "date") return { ...wish, date: value };
  if (field === "set") return { ...wish, [value]: true };
  if (field === "what") return { ...wish, what: value as "orders" | "day" };
  if (field === "type") return { ...wish, type: value as HoursDraft["type"] };
  if (field === "for") return { ...wish, duration: value as HoursDraft["duration"] };
  if (field === "half") return halved(wish, Number(value), half === "pm");
  return wish;
}
const halved = (wish: HoursDraft, at: number, evening: boolean): HoursDraft =>
  ({ ...wish, times: wish.times?.map((time, index) => index === at ? { minute: time.minute % 720 + (evening ? 720 : 0) } : time) });

/** A typed answer to the question on screen; null when the message is something else. */
export async function answerHours(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  const wish = state.draft?.hours ?? {}, page = await readHoursPage(ctx), read = (words: string) => readHoursWish(words, todayOf(ctx, page)).wish;
  const go = (next: HoursDraft) => step(ctx, { ...state, awaiting: undefined, nonce: undefined, choices: undefined }, next, page);
  const unsaid = wish.times?.findIndex((time) => time.unsaid) ?? -1;
  if (unsaid >= 0 && /^\W*(?:ال)?(?:صبح|صباحا|am|بالليل|بليل|ليل|مساء|pm)\W*$/iu.test(` ${text.trim()} `)) return go(halved(wish, unsaid, !/صب|am/i.test(text)));
  if (wish.act === "week" && !wish.days?.length) { const { days, times } = read(text); return days?.length && !times ? go({ ...wish, days }) : null; }
  if (wish.act === "date" && !wish.date) { const { date, times } = read(text); return date && !times ? go({ ...wish, date }) : null; }
  if (wish.act !== "week" && wish.act !== "date") return null;
  const said = [text, `من ${text.trim()}`].map(read).find(({ times, closed, allDay, days }) => !days && (times || closed || allDay));
  if (!said) return null;
  const [one] = wish.times ?? [], [other] = said.times ?? [];
  if (one && wish.only && other && said.times!.length === 1) return go({ ...wish, only: undefined, times: wish.only === "open" ? [one, other] : [other, one] });
  return go({ ...wish, only: said.times?.length === 1 ? said.only : undefined, times: said.times, closed: said.closed, allDay: said.allDay });
}

/** Asks for the next thing, shows the whole change, or (after the yes) saves it if it is still the one shown. */
async function step(ctx: ActionContext, state: SessionState, wish: HoursDraft, page: HoursPage | null): Promise<SessionState> {
  if (!await botMay(ctx.db, ctx.person, "page:edit")) return say(ctx, state, botText.notAllowed);
  if (!page) return say(ctx, state, words.publishFirst);
  const { today } = page;
  if (!wish.act) return question(ctx, state, wish, wish.closed ? words.closeWhat : words.what, acts(wish.closed ? ["today", "stop"] : ACTS), 1);
  if (wish.act === "stop") return advanceStop(ctx, state, wish, page);
  if (wish.act === "show") return say(ctx, state, hoursList(page, JSON.stringify((await readStops(ctx)).stops), ctx.now, wish.date === today));
  if (wish.act === "open") {
    const stops = await readStops(ctx), orders = Object.keys(stops.stops).length > 0, day = closedToday(page, ctx.now);
    if (!orders && !day) return say(ctx, state, [words.notClosed, hoursList(page, null, ctx.now, true)].join("\n"));
    if (orders && day && !wish.what) return question(ctx, state, wish, words.openWhat, [{ label: words.openDay, value: "hours:what:day" }, { label: words.openOrders, value: "hours:what:orders" }], 1);
    if (orders && (!day || wish.what === "orders")) return advanceResume(ctx, state, wish, page, stops);
  }
  if (!await botMay(ctx.db, ctx.person, "page:publish")) return say(ctx, state, botText.notAllowed);
  if (wish.cannot === "dates" || (wish.act === "date" && wish.date && wish.date < today)) return say(ctx, state, words.oneDate);
  if (wish.act === "week" && page.weekScheduled) return say(ctx, state, words.scheduled);
  if (wish.act === "week" && !wish.days?.length) return question(ctx, state, wish, words.whichDays, [{ label: words.everyDay, value: "hours:days:0123456" }, ...[6, 0, 1, 2, 3, 4, 5].map((day) => ({ label: specialText.weekday(day), value: `hours:days:${day}` }))]);
  if (wish.act === "date" && !wish.date) return question(ctx, state, wish, words.whichDate, [{ label: words.today, value: `hours:date:${today}` }, { label: words.tomorrow, value: `hours:date:${shiftDay(today, 1)}` }]);
  if (wish.act === "week" || wish.act === "date") {
    if (!wish.closed && !wish.allDay && !wish.times?.length) return question(ctx, state, wish, words.whichTimes, [{ label: words.closedDay, value: "hours:set:closed" }, { label: words.allDay, value: "hours:set:allDay" }]);
    const at = wish.times?.findIndex((time) => time.unsaid) ?? -1, minute = wish.times?.[at]?.minute;
    if (minute !== undefined) return question(ctx, state, wish, words.morningOrNight(`${Math.floor(minute / 60) % 12 || 12}${minute % 60 ? `:${String(minute % 60).padStart(2, "0")}` : ""}`),
      [minute % 720, minute % 720 + 720].map((each) => ({ label: clock(each), value: `hours:half:${at}:${each < 720 ? "am" : "pm"}` })));
  }
  const closing = wish.act === "today" || (wish.act === "date" && wish.date === today && wish.closed === true);
  if (closing && page.override?.open) return say(ctx, state, words.overrideOpen);
  return confirmHours(ctx, state, closing ? { act: "today", shown: wish.shown } : wish, page);
}

/** Today is closed by a special date, on a day that is usually open. */
const closedToday = (page: HoursPage, now: Date) => hoursOn(page.stored, page.today, now)?.length === 0 && hoursOn(page.stored, weekdayOf(page.today), now)?.length !== 0;

async function confirmHours(ctx: ActionContext, state: SessionState, wish: HoursDraft, page: HoursPage): Promise<SessionState> {
  let plan: HoursPlan;
  try { plan = planHours(page, wish, ctx.now); } catch (error) { return say(ctx, state, hoursRefusal(error)); }
  if ("same" in plan) return say(ctx, state, wish.act === "today" ? words.alreadyClosed : words.already);
  if ("ask" in plan) return question(ctx, state, { ...wish, only: plan.ask === "open" ? "close" : "open" }, plan.ask === "open" ? words.opensWhen : words.closesWhen, []);
  const confirming = state.awaiting === "confirm";
  if (confirming && plan.shown === wish.shown) { await saveHours(ctx, page, plan.change, plan.done); return cleared(state); }
  return { ...(await ask(ctx, withHours(state, { ...wish, shown: plan.shown }), confirming ? `${words.changedMeanwhile}\n${plan.shown}` : plan.shown,
    [{ label: botText.buttons.yes, value: "yes" }, ...(wish.act === "today" ? [{ label: words.acts.stop, value: "hours:act:stop" }] : []), { label: botText.buttons.no, value: "no" }])), awaiting: "confirm" };
}
