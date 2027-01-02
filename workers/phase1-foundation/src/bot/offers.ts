// Owns the conversation that makes a checkout offer: understanding the request cheapest first (offer-read.ts
// patterns, then the decision model choosing the kind and the items from closed lists, never the text model), asking for
// each missing part with buttons or a typed answer, and showing the whole offer before a yes. Excludes the writes and Undo
// (offer-write.ts), ending one (offer-end.ts), an offer on one item or a meal, which is handed over (timed-offer-chat.ts), and the offers made
// in the app, which get a plain line.
import { MAX_DEAL_UNITS, MAX_ORDER_OFF_PCT, type OrderDeal } from "../domain/order-deals";
import { listLiveDeals, timesOf, type NewDeal } from "../domain/order-deal-edit";
import { dayIn } from "../domain/order-book";
import { ask, cleared, reply, type ActionContext } from "./chat";
import { itemName } from "./actions";
import { exactMatches, nearestItems, type SearchItem } from "./item-search";
import type { DecisionModel } from "./models";
import { minuteNow } from "./hours-page";
import { onePriceMinor } from "./numbers";
import { guarded, guardedAnswer, unreadBuyGet } from "./offer-guard";
import { dayQuestion, typedDay, withDay } from "./offer-day";
import { appLine } from "./offer-guard-texts";
import { readBuyGet, readOffer, readOrderOff, typedNumber } from "./offer-read";
import { dealOf, runningDeals, shapeOf } from "./offer-deals";
import { advanceEndOffer } from "./offer-end";
import { findItem, namesSize, shownMenu } from "./offer-items";
import { mayOffer } from "./offer-may";
import { makeOffer } from "./offer-write";
import { offerOfIdea, otherValue, withoutValue } from "./offer-ideas-chat";
import { everRuns, hourChoices, readOfferTimes, type OfferTimes } from "./offer-times";
import { dayMonth, plainName, whenWords, withoutConditions } from "./offer-words";
import { offerQuestion } from "./questions";
import { asksAboutOffers } from "./report-ask";
import { readCafeDay } from "./report-numbers";
import { sendReport } from "./report-replies";
import type { OfferDraft, SessionState } from "./session";
import { botText, offerText, reportText } from "./texts";
import { advanceTimedOffer, answerTimedOffer, chooseTimed, startTimedOffer } from "./timed-offer-chat";
import { answerOf, classify, refuse } from "./understanding";

const YES_NO = [{ label: botText.buttons.yes, value: "yes" }, { label: botText.buttons.no, value: "no" }];
const COUNT_BUTTONS = [1, 2, 3];
const PERCENT_BUTTONS = [10, 15, 20, 25];
const ITEM_BUTTONS = 3;

const scopeOf = (ctx: ActionContext) => ({ businessId: ctx.person.businessId, pageId: ctx.person.pageId });

/** A whole message that is an offer request, with no model unless an item's words do not decide it. Null for any other message. */
export async function startOffer(decision: DecisionModel, ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  if (asksAboutOffers(text)) { await sendReport({ decision, orders: ctx.orders }, ctx, { report: "offers", period: "today" }); return state; }
  const ending = readOffer(text), plain = ending?.intent === "end_offer" ? { rest: text } : readOfferTimes(text, ctx.now.toISOString().slice(0, 10)), read = readOffer(plain.rest);
  if (!read || read.intent === "item_offer") return startTimedOffer(ctx, state, text);
  if (read.intent === "end_offer") {
    if (read.later) { await reply(ctx, offerText.endLaterInApp); return cleared(state); }
    return advanceEndOffer(ctx, { ...state, draft: { intent: "end_offer", text } });
  }
  return settle(decision, ctx, state, text, read.offer, await timesIn(ctx, text));
}

/** The model said the message asks for a new offer: its kind from a closed list when the words do not say it. */
export async function understandOffer(decision: DecisionModel, ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> {
  const times = await timesIn(ctx, text), { rest } = times, spoken = readBuyGet(rest);
  if (spoken) return settle(decision, ctx, state, text, spoken, times);
  const answers = await classify(decision, { text, questions: [offerQuestion], purpose: "bot.offer" });
  const kind = answers ? answerOf(answers, offerQuestion) : null;
  // the words stay, for the kind the owner then chooses
  if (!kind?.decided) return settle(decision, ctx, { ...state, draft: { intent: "new_offer", text } }, text, readOrderOff(rest), times);
  if (kind.optionId === "order_off") return settle(decision, ctx, state, text, { ...readOrderOff(rest), kind: "order_off" }, times);
  const item = kind.optionId === "item" ? await startTimedOffer(ctx, state, text, true) : null;
  return item ?? settle(decision, ctx, state, text, kind.optionId === "buy_get" ? { kind: "buy_get" } : { kind: "app", why: kind.optionId === "item" ? "item" : "other" }, times);
}

const withOffer = (state: SessionState, offer: OfferDraft): SessionState => ({ ...state, draft: { ...state.draft, intent: "new_offer", offer } });

/** When the offer runs, as the message says it, on the café's date; that is read only for a message that says a time. */
async function timesIn(ctx: ActionContext, text: string): Promise<OfferTimes> {
  const said = readOfferTimes(text, ctx.now.toISOString().slice(0, 10));
  return said.when ? readOfferTimes(text, (await readCafeDay(ctx.db, ctx.person, ctx.now)).today) : said;
}
async function badDates(ctx: ActionContext, state: SessionState): Promise<SessionState> { await reply(ctx, offerText.badDates); return cleared(state); }

async function settle(decision: DecisionModel, ctx: ActionContext, state: SessionState, text: string, said: OfferDraft, times: OfferTimes): Promise<SessionState> {
  if (!await mayOffer(ctx, said.kind ? "deal" : undefined)) { await reply(ctx, botText.notAllowed); return cleared(state); }
  const menu = said.kind === "buy_get" ? await shownMenu(ctx) : null, read = guarded(said, text, times, menu?.items);
  if (read === "bad") return badDates(ctx, state);
  if (read.kind !== "buy_get" || !menu) return advanceNewOffer(ctx, withOffer(state, read));
  const offer = { ...read };
  for (const key of ["buy", "get"] as const) {
    const side = offer[key];
    if (!side?.text) continue;
    const found = await findItem(decision, menu, side);
    if (found === "refused") { await refuse(ctx, "text", "offer_item"); return cleared(state); }
    const item = menu.items.find((entry) => entry.id === found.itemId);
    if (item && namesSize(side.text, item)) return advanceNewOffer(ctx, withOffer(state, { kind: "app", why: "size" }));
    offer[key] = found;
  }
  const unread = unreadBuyGet(times.rest, menu.items);
  if (unread) return advanceNewOffer(ctx, withOffer(state, { kind: "app", why: "unread", said: unread }));
  return advanceNewOffer(ctx, withOffer(state, offer));
}

type Step = "day" | "hours" | "kind" | "pct" | "min" | "buy_item" | "buy_count" | "get_item" | "get_count";
function missing(offer: OfferDraft): Step | null {
  const unsaid = offer.when?.weekday ? "day" : offer.when?.times ? "hours" : null;
  if (!offer.kind) return "kind";
  if (offer.kind === "order_off") return offer.pct === undefined ? "pct" : offer.minMinor === undefined ? "min" : unsaid;
  if (!offer.buy?.itemId) return "buy_item";
  if (!offer.buy.count) return "buy_count";
  if (!offer.same && !offer.get?.itemId) return "get_item";
  return offer.get?.count ? unsaid : "get_count";
}

/** What an offer button means, added to the offer being made (or ended). */
export function chooseOffer(offer: OfferDraft | undefined, choice: string): OfferDraft {
  const [, step, ...rest] = choice.split(":"), value = rest.join(":");
  if (step === "idea") return { idea: offer?.ideas?.[Number(value)] };
  if (step === "other") return withoutValue(offer);
  if (step === "end_timed") return { timed: { id: value } };
  if (step === "kind" && value === "item") return { when: offer?.when, timed: { pct: offer?.pct } };
  if (step === "day") return { ...offer, when: withDay(offer?.when, value) };
  if (offer?.timed && step !== "hours") return chooseTimed(offer, step!, value);
  if (step === "end") return { ...offer, offerId: value };
  if (step === "kind") return value === "other" ? { kind: "app", why: value } : { ...offer, kind: value as "buy_get" | "order_off" };
  if (step === "pct") return { ...offer, pct: Number(value) };
  if (step === "min") return { ...offer, minMinor: null };
  if (step === "hours") return { ...offer, when: { ...offer?.when, times: undefined, hours: value.split("-").map(Number) as [number, number] } };
  if (step === "same") return { ...offer, same: true };
  const [side, part] = step!.split("_") as ["buy" | "get", "item" | "count"];
  return { ...offer, [side]: { ...offer?.[side], ...(part === "item" ? { itemId: value } : { count: Number(value) }) } };
}

/** A typed answer to the part the bot asked for; null when the message is something else. */
export async function answerOffer(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  const offer = state.draft?.offer ?? {}, step = missing(offer);
  if (offer.timed) return answerTimedOffer(ctx, state, text);
  if (!step || step === "kind" || readOffer(readOfferTimes(text, ctx.now.toISOString().slice(0, 10)).rest)) return null;
  const next = (choice: string, more = offer) => advanceNewOffer(ctx, withOffer(state, chooseOffer(more, choice)));
  if (step === "day") {
    const day = typedDay(text, offer.when!, (await readCafeDay(ctx.db, ctx.person, ctx.now)).today);
    return day ? next(`offer:day:${day}`) : null;
  }
  if (step === "hours") {
    const evening = /^\W*(?:م|مساء|بالليل|بليل|العصر|المغرب|الضهر|pm)\W*$/iu.test(` ${text} `) ? 1 : /^\W*(?:ص|الصبح|صباحا|am)\W*$/iu.test(` ${text} `) ? 0 : -1, pair = hourChoices(offer.when!.times!)[evening];
    return pair ? next(`offer:hours:${pair.join("-")}`) : null;
  }
  // what the answer says beside the answer is kept or refused, as in a whole message
  const times = await timesIn(ctx, text), isItem = step === "buy_item" || step === "get_item", { items } = isItem || step.endsWith("count") ? await shownMenu(ctx) : { items: [] };
  const kept = guardedAnswer(offer, text, times, isItem, items), said = times.rest, more = kept === "bad" ? offer : kept;
  const refuseIt = kept === "bad" ? () => badDates(ctx, state) : kept.kind === "app" ? () => advanceNewOffer(ctx, withOffer(state, kept)) : null;
  if (step === "min") {
    const minMinor = onePriceMinor(said);
    return minMinor === null ? null : refuseIt ? refuseIt() : advanceNewOffer(ctx, withOffer(state, { ...more, minMinor }));
  }
  if (step === "buy_item" || step === "get_item") {
    if (refuseIt) return refuseIt();
    const exact = exactMatches(text, items), side = step === "buy_item" ? "buy" : "get";
    if (exact.length === 1) return next(`offer:${step}:${exact[0]!.id}`, more);
    return advanceNewOffer(ctx, withOffer(state, { ...more, [side]: { ...offer[side], text, near: exact.map((item) => item.id) } }));
  }
  if (!/[\d٠-٩۰-۹]/.test(said) && typedNumber(said, "count") === undefined) return null;
  if (refuseIt) return refuseIt();
  const value = typedNumber(said, step === "pct" ? "percent" : "count");
  // a number outside the limits: the same question again, which says them
  return value === undefined ? advanceNewOffer(ctx, state) : next(`offer:${step}:${value}`, more);
}

/** Asks for the next missing part (read from the message when only its intent was chosen), shows the whole offer for a yes, or (after the yes) makes it. */
export async function advanceNewOffer(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  if (state.draft?.offer?.idea) return advanceNewOffer(ctx, withOffer(state, await offerOfIdea(ctx, state.draft.offer.idea)));
  if (state.draft?.offer?.timed) return advanceTimedOffer(ctx, state);
  const refused = async (): Promise<SessionState> => { await reply(ctx, botText.notAllowed); return cleared(state); };
  if (!state.draft?.offer && !await mayOffer(ctx)) return refused();
  const text = state.draft?.text ?? "", said = state.draft?.offer, times = !text || (said && !said.kind) ? null : await timesIn(ctx, text);
  // its kind was chosen with a button: only now is it known which of the message's words it can keep
  if (said?.kind && times) return settle(ctx.models.decision, ctx, { ...state, draft: { ...state.draft!, text: undefined } }, text, said, times);
  const read = said ?? (times ? guarded(readOrderOff(times.rest), text, times) : {});
  if (read === "bad") return badDates(ctx, state);
  // hours of the whole message are one pair; said in full they need no question
  const offer: OfferDraft = read.when?.times && !read.when.times.some((time) => time.unsaid) ? chooseOffer(read, `offer:hours:${read.when.times.map(({ minute }) => minute).join("-")}`) : read;
  if (offer.kind === "app") { await reply(ctx, appLine(offer)); return cleared(state); }
  const { items } = await shownMenu(ctx);
  if (!items.length) { await reply(ctx, reportText.noMenu); return cleared(state); }
  const step = missing(offer);
  if (step) return askStep(ctx, withOffer(state, offer), offer, step, items);

  const when = offer.when && Object.keys(timesOf(offer.when)).length ? { when: timesOf(offer.when) } : {};
  const wanted: NewDeal = offer.kind === "order_off" ? { ...when, kind: "order_off", pct: offer.pct!, minSubtotalMinor: offer.minMinor ?? undefined }
    : { ...when, kind: "buy_get", buy: offer.buy!.count!, get: offer.get!.count!, buyItemId: offer.buy!.itemId!, getItemId: offer.same ? undefined : offer.get!.itemId };
  const { line, on, scheduled: { timeZone } } = await runningDeals(ctx, items), today = dayIn(ctx.now.getTime(), timeZone);
  const runs = wanted.when && whenWords(wanted.when, today);
  if (runs && !everRuns(wanted.when!, today, minuteNow(ctx.now, timeZone))) { await reply(ctx, offerText.neverRuns(runs)); return cleared(state); }
  const full = line(dealOf(wanted)), from = wanted.when?.from, words = from && from > today ? offerText.startsOn(full, dayMonth(from)) : full, same = on.find((deal) => shapeOf(deal) === shapeOf(dealOf(wanted)));
  if (same) { await reply(ctx, offerText.already(line(same))); return cleared(state); }
  if (state.awaiting === "confirm") { await makeOffer(ctx, wanted, words); return cleared(state); }
  if (!await mayOffer(ctx, "deal")) return refused();
  const others = wanted.kind === "order_off" ? on.filter((deal) => deal.kind === "order_off").map(line) : [];
  const shown = [offerText.confirmNew(line(dealOf({ ...wanted, when: undefined }))), ...(wanted.kind === "buy_get" ? [offerText.repeats] : wanted.minSubtotalMinor ? [] : [offerText.anyOrder]), runs ? offerText.runs(runs) : offerText.always,
    ...(others.length ? [offerText.alsoOnOrder(others)] : []), offerText.startIt].join("\n");
  return { ...(await ask(ctx, state, shown, [...YES_NO, ...otherValue(offer)])), awaiting: "confirm" };
}

async function askStep(ctx: ActionContext, state: SessionState, offer: OfferDraft, step: Step, items: readonly SearchItem[]): Promise<SessionState> {
  const show = async (text: string, choices: Array<{ label: string; value: string }>, perRow?: number): Promise<SessionState> =>
    ({ ...(await ask(ctx, state, text, choices, perRow)), awaiting: step === "kind" ? "choice" : "offer" });
  const numbers = (values: readonly number[], unit = "") => values.map((value) => ({ label: `${value}${unit}`, value: `offer:${step}:${value}` }));
  if (step === "kind") {
    const kinds = (["buy_get", "order_off", "item", "other"] as const).filter((kind) => offer.pct === undefined || kind !== "buy_get");
    return show(offer.pct === undefined ? offerText.whichKind : offerText.offOnWhat(offer.pct), kinds.map((kind) => ({ label: offerText.kinds[kind], value: `offer:kind:${kind}` })), 1);
  }
  if (step === "pct") return show(offerText.whichPercent(MAX_ORDER_OFF_PCT), numbers(PERCENT_BUTTONS, "%"), PERCENT_BUTTONS.length);
  if (step === "day") { const { text, choices } = dayQuestion(offer.when!, (await readCafeDay(ctx.db, ctx.person, ctx.now)).today); return show(text, choices, 1); }
  if (step === "hours") return show(offerText.whichHours, hourChoices(offer.when!.times!).map(([from, to]) => ({ label: reportText.hoursOf(from, to), value: `offer:hours:${from}-${to}` })), 1);
  if (step === "min") return show(offerText.whichMinimum, [{ label: offerText.noMinimum, value: "offer:min:none" }]);
  const side = step.startsWith("buy") ? offer.buy : offer.get;
  if (step === "buy_count" || step === "get_count") {
    const item = items.find((entry) => entry.id === (offer.same ? offer.buy : side)?.itemId), name = item ? plainName(itemName(item)) : "";
    return show((step === "buy_count" ? offerText.howManyBought : offerText.howManyGiven)(name, MAX_DEAL_UNITS), numbers(COUNT_BUTTONS), COUNT_BUTTONS.length);
  }
  const given = step === "get_item", near = items.filter((item) => side?.near?.includes(item.id) && !(given && item.id === offer.buy?.itemId));
  const choices = near.length ? near : nearestItems(side?.text ?? "", items.filter((item) => !(given && item.id === offer.buy?.itemId)), ITEM_BUTTONS);
  return show(given ? offerText.whichGiven : offerText.whichBought, [...choices.slice(0, ITEM_BUTTONS).map((item) => ({ label: plainName(itemName(item)), value: `offer:${step}:${item.id}` })),
    ...(given ? [{ label: offerText.sameItem, value: "offer:same" }] : [])], 1);
}

/** The page's offers, switched off and ended ones too, and what to call one without its conditions (extend.ts). */
export async function dealsForExtending(ctx: ActionContext) {
  const { line } = await runningDeals(ctx, (await shownMenu(ctx)).items), deals = await listLiveDeals(ctx.db, scopeOf(ctx));
  return { deals, nameOf: (deal: OrderDeal) => line(withoutConditions(deal)) };
}
